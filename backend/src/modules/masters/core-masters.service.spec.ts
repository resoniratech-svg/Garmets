import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CoreMastersService } from './core-masters.service';

describe('CoreMastersService', () => {
  let service: CoreMastersService;
  let prismaMock: {
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
    productCategory: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
    productType: {
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    sizeMaster: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    transport: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    supplier: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    jobWorkUnit: {
      create: jest.Mock;
    };
    customer: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
  };

  beforeEach(() => {
    prismaMock = {
      $transaction: jest.fn((cbOrArray: unknown) => {
        if (typeof cbOrArray === 'function') {
          return (cbOrArray as (tx: typeof prismaMock) => Promise<unknown>)(
            prismaMock,
          );
        }
        return Promise.all(cbOrArray as Promise<unknown>[]);
      }),
      $queryRaw: jest.fn().mockResolvedValue([]),
      productCategory: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      productType: {
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      sizeMaster: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      transport: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      supplier: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      jobWorkUnit: {
        create: jest.fn(),
      },
      customer: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
    };
    service = new CoreMastersService(prismaMock as unknown as PrismaService);
  });

  it('rejects duplicate product types within the same category', async () => {
    await expect(
      service.createCategory({
        name: 'SHIRTS',
        types: [{ name: 'Formal' }, { name: 'formal' }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.productCategory.create).not.toHaveBeenCalled();
  });

  it('maps P2002 on duplicate category name to 409 ConflictException', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });
    prismaMock.productCategory.create.mockRejectedValue(p2002);

    await expect(
      service.createCategory({ name: 'SHIRTS' }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException when updating a missing size', async () => {
    prismaMock.sizeMaster.findUnique.mockResolvedValue(null);
    await expect(
      service.updateSize('missing-id', { name: 'XXL' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('serializes Decimal fields on Transport create', async () => {
    prismaMock.transport.create.mockResolvedValue({
      id: 'tr-1',
      name: 'KPN Travels',
      nameNormalized: 'kpn travels',
      code: 'TR-01',
      chargePerKg: '12.50',
      fixedParcelRate: '250.00',
      isActive: true,
    });

    const res = await service.createTransport({
      name: 'KPN Travels',
      code: 'TR-01',
      chargePerKg: 12.5,
      fixedParcelRate: 250,
    });

    expect(res.chargePerKg).toBe(12.5);
    expect(res.fixedParcelRate).toBe(250);
  });

  it('rejects Supplier creation with invalid transportId', async () => {
    prismaMock.transport.findUnique.mockResolvedValue(null);

    await expect(
      service.createSupplier({
        name: 'Sri Mills',
        transportId: 'bad-tr-id',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.supplier.create).not.toHaveBeenCalled();
  });

  it('trims and filters blank workTypes on JobWorkUnit creation', async () => {
    prismaMock.jobWorkUnit.create.mockResolvedValue({
      id: 'jwu-1',
      unitName: 'Unit A',
      workTypes: ['Stitching', 'Checking'],
    });

    await service.createJobWorkUnit({
      unitName: 'Unit A',
      workTypes: [' Stitching ', '', 'Checking'],
    });

    expect(prismaMock.jobWorkUnit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workTypes: ['Stitching', 'Checking'],
        }),
      }),
    );
  });

  it('maps Customer.transport to transportName and exposes transport in serialized responses', async () => {
    prismaMock.customer.create.mockResolvedValue({
      id: 'cust-1',
      name: 'Metro Apparels',
      nameNormalized: 'metro apparels',
      transportName: 'KPN Travels',
      isActive: true,
    });

    const created = await service.createCustomer({
      name: 'Metro Apparels',
      transport: 'KPN Travels',
    });

    expect(prismaMock.customer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ transportName: 'KPN Travels' }),
      }),
    );
    expect(created.transport).toBe('KPN Travels');
    expect(created.transportName).toBe('KPN Travels');
  });

  it('locks category row inside $transaction during updateCategory', async () => {
    prismaMock.productCategory.findUnique.mockResolvedValue(null);
    await expect(
      service.updateCategory('missing-cat', { name: 'Shirts' }),
    ).rejects.toThrow(NotFoundException);
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
