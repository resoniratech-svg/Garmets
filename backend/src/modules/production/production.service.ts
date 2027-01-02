import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  InwardStatus,
  ManufacturingMethod,
  Measure,
  Prisma,
  ProductionType,
  StockMovementType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CuttingsService } from './cuttings.service';
import {
  AllocateTakesDto,
  CreateProductionDto,
  ProductionListQueryDto,
  ProductionTakeInputDto,
  UpdateProductionDto,
} from './dto/production.dto';
import { UpdateSlipSettingsDto } from './dto/e3.dto';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeOptional(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

const PRODUCTION_INCLUDE = {
  takes: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      inward: { select: { id: true, no: true, grd: true, supplier: true } },
      piece: {
        select: {
          id: true,
          code: true,
          sno: true,
          type: true,
          unit: true,
          qty: true,
          usedQty: true,
        },
      },
    },
  },
  cuttings: {
    orderBy: { no: 'asc' as const },
    select: {
      id: true,
      no: true,
      isEndBits: true,
      colour: true,
      styleId: true,
      styleSnapshot: true,
      sizeGrid: true,
      sizeGroups: true,
      layMarkingAvg: true,
      fabricToUse: true,
      bom: true,
      charges: true,
      personId: true,
      status: true,
      form: true,
      sendBackNote: true,
      sentAt: true,
      receivedAt: true,
      submittedAt: true,
      confirmedAt: true,
      createdAt: true,
    },
  },
  balanceReturns: {
    orderBy: { returnedAt: 'asc' as const },
    include: {
      inward: { select: { id: true, no: true } },
      piece: { select: { id: true, code: true } },
    },
  },
};

type ProductionWithRelations = Prisma.ProductionGetPayload<{
  include: typeof PRODUCTION_INCLUDE;
}>;

interface ValidatedTake {
  inwardId: string;
  pieceId: string;
  qty: number;
  rate: number;
  unit: Measure;
  stockKey: string;
  fabricName: string;
  fabricNameNormalized: string;
  nextUsedQty: number;
}

