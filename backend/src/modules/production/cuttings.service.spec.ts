import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { CuttingStatus, ProductionPersonType, UserRole } from '@prisma/client';
import { CuttingsService } from './cuttings.service';

describe('CuttingsService (Unit)', () => {
  let service: CuttingsService;
  let txMock: any;
  let prismaMock: any;

  const superUser: any = {
    id: 'u-sa',
    role: UserRole.SUPER_ADMIN,
    modules: [],
    stages: [],
  };
  const cuttingEmployee: any = {
    id: 'u-emp',
    role: UserRole.EMPLOYEE,
    modules: [],
    stages: ['CUTTING'],
  };
  const stitchingEmployee: any = {
    id: 'u-st',
    role: UserRole.EMPLOYEE,
    modules: [],
    stages: ['STITCHING'],
  };

  beforeEach(() => {
    txMock = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      production: { findUnique: jest.fn() },
      productionCutting: {
        aggregate: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      productionPerson: { findUnique: jest.fn() },
      style: { findUnique: jest.fn() },
      cuttingNote: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    };
    prismaMock = {
      $transaction: jest.fn(async (arg: any) =>
        typeof arg === 'function' ? arg(txMock) : Promise.all(arg),
      ),
      production: txMock.production,
      productionCutting: txMock.productionCutting,
      cuttingNote: { findMany: jest.fn() },
    };
    service = new CuttingsService(prismaMock);
  });

  const makeCutting = (overrides: Partial<any> = {}) => ({
    id: 'cut-1',
    productionId: 'prod-1',
    no: 1,
    isEndBits: false,
    colour: 'Black',
    styleId: null,
    styleSnapshot: { styleName: 'Polo', styleId: 'P1', product: 'T-Shirts' },
    sizeGrid: [
      { size: 'M', value: 2 },
      { size: 'L', value: 3 },
    ],
    sizeGroups: null,
    layMarkingAvg: 2.5,
    fabricToUse: 50,
    bom: [],
    charges: {},
    personId: 'per-1',
    person: { id: 'per-1', name: 'Raju', type: ProductionPersonType.inhouse },
    status: CuttingStatus.notSent,
    form: null,
    notes: [],
    sendBackNote: null,
    sentAt: null,
    receivedAt: null,
    submittedAt: null,
    confirmedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  it('allows CUTTING employee and blocks non-CUTTING employee', () => {
    expect(() => service.assertCanAccessCutting(superUser)).not.toThrow();
    expect(() => service.assertCanAccessCutting(cuttingEmployee)).not.toThrow();
    expect(() => service.assertCanAccessCutting(stitchingEmployee)).toThrow(
      ForbiddenException,
    );
  });

  it('rejects duplicate sizes in sizeGrid and duplicate size across sizeGroups', async () => {
    txMock.production.findUnique.mockResolvedValue({ id: 'prod-1', no: 'P-0001', closedAt: null });
    txMock.productionCutting.aggregate.mockResolvedValue({ _max: { no: 0 } });

    await expect(
      service.addCutting('prod-1', {
        sizeGrid: [
          { size: 'M', value: 1 },
          { size: 'm', value: 2 },
        ],
        layMarkingAvg: 2,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.addCutting('prod-1', {
        sizeGrid: [
          { size: 'M', value: 1 },
          { size: 'L', value: 2 },
        ],
        sizeGroups: [
          { name: 'Boys', sizes: ['M'] },
          { name: 'Men', sizes: ['M', 'L'] },
        ],
        layMarkingAvg: 2,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows any active ProductionPerson on sendCutting regardless of sections[]', async () => {
    txMock.production.findUnique.mockResolvedValue({ id: 'prod-1', no: 'P-0001', closedAt: null });
    txMock.productionCutting.findFirst.mockResolvedValue(makeCutting());
    txMock.productionPerson.findUnique.mockResolvedValue({
      id: 'per-1',
      name: 'Tailor',
      active: true,
      sections: ['stitching'],
    });
    txMock.productionCutting.update.mockResolvedValue(
      makeCutting({ status: CuttingStatus.sent, sentAt: new Date() }),
    );

    const res = await service.sendCutting('prod-1', 'cut-1');
    expect(res.status).toBe(CuttingStatus.sent);
  });

  it('validates cuttingQty === sum(cutBySize.pcs) on submitCutting', async () => {
    txMock.production.findUnique.mockResolvedValue({ id: 'prod-1', no: 'P-0001', closedAt: null });
    txMock.productionCutting.findFirst.mockResolvedValue(
      makeCutting({ status: CuttingStatus.received }),
    );

    await expect(
      service.submitCutting(
        'prod-1',
        'cut-1',
        {
          rollWeight: 25,
          layMarkingQty: 5,
          onePcAvg: 0.5,
          layQty: 10,
          cuttingQty: 50,
          consumedFabric: 24,
          balance: 1,
          cutBySize: [
            { size: 'M', pcs: 20 },
            { size: 'L', pcs: 25 }, // 45 != 50
          ],
        },
        cuttingEmployee,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid state transitions (recall from received, delete from sent)', async () => {
    txMock.production.findUnique.mockResolvedValue({ id: 'prod-1', no: 'P-0001', closedAt: null });
    txMock.productionCutting.findFirst.mockResolvedValue(
      makeCutting({ status: CuttingStatus.received }),
    );

    await expect(service.recallCutting('prod-1', 'cut-1')).rejects.toThrow(
      ConflictException,
    );
    await expect(service.deleteCutting('prod-1', 'cut-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('computes cuttingSummary matching frontend flow.ts rules', async () => {
    prismaMock.production.findUnique.mockResolvedValue({
      id: 'prod-1',
      takes: [{ qty: 100, rate: 200 }],
      balanceReturns: [{ qty: 2 }],
      cuttings: [
        {
          id: 'c1',
          no: 1,
          isEndBits: false,
          status: CuttingStatus.confirmed,
          fabricToUse: 60,
          form: { rollWeight: 60, consumedFabric: 58, balance: 2 },
        },
        {
          id: 'c2',
          no: 2,
          isEndBits: false,
          status: CuttingStatus.submitted,
          fabricToUse: 40,
          form: { rollWeight: 38, consumedFabric: 37, balance: 1 },
        },
      ],
    });

    const summary = await service.getCuttingSummary('prod-1');
    expect(summary).toEqual({
      fabricIssued: 100,
      sumRollWeight: 98,
      notGiven: 2,
      sumConsumed: 95,
      sumBalance: 3,
      endBits: 5,
      returned: 2,
      plannedEndBits: 0,
      openCuttings: 0,
      endBitsAvailable: 3,
    });
  });

  it('rejects end-bits cutting when openCuttings > 0 or endBitsAvailable <= 0', async () => {
    txMock.production.findUnique
      .mockResolvedValueOnce({ id: 'prod-1', no: 'P-0001', closedAt: null })
      .mockResolvedValueOnce({
        id: 'prod-1',
        takes: [{ qty: 50, rate: 200 }],
        balanceReturns: [],
        cuttings: [{ id: 'c1', no: 1, isEndBits: false, status: CuttingStatus.notSent, fabricToUse: 50, form: null }],
      });

    await expect(service.createEndBitsCutting('prod-1')).rejects.toThrow(
      ConflictException,
    );

    txMock.production.findUnique
      .mockResolvedValueOnce({ id: 'prod-1', no: 'P-0001', closedAt: null })
      .mockResolvedValueOnce({
        id: 'prod-1',
        takes: [{ qty: 50, rate: 200 }],
        balanceReturns: [],
        cuttings: [
          {
            id: 'c1',
            no: 1,
            isEndBits: false,
            status: CuttingStatus.confirmed,
            fabricToUse: 50,
            form: { rollWeight: 50, consumedFabric: 50, balance: 0 },
          },
        ],
      });

    await expect(service.createEndBitsCutting('prod-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejects balance return exceeding endBitsAvailable', async () => {
    txMock.production.findUnique
      .mockResolvedValueOnce({ id: 'prod-1', no: 'P-0001', closedAt: null })
      .mockResolvedValueOnce({
        id: 'prod-1',
        takes: [{ qty: 50, rate: 200 }],
        balanceReturns: [{ qty: 2 }],
        cuttings: [
          {
            id: 'c1',
            no: 1,
            isEndBits: false,
            status: CuttingStatus.confirmed,
            fabricToUse: 50,
            form: { rollWeight: 50, consumedFabric: 45, balance: 5 },
          },
        ],
      });

    await expect(
      service.returnEndBitsToStock('prod-1', { qty: 4 }, 'u-sa'),
    ).rejects.toThrow(ConflictException);
  });
});
