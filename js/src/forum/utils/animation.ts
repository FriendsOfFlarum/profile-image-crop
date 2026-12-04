/**
 * GIFs are uploaded as-is: a canvas would flatten an animation to one frame,
 * whereas core keeps it on both image drivers.
 */
export function isGif(file: File): boolean {
  return file.type === 'image/gif';
}

/**
 * Must agree with core's `AbstractImageValidator::isAnimatedWebp()`.
 *
 * @see https://developers.google.com/speed/webp/docs/riff_container#extended_file_format
 */
export async function isAnimatedWebp(file: File): Promise<boolean> {
  if (file.type !== 'image/webp') return false;

  const header = new Uint8Array(await file.slice(0, 21).arrayBuffer());
  const text = (start: number, end: number) => String.fromCharCode(...header.subarray(start, end));

  return header.length === 21 && text(0, 4) === 'RIFF' && text(8, 16) === 'WEBPVP8X' && (header[20] & 0x02) !== 0;
}
