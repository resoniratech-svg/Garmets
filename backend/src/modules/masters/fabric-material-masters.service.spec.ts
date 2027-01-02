import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Measure, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FabricMaterialMastersService } from './fabric-material-masters.service';

describe('FabricMaterialMastersService', () => {
  let service: FabricMaterialMastersService;
  let prismaMock: {
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
    supplier: { findFirst: jest.Mock };
    mediaAsset: { findUnique: jest.Mock };
    fabricMaster: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
    rawMaterial: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
  };

  beforeEach(() => {
    prismaMock = {
      $transaction: jest.fn((cbOrArr: unknown) => {
        if (typeof cbOrArr === 'function') {
          return (cbOrArr as (tx: typeof prismaMock) => Promise<unknown>)(
            prismaMock,
          );
        }
        return Promise.all(cbOrArr as Promise<unknown>[]);
      }),
      $queryRaw: jest.fn().mockResolvedValue([]),
      supplier: { findFirst: jest.fn() },
      mediaAsset: { findUnique: jest.fn() },
      fabricMaster: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      rawMaterial: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
    };
    service = new FabricMaterialMastersService(
      prismaMock as unknown as PrismaService,
    );
  });

  it('rejects invalid supplierId with 400 INVALID_SUPPLIER_REFERENCE', async () => {
    prismaMock.supplier.findFirst.mockResolvedValue(null);

    await expect(
      service.createFabric({
        name: 'Dot Net',
        purchaseUnit: Measure.kg,
        purchaseRate: 200,
        supplierId: 'missing-sup',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_SUPPLIER_REFERENCE' }),
    });
    expect(prismaMock.supplier.findFirst).toHaveBeenCalledWith({
      where: { id: 'missing-sup', isActive: true },
      select: { id: true },
    });
    expect(prismaMock.fabricMaster.create).not.toHaveBeenCalled();
  });

  it('rejects invalid mediaAssetId with 400 INVALID_MEDIA_ASSET', async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null);

    await expect(
      service.createFabric({
        name: 'Dot Net',
        purchaseUnit: Measure.kg,
        purchaseRate: 200,
        mediaAssetId: 'missing-med',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_MEDIA_ASSET' }),
    });
    expect(prismaMock.fabricMaster.create).not.toHaveBeenCalled();
  });

  it('maps P2002 on duplicate FabricMaster name to 409 ConflictException', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });
    prismaMock.fabricMaster.create.mockRejectedValue(p2002);

    await expect(
      service.createFabric({
        name: 'Dot Net',
        purchaseUnit: Measure.kg,
        purchaseRate: 200,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException when updating missing RawMaterial', async () => {
    prismaMock.rawMaterial.findUnique.mockResolvedValue(null);

    await expect(
      service.updateMaterial('missing-mat', { rate: 50 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('serializes Decimal fields on RawMaterial create', async () => {
    prismaMock.rawMaterial.create.mockResolvedValue({
      id: 'mat-1',
      name: 'Pearl Button',
      nameNormalized: 'pearl button',
      unit: 'gross',
      rate: '120.50',
      stockQty: '10.500',
      isActive: true,
    });

    const res = await service.createMaterial({
      name: 'Pearl Button',
      unit: 'gross',
      rate: 120.5,
      stockQty: 10.5,
    });

    expect(res.rate).toBe(120.5);
    expect(res.stockQty).toBe(10.5);
  });

  it('rejects BadRequestException on invalid mediaAssetId during FabricMaster update', async () => {
    prismaMock.fabricMaster.findUnique.mockResolvedValue({
      id: 'fab-1',
      name: 'Dot Net',
    });
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null);

    await expect(
      service.updateFabric('fab-1', { mediaAssetId: 'missing-med' }),
    ).rejects.toThrow(BadRequestException);
  });
});
