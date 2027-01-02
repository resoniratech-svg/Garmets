import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import {
  RequireAnyModule,
  RequireModules,
  Roles,
} from '../../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { CancelInwardDto } from './dto/cancel-inward.dto';
import { CreateInwardDto } from './dto/create-inward.dto';
import { InwardQueryDto } from './dto/inward-query.dto';
import { UpdateInwardDto } from './dto/update-inward.dto';
import { InwardService } from './inward.service';

@ApiTags('Inwards')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('inwards')
export class InwardController {
  constructor(private readonly inwardService: InwardService) {}

  @Post()
  @RequireModules('INWARD')
  @ApiOperation({ summary: 'Create a new inward entry with fabrics, pieces, and stock receipt movements' })
  create(
    @Body() dto: CreateInwardDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inwardService.create(dto, user.id);
  }

  @Get()
  @RequireModules('INWARD')
  @ApiOperation({ summary: 'List inward entries with search, status, kind, and date filters' })
  findAll(@Query() query: InwardQueryDto) {
    return this.inwardService.findAll(query);
  }

  @Get('suggestions')
  @RequireModules('INWARD')
  @ApiOperation({ summary: 'Get distinct supplier, transport, fabric, and colour suggestions' })
  getSuggestions() {
    return this.inwardService.getSuggestions();
  }

  @Get(':id')
  @RequireModules('INWARD')
  @ApiOperation({ summary: 'Get full inward details with entered vs bill summary' })
  findOne(@Param('id') id: string) {
    return this.inwardService.findOne(id);
  }

  @Get(':id/packing-slip')
  @RequireAnyModule('INWARD', 'PRINT_SLIPS')
  @ApiOperation({ summary: 'Get printable packing slip grouped by fabric and piece' })
  getPackingSlip(@Param('id') id: string) {
    return this.inwardService.getPackingSlip(id);
  }

  @Patch(':id')
  @RequireModules('INWARD')
  @ApiOperation({ summary: 'Update an active inward entry (enforces billUnit immutability and usage locks)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateInwardDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inwardService.update(id, dto, user.id);
  }

  @Post(':id/cancel')
  @RequireModules('INWARD')
  @ApiOperation({ summary: 'Soft-cancel an unused inward entry and append reversal stock movements' })
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelInwardDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inwardService.cancel(id, dto, user.id);
  }
}
