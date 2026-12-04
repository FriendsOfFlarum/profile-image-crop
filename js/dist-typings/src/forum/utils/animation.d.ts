/**
 * GIFs are uploaded as-is: a canvas would flatten an animation to one frame,
 * whereas core keeps it on both image drivers.
 */
export declare function isGif(file: File): boolean;
/**
 * The canvas size of an animated WebP, or null if the file isn't one. The
 * animation check must agree with core's `AbstractImageValidator::isAnimatedWebp()`.
 *
 * @see https://developers.google.com/speed/webp/docs/riff_container#extended_file_format
 */
export declare function animatedWebpSize(file: File): Promise<{
    width: number;
    height: number;
} | null>;
