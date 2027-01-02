import {
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductionPersonType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PeopleService } from './people.service';

describe('PeopleService', () => {
  let service: PeopleService;
  let prismaMock: {
    $transaction: jest.Mock;
    employeeProfile: { findFirst: jest.Mock };
    jobWorkUnit: { findFirst: jest.Mock };
    productionPerson: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
    vendorRate: {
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
      employeeProfile: { findFirst: jest.fn() },
      jobWorkUnit: { findFirst: jest.fn() },
      productionPerson: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      vendorRate: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
    };
    service = new PeopleService(prismaMock as unknown as PrismaService);
  });

  it('deduplicates sections on createPerson', async () => {
    prismaMock.productionPerson.create.mockResolvedValue({
      id: 'per-1',
      name: 'Ramesh',
      type: ProductionPersonType.outside,
      sections: ['cutting', 'stitching'],
      active: true,
    });

    await service.createPerson({
      name: 'Ramesh',
      type: ProductionPersonType.outside,
      sections: ['cutting', 'stitching', 'cutting'],
    });

    expect(prismaMock.productionPerson.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sections: ['cutting', 'stitching'],
        }),
      }),
    );
  });

  it('rejects invalid employeeProfileId with 400 INVALID_EMPLOYEE_REFERENCE', async () => {
    prismaMock.employeeProfile.findFirst.mockResolvedValue(null);

    await expect(
      service.createPerson({
        name: 'Ramesh',
        type: ProductionPersonType.inhouse,
        sections: ['cutting'],
        employeeProfileId: '00000000-0000-0000-0000-000000000001',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_EMPLOYEE_REFERENCE' }),
    });
    expect(prismaMock.productionPerson.create).not.toHaveBeenCalled();
  });

  it('rejects invalid jobWorkUnitId with 400 INVALID_JOB_UNIT_REFERENCE', async () => {
    prismaMock.jobWorkUnit.findFirst.mockResolvedValue(null);

    await expect(
      service.createPerson({
        name: 'Ravi Prints',
        type: ProductionPersonType.outside,
        sections: ['printing'],
        jobWorkUnitId: 'missing-jwu',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_JOB_UNIT_REFERENCE' }),
    });
  });

  it('maps P2002 on duplicate Person name to 409 ConflictException', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });
    prismaMock.productionPerson.create.mockRejectedValue(p2002);

    await expect(
      service.createPerson({
        name: 'Ramesh',
        type: ProductionPersonType.outside,
        sections: ['cutting'],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid personId on VendorRate with 400 INVALID_PERSON_REFERENCE', async () => {
    prismaMock.productionPerson.findFirst.mockResolvedValue(null);

    await expect(
      service.createVendorRate({
        vendor: 'Ravi Prints',
        chargeKey: 'printing',
        rate: 15,
        personId: 'missing-per',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_PERSON_REFERENCE' }),
    });
  });

  it('serializes Decimal rate on VendorRate create and throws NotFoundException on missing IDs', async () => {
    prismaMock.vendorRate.create.mockResolvedValue({
      id: 'vr-1',
      vendor: 'Ravi Prints',
      chargeKey: 'printing',
      rate: '18.50',
      basis: 'per_piece',
      isActive: true,
    });

    const res = await service.createVendorRate({
      vendor: 'Ravi Prints',
      chargeKey: 'printing',
      rate: 18.5,
    });
    expect(res.rate).toBe(18.5);

    prismaMock.productionPerson.findUnique.mockResolvedValue(null);
    prismaMock.vendorRate.findUnique.mockResolvedValue(null);
    await expect(service.getPerson('missing')).rejects.toThrow(NotFoundException);
    await expect(service.getVendorRate('missing')).rejects.toThrow(NotFoundException);
  });
});
