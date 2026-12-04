import app from 'flarum/forum/app';

import Modal, { IInternalModalAttrs } from 'flarum/common/components/Modal';
import Button from 'flarum/common/components/Button';
import LoadingIndicator from 'flarum/common/components/LoadingIndicator';
import RequestError from 'flarum/common/utils/RequestError';
import extractText from 'flarum/common/utils/extractText';

import Cropper from 'cropperjs';

import { coreAccepts } from '../utils/coreLimits';

import type Mithril from 'mithril';

/**
 * The longest edge, in pixels, of the cropped image we upload.
 *
 * Core generates avatar variants at 100px (1x), 200px (@2x) and 300px (@3x),
 * and never upscales — a variant is skipped entirely when the source is
 * smaller than the target. Uploading at least 300px therefore ensures all
 * three variants are generated and `avatarSrcset` is populated.
 *
 * We cap rather than upload the crop at its natural resolution so that large
 * source images (e.g. a 6000x4000 photo) don't exceed core's 2MB upload limit.
 *
 * @see https://github.com/flarum/framework/blob/2.x/framework/core/src/User/AvatarUploader.php
 */
const MAX_SIZE = 512;

/**
 * The smallest crop, in source-image pixels, that can be submitted from a
 * source big enough to allow it: core's largest avatar variant (@3x), so the
 * crop yields a full `avatarSrcset`.
 */
const MIN_SIZE = 300;

/**
 * Floating-point slack, in canvas pixels, when checking the selection is
 * inside the image. Far below one source pixel even for large photos.
 */
