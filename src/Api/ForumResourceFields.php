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
use Intervention\Image\Drivers\Gd\Driver as GdDriver;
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
            // Core rejects animated WebP on GD, so the crop modal flattens it to
            // a still image there instead of uploading it untouched.
            Schema\Boolean::make('fofProfileImageCropKeepsAnimatedWebp')
                ->visible(fn (object $model, Context $context) => ! $context->getActor()->isGuest())
                ->get(fn () => ! $this->imageManager->driver() instanceof GdDriver),
        ];
    }
}
