import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InwardStatus, Measure, Prisma, PurchaseOrderStatus } from '@prisma/client';

const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

export interface IncomingReceiptFabric {
  id?: string;
  name: string;
  colour?: string | null;
}

export interface IncomingReceiptPiece {
  fabricId: string;
  qty: number;
  unit?: Measure;
  colour?: string | null;
}

function matchPoItem<
  T extends {
    id: string;
    fabricNameNormalized: string;
    colour: string | null;
    unit: Measure;
  },
>(
  items: T[],
  fabricNameNorm: string,
  colourNorm: string,
  unit: Measure,
): T | undefined {
  if (colourNorm) {
    const exact = items.find(
      (i) =>
        i.fabricNameNormalized === fabricNameNorm &&
        norm(i.colour) === colourNorm &&
        i.unit === unit,
    );
    if (exact) return exact;
  }
  return items.find(
    (i) =>
      i.fabricNameNormalized === fabricNameNorm &&
      !norm(i.colour) &&
      i.unit === unit,
  ) ?? items.find(
    (i) => i.fabricNameNormalized === fabricNameNorm && i.unit === unit,
  );
}

/**
 * Compute per-item received quantities from a list of ACTIVE inwards.
 * Strictly separates kg and m (never combines different units).
 */
export function computeItemReceivedMap(
  items: Array<{
    id: string;
    fabricNameNormalized: string;
    colour: string | null;
    unit: Measure;
  }>,
  activeInwards: Array<{
    billUnit: Measure;
    fabrics: Array<{ id: string; nameNormalized: string; colour: string | null }>;
    pieces: Array<{
      fabricId: string;
      qty: Prisma.Decimal | number;
      unit: Measure | null;
      colour: string | null;
    }>;
  }>,
): Map<string, number> {
  const received = new Map<string, number>(items.map((i) => [i.id, 0]));

  for (const inw of activeInwards) {
    const fabById = new Map(inw.fabrics.map((f) => [f.id, f]));
    for (const piece of inw.pieces) {
      const fab = fabById.get(piece.fabricId);
      if (!fab) continue;
      const unit = piece.unit ?? inw.billUnit;
      const colourNorm = norm(piece.colour ?? fab.colour);
      const matched = matchPoItem(items, fab.nameNormalized, colourNorm, unit);
      if (!matched) continue;
      const prev = received.get(matched.id) ?? 0;
      received.set(matched.id, round3(prev + Number(piece.qty)));
    }
  }

  return received;
}

/**
 * Lock the PO row, verify it is not CANCELLED, and verify that the incoming
 * Inward's pieces match PO items and do not exceed remaining quantities.
 */
