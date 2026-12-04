<?php

/*
 * This file is part of fof/profile-image-crop.
 *
 * Copyright (c) FriendsOfFlarum.
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace FoF\ProfileImageCrop\Api;

use Flarum\Api\Context;
use Flarum\Api\Schema;
use Intervention\Image\Drivers\Imagick\Driver as ImagickDriver;
use Intervention\Image\ImageManager;

class ForumResourceFields
{
    public function __construct(
        protected ImageManager $imageManager
    ) {
    }

    public function __invoke(): array
    {
        return [
            // Only Imagick can decode animated WebP; GD rejects it, so the
            // crop modal flattens it to a still image instead.
            Schema\Boolean::make('fofProfileImageCropKeepsAnimatedWebp')
                ->visible(fn (object $model, Context $context) => ! $context->getActor()->isGuest())
                ->get(fn () => $this->imageManager->driver() instanceof ImagickDriver),
        ];
    }
}
