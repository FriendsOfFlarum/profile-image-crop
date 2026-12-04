/**
 * GIFs are uploaded as-is: a canvas would flatten an animation to one frame,
 * whereas core keeps it on both image drivers.
 */
export function isGif(file: File): boolean {
  return file.type === 'image/gif';
}

/**
 * The canvas size of an animated WebP, or null if the file isn't one. The
 * animation check must agree with core's `AbstractImageValidator::isAnimatedWebp()`.
 *
 * @see https://developers.google.com/speed/webp/docs/riff_container#extended_file_format
 */
export async function animatedWebpSize(file: File): Promise<{ width: number; height: number } | null> {
  if (file.type !== 'image/webp') return null;

  const header = new Uint8Array(await file.slice(0, 30).arrayBuffer());
  const text = (start: number, end: number) => String.fromCharCode(...header.subarray(start, end));
  const uint24 = (at: number) => header[at] | (header[at + 1] << 8) | (header[at + 2] << 16);

  if (header.length < 30 || text(0, 4) !== 'RIFF' || text(8, 16) !== 'WEBPVP8X' || (header[20] & 0x02) === 0) return null;

  return { width: uint24(24) + 1, height: uint24(27) + 1 };
}
