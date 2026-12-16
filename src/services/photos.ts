// Progress photos: artifact `assets` capability; falls back to in-memory object URLs (not kept) where absent.
let assetsP: Promise<any> | undefined;
const assets = () => (assetsP ??= window.claude?.use ? window.claude.use("assets") : Promise.resolve(null));
export async function savePhoto(b: Blob): Promise<string> {
  const a = await assets();
  if (!a) return URL.createObjectURL(b);
  const r = await a.upload(b); return r.id as string;
}
export const photoUrl = (id: string) => id.startsWith("blob:") ? id : `/_blob/${id}`;
export const photosAvailable = async () => !!(await assets());
