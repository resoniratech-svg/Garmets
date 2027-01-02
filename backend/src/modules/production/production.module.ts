import { Module } from '@nestjs/common';
import { CuttingsController } from './cuttings.controller';
import { CuttingsService } from './cuttings.service';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';

@Module({
  controllers: [ProductionController, CuttingsController],
  providers: [ProductionService, CuttingsService],
  exports: [ProductionService, CuttingsService],
})
export class ProductionModule {}
