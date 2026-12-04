import app from 'flarum/forum/app';

import AvatarEditor from 'flarum/forum/components/AvatarEditor';

import { animatedWebpSize, isGif } from '../utils/animation';
import { coreAccepts } from '../utils/coreLimits';

import type User from 'flarum/common/models/User';

/**
 * An `AvatarEditor` that shows a crop modal before handing the resulting file
 * back to core's upload flow.
 */
export default class ProfileImageCropAvatarEditor extends AvatarEditor {
  async upload(file: File): Promise<void> {
    // Core rejects non-images with its usual validation message. A file with
    // no type may still be an image the browser can decode, so it is cropped.
    const notImage = !!file?.type && !file.type.startsWith('image/');

    if (!(file instanceof Blob) || notImage || isGif(file)) return super.upload(file);
    if (this.loading) return;

    let flattensAnimation = false;
    const animation = await animatedWebpSize(file).catch(() => null);

    if (animation) {
      // Uploaded untouched only where core keeps the animation and accepts the
      // file; otherwise cropping it to a still image is the only way it uploads.
      const keepsAnimation = app.forum.attribute<boolean>('fofProfileImageCropKeepsAnimatedWebp');

      if (keepsAnimation && coreAccepts(file, animation.width, animation.height)) return super.upload(file);

      flattensAnimation = true;
    }

    app.modal.show(() => import('./ProfileImageCropModal'), {
      file,
      flattensAnimation,
      upload: (croppedFile: File, modalIsOpen: () => boolean) => {
        // Core's `upload()` fires the request but doesn't hand back a promise,
        // so we mirror its request here to know when the upload settles —
        // reusing its `success`/`failure` handlers to keep the store in sync.
        const user = (this.attrs as { user: User }).user;
        const data = new FormData();
        data.append('avatar', croppedFile);

        this.loading = true;
        m.redraw();

        return app
          .request({
            method: 'POST',
            url: `${app.forum.attribute('apiUrl')}/users/${user.id()}/avatar`,
            serialize: (raw: unknown) => raw,
            body: data,
            // The modal shows the error itself; once it's closed, core's alert does.
            errorHandler: () => (modalIsOpen() ? undefined : false),
          })
          .then((response) => {
            this.success(response as object);

            if (modalIsOpen()) app.modal.close();
          })
          .catch((error) => {
            this.failure(error);

            // Rethrow so the modal surfaces the error and stays open.
            throw error;
          });
      },
    });
  }
}
