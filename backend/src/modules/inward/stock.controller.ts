import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequireAnyModule, Roles } from '../../auth/decorators/roles.decorator';
import {
  StockFabricDetailQueryDto,
  StockMovementsQueryDto,
  StockSummaryQueryDto,
} from './dto/stock-query.dto';
import { StockService } from './stock.service';

@ApiTags('Stock')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('stock')
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Get('fabrics')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'List aggregated active fabric stock summaries grouped by stockKey' })
  getFabricSummaries(@Query() query: StockSummaryQueryDto) {
    return this.stockService.getFabricSummaries(query);
  }

  @Get('fabrics/:key')
  @RequireAnyModule('FABRIC_MASTER', 'INWARD', 'PRODUCTION')
  @ApiOperation({ summary: 'Get fabric stock summary and FIFO-ordered active pieces by stockKey' })
  getFabricByKey(
    @Param('key') key: string,
    @Query() query: StockFabricDetailQueryDto,
  ) {
    return this.stockService.getFabricByKey(key, query);
  }

  @Get('movements')
  @RequireAnyModule('INWARD', 'FABRIC_MASTER')
  @ApiOperation({ summary: 'List append-only stock ledger movements' })
  getMovements(@Query() query: StockMovementsQueryDto) {
    return this.stockService.getMovements(query);
  }

  @Get('reconcile')
  @RequireAnyModule('INWARD', 'FABRIC_MASTER')
  @ApiOperation({ summary: 'Reconcile active piece available quantities against stock_movements ledger sums' })
  reconcile() {
    return this.stockService.reconcile();
  }
}