export async function validatePoReceiptTx(
  tx: Prisma.TransactionClient,
  purchaseOrderId: string,
  billUnit: Measure,
  fabrics: IncomingReceiptFabric[],
  pieces: IncomingReceiptPiece[],
  excludeInwardId?: string,
) {
  await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId} FOR UPDATE`;

  const po = await tx.purchaseOrder.findUnique({
    where: { id: purchaseOrderId },
    include: {
      items: true,
      inwards: {
        where: {
          status: InwardStatus.ACTIVE,
          ...(excludeInwardId ? { id: { not: excludeInwardId } } : {}),
        },
        include: { fabrics: true, pieces: { where: { isActive: true } } },
      },
    },
  });

  if (!po) {
    throw new NotFoundException({
      message: `Purchase Order "${purchaseOrderId}" was not found`,
      code: 'PO_NOT_FOUND',
    });
  }

  if (po.status === PurchaseOrderStatus.CANCELLED) {
    throw new ConflictException({
      message: `Cannot receive against cancelled Purchase Order "${po.poNo}"`,
      code: 'PO_CANCELLED',
    });
  }

  const currentReceived = computeItemReceivedMap(po.items, po.inwards);
  const fabById = new Map<string, IncomingReceiptFabric>();
  fabrics.forEach((f, idx) => {
    fabById.set(f.id ?? String(idx), f);
  });

  const incomingByItem = new Map<string, number>();

  for (const piece of pieces) {
    const fab = fabById.get(piece.fabricId);
    if (!fab) continue;
    const unit = piece.unit ?? billUnit;
    const fabNorm = norm(fab.name);
    const colourNorm = norm(piece.colour ?? fab.colour);
    const matched = matchPoItem(po.items, fabNorm, colourNorm, unit);

    if (!matched) {
      throw new BadRequestException({
        message: `Fabric "${fab.name}" (${unit}) does not match any item on Purchase Order "${po.poNo}"`,
        code: 'PO_ITEM_MISMATCH',
      });
    }

    const prev = incomingByItem.get(matched.id) ?? 0;
    incomingByItem.set(matched.id, round3(prev + Number(piece.qty)));
  }

  for (const item of po.items) {
    const incomingQty = incomingByItem.get(item.id) ?? 0;
    if (incomingQty <= 0) continue;
    const alreadyReceived = currentReceived.get(item.id) ?? 0;
    const remaining = round3(Number(item.qty) - alreadyReceived);
    if (incomingQty > remaining + 0.0005) {
      throw new BadRequestException({
        message: `Received quantity (${incomingQty} ${item.unit}) exceeds remaining PO quantity (${Math.max(0, remaining)} ${item.unit}) for "${item.fabricName}"`,
        code: 'PO_OVER_RECEIVE',
      });
    }
  }

  return po;
}

/**
 * Lock the PO row and atomically recalculate item receivedQty and PO status
 * from all remaining ACTIVE linked inwards. Preserves CANCELLED status if PO
 * itself was cancelled, and preserves all historical inward/cancellation rows.
 */
export async function recalculatePurchaseOrderTx(
  tx: Prisma.TransactionClient,
  purchaseOrderId: string,
) {
  await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${purchaseOrderId} FOR UPDATE`;

  const po = await tx.purchaseOrder.findUnique({
    where: { id: purchaseOrderId },
    include: {
      items: true,
      inwards: {
        orderBy: [{ createdAt: 'desc' }],
        include: { fabrics: true, pieces: { where: { isActive: true } } },
      },
    },
  });

  if (!po) return null;

  const activeInwards = po.inwards.filter((i) => i.status === InwardStatus.ACTIVE);
  const receivedMap = computeItemReceivedMap(po.items, activeInwards);

  for (const item of po.items) {
    const nextReceived = receivedMap.get(item.id) ?? 0;
    await tx.purchaseOrderItem.update({
      where: { id: item.id },
      data: { receivedQty: nextReceived },
    });
  }

  let nextStatus: PurchaseOrderStatus;
  if (po.status === PurchaseOrderStatus.CANCELLED) {
    nextStatus = PurchaseOrderStatus.CANCELLED;
  } else if (activeInwards.length === 0) {
    nextStatus = PurchaseOrderStatus.ORDERED;
  } else {
    const allReceived = po.items.every(
      (item) => (receivedMap.get(item.id) ?? 0) >= Number(item.qty) - 0.0005,
    );
    const anyReceived = po.items.some((item) => (receivedMap.get(item.id) ?? 0) > 0);
    if (allReceived) {
      nextStatus = PurchaseOrderStatus.RECEIVED;
    } else if (anyReceived) {
      nextStatus = PurchaseOrderStatus.PARTIALLY_RECEIVED;
    } else {
      nextStatus = PurchaseOrderStatus.ORDERED;
    }
  }

  const latestActive = activeInwards[0] ?? null;

  return tx.purchaseOrder.update({
    where: { id: purchaseOrderId },
    data: {
      status: nextStatus,
      linkedInwardId: latestActive ? latestActive.id : null,
      linkedInwardNo: latestActive ? latestActive.no : null,
    },
    include: {
      items: true,
      inwards: {
        orderBy: [{ createdAt: 'desc' }],
        select: {
          id: true,
          no: true,
          grd: true,
          status: true,
          billQty: true,
          billUnit: true,
          cancelledAt: true,
          cancelReason: true,
        },
      },
    },
  });
}
