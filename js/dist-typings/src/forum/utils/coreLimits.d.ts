/**
 * What core's `AbstractImageValidator` accepts as an avatar upload, on 2.0 and
 * 2.1 alike. A file outside these limits only uploads once the cropper has
 * re-encoded it.
 */
export declare const MAX_UPLOAD_BYTES: number;
export declare const MAX_PIXELS = 24000000;
export declare function coreAccepts(file: File, width: number, height: number): boolean;
