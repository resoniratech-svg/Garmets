import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  InwardStatus,
  ManufacturingMethod,
  Measure,
  PieceType,
  ProductionType,
  StockMovementType,
} from '@prisma/client';
import { ProductionService } from './production.service';

describe('ProductionService (Unit)', () => {
  let service: ProductionService;
  let txMock: any;
  let prismaMock: any;

  beforeEach(() => {
    txMock = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      style: { findUnique: jest.fn() },
      inwardPiece: {
        findMany: jest.fn(),
        update: jest.fn(),
      },
      production: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      productionTake: { create: jest.fn() },
      stockMovement: { create: jest.fn() },
    };
    prismaMock = {
      $transaction: jest.fn(async (arg: any) =>
        typeof arg === 'function' ? arg(txMock) : Promise.all(arg),
      ),
      production: txMock.production,
    };
    service = new ProductionService(prismaMock);
  });

  const makePiece = (overrides: Partial<any> = {}) => ({
    id: 'pc-1',
    inwardId: 'inw-1',
    code: 'INW-1-R1',
    sno: 1,
    type: PieceType.Roll,
    unit: Measure.kg,
    qty: 50,
    usedQty: 10,
    rate: 200,
    isActive: true,
    isCancelled: false,
    inward: { id: 'inw-1', no: 'INW-1', status: InwardStatus.ACTIVE, billUnit: Measure.kg },
    fabric: {
      id: 'fab-1',
      name: 'Cotton Pique',
      nameNormalized: 'cotton pique',
      price: 220,
      isActive: true,
    },
    ...overrides,
  });

  it('creates a Production V2 with KG allocation and StockMovement', async () => {
    txMock.inwardPiece.findMany.mockResolvedValue([makePiece()]);
    txMock.production.create.mockResolvedValue({ id: 'prod-1' });
    txMock.production.findUniqueOrThrow.mockResolvedValue({
      id: 'prod-1',
      no: 'P-0001',
      miId: 'MI1',
      productionType: ProductionType.knitted,
      manufacturingMethod: ManufacturingMethod.inHouse,
      measure: Measure.kg,
      fabricName: 'Cotton Pique',
      fabricNameNormalized: 'cotton pique',
      styleId: null,
      styleSnapshot: { fabric: 'Cotton Pique' },
      notes: 'Test note',
      charges: {},
      processCharges: null,
      notesFormatVersion: 2,
      closedAt: null,
      createdById: 'user-1',
      updatedById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      takes: [
        {
          id: 'tk-1',
          productionId: 'prod-1',
          inwardId: 'inw-1',
          pieceId: 'pc-1',
          qty: 15,
          rate: 220,
          createdAt: new Date(),
          inward: { id: 'inw-1', no: 'INW-1', grd: new Date(), supplier: 'Sup' },
          piece: { id: 'pc-1', code: 'INW-1-R1', sno: 1, type: PieceType.Roll, unit: Measure.kg, qty: 50, usedQty: 25 },
        },
      ],
    });

    const result = await service.create(
      {
        measure: Measure.kg,
        notes: 'Test note',
        takes: [{ inwardId: 'inw-1', pieceId: 'pc-1', qty: 15 }],
      },
      'user-1',
    );

    expect(result.no).toBe('P-0001');
    expect(result.miId).toBe('MI1');
    expect(result.notesFormatVersion).toBe(2);
    expect(result.summary.fabricIssued).toBe(15);
    expect(result.summary.avgRate).toBe(220);
    expect(txMock.$queryRaw).toHaveBeenCalled();
    expect(txMock.$executeRaw).toHaveBeenCalled();
    expect(txMock.inwardPiece.update).toHaveBeenCalledWith({
      where: { id: 'pc-1' },
      data: { usedQty: 25 },
    });
    expect(txMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        movementType: StockMovementType.PRODUCTION_ALLOCATION,
        qtyDelta: -15,
        stockKey: 'kg:cotton pique',
        unitRate: 220,
      }),
    });
  });

  it('rejects mixed-unit allocation (MEASURE_MISMATCH)', async () => {
    txMock.inwardPiece.findMany.mockResolvedValue([
      makePiece({ unit: Measure.m, inward: { id: 'inw-1', no: 'INW-1', status: InwardStatus.ACTIVE, billUnit: Measure.m } }),
    ]);

    await expect(
      service.create(
        {
          measure: Measure.kg,
          takes: [{ inwardId: 'inw-1', pieceId: 'pc-1', qty: 5 }],
        },
        'user-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects allocating from multiple different fabrics', async () => {
    txMock.inwardPiece.findMany.mockResolvedValue([
      makePiece({ id: 'pc-1' }),
      makePiece({
        id: 'pc-2',
        fabric: { id: 'fab-2', name: 'Polyester', nameNormalized: 'polyester', price: 180, isActive: true },
      }),
    ]);

    await expect(
      service.create(
        {
          measure: Measure.kg,
          takes: [
            { inwardId: 'inw-1', pieceId: 'pc-1', qty: 5 },
            { inwardId: 'inw-1', pieceId: 'pc-2', qty: 5 },
          ],
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects piece belonging to a different inward', async () => {
    txMock.inwardPiece.findMany.mockResolvedValue([makePiece({ inwardId: 'inw-OTHER' })]);

    await expect(
      service.create(
        {
          measure: Measure.kg,
          takes: [{ inwardId: 'inw-1', pieceId: 'pc-1', qty: 5 }],
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects allocation exceeding available piece stock', async () => {
    txMock.inwardPiece.findMany.mockResolvedValue([makePiece({ qty: 20, usedQty: 15 })]);

    await expect(
      service.create(
        {
          measure: Measure.kg,
          takes: [{ inwardId: 'inw-1', pieceId: 'pc-1', qty: 6 }],
        },
        'user-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid or inactive styleId reference', async () => {
    txMock.style.findUnique.mockResolvedValue({ id: 'st-1', isActive: false });

    await expect(
      service.create(
        {
          measure: Measure.kg,
          styleId: 'st-1',
          takes: [{ inwardId: 'inw-1', pieceId: 'pc-1', qty: 5 }],
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when production does not exist', async () => {
    txMock.production.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing-id')).rejects.toThrow(NotFoundException);
  });

  it('rejects updates to a closed production', async () => {
    txMock.production.findUnique.mockResolvedValue({
      id: 'prod-1',
      no: 'P-0001',
      closedAt: new Date(),
    });

    await expect(
      service.update('prod-1', { notes: 'Edit' }, 'user-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects duplicate pieceId entries in the same allocation request', async () => {
    await expect(
      service.create(
        {
          measure: Measure.kg,
          takes: [
            { inwardId: 'inw-1', pieceId: 'pc-1', qty: 5 },
            { inwardId: 'inw-1', pieceId: 'pc-1', qty: 5 },
          ],
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
