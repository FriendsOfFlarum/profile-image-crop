import Modal, { IInternalModalAttrs } from 'flarum/common/components/Modal';
import Cropper from 'cropperjs';
import type Mithril from 'mithril';
interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}
export interface IProfileImageCropModalAttrs extends IInternalModalAttrs {
    file: File;
    flattensAnimation: boolean;
    upload: (file: File, modalIsOpen: () => boolean) => Promise<void>;
}
export default class ProfileImageCropModal extends Modal<IProfileImageCropModalAttrs> {
    static isDismissibleViaCloseButton: boolean;
    static isDismissibleViaEscKey: boolean;
    static isDismissibleViaBackdropClick: boolean;
    image: string | null;
    ready: boolean;
    failed: boolean;
    cropper: Cropper | null;
    tooSmall: boolean;
    naturalWidth: number;
    naturalHeight: number;
    /**
     * Whether the selection and image are kept inside each other. Off while we
     * lay them out ourselves, since they briefly disagree mid-layout.
     */
    protected constrained: boolean;
    /**
     * Whether the last layout was measured while the modal was still scaled by
     * its opening animation, which throws the cropper's measurements off.
     */
    protected laidOutMidAnimation: boolean;
    protected removed: boolean;
    protected closing: boolean;
    /**
     * The cropper handle being dragged, e.g. `se-resize` or `move`.
     */
    protected action: string | null;
    className(): string;
    title(): string | any[];
    oninit(vnode: Mithril.Vnode<IProfileImageCropModalAttrs, this>): void;
    onready(): void;
    hide(): void;
    onremove(vnode: Mithril.VnodeDOM<IProfileImageCropModalAttrs, this>): void;
    content(): JSX.Element;
    loadPicker(evt: Event): void;
    loadFailed(): void;
    protected layout(): void;
    /**
     * The image's rectangle in canvas coordinates. The transform's origin is the
     * image's centre.
     */
    protected imageBounds([a, , , d, e, f]: number[]): Rect;
    /**
     * Keep the selection inside the image, so the crop doesn't include the
     * transparent space around it.
     */
    protected constrainSelection(event: CustomEvent<Rect>): void;
    protected constrainImage(event: CustomEvent<{
        matrix: number[];
    }>): void;
    protected refreshSize(): void;
    /**
     * The current crop size in source-image pixels (shorter edge), or null if
     * it can't be determined.
     *
     * The selection is measured in the canvas' coordinate space. The horizontal
     * scale of the image's transform is how many canvas pixels one source pixel
     * occupies — `$toCanvas()` uses the same matrix to render the crop — so
     * dividing by it converts a selection size back to source pixels.
     */
    cropSize(): number | null;
    /**
     * Whether the current crop is too small to generate all of core's avatar
     * variants. Only enforced when the source image is large enough that a
     * better crop is actually possible.
     */
    cropTooSmall(): boolean;
    canUploadOriginal(): boolean;
    disableCrop(): void;
    protected destroyCropper(): void;
    upload(): Promise<void>;
    /**
     * Encode a canvas to WebP, matching the format core stores avatars in.
     */
    canvasToFile(canvas: HTMLCanvasElement, type?: string): Promise<File>;
    submitFile(file: File): Promise<void>;
    protected showError(error: unknown): void;
}
export {};
