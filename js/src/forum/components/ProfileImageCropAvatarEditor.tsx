import app from 'flarum/forum/app';

import AvatarEditor from 'flarum/forum/components/AvatarEditor';

import { isAnimatedWebp, isGif } from '../utils/animation';

import type User from 'flarum/common/models/User';

/**
 * An `AvatarEditor` that shows a crop modal before handing the resulting file
 * back to core's upload flow.
 */
export default class ProfileImageCropAvatarEditor extends AvatarEditor {
  async upload(file: File): Promise<void> {
    // Anything that isn't an image (e.g. a dropped PDF) goes straight to core,
    // which rejects it with its usual validation message.
    if (!(file instanceof Blob) || !file.type.startsWith('image/') || isGif(file)) return super.upload(file);
    if (this.loading) return;

    let flattensAnimation = false;

    if (await isAnimatedWebp(file)) {
      if (app.forum.attribute<boolean>('fofProfileImageCropKeepsAnimatedWebp')) return super.upload(file);

      flattensAnimation = true;
    }

    app.modal.show(() => import('./ProfileImageCropModal'), {
      file,
      flattensAnimation,
      upload: (croppedFile: File) => {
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
            // The modal shows the error itself, so skip core's global alert.
            errorHandler: () => {},
          })
          .then((response) => {
            this.success(response as object);
            app.modal.close();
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
