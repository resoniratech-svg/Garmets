import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { BomChargeSection, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BomStylesService } from './bom-styles.service';

describe('BomStylesService', () => {
  let service: BomStylesService;
  let prismaMock: {
    $transaction: jest.Mock;
    productCategory: { findFirst: jest.Mock };
    productType: { findFirst: jest.Mock };
    fabricMaster: { findFirst: jest.Mock };
    sizeMaster: { findMany: jest.Mock };
    rawMaterial: { findMany: jest.Mock };
    style: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
    bomTemplate: {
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
      productCategory: { findFirst: jest.fn() },
      productType: { findFirst: jest.fn() },
      fabricMaster: { findFirst: jest.fn() },
      sizeMaster: { findMany: jest.fn() },
      rawMaterial: { findMany: jest.fn() },
      style: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      bomTemplate: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
    };
    service = new BomStylesService(prismaMock as unknown as PrismaService);
  });

  it('computes BOM A+B+C costSummary and size-wise landingPrice when overrides are omitted', async () => {
    prismaMock.bomTemplate.create.mockResolvedValue({
      id: 'bom-1',
      name: 'Formal Shirt BOM',
      styleId: null,
      styleName: 'Urban Check',
      styleNo: 'S 290',
      brand: 'Garments',
      productCategory: 'Mens Wear',
      productType: 'Formal Shirts',
      productCategoryId: null,
      productTypeId: null,
      fabricType: 'Woven',
      fabricMasterId: null,
      fabricRate: '200.00',
      isActive: true,
      createdAt: new Date('2026-12-28T00:00:00Z'),
      updatedAt: new Date('2026-12-28T00:00:00Z'),
      materials: [
        { id: 'm1', bomTemplateId: 'bom-1', rawMaterialId: null, name: 'Buttons', qty: '7.000', unit: 'pcs', rate: '1.50', sortOrder: 0 },
      ],
      charges: [
        { id: 'c1', bomTemplateId: 'bom-1', chargeSection: BomChargeSection.JOB_WORK, name: 'Stitching', qty: '1.000', rate: '40.00', sortOrder: 0 },
        { id: 'c2', bomTemplateId: 'bom-1', chargeSection: BomChargeSection.ADDITIONAL, name: 'Packing', qty: '1.000', rate: '5.50', sortOrder: 0 },
      ],
      sizePrices: [
        { id: 's1', bomTemplateId: 'bom-1', sizeLabel: 'S.M.L.XL', fabAvg: '1.5000', rmCost: null, abcAmount: null, landingPrice: null, sortOrder: 0 },
      ],
    });

    const res = await service.createBom({
      name: 'Formal Shirt BOM',
      fabricRate: 200,
      materials: [{ name: 'Buttons', qty: 7, unit: 'pcs', rate: 1.5 }],
      jobWorkCharges: [{ name: 'Stitching', qty: 1, rate: 40 }],
      additionalCharges: [{ name: 'Packing', qty: 1, rate: 5.5 }],
      sizePrices: [{ sizeLabel: 'S.M.L.XL', fabAvg: 1.5 }],
    });

    expect(res.costSummary).toEqual({
      materialTotalCost: 10.5,
      jobWorkTotalCharges: 40,
      totalAdditionalCharges: 5.5,
      grandTotalABC: 56,
    });
    expect(res.sizePrices[0]).toMatchObject({
      fabAvg: 1.5,
      rmCost: 300,
      abcAmount: 56,
      landingPrice: 356,
    });
  });

  it('rejects Style creation with invalid productCategoryId (400 INVALID_CATEGORY_REFERENCE)', async () => {
    prismaMock.productCategory.findFirst.mockResolvedValue(null);

    await expect(
      service.createStyle({
        styleName: 'Urban',
        styleNo: 'S-1',
        product: 'Shirts',
        fabric: 'Cotton',
        productCategoryId: 'bad-cat',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_CATEGORY_REFERENCE' }),
    });
    expect(prismaMock.style.create).not.toHaveBeenCalled();
  });

  it('rejects Style creation with invalid sizeMasterId (400 INVALID_SIZE_REFERENCE)', async () => {
    prismaMock.sizeMaster.findMany.mockResolvedValue([]);

    await expect(
      service.createStyle({
        styleName: 'Urban',
        styleNo: 'S-1',
        product: 'Shirts',
        fabric: 'Cotton',
        sizeGroups: [{ sizeMasterId: 'bad-size', label: 'S-XL', sizes: ['S'], fabricPerPiece: 0.5 }],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_SIZE_REFERENCE' }),
    });
  });

  it('rejects duplicate styleNo + pattern on Style creation with 409 ConflictException', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });
    prismaMock.style.create.mockRejectedValue(p2002);

    await expect(
      service.createStyle({
        styleName: 'Urban',
        styleNo: 'S-1',
        product: 'Shirts',
        fabric: 'Cotton',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects duplicate rows within the same importStyles batch (400 DUPLICATE_IMPORT_ROW)', async () => {
    await expect(
      service.importStyles({
        rows: [
          { styleName: 'A', styleNo: 'TRN 100', product: 'Shirt', fabric: 'Cotton', pattern: 'Check' },
          { styleName: 'A2', styleNo: 'trn100', product: 'Shirt', fabric: 'Cotton', pattern: 'check' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when fetching a missing Style or BOM', async () => {
    prismaMock.style.findUnique.mockResolvedValue(null);
    prismaMock.bomTemplate.findUnique.mockResolvedValue(null);

    await expect(service.getStyle('missing')).rejects.toThrow(NotFoundException);
    await expect(service.getBom('missing')).rejects.toThrow(NotFoundException);
  });

  it('omits raw bomItems from serializeStyle and exposes formatted bom[]', async () => {
    prismaMock.style.findUnique.mockResolvedValue({
      id: 'st-1',
      styleName: 'Urban',
      styleNo: 'S-1',
      product: 'Shirt',
      fabric: 'Cotton',
      fabricPerPiece: '1.250',
      inHousePerPiece: null,
      outsidePerPiece: null,
      sizeGroups: [],
      bomItems: [
        {
          id: 'bi-1',
          styleId: 'st-1',
          rawMaterialId: null,
          item: 'Button',
          qtyPerPiece: '7.0000',
          unit: 'pcs',
          rate: '1.50',
          consumeUnit: null,
          conversionFactor: null,
          availableStock: null,
          sortOrder: 0,
        },
      ],
      processCharges: [{ id: 'pc-1', styleId: 'st-1', key: 'stitching', label: 'Stitching', enabled: true, rate: '25.00', basis: 'per_piece', doneBy: 'own', vendor: null, effectiveDate: null, sortOrder: 0 }],
    });

    const res = await service.getStyle('st-1');
    expect('bomItems' in res).toBe(false);
    expect(res.bom).toHaveLength(1);
    expect(res.bom[0]).toMatchObject({ item: 'Button', qtyPerPiece: 7, rate: 1.5 });
    expect(res.processCharges[0].rate).toBe(25);
  });
});
