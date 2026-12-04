/**
 * What core's `AbstractImageValidator` accepts as an avatar upload, on 2.0 and
 * 2.1 alike. A file outside these limits only uploads once the cropper has
 * re-encoded it.
 */
export const MAX_UPLOAD_BYTES = 2048 * 1024;
export const MAX_PIXELS = 24_000_000;

/**
 * Core checks the first extension Symfony maps the client's MIME type to, so
 * these include the aliases that map to an accepted extension.
 */
const ACCEPTED_TYPES = ['image/jpeg', 'image/pjpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/x-bmp', 'image/x-ms-bmp'];

export function coreAccepts(file: File, width: number, height: number): boolean {
  return ACCEPTED_TYPES.includes(file.type) && file.size <= MAX_UPLOAD_BYTES && width * height <= MAX_PIXELS;
}
