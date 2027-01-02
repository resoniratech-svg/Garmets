import { Module } from '@nestjs/common';
import { ProductConfigController, SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  controllers: [SettingsController, ProductConfigController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
