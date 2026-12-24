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
CAMERAS = {"side": (90, 7), "front": (0, 8), "front34": (42, 24), "rear34": (142, 20)}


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


class Stage:
    def __init__(self, samples=40, scale=1.0, threads=0):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        addon_utils.enable("cycles")
        sc = self.scene = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.device = "CPU"
        sc.cycles.samples = samples
        sc.cycles.use_adaptive_sampling = False
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
        sc.cycles.seed = 1                       # the same grain every frame, so nothing shimmers
        sc.cycles.max_bounces = 4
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

    def skin(self):
        """Neutral grey flesh: grooves darker, fibres faint, tendons pale, and the worked muscles in their colours."""
        m = bpy.data.materials.new("skin")
        m.use_nodes = True
        t, N = m.node_tree, m.node_tree.nodes
        b = N["Principled BSDF"]

        def attr(name):
            a = N.new("ShaderNodeAttribute")
            a.attribute_name = name
            return a.outputs["Fac"]

        def mix(fac, under, over, amount=1.0, mode="MIX"):
            x = N.new("ShaderNodeMix")
            x.data_type, x.blend_type = "RGBA", mode
            if amount != 1:
                k = N.new("ShaderNodeMath")
                k.operation = "MULTIPLY"
                k.inputs[1].default_value = amount
                t.links.new(fac, k.inputs[0])
                fac = k.outputs[0]
            t.links.new(fac, x.inputs["Factor"])
            if isinstance(under, str):
                x.inputs[6].default_value = (*linear(under), 1)
            else:
                t.links.new(under, x.inputs[6])
            x.inputs[7].default_value = (*linear(over), 1)
            return x.outputs[2]

        c = mix(attr("tendon"), "#a0a4ac", "#cfd2d8", .8)
        c = mix(attr("secondary"), c, "#a08a4c")
        c = mix(attr("primary"), c, "#c69612")
        c = mix(attr("fibre"), c, "#7c7c7c", .42, "MULTIPLY")
        c = mix(attr("groove"), c, "#4c4c50", .85, "MULTIPLY")
        t.links.new(c, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = .46
        b.inputs["Specular IOR Level"].default_value = .45
        b.inputs["Coat Weight"].default_value = .12
        b.inputs["Coat Roughness"].default_value = .35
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

    def person(self, verts, faces, looks):
        """The body as a fine quad mesh; looks are the per-vertex fields the skin reads."""
        me = bpy.data.meshes.new("body")
        me.vertices.add(len(verts))
        me.vertices.foreach_set("co", np.asarray(verts, "f4").ravel())
        me.loops.add(faces.size)
        me.loops.foreach_set("vertex_index", faces.astype("i4").ravel())
        me.polygons.add(len(faces))
        me.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, "i4"))
        me.update(calc_edges=True)
        me.shade_smooth()
        me.materials.append(self.skin())
        for name, f in looks.items():
            me.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", np.asarray(f, "f4"))
        self.body = bpy.data.objects.new("body", me)
        self.scene.collection.objects.link(self.body)
        return self.body

    def pose(self, verts):
        self.body.data.vertices.foreach_set("co", np.asarray(verts, "f4").ravel())
        self.body.data.update()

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