@Injectable()
export class ProductionService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cuttingsService?: CuttingsService,
  ) {}

  async create(dto: CreateProductionDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      let resolvedStyleSnapshot: Record<string, unknown> = dto.styleSnapshot ?? {};
      let resolvedStyleId: string | null = null;

      if (dto.styleId?.trim()) {
        const style = await tx.style.findUnique({
          where: { id: dto.styleId.trim() },
        });
        if (!style || !style.isActive) {
          throw new BadRequestException({
            code: 'INVALID_STYLE_REFERENCE',
            message: `Style ${dto.styleId} was not found or is inactive`,
          });
        }
        resolvedStyleId = style.id;
        if (!dto.styleSnapshot) {
          resolvedStyleSnapshot = {
            styleName: style.styleName,
            styleId: style.styleNo,
            product: style.product,
            sleeves: style.sleeves ?? '',
            fabric: style.fabric,
            boxMode: style.boxMode ?? '',
            status: style.status,
            ...(style.pattern ? { pattern: style.pattern } : {}),
            masterId: style.id,
          };
        }
      }

      const validatedTakes = await this.lockAndValidateTakes(
        tx,
        dto.takes,
        dto.measure,
      );

      const fabricName = validatedTakes[0].fabricName;
      const fabricNameNormalized = validatedTakes[0].fabricNameNormalized;
      if (!resolvedStyleSnapshot.fabric) {
        resolvedStyleSnapshot = {
          ...resolvedStyleSnapshot,
          fabric: fabricName,
        };
      }

      const { no, miId } = await this.resolveIdentifiers(tx, dto.no, dto.miId);
      const productionType =
        dto.productionType ??
        (dto.measure === Measure.m ? ProductionType.woven : ProductionType.knitted);
      const manufacturingMethod =
        dto.manufacturingMethod ?? ManufacturingMethod.inHouse;

      const defaultColour = normalizeOptional(dto.colour);

      let createdId: string;
      try {
        const created = await tx.production.create({
          data: {
            no,
            noNormalized: normalizeKey(no),
            miId,
            productionType,
            manufacturingMethod,
            measure: dto.measure,
            fabricName,
            fabricNameNormalized,
            styleId: resolvedStyleId,
            styleSnapshot: resolvedStyleSnapshot as Prisma.InputJsonValue,
            colour: defaultColour,
            sizeGroups:
              dto.sizeGroups !== undefined
                ? dto.sizeGroups === null
                  ? Prisma.JsonNull
                  : (dto.sizeGroups as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            bom:
              dto.bom !== undefined
                ? dto.bom === null
                  ? Prisma.JsonNull
                  : (dto.bom as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            notes: normalizeOptional(dto.notes),
            charges: (dto.charges ?? {}) as Prisma.InputJsonValue,
            processCharges:
              dto.processCharges !== undefined
                ? (dto.processCharges as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            notesFormatVersion: 2,
            createdById: userId,
          },
        });
        createdId = created.id;
      } catch (err) {
        this.handleUniqueConstraintError(err, no, miId);
      }

      await this.applyValidatedTakes(tx, createdId!, no, miId, validatedTakes, userId);

      if (dto.cuttings?.length && this.cuttingsService) {
        for (let i = 0; i < dto.cuttings.length; i++) {
          const cDto = dto.cuttings[i];
          const cuttingInput = {
            ...cDto,
            colour:
              cDto.colour !== undefined && cDto.colour.trim() !== ''
                ? cDto.colour
                : (defaultColour ?? undefined),
            sizeGroups:
              cDto.sizeGroups !== undefined
                ? cDto.sizeGroups
                : (dto.sizeGroups ?? undefined),
            bom: cDto.bom !== undefined ? cDto.bom : (dto.bom ?? undefined),
          };
          await this.cuttingsService.createCuttingInTx(
            tx,
            createdId!,
            i + 1,
            cuttingInput,
          );
        }
      }

      const full = await tx.production.findUniqueOrThrow({
        where: { id: createdId! },
        include: PRODUCTION_INCLUDE,
      });
      return this.serializeProduction(full);
    });
  }

  async findAll(query: ProductionListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.ProductionWhereInput = {
      notesFormatVersion: 2,
      ...(query.measure ? { measure: query.measure } : {}),
      ...(query.productionType ? { productionType: query.productionType } : {}),
      ...(query.status === 'open'
        ? { closedAt: null }
        : query.status === 'closed'
          ? { closedAt: { not: null } }
          : {}),
      ...(search
        ? {
            OR: [
              { no: { contains: search, mode: 'insensitive' } },
              { miId: { contains: search, mode: 'insensitive' } },
              { fabricName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.production.findMany({
        where,
        include: PRODUCTION_INCLUDE,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.production.count({ where }),
    ]);

    return {
      items: items.map((item) => this.serializeProduction(item)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async findOne(id: string) {
    const production = await this.prisma.production.findUnique({
      where: { id },
      include: PRODUCTION_INCLUDE,
    });
    if (!production) {
      throw new NotFoundException({
        code: 'PRODUCTION_NOT_FOUND',
        message: 'Production not found',
      });
    }
    return this.serializeProduction(production);
  }

  async update(id: string, dto: UpdateProductionDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM productions WHERE id = ${id} FOR UPDATE`;
      const existing = await tx.production.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'PRODUCTION_NOT_FOUND',
          message: 'Production not found',
        });
      }
      if (existing.closedAt) {
        throw new ConflictException({
          code: 'PRODUCTION_CLOSED',
          message: `${existing.no} is closed and cannot be modified`,
        });
      }

      const data: Prisma.ProductionUpdateInput = {
        updatedBy: { connect: { id: userId } },
      };

      if (dto.manufacturingMethod !== undefined) {
        data.manufacturingMethod = dto.manufacturingMethod;
      }

      if (dto.styleId !== undefined) {
        if (dto.styleId === null) {
          data.style = { disconnect: true };
        } else {
          const style = await tx.style.findUnique({
            where: { id: dto.styleId },
          });
          if (!style || !style.isActive) {
            throw new BadRequestException({
              code: 'INVALID_STYLE_REFERENCE',
              message: `Style ${dto.styleId} was not found or is inactive`,
            });
          }
          data.style = { connect: { id: style.id } };
        }
      }

      if (dto.styleSnapshot !== undefined) {
        data.styleSnapshot = dto.styleSnapshot as Prisma.InputJsonValue;
      }
      if (dto.notes !== undefined) {
        data.notes = dto.notes === null ? null : normalizeOptional(dto.notes);
      }
      if (dto.charges !== undefined) {
        data.charges = dto.charges as Prisma.InputJsonValue;
      }
      if (dto.processCharges !== undefined) {
        data.processCharges =
          dto.processCharges === null
            ? Prisma.JsonNull
            : (dto.processCharges as Prisma.InputJsonValue);
      }
      if (dto.colour !== undefined) {
        data.colour = dto.colour === null ? null : normalizeOptional(dto.colour);
      }
      if (dto.sizeGroups !== undefined) {
        data.sizeGroups =
          dto.sizeGroups === null
            ? Prisma.JsonNull
            : (dto.sizeGroups as unknown as Prisma.InputJsonValue);
      }
      if (dto.bom !== undefined) {
        data.bom =
          dto.bom === null
            ? Prisma.JsonNull
            : (dto.bom as unknown as Prisma.InputJsonValue);
      }

      const updated = await tx.production.update({
        where: { id },
        data,
        include: PRODUCTION_INCLUDE,
      });
      return this.serializeProduction(updated);
    });
  }

  async allocateTakes(id: string, dto: AllocateTakesDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM productions WHERE id = ${id} FOR UPDATE`;
      const existing = await tx.production.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'PRODUCTION_NOT_FOUND',
          message: 'Production not found',
        });
      }
      if (existing.closedAt) {
        throw new ConflictException({
          code: 'PRODUCTION_CLOSED',
          message: `${existing.no} is closed and cannot allocate additional fabric`,
        });
      }

      const validatedTakes = await this.lockAndValidateTakes(
        tx,
        dto.takes,
        existing.measure,
        existing.fabricNameNormalized,
      );

      await this.applyValidatedTakes(
        tx,
        existing.id,
        existing.no,
        existing.miId,
        validatedTakes,
        userId,
      );

      const updated = await tx.production.findUniqueOrThrow({
        where: { id },
        include: PRODUCTION_INCLUDE,
      });
      return this.serializeProduction(updated);
    });
  }

  async updateSlipSettings(
    id: string,
    dto: UpdateSlipSettingsDto,
    userId: string,
  ) {
    const existing = await this.prisma.production.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PRODUCTION_NOT_FOUND',
        message: 'Production not found',
      });
    }

    const slipSettings = {
      brand: dto.brand.trim(),
      mrp: dto.mrp.trim(),
      mfd: dto.mfd.trim(),
      netQty: dto.netQty.trim(),
      sizes: dto.sizes.map((r) => ({
        size: r.size.trim(),
        pcs: r.pcs.trim(),
      })),
    };

    const updated = await this.prisma.production.update({
      where: { id },
      data: {
        slipSettings: slipSettings as unknown as Prisma.InputJsonValue,
        updatedById: userId,
      },
      include: PRODUCTION_INCLUDE,
    });
    return this.serializeProduction(updated);
  }

  private async lockAndValidateTakes(
    tx: Prisma.TransactionClient,
    takes: ProductionTakeInputDto[],
    measure: Measure,
    expectedFabricNormalized?: string,
  ): Promise<ValidatedTake[]> {
    const pieceIds = takes.map((t) => t.pieceId);
    const uniquePieceIds = Array.from(new Set(pieceIds)).sort();
    if (uniquePieceIds.length !== pieceIds.length) {
      throw new BadRequestException({
        code: 'DUPLICATE_PIECE_IN_REQUEST',
        message: 'Duplicate pieceId entries are not allowed in a single allocation request',
      });
    }

    await tx.$queryRaw`SELECT id FROM inward_pieces WHERE id IN (${Prisma.join(uniquePieceIds)}) FOR UPDATE`;

    const pieces = await tx.inwardPiece.findMany({
      where: { id: { in: uniquePieceIds } },
      include: {
        inward: { select: { id: true, no: true, status: true, billUnit: true } },
        fabric: { select: { id: true, name: true, nameNormalized: true, price: true, isActive: true } },
      },
    });
    const pieceMap = new Map(pieces.map((p) => [p.id, p]));

    let batchFabricNormalized = expectedFabricNormalized ?? null;
    const validated: ValidatedTake[] = [];

    for (const take of takes) {
      const piece = pieceMap.get(take.pieceId);
      if (
        !piece ||
        !piece.isActive ||
        piece.isCancelled ||
        piece.inward.status !== InwardStatus.ACTIVE ||
        !piece.fabric.isActive
      ) {
        throw new BadRequestException({
          code: 'INVALID_PIECE_REFERENCE',
          message: `Inward piece ${take.pieceId} was not found or is inactive/cancelled`,
        });
      }

      if (piece.inwardId !== take.inwardId) {
        throw new BadRequestException({
          code: 'PIECE_INWARD_MISMATCH',
          message: `Piece ${take.pieceId} does not belong to inward ${take.inwardId}`,
        });
      }

      const pieceUnit = piece.unit ?? piece.inward.billUnit;
      if (pieceUnit !== measure) {
        throw new ConflictException({
          code: 'MEASURE_MISMATCH',
          message: `Piece ${piece.code ?? piece.sno} is in ${pieceUnit}, but production requires ${measure}`,
        });
      }

      if (batchFabricNormalized === null) {
        batchFabricNormalized = piece.fabric.nameNormalized;
      } else if (piece.fabric.nameNormalized !== batchFabricNormalized) {
        throw new BadRequestException({
          code: 'MULTIPLE_FABRICS_NOT_ALLOWED',
          message: 'A production can allocate from one normalized fabric only',
        });
      }

      const qty = round3(Number(take.qty));
      if (!(qty > 0)) {
        throw new BadRequestException({
          code: 'INVALID_TAKE_QTY',
          message: 'Allocated quantity must be greater than 0',
        });
      }

      const totalQty = Number(piece.qty);
      const currentUsed = Number(piece.usedQty);
      const available = round3(totalQty - currentUsed);
      if (qty > available) {
        throw new ConflictException({
          code: 'INSUFFICIENT_PIECE_STOCK',
          message: `Only ${available} ${pieceUnit} available on piece ${piece.code ?? `#${piece.sno}`}`,
        });
      }

      const nextUsedQty = Math.min(totalQty, round3(currentUsed + qty));
      const fabricPrice = Number(piece.fabric.price);
      const pieceRate = Number(piece.rate);
      const rate = round2(fabricPrice > 0 ? fabricPrice : pieceRate);

      validated.push({
        inwardId: piece.inwardId,
        pieceId: piece.id,
        qty,
        rate,
        unit: pieceUnit,
        stockKey: `${pieceUnit}:${piece.fabric.nameNormalized}`,
        fabricName: piece.fabric.name,
        fabricNameNormalized: piece.fabric.nameNormalized,
        nextUsedQty,
      });
    }

    return validated;
  }

  private async applyValidatedTakes(
    tx: Prisma.TransactionClient,
    productionId: string,
    productionNo: string,
    miId: string,
    takes: ValidatedTake[],
    userId: string,
  ) {
    for (const take of takes) {
      await tx.inwardPiece.update({
        where: { id: take.pieceId },
        data: { usedQty: take.nextUsedQty },
      });

      await tx.productionTake.create({
        data: {
          productionId,
          inwardId: take.inwardId,
          pieceId: take.pieceId,
          qty: take.qty,
          rate: take.rate,
        },
      });

      await tx.stockMovement.create({
        data: {
          inwardId: take.inwardId,
          pieceId: take.pieceId,
          movementType: StockMovementType.PRODUCTION_ALLOCATION,
          stockKey: take.stockKey,
          measure: take.unit,
          qtyDelta: -take.qty,
          unitRate: take.rate,
          referenceNo: productionNo,
          note: `Allocated to ${productionNo} (${miId})`,
          createdById: userId,
        },
      });
    }
  }

  private async resolveIdentifiers(
    tx: Prisma.TransactionClient,
    requestedNo?: string,
    requestedMiId?: string,
  ): Promise<{ no: string; miId: string }> {
    const trimmedNo = requestedNo?.trim();
    const trimmedMiId = requestedMiId?.trim();

    if (!trimmedNo || !trimmedMiId) {
      // Serialize automatic identifier generation across all DB connections/instances
      // and roll back cleanly if the transaction aborts.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('productions_id_gen'))`;
    }

    const existing =
      !trimmedNo || !trimmedMiId
        ? await tx.production.findMany({
            select: { no: true, miId: true },
          })
        : [];

    let no = trimmedNo;
    if (!no) {
      let maxProd = 0;
      for (const row of existing) {
        const match = /^P-(\d+)$/i.exec(row.no.trim());
        if (match) {
          maxProd = Math.max(maxProd, Number(match[1]));
        }
      }
      no = `P-${String(Math.max(maxProd, existing.length) + 1).padStart(4, '0')}`;
    }

    let miId = trimmedMiId;
    if (!miId) {
      let maxMi = 0;
      for (const row of existing) {
        const match = /^MI(\d+)$/i.exec(row.miId.trim());
        if (match) {
          maxMi = Math.max(maxMi, Number(match[1]));
        }
      }
      miId = `MI${Math.max(maxMi, existing.length) + 1}`;
    }

    return { no, miId };
  }

  private handleUniqueConstraintError(
    err: unknown,
    no: string,
    miId: string,
  ): never {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      const target = String(err.meta?.target ?? '');
      if (target.includes('mi_id')) {
        throw new ConflictException({
          code: 'DUPLICATE_MI_ID',
          message: `Material Issue ID "${miId}" already exists`,
        });
      }
      throw new ConflictException({
        code: 'DUPLICATE_PRODUCTION_NO',
        message: `Production number "${no}" already exists`,
      });
    }
    throw err;
  }

  private serializeProduction(p: ProductionWithRelations) {
    const takes = p.takes.map((t) => ({
      id: t.id,
      productionId: t.productionId,
      inwardId: t.inwardId,
      inwardNo: t.inward.no,
      pieceId: t.pieceId,
      pieceCode: t.piece.code ?? `#${t.piece.sno}`,
      pieceType: t.piece.type,
      qty: Number(t.qty),
      rate: Number(t.rate),
      createdAt: t.createdAt,
    }));

    const fabricIssued = round3(takes.reduce((sum, t) => sum + t.qty, 0));
    const totalCost = round2(
      takes.reduce((sum, t) => sum + t.qty * t.rate, 0),
    );
    const avgRate = fabricIssued > 0 ? round2(totalCost / fabricIssued) : 0;

    return {
      id: p.id,
      no: p.no,
      miId: p.miId,
      productionType: p.productionType,
      manufacturingMethod: p.manufacturingMethod,
      measure: p.measure,
      fabricName: p.fabricName,
      fabricNameNormalized: p.fabricNameNormalized,
      styleId: p.styleId,
      styleSnapshot: p.styleSnapshot,
      colour: p.colour ?? null,
      sizeGroups: p.sizeGroups ?? null,
      bom: p.bom ?? [],
      notes: p.notes,
      charges: p.charges,
      processCharges: p.processCharges,
      slipSettings: (p as { slipSettings?: unknown }).slipSettings ?? null,
      notesFormatVersion: p.notesFormatVersion,
      closedAt: p.closedAt,
      createdById: p.createdById,
      updatedById: p.updatedById,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      takes,
      cuttings: (p.cuttings ?? []).map((c) => ({
        ...c,
        layMarkingAvg: Number(c.layMarkingAvg),
        fabricToUse: c.fabricToUse != null ? Number(c.fabricToUse) : null,
      })),
      balanceReturns: (p.balanceReturns ?? []).map((r) => ({
        id: r.id,
        inwardId: r.inwardId,
        inwardNo: r.inward.no,
        pieceId: r.pieceId,
        pieceCode: r.piece.code,
        pieceType: r.pieceType,
        qty: Number(r.qty),
        rate: Number(r.rate),
        date: r.returnedAt.toISOString().slice(0, 10),
        returnedAt: r.returnedAt,
      })),
      summary: {
        fabricIssued,
        avgRate,
        totalCost,
        piecesCount: takes.length,
      },
    };
  }
}
