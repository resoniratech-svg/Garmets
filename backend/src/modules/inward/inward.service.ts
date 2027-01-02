import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InwardKind,
  InwardStatus,
  Measure,
  PieceType,
  Prisma,
  StockMovementType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  recalculatePurchaseOrderTx,
  validatePoReceiptTx,
} from '../masters/po-reconciliation.helper';
import { CancelInwardDto } from './dto/cancel-inward.dto';
import { CreateInwardDto } from './dto/create-inward.dto';
import { InwardQueryDto } from './dto/inward-query.dto';
import { UpdateInwardDto } from './dto/update-inward.dto';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeOptional(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function toDateOnly(isoDate: string): Date {
  return new Date(`${isoDate.slice(0, 10)}T00:00:00.000Z`);
}

function formatDateOnly(date: Date | null | undefined): string | null {
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

const INWARD_INCLUDE = {
  fabrics: {
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' as const },
  },
  pieces: {
    where: { isActive: true },
    orderBy: { sno: 'asc' as const },
  },
};

type InwardWithRelations = Prisma.InwardGetPayload<{
  include: typeof INWARD_INCLUDE;
}>;

@Injectable()
export class InwardService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateInwardDto, userId: string) {
    const no = dto.no.trim();
    const noNormalized = normalizeKey(no);
    const supplier = dto.supplier.trim();
    const supplierNormalized = normalizeKey(supplier);
    const billNo = normalizeOptional(dto.billNo);
    const billNoNormalized = billNo ? normalizeKey(billNo) : null;

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await this.assertUniqueIdentifiers(
          tx,
          noNormalized,
          supplierNormalized,
          billNoNormalized,
        );

        const mediaIds = Array.from(
          new Set(
            dto.fabrics
              .map((f) => normalizeOptional(f.mediaAssetId))
              .filter((id): id is string => Boolean(id)),
          ),
        );
        await this.assertValidMediaAssets(tx, mediaIds);

        if (dto.purchaseOrderId) {
          await validatePoReceiptTx(
            tx,
            dto.purchaseOrderId,
            dto.billUnit,
            dto.fabrics,
            dto.pieces,
          );
        }

        const inward = await tx.inward.create({
          data: {
            no,
            noNormalized,
            grd: toDateOnly(dto.grd),
            supplier,
            supplierNormalized,
            supplierLocation: normalizeOptional(dto.supplierLocation),
            transport: normalizeOptional(dto.transport),
            lrNo: normalizeOptional(dto.lrNo),
            lot: dto.lot ?? null,
            billNo,
            billNoNormalized,
            billDate: dto.billDate ? toDateOnly(dto.billDate) : null,
            billAmount: dto.billAmount ?? 0,
            billUnit: dto.billUnit,
            billQty: dto.billQty,
            transportFreight: dto.transportFreight ?? null,
            transportFreightPaid: dto.transportFreightPaid ?? false,
            purchaseOrderId: dto.purchaseOrderId ?? null,
            kind: InwardKind.purchase,
            status: InwardStatus.ACTIVE,
            createdById: userId,
          },
        });

        const fabricMap = new Map<
          string,
          { id: string; name: string; nameNormalized: string; price: number }
        >();

        for (let idx = 0; idx < dto.fabrics.length; idx++) {
          const fabDto = dto.fabrics[idx];
          const fabName = fabDto.name.trim();
          const fabNorm = normalizeKey(fabName);
          const fab = await tx.inwardFabric.create({
            data: {
              inwardId: inward.id,
              name: fabName,
              nameNormalized: fabNorm,
              price: fabDto.price,
              colour: normalizeOptional(fabDto.colour),
              gsm: normalizeOptional(fabDto.gsm),
              width: normalizeOptional(fabDto.width),
              imageUrl: normalizeOptional(fabDto.imageUrl),
              mediaAssetId: normalizeOptional(fabDto.mediaAssetId),
              sortOrder: idx,
              isActive: true,
            },
          });
          const entry = {
            id: fab.id,
            name: fab.name,
            nameNormalized: fab.nameNormalized,
            price: Number(fab.price),
          };
          if (fabDto.id) {
            fabricMap.set(fabDto.id, entry);
          }
          fabricMap.set(fab.id, entry);
          fabricMap.set(String(idx), entry);
        }

        for (let idx = 0; idx < dto.pieces.length; idx++) {
          const pieceDto = dto.pieces[idx];
          const targetFab = fabricMap.get(pieceDto.fabricId);
          if (!targetFab) {
            throw new BadRequestException({
              message: `Piece ${idx + 1} references an unknown fabric "${pieceDto.fabricId}"`,
              code: 'INVALID_FABRIC_REFERENCE',
            });
          }

          const pieceUnit = pieceDto.unit ?? dto.billUnit;

          const piece = await tx.inwardPiece.create({
            data: {
              inwardId: inward.id,
              fabricId: targetFab.id,
              code: normalizeOptional(pieceDto.code),
              sno: idx + 1,
              type: pieceDto.type,
              unit: pieceUnit,
              qty: pieceDto.qty,
              usedQty: 0,
              pcsCount: pieceDto.pcsCount ?? 1,
              rate: targetFab.price,
              colour: normalizeOptional(pieceDto.colour),
              parcelNo: normalizeOptional(pieceDto.parcelNo),
              layQty: pieceDto.layQty ?? null,
              altQty: pieceDto.altQty ?? null,
              altMeasure:
                pieceDto.altQty && pieceDto.altQty > 0
                  ? (pieceDto.altMeasure ??
                    (pieceUnit === Measure.kg ? Measure.m : Measure.kg))
                  : null,
              remarks: normalizeOptional(pieceDto.remarks),
              isActive: true,
              isCancelled: false,
            },
          });

          await tx.stockMovement.create({
            data: {
              inwardId: inward.id,
              pieceId: piece.id,
              movementType: StockMovementType.INWARD_RECEIPT,
              stockKey: `${pieceUnit}:${targetFab.nameNormalized}`,
              measure: pieceUnit,
              qtyDelta: pieceDto.qty,
              unitRate: targetFab.price,
              referenceNo: inward.no,
              createdById: userId,
            },
          });
        }

        if (dto.purchaseOrderId) {
          await recalculatePurchaseOrderTx(tx, dto.purchaseOrderId);
        }

        if (inward.transport) {
          const matchedSupplier = await tx.supplier.findFirst({
            where: { nameNormalized: supplierNormalized, isActive: true },
            select: { id: true, transportName: true, transports: true },
          });
          if (matchedSupplier) {
            const trKey = inward.transport.trim().toLowerCase();
            const existingList = matchedSupplier.transports ?? [];
            const alreadyLinked = existingList.some(
              (t) => t.trim().toLowerCase() === trKey,
            );
            const nextList = alreadyLinked
              ? existingList
              : [...existingList, inward.transport];
            const nextPrimary = matchedSupplier.transportName?.trim()
              ? matchedSupplier.transportName
              : inward.transport;
            if (!alreadyLinked || nextPrimary !== matchedSupplier.transportName) {
              await tx.supplier.update({
                where: { id: matchedSupplier.id },
                data: {
                  transports: nextList,
                  transportName: nextPrimary,
                },
              });
            }
          }
        }

        return tx.inward.findUniqueOrThrow({
          where: { id: inward.id },
          include: INWARD_INCLUDE,
        });
      });

      return this.serializeInward(created);
    } catch (error) {
      this.rethrowKnownPrismaConflicts(error);
      throw error;
    }
  }

  async findAll(query: InwardQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.InwardWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.kind) {
      where.kind = query.kind;
    }
    if (query.dateFrom || query.dateTo) {
      where.grd = {
        ...(query.dateFrom ? { gte: toDateOnly(query.dateFrom) } : {}),
        ...(query.dateTo ? { lte: toDateOnly(query.dateTo) } : {}),
      };
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { no: { contains: term, mode: 'insensitive' } },
        { supplier: { contains: term, mode: 'insensitive' } },
        { billNo: { contains: term, mode: 'insensitive' } },
        {
          fabrics: {
            some: {
              isActive: true,
              name: { contains: term, mode: 'insensitive' },
            },
          },
        },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.inward.findMany({
        where,
        include: INWARD_INCLUDE,
        orderBy: [{ grd: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.inward.count({ where }),
    ]);

    return {
      items: items.map((item) => this.serializeInward(item)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(id: string) {
    const inward = await this.prisma.inward.findUnique({
      where: { id },
      include: INWARD_INCLUDE,
    });
    if (!inward) {
      throw new NotFoundException({
        message: `Inward "${id}" was not found`,
        code: 'INWARD_NOT_FOUND',
      });
    }
    return this.serializeInward(inward);
  }

  async getPackingSlip(id: string) {
    const detail = await this.findOne(id);
    const fabricById = new Map(detail.fabrics.map((f) => [f.id, f]));
    const byFabric = detail.fabrics.map((fab) => {
      const fabPieces = detail.pieces.filter((p) => p.fabricId === fab.id);
      const lumpsCount = fabPieces
        .filter((p) => p.type === PieceType.Lump)
        .reduce((sum, p) => sum + (p.pcsCount ?? 1), 0);
      const rollsCount = fabPieces
        .filter((p) => p.type === PieceType.Roll)
        .reduce((sum, p) => sum + (p.pcsCount ?? 1), 0);
      const piecesCount = fabPieces.reduce((sum, p) => sum + (p.pcsCount ?? 1), 0);
      return {
        ...fab,
        piecesCount,
        lumpsCount,
        rollsCount,
        totalQty: round3(fabPieces.reduce((sum, p) => sum + p.qty, 0)),
        pieces: fabPieces,
      };
    });

    const pieces = [...detail.pieces]
      .sort((a, b) => a.sno - b.sno)
      .map((p) => {
        const fab = fabricById.get(p.fabricId);
        return {
          ...p,
          fabricName: fab?.name ?? null,
          colour: p.colour ?? fab?.colour ?? null,
          gsm: fab?.gsm ?? null,
          width: fab?.width ?? null,
          imageUrl: fab?.imageUrl ?? null,
        };
      });

    const lumpsCount = pieces
      .filter((p) => p.type === PieceType.Lump)
      .reduce((sum, p) => sum + (p.pcsCount ?? 1), 0);
    const rollsCount = pieces
      .filter((p) => p.type === PieceType.Roll)
      .reduce((sum, p) => sum + (p.pcsCount ?? 1), 0);

    return {
      inward: {
        id: detail.id,
        no: detail.no,
        grd: detail.grd,
        supplier: detail.supplier,
        supplierLocation: detail.supplierLocation,
        transport: detail.transport,
        lrNo: detail.lrNo,
        lot: detail.lot,
        billNo: detail.billNo,
        billDate: detail.billDate,
        billUnit: detail.billUnit,
        billQty: detail.billQty,
        status: detail.status,
      },
      summary: {
        ...detail.summary,
        lumpsCount,
        rollsCount,
      },
      groups: byFabric.filter((g) => g.pieces.length > 0 || fabricById.has(g.id)),
      pieces,
    };
  }

  async getSuggestions() {
    const [inwards, fabrics] = await this.prisma.$transaction([
      this.prisma.inward.findMany({
        where: { status: InwardStatus.ACTIVE },
        select: {
          supplier: true,
          supplierLocation: true,
          transport: true,
        },
      }),
      this.prisma.inwardFabric.findMany({
        where: {
          isActive: true,
          inward: { status: InwardStatus.ACTIVE },
        },
        select: {
          name: true,
          colour: true,
        },
      }),
    ]);

    const uniqueSorted = (values: Array<string | null | undefined>) =>
      Array.from(
        new Set(values.map((v) => v?.trim()).filter((v): v is string => Boolean(v))),
      ).sort((a, b) => a.localeCompare(b));

    return {
      suppliers: uniqueSorted(inwards.map((i) => i.supplier)),
      supplierLocations: uniqueSorted(inwards.map((i) => i.supplierLocation)),
      transports: uniqueSorted(inwards.map((i) => i.transport)),
      fabricNames: uniqueSorted(fabrics.map((f) => f.name)),
      colours: uniqueSorted(fabrics.map((f) => f.colour)),
    };
  }

  async update(id: string, dto: UpdateInwardDto, userId: string) {
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM inwards WHERE id = ${id} FOR UPDATE`;

        const existing = await tx.inward.findUnique({
          where: { id },
          include: INWARD_INCLUDE,
        });
        if (!existing) {
          throw new NotFoundException({
            message: `Inward "${id}" was not found`,
            code: 'INWARD_NOT_FOUND',
          });
        }
        if (existing.kind === InwardKind.balanceReturn) {
          throw new ConflictException({
            message:
              'System-generated balance return inwards cannot be manually modified',
            code: 'SYSTEM_GENERATED_INWARD',
          });
        }
        if (existing.status === InwardStatus.CANCELLED) {
          throw new ConflictException({
            message: 'Cancelled inward records cannot be edited',
            code: 'INWARD_CANCELLED',
          });
        }
        if (dto.billUnit !== undefined && dto.billUnit !== existing.billUnit) {
          throw new ConflictException({
            message:
              'Bill unit cannot be changed after inward creation. Cancel this inward and create a new one with the correct unit.',
            code: 'BILL_UNIT_IMMUTABLE',
          });
        }

        const nextNo = dto.no !== undefined ? dto.no.trim() : existing.no;
        const nextNoNorm = normalizeKey(nextNo);
        const nextSupplier =
          dto.supplier !== undefined ? dto.supplier.trim() : existing.supplier;
        const nextSupplierNorm = normalizeKey(nextSupplier);
        const nextBillNo =
          dto.billNo !== undefined ? normalizeOptional(dto.billNo) : existing.billNo;
        const nextBillNoNorm = nextBillNo ? normalizeKey(nextBillNo) : null;

        await this.assertUniqueIdentifiers(
          tx,
          nextNoNorm,
          nextSupplierNorm,
          nextBillNoNorm,
          existing.id,
        );

        if (
          existing.purchaseOrderId &&
          (dto.fabrics !== undefined || dto.pieces !== undefined)
        ) {
          const effectiveFabrics =
            dto.fabrics !== undefined
              ? dto.fabrics.map((f) => ({
                  id: f.id,
                  name: f.name,
                  colour: f.colour,
                }))
              : existing.fabrics
                  .filter((f) => f.isActive)
                  .map((f) => ({
                    id: f.id,
                    name: f.name,
                    colour: f.colour,
                  }));

          const effectivePieces =
            dto.pieces !== undefined
              ? dto.pieces.map((p) => ({
                  fabricId: p.fabricId,
                  qty: p.qty,
                  unit: p.unit ?? existing.billUnit,
                  colour: p.colour,
                }))
              : existing.pieces
                  .filter((p) => p.isActive)
                  .map((p) => ({
                    fabricId: p.fabricId,
                    qty: Number(p.qty),
                    unit: p.unit ?? existing.billUnit,
                    colour: p.colour,
                  }));

          await validatePoReceiptTx(
            tx,
            existing.purchaseOrderId,
            existing.billUnit,
            effectiveFabrics,
            effectivePieces,
            existing.id,
          );
        }

        await tx.inward.update({
          where: { id: existing.id },
          data: {
            no: nextNo,
            noNormalized: nextNoNorm,
            grd: dto.grd !== undefined ? toDateOnly(dto.grd) : existing.grd,
            supplier: nextSupplier,
            supplierNormalized: nextSupplierNorm,
            supplierLocation:
              dto.supplierLocation !== undefined
                ? normalizeOptional(dto.supplierLocation)
                : existing.supplierLocation,
            transport:
              dto.transport !== undefined
                ? normalizeOptional(dto.transport)
                : existing.transport,
            lrNo:
              dto.lrNo !== undefined ? normalizeOptional(dto.lrNo) : existing.lrNo,
            lot: dto.lot !== undefined ? dto.lot : existing.lot,
            billNo: nextBillNo,
            billNoNormalized: nextBillNoNorm,
            billDate:
              dto.billDate === undefined
                ? existing.billDate
                : dto.billDate === null || dto.billDate.trim() === ''
                  ? null
                  : toDateOnly(dto.billDate),
            billAmount:
              dto.billAmount !== undefined ? dto.billAmount : existing.billAmount,
            billQty: dto.billQty !== undefined ? dto.billQty : existing.billQty,
            transportFreight:
              dto.transportFreight !== undefined
                ? dto.transportFreight
                : existing.transportFreight,
            transportFreightPaid:
              dto.transportFreightPaid !== undefined
                ? dto.transportFreightPaid
                : existing.transportFreightPaid,
            updatedById: userId,
          },
        });

        const existingFabById = new Map(existing.fabrics.map((f) => [f.id, f]));
        const existingPiecesByFabric = new Map<string, typeof existing.pieces>();
        for (const piece of existing.pieces) {
          const list = existingPiecesByFabric.get(piece.fabricId) ?? [];
          list.push(piece);
          existingPiecesByFabric.set(piece.fabricId, list);
        }

        const resolvedFabricMap = new Map<
          string,
          { id: string; name: string; nameNormalized: string; price: number }
        >();
        const keptFabricIds = new Set<string>();
        const fabricChanges = new Map<
          string,
          {
            oldName: string;
            oldNorm: string;
            oldPrice: number;
            newName: string;
            newNorm: string;
            newPrice: number;
          }
        >();

        if (dto.fabrics) {
          const mediaIds = Array.from(
            new Set(
              dto.fabrics
                .map((f) => normalizeOptional(f.mediaAssetId))
                .filter((id): id is string => Boolean(id)),
            ),
          );
          await this.assertValidMediaAssets(tx, mediaIds);

          for (let idx = 0; idx < dto.fabrics.length; idx++) {
            const fabDto = dto.fabrics[idx];
            const fabName = fabDto.name.trim();
            const fabNorm = normalizeKey(fabName);
            const matched = fabDto.id ? existingFabById.get(fabDto.id) : undefined;

            if (matched) {
              const linkedPieces = existingPiecesByFabric.get(matched.id) ?? [];
              const anyUsed = linkedPieces.some((p) => Number(p.usedQty) > 0);
              if (anyUsed && fabNorm !== matched.nameNormalized) {
                throw new ConflictException({
                  message: `Fabric "${matched.name}" cannot be renamed because stock from this fabric has already been consumed`,
                  code: 'FABRIC_NAME_LOCKED_BY_USAGE',
                });
              }

              const updatedFab = await tx.inwardFabric.update({
                where: { id: matched.id },
                data: {
                  name: fabName,
                  nameNormalized: fabNorm,
                  price: fabDto.price,
                  colour: normalizeOptional(fabDto.colour),
                  gsm: normalizeOptional(fabDto.gsm),
                  width: normalizeOptional(fabDto.width),
                  imageUrl:
                    fabDto.imageUrl !== undefined
                      ? normalizeOptional(fabDto.imageUrl)
                      : matched.imageUrl,
                  mediaAssetId:
                    fabDto.mediaAssetId !== undefined
                      ? normalizeOptional(fabDto.mediaAssetId)
                      : matched.mediaAssetId,
                  sortOrder: idx,
                },
              });

              keptFabricIds.add(updatedFab.id);
              const entry = {
                id: updatedFab.id,
                name: updatedFab.name,
                nameNormalized: updatedFab.nameNormalized,
                price: Number(updatedFab.price),
              };
              resolvedFabricMap.set(updatedFab.id, entry);
              fabricChanges.set(updatedFab.id, {
                oldName: matched.name,
                oldNorm: matched.nameNormalized,
                oldPrice: Number(matched.price),
                newName: updatedFab.name,
                newNorm: updatedFab.nameNormalized,
                newPrice: Number(updatedFab.price),
              });
            } else {
              const createdFab = await tx.inwardFabric.create({
                data: {
                  inwardId: existing.id,
                  name: fabName,
                  nameNormalized: fabNorm,
                  price: fabDto.price,
                  colour: normalizeOptional(fabDto.colour),
                  gsm: normalizeOptional(fabDto.gsm),
                  width: normalizeOptional(fabDto.width),
                  imageUrl: normalizeOptional(fabDto.imageUrl),
                  mediaAssetId: normalizeOptional(fabDto.mediaAssetId),
                  sortOrder: idx,
                  isActive: true,
                },
              });
              keptFabricIds.add(createdFab.id);
              const entry = {
                id: createdFab.id,
                name: createdFab.name,
                nameNormalized: createdFab.nameNormalized,
                price: Number(createdFab.price),
              };
              if (fabDto.id) {
                resolvedFabricMap.set(fabDto.id, entry);
              }
              resolvedFabricMap.set(createdFab.id, entry);
            }
          }

          for (const oldFab of existing.fabrics) {
            if (!keptFabricIds.has(oldFab.id)) {
              const linkedPieces = existingPiecesByFabric.get(oldFab.id) ?? [];
              if (linkedPieces.some((p) => Number(p.usedQty) > 0)) {
                throw new ConflictException({
                  message: `Fabric "${oldFab.name}" cannot be removed because pieces from it are already consumed`,
                  code: 'FABRIC_IN_USE',
                });
              }
              if (!dto.pieces && linkedPieces.length > 0) {
                throw new ConflictException({
                  message: `Fabric "${oldFab.name}" still has active pieces; include updated pieces or keep the fabric`,
                  code: 'FABRIC_IN_USE',
                });
              }
            }
          }
        } else {
          for (const oldFab of existing.fabrics) {
            keptFabricIds.add(oldFab.id);
            resolvedFabricMap.set(oldFab.id, {
              id: oldFab.id,
              name: oldFab.name,
              nameNormalized: oldFab.nameNormalized,
              price: Number(oldFab.price),
            });
          }
        }

        if (dto.pieces) {
          const existingPieceById = new Map(existing.pieces.map((p) => [p.id, p]));
          for (let idx = 0; idx < dto.pieces.length; idx++) {
            const suppliedPieceId = dto.pieces[idx].id;
            if (suppliedPieceId && !existingPieceById.has(suppliedPieceId)) {
              throw new BadRequestException({
                message: `Piece ${idx + 1} references unknown or inactive piece id "${suppliedPieceId}"`,
                code: 'INVALID_PIECE_REFERENCE',
              });
            }
          }
          const keptPieceIds = new Set(
            dto.pieces.map((p) => p.id).filter((pid): pid is string => Boolean(pid)),
          );

          // 1. Soft-deactivate omitted unused pieces first to free their sno slots
          for (const oldPiece of existing.pieces) {
            if (!keptPieceIds.has(oldPiece.id)) {
              const oldPieceUnit = oldPiece.unit ?? existing.billUnit;
              if (Number(oldPiece.usedQty) > 0) {
                throw new ConflictException({
                  message: `Piece #${oldPiece.sno} cannot be removed because ${Number(oldPiece.usedQty)} ${oldPieceUnit} is already consumed`,
                  code: 'PIECE_IN_USE',
                });
              }
              const oldFab = existingFabById.get(oldPiece.fabricId)!;
              await tx.inwardPiece.update({
                where: { id: oldPiece.id },
                data: { isActive: false },
              });
              await tx.stockMovement.create({
                data: {
                  inwardId: existing.id,
                  pieceId: oldPiece.id,
                  movementType: StockMovementType.INWARD_ADJUSTMENT,
                  stockKey: `${oldPieceUnit}:${oldFab.nameNormalized}`,
                  measure: oldPieceUnit,
                  qtyDelta: -Number(oldPiece.qty),
                  unitRate: Number(oldPiece.rate),
                  referenceNo: nextNo,
                  note: 'Piece removed during inward edit',
                  createdById: userId,
                },
              });
            }
          }

          // 2. Temporarily offset remaining active sno values to avoid uq_inward_pieces_active_sno collisions
          let tempIdx = 1;
          for (const oldPiece of existing.pieces) {
            if (keptPieceIds.has(oldPiece.id)) {
              await tx.inwardPiece.update({
                where: { id: oldPiece.id },
                data: { sno: 100000 + tempIdx++ },
              });
            }
          }

          // 3. Upsert pieces in final order
          for (let idx = 0; idx < dto.pieces.length; idx++) {
            const pieceDto = dto.pieces[idx];
            const targetFab = resolvedFabricMap.get(pieceDto.fabricId);
            if (!targetFab) {
              throw new BadRequestException({
                message: `Piece ${idx + 1} references an unknown fabric "${pieceDto.fabricId}"`,
                code: 'INVALID_FABRIC_REFERENCE',
              });
            }

            const matched = pieceDto.id
              ? existingPieceById.get(pieceDto.id)
              : undefined;

            if (matched) {
              const pieceUnit = matched.unit ?? existing.billUnit;
              if (pieceDto.unit !== undefined && pieceDto.unit !== pieceUnit) {
                throw new ConflictException({
                  message: `Piece #${matched.sno} unit cannot be changed after creation`,
                  code: 'PIECE_UNIT_IMMUTABLE',
                });
              }
              const usedQty = Number(matched.usedQty);
              const oldQty = Number(matched.qty);
              const oldRate = Number(matched.rate);
              const oldFab = existingFabById.get(matched.fabricId)!;

              if (usedQty > 0) {
                if (
                  targetFab.id !== matched.fabricId ||
                  pieceDto.type !== matched.type
                ) {
                  throw new ConflictException({
                    message: `Piece #${matched.sno} fabric and type cannot be changed after consumption`,
                    code: 'PIECE_IN_USE',
                  });
                }
                if (pieceDto.qty < usedQty) {
                  throw new ConflictException({
                    message: `Piece #${matched.sno} quantity cannot be reduced below consumed quantity (${usedQty})`,
                    code: 'QTY_BELOW_USED',
                  });
                }

                await tx.inwardPiece.update({
                  where: { id: matched.id },
                  data: {
                    sno: idx + 1,
                    code: normalizeOptional(pieceDto.code),
                    qty: pieceDto.qty,
                    pcsCount: pieceDto.pcsCount ?? matched.pcsCount,
                    // Preserve historical rate on consumed/partially consumed pieces
                    colour: normalizeOptional(pieceDto.colour),
                    parcelNo: normalizeOptional(pieceDto.parcelNo),
                    layQty: pieceDto.layQty ?? null,
                    altQty: pieceDto.altQty ?? null,
                    altMeasure:
                      pieceDto.altQty && pieceDto.altQty > 0
                        ? (pieceDto.altMeasure ??
                          (pieceUnit === Measure.kg ? Measure.m : Measure.kg))
                        : null,
                    remarks: normalizeOptional(pieceDto.remarks),
                  },
                });

                const qtyDelta = round3(pieceDto.qty - oldQty);
                if (qtyDelta !== 0) {
                  await tx.stockMovement.create({
                    data: {
                      inwardId: existing.id,
                      pieceId: matched.id,
                      movementType: StockMovementType.INWARD_ADJUSTMENT,
                      stockKey: `${pieceUnit}:${targetFab.nameNormalized}`,
                      measure: pieceUnit,
                      qtyDelta,
                      unitRate: oldRate,
                      referenceNo: nextNo,
                      note: 'Quantity adjusted on partially consumed piece',
                      createdById: userId,
                    },
                  });
                }
              } else {
                const newRate = targetFab.price;
                const oldKey = `${pieceUnit}:${oldFab.nameNormalized}`;
                const newKey = `${pieceUnit}:${targetFab.nameNormalized}`;

                await tx.inwardPiece.update({
                  where: { id: matched.id },
                  data: {
                    fabricId: targetFab.id,
                    code: normalizeOptional(pieceDto.code),
                    sno: idx + 1,
                    type: pieceDto.type,
                    qty: pieceDto.qty,
                    pcsCount: pieceDto.pcsCount ?? matched.pcsCount,
                    rate: newRate,
                    colour: normalizeOptional(pieceDto.colour),
                    parcelNo: normalizeOptional(pieceDto.parcelNo),
                    layQty: pieceDto.layQty ?? null,
                    altQty: pieceDto.altQty ?? null,
                    altMeasure:
                      pieceDto.altQty && pieceDto.altQty > 0
                        ? (pieceDto.altMeasure ??
                          (pieceUnit === Measure.kg ? Measure.m : Measure.kg))
                        : null,
                    remarks: normalizeOptional(pieceDto.remarks),
                  },
                });

                if (oldKey !== newKey) {
                  await tx.stockMovement.create({
                    data: {
                      inwardId: existing.id,
                      pieceId: matched.id,
                      movementType: StockMovementType.INWARD_ADJUSTMENT,
                      stockKey: oldKey,
                      measure: pieceUnit,
                      qtyDelta: -oldQty,
                      unitRate: oldRate,
                      referenceNo: nextNo,
                      note: `Fabric changed from ${oldFab.name} to ${targetFab.name}`,
                      createdById: userId,
                    },
                  });
                  await tx.stockMovement.create({
                    data: {
                      inwardId: existing.id,
                      pieceId: matched.id,
                      movementType: StockMovementType.INWARD_ADJUSTMENT,
                      stockKey: newKey,
                      measure: pieceUnit,
                      qtyDelta: pieceDto.qty,
                      unitRate: newRate,
                      referenceNo: nextNo,
                      note: `Fabric changed from ${oldFab.name} to ${targetFab.name}`,
                      createdById: userId,
                    },
                  });
                } else {
                  const qtyDelta = round3(pieceDto.qty - oldQty);
                  const rateChanged = round2(newRate - oldRate) !== 0;
                  if (qtyDelta !== 0) {
                    await tx.stockMovement.create({
                      data: {
                        inwardId: existing.id,
                        pieceId: matched.id,
                        movementType: StockMovementType.INWARD_ADJUSTMENT,
                        stockKey: newKey,
                        measure: pieceUnit,
                        qtyDelta,
                        unitRate: newRate,
                        previousRate: rateChanged ? oldRate : null,
                        referenceNo: nextNo,
                        note: 'Piece quantity updated',
                        createdById: userId,
                      },
                    });
                  } else if (rateChanged) {
                    await tx.stockMovement.create({
                      data: {
                        inwardId: existing.id,
                        pieceId: matched.id,
                        movementType: StockMovementType.INWARD_ADJUSTMENT,
                        stockKey: newKey,
                        measure: pieceUnit,
                        qtyDelta: 0,
                        unitRate: newRate,
                        previousRate: oldRate,
                        referenceNo: nextNo,
                        note: 'Rate updated on unused stock',
                        createdById: userId,
                      },
                    });
                  }
                }
              }
            } else {
              const pieceUnit = pieceDto.unit ?? existing.billUnit;
              const createdPiece = await tx.inwardPiece.create({
                data: {
                  inwardId: existing.id,
                  fabricId: targetFab.id,
                  code: normalizeOptional(pieceDto.code),
                  sno: idx + 1,
                  type: pieceDto.type,
                  unit: pieceUnit,
                  qty: pieceDto.qty,
                  usedQty: 0,
                  pcsCount: pieceDto.pcsCount ?? 1,
                  rate: targetFab.price,
                  colour: normalizeOptional(pieceDto.colour),
                  parcelNo: normalizeOptional(pieceDto.parcelNo),
                  layQty: pieceDto.layQty ?? null,
                  altQty: pieceDto.altQty ?? null,
                  altMeasure:
                    pieceDto.altQty && pieceDto.altQty > 0
                      ? (pieceDto.altMeasure ??
                        (pieceUnit === Measure.kg ? Measure.m : Measure.kg))
                      : null,
                  remarks: normalizeOptional(pieceDto.remarks),
                  isActive: true,
                  isCancelled: false,
                },
              });

              await tx.stockMovement.create({
                data: {
                  inwardId: existing.id,
                  pieceId: createdPiece.id,
                  movementType: StockMovementType.INWARD_RECEIPT,
                  stockKey: `${pieceUnit}:${targetFab.nameNormalized}`,
                  measure: pieceUnit,
                  qtyDelta: pieceDto.qty,
                  unitRate: targetFab.price,
                  referenceNo: nextNo,
                  note: 'Piece added during inward edit',
                  createdById: userId,
                },
              });
            }
          }
        } else if (dto.fabrics) {
          // Only fabrics were updated; propagate rename / rate updates to unused pieces
          for (const piece of existing.pieces) {
            const change = fabricChanges.get(piece.fabricId);
            if (!change) continue;
            if (Number(piece.usedQty) > 0) continue; // Preserve rate on consumed pieces

            const pieceUnit = piece.unit ?? existing.billUnit;
            const qty = Number(piece.qty);
            const oldRate = Number(piece.rate);
            const renamed = change.oldNorm !== change.newNorm;
            const rateChanged = round2(change.newPrice - oldRate) !== 0;

            if (rateChanged) {
              await tx.inwardPiece.update({
                where: { id: piece.id },
                data: { rate: change.newPrice },
              });
            }

            if (renamed) {
              await tx.stockMovement.create({
                data: {
                  inwardId: existing.id,
                  pieceId: piece.id,
                  movementType: StockMovementType.INWARD_ADJUSTMENT,
                  stockKey: `${pieceUnit}:${change.oldNorm}`,
                  measure: pieceUnit,
                  qtyDelta: -qty,
                  unitRate: oldRate,
                  referenceNo: nextNo,
                  note: `Fabric renamed from ${change.oldName} to ${change.newName}`,
                  createdById: userId,
                },
              });
              await tx.stockMovement.create({
                data: {
                  inwardId: existing.id,
                  pieceId: piece.id,
                  movementType: StockMovementType.INWARD_ADJUSTMENT,
                  stockKey: `${pieceUnit}:${change.newNorm}`,
                  measure: pieceUnit,
                  qtyDelta: qty,
                  unitRate: change.newPrice,
                  referenceNo: nextNo,
                  note: `Fabric renamed from ${change.oldName} to ${change.newName}`,
                  createdById: userId,
                },
              });
            } else if (rateChanged) {
              await tx.stockMovement.create({
                data: {
                  inwardId: existing.id,
                  pieceId: piece.id,
                  movementType: StockMovementType.INWARD_ADJUSTMENT,
                  stockKey: `${pieceUnit}:${change.newNorm}`,
                  measure: pieceUnit,
                  qtyDelta: 0,
                  unitRate: change.newPrice,
                  previousRate: oldRate,
                  referenceNo: nextNo,
                  note: 'Rate updated on unused stock',
                  createdById: userId,
                },
              });
            }
          }
        }

        // Soft-deactivate omitted unused fabrics after pieces are updated
        if (dto.fabrics) {
          for (const oldFab of existing.fabrics) {
            if (!keptFabricIds.has(oldFab.id)) {
              await tx.inwardFabric.update({
                where: { id: oldFab.id },
                data: { isActive: false },
              });
            }
          }
        }

        if (
          existing.purchaseOrderId &&
          (dto.fabrics !== undefined || dto.pieces !== undefined)
        ) {
          await recalculatePurchaseOrderTx(tx, existing.purchaseOrderId);
        }

        return tx.inward.findUniqueOrThrow({
          where: { id: existing.id },
          include: INWARD_INCLUDE,
        });
      });

      return this.serializeInward(updated);
    } catch (error) {
      this.rethrowKnownPrismaConflicts(error);
      throw error;
    }
  }

  async cancel(id: string, dto: CancelInwardDto, userId: string) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM inwards WHERE id = ${id} FOR UPDATE`;

      const existing = await tx.inward.findUnique({
        where: { id },
        include: INWARD_INCLUDE,
      });
      if (!existing) {
        throw new NotFoundException({
          message: `Inward "${id}" was not found`,
          code: 'INWARD_NOT_FOUND',
        });
      }
      if (existing.kind === InwardKind.balanceReturn) {
        throw new ConflictException({
          message:
            'System-generated balance return inwards cannot be manually cancelled',
          code: 'SYSTEM_GENERATED_INWARD',
        });
      }
      if (existing.status === InwardStatus.CANCELLED) {
        throw new ConflictException({
          message: 'Inward is already cancelled',
          code: 'INWARD_CANCELLED',
        });
      }
      if (existing.pieces.some((p) => Number(p.usedQty) > 0)) {
        throw new ConflictException({
          message:
            'Cannot cancel inward because stock from one or more pieces has already been consumed',
          code: 'STOCK_ALREADY_CONSUMED',
        });
      }

      const fabById = new Map(existing.fabrics.map((f) => [f.id, f]));

      await tx.inward.update({
        where: { id: existing.id },
        data: {
          status: InwardStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledById: userId,
          cancelReason: dto.reason.trim(),
          updatedById: userId,
        },
      });

      await tx.inwardPiece.updateMany({
        where: { inwardId: existing.id, isActive: true },
        data: { isCancelled: true },
      });

      for (const piece of existing.pieces) {
        const fab = fabById.get(piece.fabricId)!;
        const pieceUnit = piece.unit ?? existing.billUnit;
        await tx.stockMovement.create({
          data: {
            inwardId: existing.id,
            pieceId: piece.id,
            movementType: StockMovementType.INWARD_CANCELLATION,
            stockKey: `${pieceUnit}:${fab.nameNormalized}`,
            measure: pieceUnit,
            qtyDelta: -Number(piece.qty),
            unitRate: Number(piece.rate),
            referenceNo: existing.no,
            note: dto.reason.trim(),
            createdById: userId,
          },
        });
      }

      if (existing.purchaseOrderId) {
        await recalculatePurchaseOrderTx(tx, existing.purchaseOrderId);
      }

      return tx.inward.findUniqueOrThrow({
        where: { id: existing.id },
        include: INWARD_INCLUDE,
      });
    });

    return this.serializeInward(cancelled);
  }

  private async assertValidMediaAssets(
    tx: Prisma.TransactionClient,
    mediaIds: string[],
  ) {
    if (mediaIds.length === 0) return;
    const found = await tx.mediaAsset.findMany({
      where: { id: { in: mediaIds } },
      select: { id: true },
    });
    const foundSet = new Set(found.map((m) => m.id));
    const missing = mediaIds.find((id) => !foundSet.has(id));
    if (missing) {
      throw new BadRequestException({
        message: `Media asset "${missing}" does not exist`,
        code: 'INVALID_MEDIA_ASSET',
      });
    }
  }

  private async assertUniqueIdentifiers(
    tx: Prisma.TransactionClient,
    noNormalized: string,
    supplierNormalized: string,
    billNoNormalized: string | null,
    excludeId?: string,
  ) {
    const existingByNo = await tx.inward.findFirst({
      where: {
        noNormalized,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, no: true },
    });
    if (existingByNo) {
      throw new ConflictException({
        message: `Inward number "${existingByNo.no}" already exists`,
        code: 'DUPLICATE_INWARD_NO',
      });
    }

    if (billNoNormalized !== null) {
      const existingByBill = await tx.inward.findFirst({
        where: {
          status: InwardStatus.ACTIVE,
          supplierNormalized,
          billNoNormalized,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true, billNo: true, no: true },
      });
      if (existingByBill) {
        throw new ConflictException({
          message: `Supplier bill number "${existingByBill.billNo}" already exists for this supplier (Inward ${existingByBill.no})`,
          code: 'DUPLICATE_SUPPLIER_BILL_NO',
        });
      }
    }
  }

  private rethrowKnownPrismaConflicts(error: unknown): never | void {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const target = Array.isArray(error.meta?.target)
        ? error.meta.target.join(',')
        : String(error.meta?.target ?? error.message);
      if (
        target.includes('uq_inwards_active_supplier_bill') ||
        target.includes('bill_no_normalized')
      ) {
        throw new ConflictException({
          message: 'Supplier bill number already exists for this supplier',
          code: 'DUPLICATE_SUPPLIER_BILL_NO',
        });
      }
      if (target.includes('no_normalized')) {
        throw new ConflictException({
          message: 'Inward number already exists',
          code: 'DUPLICATE_INWARD_NO',
        });
      }
    }
  }

  private serializeInward(inward: InwardWithRelations) {
    const billQty = Number(inward.billQty);
    const billAmount = Number(inward.billAmount);
    const kgPieces = inward.pieces.filter(
      (p) => (p.unit ?? inward.billUnit) === Measure.kg,
    );
    const mPieces = inward.pieces.filter(
      (p) => (p.unit ?? inward.billUnit) === Measure.m,
    );
    const totalKg = round3(
      kgPieces.reduce((sum, p) => sum + Number(p.qty), 0),
    );
    const totalM = round3(
      mPieces.reduce((sum, p) => sum + Number(p.qty), 0),
    );
    const usedKg = round3(
      kgPieces.reduce((sum, p) => sum + Number(p.usedQty), 0),
    );
    const usedM = round3(
      mPieces.reduce((sum, p) => sum + Number(p.usedQty), 0),
    );
    const availableKg = round3(totalKg - usedKg);
    const availableM = round3(totalM - usedM);
    const enteredQty = inward.billUnit === Measure.kg ? totalKg : totalM;
    const usedQty = inward.billUnit === Measure.kg ? usedKg : usedM;
    const availableQty =
      inward.billUnit === Measure.kg ? availableKg : availableM;
    const hasUsedPieces = inward.pieces.some((p) => Number(p.usedQty) > 0);
    const enteredValue = round2(
      inward.pieces.reduce(
        (sum, p) => sum + Number(p.qty) * Number(p.rate),
        0,
      ),
    );
    const grd = formatDateOnly(inward.grd)!;

    return {
      id: inward.id,
      no: inward.no,
      grd,
      date: grd,
      supplier: inward.supplier,
      supplierLocation: inward.supplierLocation,
      transport: inward.transport,
      lrNo: inward.lrNo,
      lot: inward.lot,
      billNo: inward.billNo,
      billDate: formatDateOnly(inward.billDate),
      billAmount,
      billUnit: inward.billUnit,
      billQty,
      transportFreight:
        inward.transportFreight !== null && inward.transportFreight !== undefined
          ? Number(inward.transportFreight)
          : null,
      transportFreightPaid: Boolean(inward.transportFreightPaid),
      purchaseOrderId: inward.purchaseOrderId ?? null,
      kind: inward.kind,
      status: inward.status,
      productionId: inward.productionId,
      cancelledAt: inward.cancelledAt,
      cancelReason: inward.cancelReason,
      createdAt: inward.createdAt,
      updatedAt: inward.updatedAt,
      fabrics: inward.fabrics.map((f) => ({
        id: f.id,
        name: f.name,
        price: Number(f.price),
        colour: f.colour,
        gsm: f.gsm,
        width: f.width,
        imageUrl: f.imageUrl,
        mediaAssetId: f.mediaAssetId,
        sortOrder: f.sortOrder,
      })),
      pieces: inward.pieces.map((p) => ({
        id: p.id,
        code: p.code,
        sno: p.sno,
        fabricId: p.fabricId,
        type: p.type,
        unit: p.unit ?? inward.billUnit,
        qty: Number(p.qty),
        usedQty: Number(p.usedQty),
        availableQty: round3(Number(p.qty) - Number(p.usedQty)),
        pcsCount: p.pcsCount ?? 1,
        rate: Number(p.rate),
        colour: p.colour,
        parcelNo: p.parcelNo,
        layQty: p.layQty !== null && p.layQty !== undefined ? Number(p.layQty) : null,
        altQty: p.altQty !== null ? Number(p.altQty) : null,
        altMeasure: p.altMeasure,
        remarks: p.remarks,
        isCancelled: p.isCancelled,
      })),
      summary: {
        totalKg,
        totalM,
        usedKg,
        usedM,
        availableKg,
        availableM,
        enteredQty,
        reconciledUnit: inward.billUnit,
        qtyDiff: round3(enteredQty - billQty),
        enteredValue,
        valueDiff: round2(enteredValue - billAmount),
        usedQty,
        availableQty,
        piecesCount: inward.pieces.reduce((sum, p) => sum + (p.pcsCount ?? 1), 0),
        hasUsedPieces,
      },
    };
  }
}
