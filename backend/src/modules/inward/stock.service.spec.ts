import { Measure, PieceType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StockService } from './stock.service';

describe('StockService', () => {
  let service: StockService;
  let prismaMock: {
    inwardPiece: { findMany: jest.Mock };
    stockMovement: { findMany: jest.Mock; count: jest.Mock; groupBy: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    prismaMock = {
      inwardPiece: { findMany: jest.fn() },
      stockMovement: {
        findMany: jest.fn(),
        count: jest.fn(),
        groupBy: jest.fn(),
      },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };

    service = new StockService(prismaMock as unknown as PrismaService);
  });

  it('groups active non-cancelled pieces by <measure>:<nameNormalized> and computes weighted avgRate', async () => {
    prismaMock.inwardPiece.findMany.mockResolvedValue([
      {
        id: 'p1',
        sno: 1,
        type: PieceType.Lump,
        qty: 60,
        usedQty: 10,
        rate: 200,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i1', no: 'INW-1', grd: new Date(), supplier: 'A', billUnit: Measure.kg },
      },
      {
        id: 'p2',
        sno: 2,
        type: PieceType.Roll,
        qty: 50,
        usedQty: 0,
        rate: 220,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i2', no: 'INW-2', grd: new Date(), supplier: 'B', billUnit: Measure.kg },
      },
      {
        id: 'p3',
        sno: 1,
        type: PieceType.Roll,
        qty: 100,
        usedQty: 0,
        rate: 90,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i3', no: 'INW-3', grd: new Date(), supplier: 'B', billUnit: Measure.m },
      },
    ]);

    const result = await service.getFabricSummaries({});

    expect(result).toHaveLength(2);
    const kgRow = result.find((r) => r.stockKey === 'kg:dot net')!;
    const mRow = result.find((r) => r.stockKey === 'm:dot net')!;

    expect(kgRow.availableQty).toBe(100); // (60-10) + 50
    expect(kgRow.availableValue).toBe(21000); // 50*200 + 50*220
    expect(kgRow.avgRate).toBe(210);
    expect(mRow.availableQty).toBe(100);
    expect(mRow.measure).toBe(Measure.m);
  });

  it('reconciles active piece available quantities against stock_movements sums', async () => {
    prismaMock.inwardPiece.findMany.mockResolvedValue([
      {
        qty: 100,
        usedQty: 25,
        inward: { billUnit: Measure.kg },
        fabric: { nameNormalized: 'dot net' },
      },
    ]);
    prismaMock.stockMovement.groupBy.mockResolvedValue([
      {
        stockKey: 'kg:dot net',
        measure: Measure.kg,
        _sum: { qtyDelta: 75 },
      },
    ]);

    const report = await service.reconcile();
    expect(report.isConsistent).toBe(true);
    expect(report.discrepancies).toHaveLength(0);
    expect(report.rows[0]).toEqual({
      stockKey: 'kg:dot net',
      pieceAvailableQty: 75,
      ledgerQty: 75,
      diff: 0,
      consistent: true,
    });
  });

  it('counts lumpsCount and rollsCount only for active non-cancelled pieces with avail > 0', async () => {
    prismaMock.inwardPiece.findMany.mockResolvedValue([
      {
        id: 'lump-avail',
        sno: 1,
        type: PieceType.Lump,
        qty: 60,
        usedQty: 10,
        rate: 200,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i1', no: 'INW-1', grd: new Date(), supplier: 'A', billUnit: Measure.kg },
      },
      {
        id: 'lump-full',
        sno: 2,
        type: PieceType.Lump,
        qty: 50,
        usedQty: 50,
        rate: 200,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i1', no: 'INW-1', grd: new Date(), supplier: 'A', billUnit: Measure.kg },
      },
      {
        id: 'roll-avail',
        sno: 3,
        type: PieceType.Roll,
        qty: 40,
        usedQty: 0,
        rate: 210,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i1', no: 'INW-1', grd: new Date(), supplier: 'A', billUnit: Measure.kg },
      },
      {
        id: 'roll-full',
        sno: 4,
        type: PieceType.Roll,
        qty: 30,
        usedQty: 30,
        rate: 210,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i1', no: 'INW-1', grd: new Date(), supplier: 'A', billUnit: Measure.kg },
      },
    ]);

    const result = await service.getFabricSummaries({});

    expect(prismaMock.inwardPiece.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: true,
          isCancelled: false,
          inward: expect.objectContaining({ status: 'ACTIVE' }),
        }),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      stockKey: 'kg:dot net',
      piecesCount: 4,
      availablePiecesCount: 2,
      lumpsCount: 1,
      rollsCount: 1,
      availableQty: 90,
    });
  });

  it('sums pcsCount for multi-lump/roll piece rows in fabric summaries', async () => {
    prismaMock.inwardPiece.findMany.mockResolvedValue([
      {
        id: 'lump-multi',
        sno: 1,
        type: PieceType.Lump,
        qty: 100,
        usedQty: 0,
        pcsCount: 5,
        rate: 200,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i1', no: 'INW-1', grd: new Date(), supplier: 'A', billUnit: Measure.kg },
      },
      {
        id: 'roll-multi',
        sno: 2,
        type: PieceType.Roll,
        qty: 60,
        usedQty: 0,
        pcsCount: 3,
        rate: 210,
        fabric: { name: 'Dot Net', nameNormalized: 'dot net' },
        inward: { id: 'i1', no: 'INW-1', grd: new Date(), supplier: 'A', billUnit: Measure.kg },
      },
    ]);

    const result = await service.getFabricSummaries({});
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      stockKey: 'kg:dot net',
      piecesCount: 8,
      availablePiecesCount: 8,
      lumpsCount: 5,
      rollsCount: 3,
      availableQty: 160,
    });
  });
});
