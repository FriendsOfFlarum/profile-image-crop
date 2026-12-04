/**
 * Whether a file is a GIF, which is uploaded as-is rather than cropped:
 * drawing it onto a canvas would flatten an animation to a single frame,
 * whereas core keeps it by encoding to GIF on both image drivers.
 */
export function isGif(file: File): boolean {
  return file.type === 'image/gif';
}

/**
 * Whether a file is an animated WebP: one with an extended (VP8X) header
 * whose animation flag is set. This matches core's own check.
 *
 * @see https://developers.google.com/speed/webp/docs/riff_container#extended_file_format
 */
export async function isAnimatedWebp(file: File): Promise<boolean> {
  if (file.type !== 'image/webp') return false;

  const header = new Uint8Array(await file.slice(0, 21).arrayBuffer());
  const text = (start: number, end: number) => String.fromCharCode(...header.subarray(start, end));

  return header.length === 21 && text(0, 4) === 'RIFF' && text(8, 16) === 'WEBPVP8X' && (header[20] & 0x02) !== 0;
}
