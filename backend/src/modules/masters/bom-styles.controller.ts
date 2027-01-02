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
import { BomStylesService } from './bom-styles.service';
import {
  BomListQueryDto,
  CreateBomTemplateDto,
  CreateStyleDto,
  ImportStylesDto,
  StyleListQueryDto,
  UpdateBomTemplateDto,
  UpdateStyleDto,
} from './dto/bom-styles.dto';

@ApiTags('BOM & Style Masters')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('masters')
export class BomStylesController {
  constructor(private readonly bomStyles: BomStylesService) {}

  /* ---------- Styles ---------- */

  @Get('styles')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'List style master records with search, category, fabric, status, and pagination' })
  listStyles(@Query() query: StyleListQueryDto) {
    return this.bomStyles.listStyles(query);
  }

  @Post('styles/import')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Bulk import/upsert style master rows inside a single transaction' })
  importStyles(@Body() dto: ImportStylesDto) {
    return this.bomStyles.importStyles(dto);
  }

  @Get('styles/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Get a single style master record with size groups, BOM, and process charges' })
  getStyle(@Param('id') id: string) {
    return this.bomStyles.getStyle(id);
  }

  @Post('styles')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a style master record' })
  createStyle(@Body() dto: CreateStyleDto) {
    return this.bomStyles.createStyle(dto);
  }

  @Patch('styles/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a style master record' })
  updateStyle(@Param('id') id: string, @Body() dto: UpdateStyleDto) {
    return this.bomStyles.updateStyle(id, dto);
  }

  @Delete('styles/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a style master record' })
  deleteStyle(@Param('id') id: string) {
    return this.bomStyles.deleteStyle(id);
  }

  /* ---------- BOM Templates ---------- */

  @Get('boms')
  @RequireAnyModule('PRODUCT_MASTER', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'List BOM templates with cost summaries and size-wise landing prices' })
  listBoms(@Query() query: BomListQueryDto) {
    return this.bomStyles.listBoms(query);
  }

  @Get('boms/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Get a single BOM template with full cost summary' })
  getBom(@Param('id') id: string) {
    return this.bomStyles.getBom(id);
  }

  @Post('boms')
  @RequireAnyModule('PRODUCT_MASTER', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a BOM template' })
  createBom(@Body() dto: CreateBomTemplateDto) {
    return this.bomStyles.createBom(dto);
  }

  @Patch('boms/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a BOM template' })
  updateBom(@Param('id') id: string, @Body() dto: UpdateBomTemplateDto) {
    return this.bomStyles.updateBom(id, dto);
  }

  @Delete('boms/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a BOM template' })
  deleteBom(@Param('id') id: string) {
    return this.bomStyles.deleteBom(id);
  }
}
