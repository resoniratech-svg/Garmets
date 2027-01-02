import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InwardKind, InwardStatus, Measure, PieceType, StockMovementType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InwardService } from './inward.service';

describe('InwardService', () => {
  let service: InwardService;
  let tx: {
    $queryRaw: jest.Mock;
    inward: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    inwardFabric: {
      create: jest.Mock;
      update: jest.Mock;
    };
    inwardPiece: {
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    stockMovement: {
      create: jest.Mock;
    };
    mediaAsset: {
      findMany: jest.Mock;
    };
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      inward: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      inwardFabric: {
        create: jest.fn(),
        update: jest.fn(),
      },
      inwardPiece: {
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      stockMovement: {
        create: jest.fn(),
      },
      mediaAsset: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const prismaMock = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
      inward: tx.inward,
    } as unknown as PrismaService;

    service = new InwardService(prismaMock);
  });

  it('creates inward with optional blank billNo normalized to null and writes INWARD_RECEIPT movements', async () => {
    const grd = new Date('2026-12-21T00:00:00.000Z');
    tx.inward.create.mockResolvedValue({ id: 'inw-1', no: 'INW-1' });
    tx.inwardFabric.create.mockResolvedValue({
      id: 'fab-db-1',
      name: 'Dot Net',
      nameNormalized: 'dot net',
      price: 200,
    });
    tx.inwardPiece.create.mockResolvedValue({ id: 'pc-db-1' });
    tx.inward.findUniqueOrThrow.mockResolvedValue({
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: 4,
      billNo: null,
      billDate: null,
      billAmount: 20000,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      productionId: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: grd,
      updatedAt: grd,
      fabrics: [
        {
          id: 'fab-db-1',
          name: 'Dot Net',
          price: 200,
          colour: null,
          gsm: null,
          width: null,
          sortOrder: 0,
        },
      ],
      pieces: [
        {
          id: 'pc-db-1',
          sno: 1,
          fabricId: 'fab-db-1',
          type: PieceType.Lump,
          qty: 95,
          usedQty: 0,
          rate: 200,
          parcelNo: null,
          altQty: null,
          altMeasure: null,
          remarks: null,
          isCancelled: false,
        },
      ],
    });

    const result = await service.create(
      {
        no: 'INW-1',
        grd: '2026-12-21',
        supplier: 'Test Mill',
        lot: 4,
        billNo: '   ',
        billAmount: 20000,
        billUnit: Measure.kg,
        billQty: 100,
        fabrics: [{ id: 'tmp-1', name: 'Dot Net', price: 200 }],
        pieces: [{ fabricId: 'tmp-1', type: PieceType.Lump, qty: 95 }],
      },
      'user-1',
    );

    expect(tx.inward.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          billNo: null,
          billNoNormalized: null,
          lot: 4,
        }),
      }),
    );
    expect(tx.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: StockMovementType.INWARD_RECEIPT,
          stockKey: 'kg:dot net',
          qtyDelta: 95,
          unitRate: 200,
        }),
      }),
    );
    expect(result.summary.enteredQty).toBe(95);
    expect(result.summary.qtyDiff).toBe(-5);
    expect(result.summary.enteredValue).toBe(19000);
    expect(result.summary.valueDiff).toBe(-1000);
  });

  it('rejects piece referencing an unknown fabricId', async () => {
    tx.inward.create.mockResolvedValue({ id: 'inw-1', no: 'INW-1' });
    tx.inwardFabric.create.mockResolvedValue({
      id: 'fab-db-1',
      name: 'Dot Net',
      nameNormalized: 'dot net',
      price: 200,
    });

    await expect(
      service.create(
        {
          no: 'INW-1',
          grd: '2026-12-21',
          supplier: 'Test Mill',
          billUnit: Measure.kg,
          billQty: 100,
          fabrics: [{ id: 'tmp-1', name: 'Dot Net', price: 200 }],
          pieces: [{ fabricId: 'foreign-fab', type: PieceType.Lump, qty: 50 }],
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects changing billUnit on PATCH even when no pieces are consumed (409 BILL_UNIT_IMMUTABLE)', async () => {
    tx.inward.findUnique.mockResolvedValue({
      id: 'inw-1',
      no: 'INW-1',
      grd: new Date('2026-12-21T00:00:00.000Z'),
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: null,
      billDate: null,
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      fabrics: [],
      pieces: [{ id: 'pc-1', usedQty: 0 }],
    });

    await expect(
      service.update('inw-1', { billUnit: Measure.m }, 'user-1'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'BILL_UNIT_IMMUTABLE' }),
    });
  });

  it('records qtyDelta = 0 rate adjustment on unused piece while preserving rate on used piece', async () => {
    const grd = new Date('2026-12-21T00:00:00.000Z');
    const existing = {
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: null,
      billDate: null,
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      fabrics: [
        {
          id: 'fab-1',
          name: 'Dot Net',
          nameNormalized: 'dot net',
          price: 200,
          colour: null,
          gsm: null,
          width: null,
          sortOrder: 0,
        },
      ],
      pieces: [
        {
          id: 'pc-used',
          fabricId: 'fab-1',
          sno: 1,
          type: PieceType.Lump,
          qty: 50,
          usedQty: 10,
          rate: 200,
        },
        {
          id: 'pc-unused',
          fabricId: 'fab-1',
          sno: 2,
          type: PieceType.Lump,
          qty: 50,
          usedQty: 0,
          rate: 200,
        },
      ],
    };

    tx.inward.findUnique.mockResolvedValue(existing);
    tx.inwardFabric.update.mockResolvedValue({
      ...existing.fabrics[0],
      price: 225,
    });
    tx.inward.findUniqueOrThrow.mockResolvedValue({
      ...existing,
      fabrics: [{ ...existing.fabrics[0], price: 225 }],
      pieces: [
        existing.pieces[0],
        { ...existing.pieces[1], rate: 225 },
      ],
    });

    await service.update(
      'inw-1',
      {
        fabrics: [{ id: 'fab-1', name: 'Dot Net', price: 225 }],
      },
      'user-1',
    );

    expect(tx.inwardPiece.update).toHaveBeenCalledTimes(1);
    expect(tx.inwardPiece.update).toHaveBeenCalledWith({
      where: { id: 'pc-unused' },
      data: { rate: 225 },
    });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pieceId: 'pc-unused',
          movementType: StockMovementType.INWARD_ADJUSTMENT,
          qtyDelta: 0,
          previousRate: 200,
          unitRate: 225,
        }),
      }),
    );
  });

  it('blocks cancellation when any piece has usedQty > 0', async () => {
    tx.inward.findUnique.mockResolvedValue({
      id: 'inw-1',
      status: InwardStatus.ACTIVE,
      fabrics: [],
      pieces: [{ id: 'pc-1', usedQty: 5 }],
    });

    await expect(
      service.cancel('inw-1', { reason: 'Mistake' }, 'user-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('clears billDate to null when PATCH receives empty string', async () => {
    const grd = new Date('2026-12-21T00:00:00.000Z');
    const existing = {
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: 'B-1',
      billDate: new Date('2026-12-20T00:00:00.000Z'),
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      fabrics: [],
      pieces: [],
    };
    tx.inward.findUnique.mockResolvedValue(existing);
    tx.inward.findUniqueOrThrow.mockResolvedValue({ ...existing, billDate: null });

    const res = await service.update('inw-1', { billDate: '' }, 'user-1');
    expect(tx.inward.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ billDate: null }),
      }),
    );
    expect(res.billDate).toBeNull();
  });

  it('preserves existing billDate when billDate is omitted on PATCH', async () => {
    const grd = new Date('2026-12-21T00:00:00.000Z');
    const oldBillDate = new Date('2026-12-20T00:00:00.000Z');
    const existing = {
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: 'B-1',
      billDate: oldBillDate,
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      fabrics: [],
      pieces: [],
    };
    tx.inward.findUnique.mockResolvedValue(existing);
    tx.inward.findUniqueOrThrow.mockResolvedValue(existing);

    const res = await service.update('inw-1', { transport: 'ABC' }, 'user-1');
    expect(tx.inward.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ billDate: oldBillDate }),
      }),
    );
    expect(res.billDate).toBe('2026-12-20');
  });

  it('rejects unknown or inactive pieces[].id on PATCH with 400 INVALID_PIECE_REFERENCE', async () => {
    const grd = new Date('2026-12-21T00:00:00.000Z');
    tx.inward.findUnique.mockResolvedValue({
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: null,
      billDate: null,
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 50,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      fabrics: [
        {
          id: 'fab-1',
          name: 'Dot Net',
          nameNormalized: 'dot net',
          price: 200,
          colour: null,
          gsm: null,
          width: null,
          sortOrder: 0,
        },
      ],
      pieces: [
        {
          id: 'pc-1',
          fabricId: 'fab-1',
          sno: 1,
          type: PieceType.Lump,
          qty: 50,
          usedQty: 0,
          rate: 200,
        },
      ],
    });

    await expect(
      service.update(
        'inw-1',
        {
          pieces: [
            { id: 'unknown-pc', fabricId: 'fab-1', type: PieceType.Lump, qty: 50 },
          ],
        },
        'user-1',
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_PIECE_REFERENCE' }),
    });
    expect(tx.inwardPiece.create).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('clears lot to null when PATCH receives null and preserves lot when omitted', async () => {
    const grd = new Date('2026-12-21T00:00:00.000Z');
    const existing = {
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: 6,
      billNo: null,
      billDate: null,
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      fabrics: [],
      pieces: [],
    };
    tx.inward.findUnique.mockResolvedValue(existing);
    tx.inward.findUniqueOrThrow.mockResolvedValueOnce(existing);
    const preserved = await service.update('inw-1', { transport: 'XYZ' }, 'user-1');
    expect(tx.inward.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ lot: 6 }),
      }),
    );
    expect(preserved.lot).toBe(6);

    tx.inward.findUniqueOrThrow.mockResolvedValueOnce({ ...existing, lot: null });
    const cleared = await service.update('inw-1', { lot: null }, 'user-1');
    expect(tx.inward.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ lot: null }),
      }),
    );
    expect(cleared.lot).toBeNull();
  });

  it('returns flat sno-ordered pieces[] with fabric specs and Lump/Roll counts in getPackingSlip()', async () => {
    const grd = new Date('2026-12-21T00:00:00.000Z');
    const inwardRecord = {
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: 3,
      billNo: null,
      billDate: null,
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      productionId: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: grd,
      updatedAt: grd,
      fabrics: [
        {
          id: 'fab-1',
          name: 'Dot Net',
          price: 200,
          colour: 'Black',
          gsm: '180',
          width: '60"',
          sortOrder: 0,
        },
      ],
      pieces: [
        {
          id: 'pc-2',
          sno: 2,
          fabricId: 'fab-1',
          type: PieceType.Roll,
          qty: 40,
          usedQty: 0,
          rate: 200,
          parcelNo: 'P2',
          altQty: null,
          altMeasure: null,
          remarks: null,
          isCancelled: false,
        },
        {
          id: 'pc-1',
          sno: 1,
          fabricId: 'fab-1',
          type: PieceType.Lump,
          qty: 60,
          usedQty: 0,
          rate: 200,
          parcelNo: 'P1',
          altQty: null,
          altMeasure: null,
          remarks: null,
          isCancelled: false,
        },
      ],
    };

    const serviceWithFind = new InwardService({
      inward: { findUnique: jest.fn().mockResolvedValue(inwardRecord) },
    } as unknown as PrismaService);

    const slip = await serviceWithFind.getPackingSlip('inw-1');
    expect(slip.inward.id).toBe('inw-1');
    expect(slip.summary.lumpsCount).toBe(1);
    expect(slip.summary.rollsCount).toBe(1);
    expect(slip.groups[0].lumpsCount).toBe(1);
    expect(slip.groups[0].rollsCount).toBe(1);
    expect(slip.pieces.map((p) => p.sno)).toEqual([1, 2]);
    expect(slip.pieces[0]).toMatchObject({
      sno: 1,
      fabricName: 'Dot Net',
      colour: 'Black',
      gsm: '180',
      width: '60"',
    });
  });

  it('supports mixed KG and MTR pieces in one inward with Option 1 primary billUnit reconciliation', async () => {
    const grd = new Date('2026-12-28T00:00:00.000Z');
    tx.inward.create.mockResolvedValue({ id: 'inw-mix', no: 'INW-001' });
    tx.inwardFabric.create
      .mockResolvedValueOnce({ id: 'fab-a', name: 'Cotton A', nameNormalized: 'cotton a', price: 250 })
      .mockResolvedValueOnce({ id: 'fab-b', name: 'Cotton B', nameNormalized: 'cotton b', price: 90 })
      .mockResolvedValueOnce({ id: 'fab-c', name: 'Cotton C', nameNormalized: 'cotton c', price: 260 });
    tx.inwardPiece.create
      .mockResolvedValueOnce({ id: 'pc-1' })
      .mockResolvedValueOnce({ id: 'pc-2' })
      .mockResolvedValueOnce({ id: 'pc-3' });
    tx.inward.findUniqueOrThrow.mockResolvedValue({
      id: 'inw-mix',
      no: 'INW-001',
      grd,
      supplier: 'Sri Lakshmi Mills',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: null,
      billDate: null,
      billAmount: 90000,
      billUnit: Measure.kg,
      billQty: 195,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      productionId: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: grd,
      updatedAt: grd,
      fabrics: [
        { id: 'fab-a', name: 'Cotton A', price: 250, colour: null, gsm: null, width: null, imageUrl: null, mediaAssetId: null, sortOrder: 0 },
        { id: 'fab-b', name: 'Cotton B', price: 90, colour: null, gsm: null, width: null, imageUrl: null, mediaAssetId: null, sortOrder: 1 },
        { id: 'fab-c', name: 'Cotton C', price: 260, colour: null, gsm: null, width: null, imageUrl: null, mediaAssetId: null, sortOrder: 2 },
      ],
      pieces: [
        { id: 'pc-1', code: 'INW001-L1', sno: 1, fabricId: 'fab-a', type: PieceType.Lump, unit: Measure.kg, qty: 120, usedQty: 0, rate: 250, colour: null, parcelNo: null, layQty: null, altQty: null, altMeasure: null, remarks: null, isCancelled: false },
        { id: 'pc-2', code: 'INW001-R1', sno: 2, fabricId: 'fab-b', type: PieceType.Roll, unit: Measure.m, qty: 450, usedQty: 0, rate: 90, colour: null, parcelNo: null, layQty: null, altQty: null, altMeasure: null, remarks: null, isCancelled: false },
        { id: 'pc-3', code: 'INW001-L2', sno: 3, fabricId: 'fab-c', type: PieceType.Lump, unit: Measure.kg, qty: 75, usedQty: 0, rate: 260, colour: null, parcelNo: null, layQty: null, altQty: null, altMeasure: null, remarks: null, isCancelled: false },
      ],
    });

    const result = await service.create(
      {
        no: 'INW-001',
        grd: '2026-12-28',
        supplier: 'Sri Lakshmi Mills',
        billAmount: 90000,
        billUnit: Measure.kg,
        billQty: 195,
        fabrics: [
          { id: 'f1', name: 'Cotton A', price: 250 },
          { id: 'f2', name: 'Cotton B', price: 90 },
          { id: 'f3', name: 'Cotton C', price: 260 },
        ],
        pieces: [
          { fabricId: 'f1', code: 'INW001-L1', type: PieceType.Lump, unit: Measure.kg, qty: 120 },
          { fabricId: 'f2', code: 'INW001-R1', type: PieceType.Roll, unit: Measure.m, qty: 450 },
          { fabricId: 'f3', code: 'INW001-L2', type: PieceType.Lump, unit: Measure.kg, qty: 75 },
        ],
      },
      'user-1',
    );

    expect(result.summary.totalKg).toBe(195);
    expect(result.summary.totalM).toBe(450);
    expect(result.summary.enteredQty).toBe(195);
    expect(result.summary.reconciledUnit).toBe(Measure.kg);
    expect(result.summary.qtyDiff).toBe(0);
    expect(tx.stockMovement.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          stockKey: 'm:cotton b',
          measure: Measure.m,
          qtyDelta: 450,
        }),
      }),
    );
  });

  it('rejects changing an existing piece unit on PATCH (409 PIECE_UNIT_IMMUTABLE)', async () => {
    const grd = new Date('2026-12-28T00:00:00.000Z');
    tx.inward.findUnique.mockResolvedValue({
      id: 'inw-1',
      no: 'INW-1',
      grd,
      supplier: 'Test Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: null,
      billDate: null,
      billAmount: 0,
      billUnit: Measure.kg,
      billQty: 50,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      fabrics: [{ id: 'fab-1', name: 'Dot Net', nameNormalized: 'dot net', price: 200, colour: null, gsm: null, width: null, imageUrl: null, mediaAssetId: null, sortOrder: 0 }],
      pieces: [{ id: 'pc-1', fabricId: 'fab-1', sno: 1, type: PieceType.Lump, unit: Measure.kg, qty: 50, usedQty: 0, rate: 200 }],
    });

    await expect(
      service.update(
        'inw-1',
        {
          pieces: [{ id: 'pc-1', fabricId: 'fab-1', type: PieceType.Lump, unit: Measure.m, qty: 50 }],
        },
        'user-1',
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'PIECE_UNIT_IMMUTABLE' }),
    });
  });

  it('rejects nonexistent mediaAssetId with 400 INVALID_MEDIA_ASSET before writing', async () => {
    tx.mediaAsset.findMany.mockResolvedValue([]);

    await expect(
      service.create(
        {
          no: 'INW-BAD-MED',
          grd: '2026-12-28',
          supplier: 'Test Mill',
          billUnit: Measure.kg,
          billQty: 20,
          fabrics: [{ id: 'f1', name: 'Dot Net', price: 200, mediaAssetId: 'missing-media' }],
          pieces: [{ fabricId: 'f1', type: PieceType.Lump, qty: 20 }],
        },
        'user-1',
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_MEDIA_ASSET' }),
    });
    expect(tx.inward.create).not.toHaveBeenCalled();
  });

  it('keeps summary.usedQty and summary.availableQty unit-separated on mixed-unit inwards', async () => {
    const grd = new Date('2026-12-28T00:00:00.000Z');
    tx.inward.findUnique.mockResolvedValue({
      id: 'inw-mix',
      no: 'INW-MIX',
      grd,
      supplier: 'Mix Mill',
      supplierLocation: null,
      transport: null,
      lrNo: null,
      lot: null,
      billNo: null,
      billDate: null,
      billAmount: 50000,
      billUnit: Measure.kg,
      billQty: 100,
      kind: InwardKind.purchase,
      status: InwardStatus.ACTIVE,
      productionId: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: grd,
      updatedAt: grd,
      fabrics: [
        { id: 'fab-kg', name: 'Cotton KG', price: 200, colour: null, gsm: null, width: null, imageUrl: null, mediaAssetId: null, sortOrder: 0 },
        { id: 'fab-m', name: 'Lining M', price: 80, colour: null, gsm: null, width: null, imageUrl: null, mediaAssetId: null, sortOrder: 1 },
      ],
      pieces: [
        { id: 'pc-1', code: null, sno: 1, fabricId: 'fab-kg', type: PieceType.Lump, unit: Measure.kg, qty: 100, usedQty: 25, rate: 200, colour: null, parcelNo: null, layQty: null, altQty: null, altMeasure: null, remarks: null, isCancelled: false },
        { id: 'pc-2', code: null, sno: 2, fabricId: 'fab-m', type: PieceType.Roll, unit: Measure.m, qty: 300, usedQty: 50, rate: 80, colour: null, parcelNo: null, layQty: null, altQty: null, altMeasure: null, remarks: null, isCancelled: false },
      ],
    });

    const result = await service.findOne('inw-mix');
    expect(result.summary.totalKg).toBe(100);
    expect(result.summary.usedKg).toBe(25);
    expect(result.summary.availableKg).toBe(75);
    expect(result.summary.totalM).toBe(300);
    expect(result.summary.usedM).toBe(50);
    expect(result.summary.availableM).toBe(250);
    expect(result.summary.usedQty).toBe(25);
    expect(result.summary.availableQty).toBe(75);
    expect(result.summary.hasUsedPieces).toBe(true);
  });
});
