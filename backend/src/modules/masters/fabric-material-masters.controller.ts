import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequireAnyModule, Roles } from '../../auth/decorators/roles.decorator';
import { MasterListQueryDto } from './dto/core-masters.dto';
import {
  CreateFabricMasterDto,
  CreateRawMaterialDto,
  UpdateFabricMasterDto,
  UpdateRawMaterialDto,
} from './dto/fabric-material-masters.dto';
import { FabricMaterialMastersService } from './fabric-material-masters.service';

@ApiTags('Fabric & Material Masters')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('masters')
export class FabricMaterialMastersController {
  constructor(
    private readonly fabricMaterialMasters: FabricMaterialMastersService,
  ) {}

  /* ---------- Fabric Master ---------- */

  @Get('fabrics')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'List fabric master catalog records' })
  listFabrics(@Query() query: MasterListQueryDto) {
    return this.fabricMaterialMasters.listFabrics(query);
  }

  @Post('fabrics')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a fabric master record' })
  createFabric(@Body() dto: CreateFabricMasterDto) {
    return this.fabricMaterialMasters.createFabric(dto);
  }

  @Patch('fabrics/:id')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a fabric master record' })
  updateFabric(
    @Param('id') id: string,
    @Body() dto: UpdateFabricMasterDto,
  ) {
    return this.fabricMaterialMasters.updateFabric(id, dto);
  }

  @Delete('fabrics/:id')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a fabric master record' })
  deleteFabric(@Param('id') id: string) {
    return this.fabricMaterialMasters.deleteFabric(id);
  }

  /* ---------- Raw Materials ---------- */

  @Get('materials')
  @RequireAnyModule('PRODUCT_MASTER', 'FABRIC_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'List raw material catalog records' })
  listMaterials(@Query() query: MasterListQueryDto) {
    return this.fabricMaterialMasters.listMaterials(query);
  }

  @Post('materials')
  @RequireAnyModule('PRODUCT_MASTER', 'FABRIC_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a raw material record' })
  createMaterial(@Body() dto: CreateRawMaterialDto) {
    return this.fabricMaterialMasters.createMaterial(dto);
  }

  @Patch('materials/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'FABRIC_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a raw material record' })
  updateMaterial(
    @Param('id') id: string,
    @Body() dto: UpdateRawMaterialDto,
  ) {
    return this.fabricMaterialMasters.updateMaterial(id, dto);
  }

  @Delete('materials/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'FABRIC_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a raw material record' })
  deleteMaterial(@Param('id') id: string) {
    return this.fabricMaterialMasters.deleteMaterial(id);
  }
}
