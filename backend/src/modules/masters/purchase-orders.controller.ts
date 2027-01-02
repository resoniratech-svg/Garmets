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
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequireAnyModule, Roles } from '../../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import {
  CreatePurchaseOrderDto,
  PurchaseOrderQueryDto,
  UpdatePurchaseOrderDto,
} from './dto/purchase-orders.dto';
import { PurchaseOrdersService } from './purchase-orders.service';

@ApiTags('Purchase Orders')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('masters/purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrders: PurchaseOrdersService) {}

  @Get()
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'List purchase orders' })
  list(@Query() query: PurchaseOrderQueryDto) {
    return this.purchaseOrders.list(query);
  }

  @Get('next-no')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'Preview next PO-XXXX number' })
  nextNo() {
    return this.purchaseOrders.getNextPoNo();
  }

  @Get(':id')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'Get a purchase order by ID' })
  findOne(@Param('id') id: string) {
    return this.purchaseOrders.findOne(id);
  }

  @Post()
  @RequireAnyModule('FABRIC_MASTER', 'INWARD')
  @ApiOperation({ summary: 'Create a purchase order' })
  create(@Body() dto: CreatePurchaseOrderDto, @CurrentUser() user: AuthenticatedUser) {
    return this.purchaseOrders.create(dto, user.id);
  }

  @Patch(':id')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD')
  @ApiOperation({ summary: 'Update a purchase order' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchaseOrders.update(id, dto, user.id);
  }

  @Delete(':id')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD')
  @ApiOperation({ summary: 'Delete a purchase order (blocked if linked inwards exist)' })
  remove(@Param('id') id: string) {
    return this.purchaseOrders.remove(id);
  }
}
