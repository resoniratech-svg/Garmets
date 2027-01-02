import { Module } from '@nestjs/common';
import { ColourImagesController } from './colour-images.controller';
import { ColourImagesService } from './colour-images.service';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import {
  LocalDiskStorageProvider,
  MEDIA_STORAGE_PROVIDER,
} from './storage/media-storage.provider';

@Module({
  controllers: [MediaController, ColourImagesController],
  providers: [
    MediaService,
    ColourImagesService,
    {
      provide: MEDIA_STORAGE_PROVIDER,
      useClass: LocalDiskStorageProvider,
    },
  ],
  exports: [MediaService, ColourImagesService],
})
export class MediaModule {}
