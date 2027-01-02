import { Module } from '@nestjs/common';
import { BomStylesController } from './bom-styles.controller';
import { BomStylesService } from './bom-styles.service';
import { CoreMastersController } from './core-masters.controller';
import { CoreMastersService } from './core-masters.service';
import { FabricMaterialMastersController } from './fabric-material-masters.controller';
import { FabricMaterialMastersService } from './fabric-material-masters.service';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';

@Module({
  controllers: [
    CoreMastersController,
    FabricMaterialMastersController,
    BomStylesController,
    PurchaseOrdersController,
  ],
  providers: [
    CoreMastersService,
    FabricMaterialMastersService,
    BomStylesService,
    PurchaseOrdersService,
  ],
  exports: [
    CoreMastersService,
    FabricMaterialMastersService,
    BomStylesService,
    PurchaseOrdersService,
  ],
})
export class MastersModule {}
