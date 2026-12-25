"""The studio: one camera rule, one set of lights, one floor, one set of materials. Everything is drawn by Cycles on the CPU."""

import contextlib
import math
import os
import sys
import tempfile
from pathlib import Path

import bpy  # first: it puts Blender's own modules on the path
import addon_utils
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

BG = (0x1A, 0x1C, 0x1F)
W, H = 640, 480
SAFE = .76                  # the app fades the outer 12% of each side
LENS = 85                   # long enough that near limbs don't balloon
# azimuth from straight ahead of the person (they face -Y), towards their right; height above the horizon
CAMERAS = {"side": (80, 8), "front": (0, 8), "front34": (42, 24), "rear34": (142, 20)}


def linear(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


@contextlib.contextmanager
def quiet():
    """Blender prints a line for every render."""
    sys.stdout.flush()
    keep, null = os.dup(1), os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1)
    try:
        yield
    finally:
        os.dup2(keep, 1)
        os.close(null)
        os.close(keep)


def gpu():
    """Turn on a graphics card if Cycles can use one. FIGURES_DEVICE=CPU draws without it."""
    if os.environ.get("FIGURES_DEVICE") == "CPU":
        return False
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.refresh_devices()
        cards = [d for d in prefs.devices if d.type == kind]
        if cards:
            for d in prefs.devices:
                d.use = d.type == kind
            return True
    return False


