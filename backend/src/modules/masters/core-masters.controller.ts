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
import { CoreMastersService } from './core-masters.service';
import {
  CreateCustomerDto,
  CreateJobWorkUnitDto,
  CreateProductCategoryDto,
  CreateSizeMasterDto,
  CreateSupplierDto,
  CreateTransportDto,
  MasterListQueryDto,
  UpdateCustomerDto,
  UpdateJobWorkUnitDto,
  UpdateProductCategoryDto,
  UpdateSizeMasterDto,
  UpdateSupplierDto,
  UpdateTransportDto,
} from './dto/core-masters.dto';

@ApiTags('Core Masters')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('masters')
export class CoreMastersController {
  constructor(private readonly coreMasters: CoreMastersService) {}

  /* ---------- Product Categories & Types ---------- */

  @Get('product-categories')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'List product categories and nested product types' })
  listCategories(@Query() query: MasterListQueryDto) {
    return this.coreMasters.listCategories(query);
  }

  @Post('product-categories')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a product category with optional types' })
  createCategory(@Body() dto: CreateProductCategoryDto) {
    return this.coreMasters.createCategory(dto);
  }

  @Patch('product-categories/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a product category and its types' })
  updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateProductCategoryDto,
  ) {
    return this.coreMasters.updateCategory(id, dto);
  }

  @Delete('product-categories/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a product category' })
  deleteCategory(@Param('id') id: string) {
    return this.coreMasters.deleteCategory(id);
  }

  /* ---------- Sizes ---------- */

  @Get('sizes')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'List master garment sizes' })
  listSizes(@Query() query: MasterListQueryDto) {
    return this.coreMasters.listSizes(query);
  }

  @Post('sizes')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a master size' })
  createSize(@Body() dto: CreateSizeMasterDto) {
    return this.coreMasters.createSize(dto);
  }

  @Patch('sizes/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a master size' })
  updateSize(@Param('id') id: string, @Body() dto: UpdateSizeMasterDto) {
    return this.coreMasters.updateSize(id, dto);
  }

  @Delete('sizes/:id')
  @RequireAnyModule('PRODUCT_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a master size' })
  deleteSize(@Param('id') id: string) {
    return this.coreMasters.deleteSize(id);
  }

  /* ---------- Transports ---------- */

  @Get('transports')
  @RequireAnyModule('INWARD', 'FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'List transport carriers' })
  listTransports(@Query() query: MasterListQueryDto) {
    return this.coreMasters.listTransports(query);
  }

  @Post('transports')
  @RequireAnyModule('INWARD', 'FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a transport carrier' })
  createTransport(@Body() dto: CreateTransportDto) {
    return this.coreMasters.createTransport(dto);
  }

  @Patch('transports/:id')
  @RequireAnyModule('INWARD', 'FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a transport carrier' })
  updateTransport(@Param('id') id: string, @Body() dto: UpdateTransportDto) {
    return this.coreMasters.updateTransport(id, dto);
  }

  @Delete('transports/:id')
  @RequireAnyModule('INWARD', 'FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a transport carrier' })
  deleteTransport(@Param('id') id: string) {
    return this.coreMasters.deleteTransport(id);
  }

  /* ---------- Suppliers ---------- */

  @Get('suppliers')
  @RequireAnyModule('INWARD', 'FABRIC_MASTER')
  @ApiOperation({ summary: 'List suppliers' })
  listSuppliers(@Query() query: MasterListQueryDto) {
    return this.coreMasters.listSuppliers(query);
  }

  @Post('suppliers')
  @RequireAnyModule('INWARD', 'FABRIC_MASTER')
  @ApiOperation({ summary: 'Create a supplier' })
  createSupplier(@Body() dto: CreateSupplierDto) {
    return this.coreMasters.createSupplier(dto);
  }

  @Patch('suppliers/:id')
  @RequireAnyModule('INWARD', 'FABRIC_MASTER')
  @ApiOperation({ summary: 'Update a supplier' })
  updateSupplier(@Param('id') id: string, @Body() dto: UpdateSupplierDto) {
    return this.coreMasters.updateSupplier(id, dto);
  }

  @Delete('suppliers/:id')
  @RequireAnyModule('INWARD', 'FABRIC_MASTER')
  @ApiOperation({ summary: 'Soft-deactivate a supplier' })
  deleteSupplier(@Param('id') id: string) {
    return this.coreMasters.deleteSupplier(id);
  }

  /* ---------- Customers ---------- */

  @Get('customers')
  @RequireAnyModule('FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'List customers' })
  listCustomers(@Query() query: MasterListQueryDto) {
    return this.coreMasters.listCustomers(query);
  }

  @Post('customers')
  @RequireAnyModule('FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a customer' })
  createCustomer(@Body() dto: CreateCustomerDto) {
    return this.coreMasters.createCustomer(dto);
  }

  @Patch('customers/:id')
  @RequireAnyModule('FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a customer' })
  updateCustomer(@Param('id') id: string, @Body() dto: UpdateCustomerDto) {
    return this.coreMasters.updateCustomer(id, dto);
  }

  @Delete('customers/:id')
  @RequireAnyModule('FINISHED_GOODS', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a customer' })
  deleteCustomer(@Param('id') id: string) {
    return this.coreMasters.deleteCustomer(id);
  }

  /* ---------- Job Work Units ---------- */

  @Get('job-units')
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'List job work units' })
  listJobWorkUnits(@Query() query: MasterListQueryDto) {
    return this.coreMasters.listJobWorkUnits(query);
  }

  @Post('job-units')
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a job work unit' })
  createJobWorkUnit(@Body() dto: CreateJobWorkUnitDto) {
    return this.coreMasters.createJobWorkUnit(dto);
  }

  @Patch('job-units/:id')
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a job work unit' })
  updateJobWorkUnit(
    @Param('id') id: string,
    @Body() dto: UpdateJobWorkUnitDto,
  ) {
    return this.coreMasters.updateJobWorkUnit(id, dto);
  }

  @Delete('job-units/:id')
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a job work unit' })
  deleteJobWorkUnit(@Param('id') id: string) {
    return this.coreMasters.deleteJobWorkUnit(id);
  }
}
