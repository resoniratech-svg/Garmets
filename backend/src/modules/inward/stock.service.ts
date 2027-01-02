import { Injectable, NotFoundException } from '@nestjs/common';
import { InwardStatus, PieceType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  StockFabricDetailQueryDto,
  StockMovementsQueryDto,
  StockSummaryQueryDto,
} from './dto/stock-query.dto';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  async getFabricSummaries(query: StockSummaryQueryDto) {
    const pieces = await this.prisma.inwardPiece.findMany({
      where: {
        isActive: true,
        isCancelled: false,
        ...(query.measure ? { unit: query.measure } : {}),
        inward: {
          status: InwardStatus.ACTIVE,
        },
        ...(query.search?.trim()
          ? {
              fabric: {
                name: { contains: query.search.trim(), mode: 'insensitive' },
              },
            }
          : {}),
      },
      include: {
        fabric: true,
        inward: {
          select: {
            id: true,
            no: true,
            grd: true,
            supplier: true,
            billUnit: true,
          },
        },
      },
      orderBy: [{ inward: { grd: 'asc' } }, { sno: 'asc' }],
    });

    const grouped = new Map<
      string,
      {
        stockKey: string;
        name: string;
        measure: string;
        totalReceived: number;
        totalUsed: number;
        availableQty: number;
        availableValue: number;
        piecesCount: number;
        availablePiecesCount: number;
        lumpsCount: number;
        rollsCount: number;
        inwards: Set<string>;
      }
    >();

    for (const piece of pieces) {
      const unit = piece.unit ?? piece.inward.billUnit;
      const stockKey = `${unit}:${piece.fabric.nameNormalized}`;
      const qty = Number(piece.qty);
      const usedQty = Number(piece.usedQty);
      const avail = round3(qty - usedQty);
      const rate = Number(piece.rate);

      let entry = grouped.get(stockKey);
      if (!entry) {
        entry = {
          stockKey,
          name: piece.fabric.name,
          measure: unit,
          totalReceived: 0,
          totalUsed: 0,
          availableQty: 0,
          availableValue: 0,
          piecesCount: 0,
          availablePiecesCount: 0,
          lumpsCount: 0,
          rollsCount: 0,
          inwards: new Set<string>(),
        };
        grouped.set(stockKey, entry);
      }

      const count = piece.pcsCount ?? 1;
      entry.totalReceived = round3(entry.totalReceived + qty);
      entry.totalUsed = round3(entry.totalUsed + usedQty);
      entry.availableQty = round3(entry.availableQty + avail);
      entry.availableValue = round2(entry.availableValue + avail * rate);
      entry.piecesCount += count;
      if (avail > 0) {
        entry.availablePiecesCount += count;
        if (piece.type === PieceType.Lump) {
          entry.lumpsCount += count;
        } else if (piece.type === PieceType.Roll) {
          entry.rollsCount += count;
        }
      }
      entry.inwards.add(piece.inward.id);
    }

    const items = Array.from(grouped.values())
      .filter((entry) => query.includeZero || entry.availableQty > 0)
      .map((entry) => ({
        stockKey: entry.stockKey,
        name: entry.name,
        measure: entry.measure,
        totalReceived: entry.totalReceived,
        totalUsed: entry.totalUsed,
        availableQty: entry.availableQty,
        availableValue: entry.availableValue,
        avgRate:
          entry.availableQty > 0
            ? round2(entry.availableValue / entry.availableQty)
            : 0,
        piecesCount: entry.piecesCount,
        availablePiecesCount: entry.availablePiecesCount,
        lumpsCount: entry.lumpsCount,
        rollsCount: entry.rollsCount,
        inwardCount: entry.inwards.size,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return items;
  }

  async getFabricByKey(rawKey: string, query?: StockFabricDetailQueryDto) {
    const stockKey = decodeURIComponent(rawKey).trim().toLowerCase();
    const colonIdx = stockKey.indexOf(':');
    if (colonIdx <= 0) {
      throw new NotFoundException({
        message: `Invalid stockKey "${rawKey}". Expected "<measure>:<fabricName>"`,
        code: 'STOCK_KEY_NOT_FOUND',
      });
    }

    const measure = stockKey.slice(0, colonIdx);
    const nameNormalized = stockKey.slice(colonIdx + 1);
    if (measure !== 'kg' && measure !== 'm') {
      throw new NotFoundException({
        message: `Invalid measure in stockKey "${rawKey}"`,
        code: 'STOCK_KEY_NOT_FOUND',
      });
    }

    const pieces = await this.prisma.inwardPiece.findMany({
      where: {
        isActive: true,
        isCancelled: false,
        unit: measure,
        ...(query?.pieceType ? { type: query.pieceType } : {}),
        inward: {
          status: InwardStatus.ACTIVE,
        },
        fabric: {
          isActive: true,
          nameNormalized,
        },
      },
      include: {
        fabric: true,
        inward: {
          select: {
            id: true,
            no: true,
            grd: true,
            supplier: true,
            billUnit: true,
          },
        },
      },
      orderBy: [{ inward: { grd: 'asc' } }, { sno: 'asc' }],
    });

    if (pieces.length === 0) {
      throw new NotFoundException({
        message: `No active stock found for "${stockKey}"`,
        code: 'STOCK_KEY_NOT_FOUND',
      });
    }

    let totalReceived = 0;
    let totalUsed = 0;
    let availableQty = 0;
    let availableValue = 0;

    const fifoPieces = pieces.map((p) => {
      const qty = Number(p.qty);
      const usedQty = Number(p.usedQty);
      const avail = round3(qty - usedQty);
      const rate = Number(p.rate);

      totalReceived = round3(totalReceived + qty);
      totalUsed = round3(totalUsed + usedQty);
      availableQty = round3(availableQty + avail);
      availableValue = round2(availableValue + avail * rate);

      return {
        id: p.id,
        code: p.code,
        inwardId: p.inward.id,
        inwardNo: p.inward.no,
        grd: p.inward.grd.toISOString().slice(0, 10),
        supplier: p.inward.supplier,
        sno: p.sno,
        type: p.type,
        unit: p.unit ?? p.inward.billUnit,
        colour: p.colour ?? p.fabric.colour,
        gsm: p.fabric.gsm,
        width: p.fabric.width,
        imageUrl: p.fabric.imageUrl,
        qty,
        usedQty,
        availableQty: avail,
        pcsCount: p.pcsCount ?? 1,
        rate,
        parcelNo: p.parcelNo,
        layQty: p.layQty !== null ? Number(p.layQty) : null,
        remarks: p.remarks,
      };
    });

    return {
      stockKey,
      name: pieces[0].fabric.name,
      measure,
      totalReceived,
      totalUsed,
      availableQty,
      availableValue,
      avgRate: availableQty > 0 ? round2(availableValue / availableQty) : 0,
      pieces: fifoPieces,
    };
  }

  async getMovements(query: StockMovementsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.StockMovementWhereInput = {
      ...(query.stockKey ? { stockKey: query.stockKey.trim().toLowerCase() } : {}),
      ...(query.inwardId ? { inwardId: query.inwardId } : {}),
      ...(query.movementType ? { movementType: query.movementType } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    return {
      items: items.map((m) => ({
        id: m.id,
        inwardId: m.inwardId,
        pieceId: m.pieceId,
        movementType: m.movementType,
        stockKey: m.stockKey,
        measure: m.measure,
        qtyDelta: Number(m.qtyDelta),
        unitRate: Number(m.unitRate),
        previousRate: m.previousRate !== null ? Number(m.previousRate) : null,
        referenceNo: m.referenceNo,
        note: m.note,
        createdById: m.createdById,
        createdAt: m.createdAt,
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async reconcile() {
    const [activePieces, movementSums] = await this.prisma.$transaction([
      this.prisma.inwardPiece.findMany({
        where: {
          isActive: true,
          isCancelled: false,
          inward: { status: InwardStatus.ACTIVE },
        },
        select: {
          qty: true,
          usedQty: true,
          unit: true,
          inward: { select: { billUnit: true } },
          fabric: { select: { nameNormalized: true } },
        },
      }),
      this.prisma.stockMovement.groupBy({
        by: ['stockKey', 'measure'],
        orderBy: [{ stockKey: 'asc' }, { measure: 'asc' }],
        _sum: { qtyDelta: true },
      }),
    ]);

    const pieceAvailableByKey = new Map<string, number>();
    for (const p of activePieces) {
      const unit = p.unit ?? p.inward.billUnit;
      const key = `${unit}:${p.fabric.nameNormalized}`;
      const avail = Number(p.qty) - Number(p.usedQty);
      pieceAvailableByKey.set(
        key,
        round3((pieceAvailableByKey.get(key) ?? 0) + avail),
      );
    }

    const ledgerByKey = new Map<string, number>();
    for (const row of movementSums) {
      const sum = Number(row._sum?.qtyDelta ?? 0);
      ledgerByKey.set(row.stockKey, round3((ledgerByKey.get(row.stockKey) ?? 0) + sum));
    }

    const allKeys = Array.from(
      new Set([...pieceAvailableByKey.keys(), ...ledgerByKey.keys()]),
    ).sort();

    const rows = allKeys.map((stockKey) => {
      const pieceAvailableQty = pieceAvailableByKey.get(stockKey) ?? 0;
      const ledgerQty = ledgerByKey.get(stockKey) ?? 0;
      const diff = round3(pieceAvailableQty - ledgerQty);
      return {
        stockKey,
        pieceAvailableQty,
        ledgerQty,
        diff,
        consistent: diff === 0,
      };
    });

    return {
      isConsistent: rows.every((r) => r.consistent),
      totalKeys: rows.length,
      discrepancies: rows.filter((r) => !r.consistent),
      rows,
    };
  }
}