class Stage:
    def __init__(self, samples=16, scale=1.0, threads=0):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        addon_utils.enable("cycles")
        sc = self.scene = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.device = "GPU" if gpu() else "CPU"
        sc.cycles.denoising_use_gpu = sc.cycles.device == "GPU"
        sc.cycles.samples = samples
        sc.cycles.use_adaptive_sampling = False
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
        sc.cycles.denoising_quality = "BALANCED"
        sc.cycles.seed = 1                       # the same grain every frame, so nothing shimmers
        sc.cycles.max_bounces = 2
        sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
        sc.render.use_persistent_data = True
        sc.render.film_transparent = True
        sc.render.resolution_x, sc.render.resolution_y = round(W * scale), round(H * scale)
        sc.render.resolution_percentage = 100
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGBA"
        sc.render.image_settings.compression = 0
        sc.view_settings.view_transform = "Standard"
        if threads:
            sc.render.threads_mode, sc.render.threads = "FIXED", threads
        world = bpy.data.worlds.new("w")
        sc.world = world
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[0].default_value = (.75, .85, 1, 1)
        world.node_tree.nodes["Background"].inputs[1].default_value = .16
        cam = bpy.data.cameras.new("cam")
        cam.lens, cam.sensor_width, cam.sensor_fit = LENS, 36, "HORIZONTAL"
        self.cam = bpy.data.objects.new("cam", cam)
        sc.collection.objects.link(self.cam)
        sc.camera = self.cam
        self.mats = {}
        self.tmp = Path(tempfile.mkdtemp())

    # ---- materials ----
    def material(self, name):
        if name in self.mats:
            return self.mats[name]
        spec = {  # colour, roughness, metallic, coat
            "pad": ("#33373f", .55, 0, .25), "steel": ("#8b919b", .34, .85, 0), "frame": ("#59606b", .42, .35, .2),
            "rubber": ("#4b515b", .5, 0, .3), "rim": ("#8f96a1", .4, .5, 0), "accent": ("#59606b", .4, .3, .2),
            "cable": ("#a7adb6", .5, .2, 0), "belt": ("#2b2e34", .7, 0, 0), "wood": ("#59606b", .5, 0, .2),
        }[name]
        m = self.mats[name] = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*linear(spec[0]), 1)
        b.inputs["Roughness"].default_value = spec[1]
        b.inputs["Metallic"].default_value = spec[2]
        b.inputs["Coat Weight"].default_value = spec[3]
        b.inputs["Coat Roughness"].default_value = .3
        return m

    def _flesh_nodes(self, name, rough, coat):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t, N = m.node_tree, m.node_tree.nodes
        b = N["Principled BSDF"]
        b.inputs["Roughness"].default_value = rough
        b.inputs["Specular IOR Level"].default_value = .45
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = .3

        def attr(n):
            a = N.new("ShaderNodeAttribute")
            a.attribute_name = n
            return a.outputs["Fac"]

        def mix(fac, under, over, mode="MIX"):
            x = N.new("ShaderNodeMix")
            x.data_type, x.blend_type = "RGBA", mode
            t.links.new(fac, x.inputs["Factor"])
            for i, c in ((6, under), (7, over)):
                if isinstance(c, str):
                    x.inputs[i].default_value = (*linear(c), 1)
                else:
                    t.links.new(c, x.inputs[i])
            return x.outputs[2]

        return m, t, N, b, attr, mix

    @staticmethod
    def _fibres(t, N, attr):
        """Noise stretched along the fibres: its height, and how much it darkens."""
        v = N.new("ShaderNodeCombineXYZ")
        for i, (a, k) in enumerate((("across", 1.0), ("along", .07))):
            s = N.new("ShaderNodeMath")
            s.operation = "MULTIPLY"
            s.inputs[1].default_value = k
            t.links.new(attr(a), s.inputs[0])
            t.links.new(s.outputs[0], v.inputs[i])
        grain = N.new("ShaderNodeTexNoise")
        grain.inputs["Scale"].default_value, grain.inputs["Detail"].default_value = 1.0, 2
        t.links.new(v.outputs[0], grain.inputs["Vector"])
        r = N.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = .38, .6
        r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = .42, 0
        t.links.new(grain.outputs["Fac"], r.inputs["Value"])
        return grain, r

    def frame_skin(self):
        """What lies under: deeper muscle, a shade darker, with its own fibres; head, hands and feet, plain and light."""
        m, t, N, b, attr, mix = self._flesh_nodes("frame skin", .5, .08)
        _, r = self._fibres(t, N, attr)
        c = mix(r.outputs[0], "#81858d", "#606060", "MULTIPLY")
        t.links.new(mix(attr("plain"), c, "#a0a4ac"), b.inputs["Base Color"])
        return m

    def muscle_skin(self):
        """Neutral grey bellies with fibres running along them and pale tendon at the ends; the worked ones in their colours."""
        m, t, N, b, attr, mix = self._flesh_nodes("muscle", .42, .18)
        grain, r = self._fibres(t, N, attr)
        c = mix(attr("secondary"), "#979ba3", "#a08a4c")
        c = mix(attr("primary"), c, "#c69612")
        c = mix(r.outputs[0], c, "#707070", "MULTIPLY")
        c = mix(attr("pale"), c, "#c9ccd2")
        t.links.new(c, b.inputs["Base Color"])
        bump = N.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = .35, .002
        t.links.new(grain.outputs["Fac"], bump.inputs["Height"])
        t.links.new(bump.outputs[0], b.inputs["Normal"])
        return m

    def floor(self, centre, radius):
        """A pool of light under the subject that fades to exactly the page's colour before the frame's edge."""
        bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
        o = bpy.context.object
        m = bpy.data.materials.new("floor")
        m.use_nodes = True
        t, N = m.node_tree, m.node_tree.nodes
        b, out = N["Principled BSDF"], N["Material Output"]
        b.inputs["Base Color"].default_value = (*linear("#30343b"), 1)
        b.inputs["Roughness"].default_value = .8
        b.inputs["Specular IOR Level"].default_value = .2
        geo = N.new("ShaderNodeNewGeometry")
        d = N.new("ShaderNodeVectorMath")
        d.operation = "DISTANCE"
        d.inputs[1].default_value = (centre[0], centre[1], 0)
        r = N.new("ShaderNodeMapRange")
        r.interpolation_type = "SMOOTHERSTEP"
        for k, v in (("From Min", radius * .25), ("From Max", radius), ("To Min", .85), ("To Max", 0)):
            r.inputs[k].default_value = v
        clear, mix = N.new("ShaderNodeBsdfTransparent"), N.new("ShaderNodeMixShader")
        t.links.new(geo.outputs["Position"], d.inputs[0])
        t.links.new(d.outputs["Value"], r.inputs["Value"])
        t.links.new(r.outputs["Result"], mix.inputs[0])
        t.links.new(clear.outputs[0], mix.inputs[1])
        t.links.new(b.outputs[0], mix.inputs[2])
        t.links.new(mix.outputs[0], out.inputs["Surface"])
        o.data.materials.append(m)

    # ---- objects ----
    def mesh(self, name, verts, faces, mat, smooth=True, bevel=0, subdiv=0):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(dict.fromkeys(map(int, f))) for f in faces])
        me.materials.append(mat if isinstance(mat, bpy.types.Material) else self.material(mat))
        if smooth:
            me.shade_smooth()
        o = bpy.data.objects.new(name, me)
        self.scene.collection.objects.link(o)
        if bevel:
            b = o.modifiers.new("b", "BEVEL")
            b.width, b.segments, b.limit_method = bevel, 3, "ANGLE"
            b.harden_normals = False
        if subdiv:
            s = o.modifiers.new("s", "SUBSURF")
            s.levels = s.render_levels = subdiv
        return o

    def _fine(self, name, verts, faces, mat, looks):
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(verts))
        me.vertices.foreach_set("co", np.asarray(verts, "f4").ravel())
        me.loops.add(faces.size)
        me.loops.foreach_set("vertex_index", faces.astype("i4").ravel())
        me.polygons.add(len(faces))
        me.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, "i4"))
        me.update(calc_edges=True)
        me.shade_smooth()
        me.materials.append(mat)
        for k, f in looks.items():
            me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", np.asarray(f, "f4"))
        o = bpy.data.objects.new(name, me)
        self.scene.collection.objects.link(o)
        return o

    def person(self, body, anatomy, primary, secondary, sides="LR"):
        core, bellies, lines = anatomy
        self.core = self._fine("core", core, body.fine, self.frame_skin(), {"plain": body.plain, "across": body.grain[0], "along": body.grain[1]})
        self.bellies = self._fine("muscles", bellies, body.belly_faces, self.muscle_skin(), body.looks(primary, secondary, sides))
        cu = bpy.data.curves.new("bones", "CURVE")
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = "3D", 1, 4, True
        m = bpy.data.materials.new("bone")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (*linear("#c4c7cc"), 1), .5
        cu.materials.append(m)
        for pts, r in lines:
            sp = cu.splines.new("POLY")
            sp.points.add(len(pts) - 1)
            sp.use_smooth = True
            sp.points.foreach_set("radius", r * np.clip(np.minimum(np.arange(len(pts)), np.arange(len(pts))[::-1]) / 3 + .5, 0, 1))
        self.bones = bpy.data.objects.new("bones", cu)
        self.scene.collection.objects.link(self.bones)
        self.pose(anatomy)

    def pose(self, anatomy):
        core, bellies, lines = anatomy
        for o, v in ((self.core, core), (self.bellies, bellies)):
            o.data.vertices.foreach_set("co", np.asarray(v, "f4").ravel())
            o.data.update()
        for sp, (pts, _) in zip(self.bones.data.splines, lines):
            sp.points.foreach_set("co", np.hstack([pts, np.ones((len(pts), 1))]).astype("f4").ravel())
        self.bones.data.update_tag()

    # ---- camera and lights ----
    def aim(self, view, target, per_metre):
        """Looks at target; per_metre is how many of the 640 pixels one metre covers there."""
        az, el = (math.radians(a) for a in CAMERAS[view]) if isinstance(view, str) else (math.radians(a) for a in view)
        dist = LENS / 36 * W / per_metre
        d = Vector((-math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
        self.cam.matrix_world = Matrix.LocRotScale(Vector(target) + d * dist, (-d).to_track_quat("-Z", "Y"), None)
        self.per_metre = per_metre
        for o in [o for o in self.scene.collection.objects if o.type == "LIGHT"]:
            bpy.data.objects.remove(o)
        # placed about the camera, not the room, so every figure is lit alike whichever way it faces
        for a, e, dist, size, power, colour in ((-50, 38, 4, 1.7, 155, (1, .97, .92)), (55, 18, 4.5, 3, 34, (.85, .92, 1)),
                                                (160, 22, 4, 1.4, 105, (.9, .95, 1)), (-135, 20, 4, 1.2, 70, (1, .97, .93))):
            l = bpy.data.lights.new("l", "AREA")
            l.size, l.energy, l.color = size, power, colour
            ob = bpy.data.objects.new("l", l)
            self.scene.collection.objects.link(ob)
            A, E = az + math.radians(a) * -1, math.radians(e)
            p = Vector((-math.sin(A) * math.cos(E), -math.cos(A) * math.cos(E), math.sin(E)))
            ob.matrix_world = Matrix.LocRotScale(Vector(target) + p * dist, (-p).to_track_quat("-Z", "Y"), None)

    def project(self, pts):
        """World points to pixels of the 640x480 frame."""
        p = np.asarray(pts, float).reshape(-1, 3)
        M = np.array(self.cam.matrix_world.inverted())
        c = p @ M[:3, :3].T + M[:3, 3]
        f = LENS / 36 * W
        return np.stack([W / 2 + f * c[:, 0] / -c[:, 2], H / 2 - f * c[:, 1] / -c[:, 2]], 1)

    def shoot(self):
        path = self.tmp / "f.png"
        self.scene.render.filepath = str(path)
        with quiet():
            bpy.ops.render.render(write_still=True)
        im = Image.open(path).convert("RGBA")
        out = Image.new("RGBA", im.size, (*BG, 255))
        out.alpha_composite(im)
        # whatever nears the edge melts into the page, so no frame is ever cut by a line
        w, h = im.size
        x, y = np.arange(w) + .5, np.arange(h) + .5
        near = np.minimum(np.minimum(x, w - x)[None] / (w * .05), np.minimum(y, h - y)[:, None] / (h * .035))
        k = np.clip(near, 0, 1)
        k = (k * k * (3 - 2 * k))[..., None]
        a = np.asarray(out.convert("RGB"), float)
        return Image.fromarray(np.round(a * k + np.array(BG) * (1 - k)).astype("u1"))
