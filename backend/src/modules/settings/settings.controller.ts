import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequireAnyModule, Roles } from '../../auth/decorators/roles.decorator';
import { SectionLabelDto, UpdateStyleFieldsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('App Settings')
@ApiBearerAuth()
@Controller('settings/sections')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Get custom sections, labels, and hidden sections' })
  getSections() {
    return this.settings.getSections();
  }

  @Post('custom')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireAnyModule('PRODUCTION', 'EMPLOYEES')
  @ApiOperation({ summary: 'Add or unhide a custom section (display/config only)' })
  addCustom(@Body() dto: SectionLabelDto) {
    return this.settings.addCustomSection(dto.label);
  }

  @Patch(':id/rename')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireAnyModule('PRODUCTION', 'EMPLOYEES')
  @ApiOperation({ summary: 'Rename a built-in or custom section label' })
  rename(@Param('id') id: string, @Body() dto: SectionLabelDto) {
    return this.settings.renameSection(id, dto.label);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireAnyModule('PRODUCTION', 'EMPLOYEES')
  @ApiOperation({ summary: 'Delete a custom section or hide a built-in section' })
  remove(@Param('id') id: string) {
    return this.settings.deleteSection(id);
  }
}

@ApiTags('Core Masters')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('masters/product-config')
export class ProductConfigController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Get persisted ProductMasterConfig.styleFields' })
  getConfig() {
    return this.settings.getProductConfig();
  }

  @Put()
  @RequireAnyModule('PRODUCT_MASTER')
  @ApiOperation({ summary: 'Save ProductMasterConfig.styleFields' })
  updateConfig(@Body() dto: UpdateStyleFieldsDto) {
    return this.settings.updateStyleFields(dto.styleFields);
  }
}
