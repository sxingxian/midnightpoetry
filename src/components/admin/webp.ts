/**
 * Re-encode an image to WebP in the browser before upload. Drawing it to a canvas
 * drops EXIF and location data, and keeps files small. SVG never gets this far.
 */
async function encode(canvas: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/webp", 0.88));
  return new File([blob], name, { type: "image/webp" });
}

/** Centre-cropped square, at most `max` pixels a side (logos). */
export async function toWebpSquare(file: File, max = 512): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(max, side);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  return encode(canvas, "logo.webp");
}

/** Keeps the shape, at most `maxWidth` wide (demo screens). */
export async function toWebpFit(file: File, maxWidth = 1600): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return encode(canvas, "screen.webp");
}
