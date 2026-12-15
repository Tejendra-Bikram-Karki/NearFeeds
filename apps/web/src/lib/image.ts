/**
 * Shrinks a picture in the browser before upload, so it stays small on mobile
 * data. `crop` cuts it to exactly w×h from the centre; `fit` keeps the whole
 * picture within w×h. Returns the original file if the browser can't read it.
 */
export async function shrinkImage(
  file: File,
  { w, h, mode }: { w: number; h: number; mode: 'crop' | 'fit' },
  name = 'photo',
): Promise<File> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  let sx = 0;
  let sy = 0;
  let sw = bitmap.width;
  let sh = bitmap.height;
  let dw: number;
  let dh: number;
  if (mode === 'crop') {
    const scale = Math.max(w / bitmap.width, h / bitmap.height);
    sw = w / scale;
    sh = h / scale;
    sx = (bitmap.width - sw) / 2;
    sy = (bitmap.height - sh) / 2;
    dw = Math.min(w, Math.round(bitmap.width * scale));
    dh = Math.round(dw * (h / w));
  } else {
    const scale = Math.min(1, w / bitmap.width, h / bitmap.height);
    dw = Math.max(1, Math.round(bitmap.width * scale));
    dh = Math.max(1, Math.round(bitmap.height * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  canvas.getContext('2d')?.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.86),
  );
  if (!blob) return file;
  return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
}