const EPSILON = 0.01;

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
  static isDismissibleViaCloseButton = true;
  static isDismissibleViaEscKey = false;
  static isDismissibleViaBackdropClick = false;

  image: string | null = null;
  ready = false;
  failed = false;
  cropper: Cropper | null = null;
  tooSmall = false;

  naturalWidth = 0;
  naturalHeight = 0;

  /**
   * Whether the selection and image are kept inside each other. Off while we
   * lay them out ourselves, since they briefly disagree mid-layout.
   */
  protected constrained = false;

  /**
   * Whether the last layout was measured while the modal was still scaled by
   * its opening animation, which throws the cropper's measurements off.
   */
  protected laidOutMidAnimation = false;

  protected removed = false;
  protected closing = false;

  /**
   * The cropper handle being dragged, e.g. `se-resize` or `move`.
   */
  protected action: string | null = null;

  className() {
    return 'FofProfileImageCropModal Modal--small';
  }

  title() {
    return app.translator.trans('core.forum.user.avatar_upload_button');
  }

  oninit(vnode: Mithril.Vnode<IProfileImageCropModalAttrs, this>) {
    super.oninit(vnode);

    this.image = URL.createObjectURL(this.attrs.file);
  }

  onready() {
    if (this.laidOutMidAnimation) this.layout();
  }

  hide() {
    this.closing = true;

    super.hide();
  }

  onremove(vnode: Mithril.VnodeDOM<IProfileImageCropModalAttrs, this>) {
    super.onremove(vnode);

    this.removed = true;
    this.destroyCropper();

    if (this.image) URL.revokeObjectURL(this.image);
  }

  content() {
    return (
      <div className="Modal-body">
        <div className="Image-container">
          {!this.ready && !this.failed && <LoadingIndicator size="tiny" />}
          {this.image && !this.failed && (
            <img src={this.image} data-ready={!!this.ready} onload={this.loadPicker.bind(this)} onerror={this.loadFailed.bind(this)} />
          )}
        </div>

        <br />

        {this.attrs.flattensAnimation && <p className="helpText">{app.translator.trans('fof-profile-image-crop.forum.modal.animation_flattened')}</p>}

        {this.tooSmall && (
          <p className="helpText FofProfileImageCropModal-sizeWarning">
            {app.translator.trans('fof-profile-image-crop.forum.modal.crop_too_small', { size: MIN_SIZE })}
          </p>
        )}

        {this.ready && this.cropper && this.canUploadOriginal() && (
          <p className="helpText">
            {app.translator.trans('fof-profile-image-crop.forum.modal.help_text', {
              disableCrop: <a onclick={this.disableCrop.bind(this)} />,
            })}
          </p>
        )}

        <div className="Modal-buttons">
          <Button
            type="button"
            className="Button Button--primary"
            loading={this.loading}
            onclick={(e: Event) => {
              e.preventDefault();
              e.stopPropagation();
              this.upload();
            }}
            disabled={!this.ready || this.tooSmall}
          >
            {app.translator.trans(`fof-profile-image-crop.forum.modal.${this.cropper ? 'submit_crop' : 'submit'}_button`)}
          </Button>

          <Button
            className="Button Button--icon Button--danger"
            icon="fas fa-times"
            aria-label={app.translator.trans('core.lib.modal.close')}
            onclick={this.hide.bind(this)}
          />
        </div>
      </div>
    );
  }

  loadPicker(evt: Event) {
    const target = evt.target as HTMLImageElement;

    this.ready = true;

    // Read the source dimensions from the original <img>, which cropper hides
    // behind its own element on initialisation.
    this.naturalWidth = target.naturalWidth;
    this.naturalHeight = target.naturalHeight;

    // An image with no intrinsic size (e.g. an SVG without one) can't be cropped.
    if (!this.naturalWidth || !this.naturalHeight) return this.loadFailed();

    this.cropper = new Cropper(target, {
      container: target.parentElement!,
    });

    const canvas = this.cropper.getCropperCanvas();
    const image = this.cropper.getCropperImage();
    const selection = this.cropper.getCropperSelection();

    canvas?.addEventListener('actionstart', (event) => (this.action = (event as CustomEvent<{ action: string }>).detail.action));
    canvas?.addEventListener('actionend', () => (this.action = null));

    if (selection) {
      selection.aspectRatio = 1;
      // Whole-pixel rounding can shave a thin image's only possible square
      // below the minimum size.
      selection.precise = true;
      selection.movable = true;
      selection.resizable = true;

      selection.addEventListener('change', (event) => this.constrainSelection(event as CustomEvent<Rect>));
    }

    if (image) {
      // Keeping the selection inside the image relies on the image staying an
      // upright rectangle.
      image.rotatable = false;
      image.skewable = false;

      image.addEventListener('transform', (event) => this.constrainImage(event as CustomEvent<{ matrix: number[] }>));
      // `$ready()` can settle before the image's own load handler centres it,
      // which would then override (or be blocked by) our layout.
      image.$ready().then(
        () => requestAnimationFrame(() => this.layout()),
        () => this.loadFailed()
      );
    }

    m.redraw();
  }

  loadFailed() {
    this.destroyCropper();
    this.ready = false;
    this.failed = true;
    this.alertAttrs = {
      type: 'error',
      content: app.translator.trans('fof-profile-image-crop.forum.modal.error.unreadable_image'),
    };

    m.redraw();
  }

  protected layout() {
    const canvas = this.cropper?.getCropperCanvas();
    const image = this.cropper?.getCropperImage();
    const selection = this.cropper?.getCropperSelection();

    if (!canvas || !image || !selection || !this.naturalWidth) return;

    this.laidOutMidAnimation = Math.abs(canvas.getBoundingClientRect().width - canvas.offsetWidth) > 1;
    this.constrained = false;

    image.$center('contain');

    const bounds = this.imageBounds(image.$getTransform());
    const side = Math.min(bounds.width, bounds.height);

    selection.$change(bounds.x + (bounds.width - side) / 2, bounds.y + (bounds.height - side) / 2, side, side);

    this.constrained = true;
    this.refreshSize();
  }

  /**
   * The image's rectangle in canvas coordinates. The transform's origin is the
   * image's centre.
   */
  protected imageBounds([a, , , d, e, f]: number[]): Rect {
    const { naturalWidth: width, naturalHeight: height } = this;

    return {
      x: e + (width - a * width) / 2,
      y: f + (height - d * height) / 2,
      width: a * width,
      height: d * height,
    };
  }

  /**
   * Keep the selection inside the image, so the crop doesn't include the
   * transparent space around it.
   */
  protected constrainSelection(event: CustomEvent<Rect>) {
    const image = this.cropper?.getCropperImage();
    const selection = this.cropper?.getCropperSelection();

    if (this.constrained && image && selection) {
      const bounds = this.imageBounds(image.$getTransform());
      const next = event.detail;

      if (!contains(bounds, next)) {
        event.preventDefault();

        const fitted = fitSquare(next, selection, bounds, this.action);

        selection.$change(fitted.x, fitted.y, fitted.width, fitted.height);

        return;
      }
    }

    this.refreshSize();
  }

  protected constrainImage(event: CustomEvent<{ matrix: number[] }>) {
    const image = this.cropper?.getCropperImage();
    const selection = this.cropper?.getCropperSelection();

    if (this.constrained && image && selection) {
      const [a, , , , e, f] = event.detail.matrix;
      const target = { x: selection.x, y: selection.y, width: selection.width, height: selection.height };

      if (!contains(this.imageBounds(event.detail.matrix), target)) {
        event.preventDefault();

        const { naturalWidth: width, naturalHeight: height } = this;
        const scale = Math.max(a, target.width / width, target.height / height);

        // The transform scales around the image's centre, which the proposed
        // matrix places at (e + width / 2, f + height / 2).
        const left = clamp(e + width / 2 - (scale * width) / 2, target.x + target.width - scale * width, target.x);
        const top = clamp(f + height / 2 - (scale * height) / 2, target.y + target.height - scale * height, target.y);

        image.$setTransform([scale, 0, 0, scale, left - (width - scale * width) / 2, top - (height - scale * height) / 2]);

        return;
      }
    }

    this.refreshSize();
  }

  protected refreshSize() {
    // Change and transform events fire before the cropper applies the new
    // values, so read them once it has.
    queueMicrotask(() => {
      const tooSmall = this.cropTooSmall();

      if (tooSmall !== this.tooSmall) {
        this.tooSmall = tooSmall;
        m.redraw();
      }
    });
  }

  /**
   * The current crop size in source-image pixels (shorter edge), or null if
   * it can't be determined.
   *
   * The selection is measured in the canvas' coordinate space. The horizontal
   * scale of the image's transform is how many canvas pixels one source pixel
   * occupies — `$toCanvas()` uses the same matrix to render the crop — so
   * dividing by it converts a selection size back to source pixels.
   */
  cropSize(): number | null {
    const selection = this.cropper?.getCropperSelection();
    const image = this.cropper?.getCropperImage();

    if (!selection || !image || !selection.width || !selection.height || !this.naturalWidth) return null;

    const scale = image.$getTransform()[0];

    if (!scale || !isFinite(scale) || scale <= 0) return null;

    return Math.round(Math.min(selection.width, selection.height) / scale);
  }

  /**
   * Whether the current crop is too small to generate all of core's avatar
   * variants. Only enforced when the source image is large enough that a
   * better crop is actually possible.
   */
  cropTooSmall(): boolean {
    const selection = this.cropper?.getCropperSelection();

    if (!this.cropper) return false;

    // An empty selection can't be encoded, whatever the image's size.
    if (selection && (selection.width <= 0 || selection.height <= 0)) return true;

    if (Math.min(this.naturalWidth, this.naturalHeight) < MIN_SIZE) return false;

    const size = this.cropSize();

    return size !== null && size < MIN_SIZE;
  }

  canUploadOriginal(): boolean {
    return !this.attrs.flattensAnimation && coreAccepts(this.attrs.file, this.naturalWidth, this.naturalHeight);
  }

  disableCrop() {
    this.destroyCropper();
    this.tooSmall = false;

    m.redraw();
  }

  protected destroyCropper() {
    this.cropper?.destroy();
    this.cropper = null;
  }

  async upload(): Promise<void> {
    // The disabled button already prevents this; the extra check guards
    // against a stale render.
    if (this.loading || this.cropTooSmall()) return;

    this.loading = true;

    // Without a cropper the user disabled cropping, so the original file is
    // uploaded untouched, letting core resize and encode it.
    if (!this.cropper) {
      return this.submitFile(this.attrs.file);
    }

    try {
      const selection = this.cropper.getCropperSelection();

      if (!selection) {
        return this.submitFile(this.attrs.file);
      }

      // The selection is measured in canvas pixels; draw the crop at the
      // source's own resolution, capped at MAX_SIZE.
      const size = Math.max(1, Math.min(MAX_SIZE, this.cropSize() ?? MAX_SIZE));
      const canvas = await selection.$toCanvas({ width: size, height: size });

      return this.submitFile(await this.canvasToFile(canvas));
    } catch (e) {
      this.showError(e);
    }
  }

  /**
   * Encode a canvas to WebP, matching the format core stores avatars in.
   */
  async canvasToFile(canvas: HTMLCanvasElement, type = 'image/webp'): Promise<File> {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type));

    // Browsers that block canvas reads as fingerprinting hand back no blob.
    if (!blob) {
      throw new Error(extractText(app.translator.trans('fof-profile-image-crop.forum.modal.error.get_image_data')));
    }

    const extension = (blob.type || type).split('/')[1];
    const name = this.attrs.file.name.replace(/\.[^.]+$/, '') + '.' + extension;

    return new File([blob], name, { type: blob.type || type });
  }

  async submitFile(file: File) {
    try {
      await this.attrs.upload(file, () => !this.removed && !this.closing);
    } catch (e) {
      this.showError(e);
    }
  }

  protected showError(error: unknown) {
    this.loaded();

    if (error instanceof RequestError && error.alert) {
      this.alertAttrs = { ...error.alert };
    } else {
      this.alertAttrs = {
        type: 'error',
        content: (error instanceof Error && error.message) || app.translator.trans('fof-profile-image-crop.forum.modal.error.generic_resize'),
      };
    }

    m.redraw();
  }
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - EPSILON &&
    inner.y >= outer.y - EPSILON &&
    inner.x + inner.width <= outer.x + outer.width + EPSILON &&
    inner.y + inner.height <= outer.y + outer.height + EPSILON
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Which part of the current selection a change keeps in place along one axis:
 * its start edge, its end edge, or (for a side handle) its midpoint. Cropper
 * keeps the perpendicular midpoint fixed when a side handle resizes a square.
 */
