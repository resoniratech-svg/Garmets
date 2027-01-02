import { BadRequestException, ConflictException } from '@nestjs/common';
import { InwardStatus, Measure, PurchaseOrderStatus } from '@prisma/client';
import {
  computeItemReceivedMap,
  validatePoReceiptTx,
} from './po-reconciliation.helper';

describe('po-reconciliation.helper', () => {
  const items = [
    {
      id: 'item-kg',
      fabricNameNormalized: 'dot net',
      colour: 'Black',
      unit: Measure.kg,
      qty: 100,
    },
    {
      id: 'item-m',
      fabricNameNormalized: 'dot net',
      colour: 'Black',
      unit: Measure.m,
      qty: 200,
    },
  ];

  it('computes item-level received quantities separately for kg and m without combining units', () => {
    const activeInwards = [
      {
        billUnit: Measure.kg,
        fabrics: [{ id: 'f1', nameNormalized: 'dot net', colour: 'Black' }],
        pieces: [
          { fabricId: 'f1', qty: 40, unit: Measure.kg, colour: 'Black' },
          { fabricId: 'f1', qty: 75, unit: Measure.m, colour: 'Black' },
        ],
      },
    ];

    const map = computeItemReceivedMap(items, activeInwards);
    expect(map.get('item-kg')).toBe(40);
    expect(map.get('item-m')).toBe(75);
  });

  it('rejects over-receiving beyond remaining PO item quantity', async () => {
    const mockTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'po-1' }]),
      purchaseOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'po-1',
          poNo: 'PO-0001',
          status: PurchaseOrderStatus.PARTIALLY_RECEIVED,
          items,
          inwards: [
            {
              status: InwardStatus.ACTIVE,
              billUnit: Measure.kg,
              fabrics: [{ id: 'f1', nameNormalized: 'dot net', colour: 'Black' }],
              pieces: [{ fabricId: 'f1', qty: 70, unit: Measure.kg, colour: 'Black' }],
            },
          ],
        }),
      },
    } as any;

    await expect(
      validatePoReceiptTx(
        mockTx,
        'po-1',
        Measure.kg,
        [{ id: 'fab-1', name: 'Dot Net', colour: 'Black' }],
        [{ fabricId: 'fab-1', qty: 35, unit: Measure.kg, colour: 'Black' }],
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects receiving against a CANCELLED PO', async () => {
    const mockTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'po-1' }]),
      purchaseOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'po-1',
          poNo: 'PO-0001',
          status: PurchaseOrderStatus.CANCELLED,
          items,
          inwards: [],
        }),
      },
    } as any;

    await expect(
      validatePoReceiptTx(
        mockTx,
        'po-1',
        Measure.kg,
        [{ id: 'fab-1', name: 'Dot Net', colour: 'Black' }],
        [{ fabricId: 'fab-1', qty: 10, unit: Measure.kg, colour: 'Black' }],
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('excludes the current inward when validating a PATCH update (excludeInwardId)', async () => {
    const mockTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'po-1' }]),
      purchaseOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'po-1',
          poNo: 'PO-0001',
          status: PurchaseOrderStatus.PARTIALLY_RECEIVED,
          items,
          inwards: [], // excluded inward-1 (40 kg) is not in remaining active inwards
        }),
      },
    } as any;

    // Editing inward-1 from 40 kg to 60 kg against 100 kg PO should succeed
    await expect(
      validatePoReceiptTx(
        mockTx,
        'po-1',
        Measure.kg,
        [{ id: 'fab-1', name: 'Dot Net', colour: 'Black' }],
        [{ fabricId: 'fab-1', qty: 60, unit: Measure.kg, colour: 'Black' }],
        'inward-1',
      ),
    ).resolves.toBeDefined();

    // Editing inward-1 to 110 kg against 100 kg PO should fail
    await expect(
      validatePoReceiptTx(
        mockTx,
        'po-1',
        Measure.kg,
        [{ id: 'fab-1', name: 'Dot Net', colour: 'Black' }],
        [{ fabricId: 'fab-1', qty: 110, unit: Measure.kg, colour: 'Black' }],
        'inward-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
