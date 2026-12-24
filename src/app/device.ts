/* What the phone does for the app, for a UI to use: the camera and its barcodes, photos, product lookups, and the
   version that's running. */
export { barcodeLatch, barcodeReader } from "../services/barcode";
export { hasNativeCam, openNativeCam } from "../services/nativeCam";
export { createPhotoUrl } from "../services/photos";
export { lookupProduct } from "../services/products";
export { setLabelsOn } from "../services/labelScans";
export { canSaveFiles, saveFile } from "../services/saveFile";
export { BUNDLE } from "../services/updates";
export { canUpdateApp } from "../services/apkUpdates";
export type { Backup } from "../services/backups";
export { dismissUpdate, updateNotice, type UpdateNotice } from "../services/updateNotice";
