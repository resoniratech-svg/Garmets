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
import {
  CreateVendorRateDto,
  UpdateVendorRateDto,
  VendorRateListQueryDto,
} from './dto/people.dto';
import { PeopleService } from './people.service';

@ApiTags('Vendor Rates')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('vendor-rates')
export class VendorRatesController {
  constructor(private readonly peopleService: PeopleService) {}

  @Get()
  @RequireAnyModule('JOB_WORKERS', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'List vendor/job-worker rate card entries' })
  listVendorRates(@Query() query: VendorRateListQueryDto) {
    return this.peopleService.listVendorRates(query);
  }

  @Get(':id')
  @RequireAnyModule('JOB_WORKERS', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Get a single vendor rate by ID' })
  getVendorRate(@Param('id') id: string) {
    return this.peopleService.getVendorRate(id);
  }

  @Post()
  @RequireAnyModule('JOB_WORKERS', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a vendor rate card entry' })
  createVendorRate(@Body() dto: CreateVendorRateDto) {
    return this.peopleService.createVendorRate(dto);
  }

  @Patch(':id')
  @RequireAnyModule('JOB_WORKERS', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a vendor rate card entry' })
  updateVendorRate(
    @Param('id') id: string,
    @Body() dto: UpdateVendorRateDto,
  ) {
    return this.peopleService.updateVendorRate(id, dto);
  }

  @Delete(':id')
  @RequireAnyModule('JOB_WORKERS', 'COSTING', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a vendor rate card entry' })
  deleteVendorRate(@Param('id') id: string) {
    return this.peopleService.deleteVendorRate(id);
  }
}
