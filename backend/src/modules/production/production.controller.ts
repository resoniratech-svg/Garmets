import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import {
  RequireAnyModule,
  RequireModules,
  Roles,
} from '../../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import {
  AllocateTakesDto,
  CreateProductionDto,
  ProductionListQueryDto,
  UpdateProductionDto,
} from './dto/production.dto';
import { UpdateSlipSettingsDto } from './dto/e3.dto';
import { ProductionService } from './production.service';

@ApiTags('Production')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('productions')
export class ProductionController {
  constructor(private readonly productionService: ProductionService) {}

  @Post()
  @RequireModules('PRODUCTION')
  @ApiOperation({
    summary:
      'Create a Production V2 order and atomically allocate fabric pieces (takes[])',
  })
  @ApiResponse({
    status: 201,
    description: 'Production V2 created and fabric pieces allocated',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error, invalid piece/style reference, or multi-fabric request',
  })
  @ApiResponse({
    status: 409,
    description: 'Measure mismatch, insufficient piece stock, or duplicate no/miId',
  })
  create(
    @Body() dto: CreateProductionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.create(dto, user.id);
  }

  @Get()
  @RequireModules('PRODUCTION')
  @ApiOperation({
    summary: 'List Production V2 orders with search, measure, type, and status filters',
  })
  findAll(@Query() query: ProductionListQueryDto) {
    return this.productionService.findAll(query);
  }

  @Get(':id')
  @RequireModules('PRODUCTION')
  @ApiOperation({
    summary: 'Get Production V2 details including allocated takes and cost summary',
  })
  findOne(@Param('id') id: string) {
    return this.productionService.findOne(id);
  }

  @Patch(':id')
  @RequireModules('PRODUCTION')
  @ApiOperation({
    summary: 'Update supported Production V2 header fields while open',
  })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProductionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.update(id, dto, user.id);
  }

  @Patch(':id/slip-settings')
  @RequireAnyModule('PRODUCTION', 'PRINT_SLIPS')
  @ApiOperation({
    summary: 'Update size slip settings (brand, MRP, MFD, netQty, sizes) on a Production V2 order',
  })
  updateSlipSettings(
    @Param('id') id: string,
    @Body() dto: UpdateSlipSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.updateSlipSettings(id, dto, user.id);
  }

  @Post(':id/takes')
  @RequireModules('PRODUCTION')
  @ApiOperation({
    summary: 'Atomically allocate additional fabric pieces to an open Production V2 order',
  })
  allocateTakes(
    @Param('id') id: string,
    @Body() dto: AllocateTakesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.allocateTakes(id, dto, user.id);
  }
}