type Anchor = 'start' | 'end' | 'middle';

/**
 * Fit a proposed square selection inside the image. A resize keeps whatever
 * the dragged handle anchors and stops growing at the image's edge; anything
 * else (a move or a new selection) is slid back inside.
 */
function fitSquare(next: Rect, current: Rect, bounds: Rect, action: string | null): Rect {
  const handle = action?.endsWith('-resize') ? action.slice(0, -'-resize'.length) : null;
  let side = Math.min(next.width, next.height, bounds.width, bounds.height);
  let x = next.x;
  let y = next.y;

  if (handle) {
    const horizontal: Anchor = handle.includes('e') ? 'start' : handle.includes('w') ? 'end' : 'middle';
    const vertical: Anchor = handle.includes('s') ? 'start' : handle.includes('n') ? 'end' : 'middle';
    const along = (anchor: Anchor, start: number, length: number, min: number, max: number) => {
      const middle = start + length / 2;

      return {
        room: anchor === 'start' ? max - start : anchor === 'end' ? start + length - min : 2 * Math.min(middle - min, max - middle),
        place: (size: number) => (anchor === 'start' ? start : anchor === 'end' ? start + length - size : middle - size / 2),
      };
    };
    const h = along(horizontal, current.x, current.width, bounds.x, bounds.x + bounds.width);
    const v = along(vertical, current.y, current.height, bounds.y, bounds.y + bounds.height);

    side = Math.min(side, h.room, v.room);
    x = h.place(side);
    y = v.place(side);
  }

  return {
    x: clamp(x, bounds.x, bounds.x + bounds.width - side),
    y: clamp(y, bounds.y, bounds.y + bounds.height - side),
    width: side,
    height: side,
  };
}
