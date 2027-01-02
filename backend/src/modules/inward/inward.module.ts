import { Module } from '@nestjs/common';
import { InwardController } from './inward.controller';
import { InwardService } from './inward.service';
import { StockController } from './stock.controller';
import { StockService } from './stock.service';

@Module({
  controllers: [InwardController, StockController],
  providers: [InwardService, StockService],
  exports: [InwardService, StockService],
})
export class InwardModule {}
