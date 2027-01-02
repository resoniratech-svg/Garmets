import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CuttingStatus,
  InwardKind,
  InwardStatus,
  PieceType,
  Prisma,
  StockMovementType,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateCuttingDto,
  CreateCuttingNoteDto,
  CutSizeGroupDto,
  CuttingFormDto,
  SendBackCuttingDto,
  SizeCellDto,
  UpdateCuttingDto,
  UpdateCuttingNoteDto,
} from './dto/cutting.dto';
import { BalanceReturnDto } from './dto/e3.dto';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export interface CleanSizeCell {
  size: string;
  value: number;
}

export interface CleanSizeGroup {
  name: string;
  sizes: string[];
}

export interface CleanCuttingForm {
  rollWeight: number;
  layMarkingQty: number;
  onePcAvg: number;
  layQty: number;
  cuttingQty: number;
  consumedFabric: number;
  balance: number;
  cutBySize: { size: string; pcs: number }[];
}

const CUTTING_INCLUDE = {
  person: { select: { id: true, name: true, type: true, active: true } },
  notes: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      createdBy: { select: { id: true, username: true, fullName: true } },
    },
  },
};

type CuttingWithRelations = Prisma.ProductionCuttingGetPayload<{
  include: typeof CUTTING_INCLUDE;
}>;

@Injectable()
export class CuttingsService {
  constructor(private readonly prisma: PrismaService) {}

  assertCanAccessCutting(user: AuthenticatedUser): void {
    if (user.role === UserRole.SUPER_ADMIN) return;
    if (user.role === UserRole.ADMIN && user.modules.includes('PRODUCTION')) {
      return;
    }
    if (user.role === UserRole.EMPLOYEE && user.stages.includes('CUTTING')) {
      return;
    }
    throw new ForbiddenException(
      'Requires PRODUCTION module permission or CUTTING stage assignment',
    );
  }

  async listCuttings(productionId: string, user: AuthenticatedUser) {
    this.assertCanAccessCutting(user);
    await this.assertProductionExists(this.prisma, productionId);
    const cuttings = await this.prisma.productionCutting.findMany({
      where: { productionId },
      include: CUTTING_INCLUDE,
      orderBy: { no: 'asc' },
    });
    return cuttings.map((c) => this.serializeCutting(c));
  }

  async getCutting(
    productionId: string,
    cuttingId: string,
    user: AuthenticatedUser,
  ) {
    this.assertCanAccessCutting(user);
    const cutting = await this.prisma.productionCutting.findFirst({
      where: { id: cuttingId, productionId },
      include: CUTTING_INCLUDE,
    });
    if (!cutting) {
      throw new NotFoundException({
        code: 'CUTTING_NOT_FOUND',
        message: 'Cutting not found',
      });
    }
    return this.serializeCutting(cutting);
  }

  async getCuttingSummary(productionId: string) {
    return this.computeCuttingSummary(this.prisma, productionId);
  }

  private async computeCuttingSummary(
    client: PrismaService | Prisma.TransactionClient,
    productionId: string,
  ) {
    const production = await client.production.findUnique({
      where: { id: productionId },
      include: {
        takes: { select: { qty: true, rate: true } },
        balanceReturns: { select: { qty: true } },
        cuttings: {
          orderBy: { no: 'asc' },
          select: {
            id: true,
            no: true,
            isEndBits: true,
            status: true,
            fabricToUse: true,
            form: true,
          },
        },
      },
    });
    if (!production) {
      throw new NotFoundException({
        code: 'PRODUCTION_NOT_FOUND',
        message: 'Production not found',
      });
    }

    const fabricIssued = round3(
      production.takes.reduce((sum, t) => sum + Number(t.qty), 0),
    );
    const counted = (c: (typeof production.cuttings)[number]) =>
      !!c.form &&
      (c.status === CuttingStatus.submitted ||
        c.status === CuttingStatus.confirmed);

    const done = production.cuttings.filter(counted);
    const sumRollWeight = round3(
      done.reduce(
        (sum, c) =>
          sum + Number((c.form as Record<string, unknown>)?.rollWeight ?? 0),
        0,
      ),
    );
    const regularRollWeight = round3(
      done
        .filter((c) => !c.isEndBits)
        .reduce(
          (sum, c) =>
            sum + Number((c.form as Record<string, unknown>)?.rollWeight ?? 0),
          0,
        ),
    );
    const sumConsumed = round3(
      done.reduce(
        (sum, c) =>
          sum +
          Number((c.form as Record<string, unknown>)?.consumedFabric ?? 0),
        0,
      ),
    );
    const sumBalance = round3(
      done.reduce(
        (sum, c) =>
          sum + Number((c.form as Record<string, unknown>)?.balance ?? 0),
        0,
      ),
    );
    const endBits = round3(fabricIssued - sumConsumed);
    const returned = round3(
      (production.balanceReturns ?? []).reduce(
        (sum, r) => sum + Number(r.qty),
        0,
      ),
    );
    const plannedEndBits = round3(
      production.cuttings
        .filter((c) => c.isEndBits && !counted(c))
        .reduce((sum, c) => sum + Number(c.fabricToUse ?? 0), 0),
    );
    const openCuttings = production.cuttings.filter(
      (c) => !c.isEndBits && !counted(c),
    ).length;

    return {
      fabricIssued,
      sumRollWeight,
      notGiven: round3(fabricIssued - regularRollWeight),
      sumConsumed,
      sumBalance,
      endBits,
      returned,
      plannedEndBits,
      openCuttings,
      endBitsAvailable:
        openCuttings > 0
          ? 0
          : round3(Math.max(0, endBits - returned - plannedEndBits)),
    };
  }

  async createEndBitsCutting(productionId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const summary = await this.computeCuttingSummary(tx, productionId);
      if (summary.openCuttings > 0) {
        throw new ConflictException({
          code: 'OPEN_CUTTINGS_EXIST',
          message:
            'Finish every cutting first: end bits are known only after all cuttings are submitted',
        });
      }
      if (!(summary.endBitsAvailable > 0)) {
        throw new ConflictException({
          code: 'NO_END_BITS_AVAILABLE',
          message: 'No end bits left to send',
        });
      }

      const prod = await tx.production.findUniqueOrThrow({
        where: { id: productionId },
        select: { fabricName: true },
      });
      const maxRow = await tx.productionCutting.aggregate({
        where: { productionId },
        _max: { no: true },
      });
      const nextNo = (maxRow._max.no ?? 0) + 1;

      const created = await tx.productionCutting.create({
        data: {
          productionId,
          no: nextNo,
          isEndBits: true,
          colour: '',
          styleSnapshot: { fabric: prod.fabricName } as Prisma.InputJsonValue,
          sizeGrid: [] as Prisma.InputJsonValue,
          layMarkingAvg: 0,
          fabricToUse: summary.endBitsAvailable,
          bom: [] as Prisma.InputJsonValue,
          charges: {} as Prisma.InputJsonValue,
          status: CuttingStatus.notSent,
        },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(created);
    });
  }

  async returnEndBitsToStock(
    productionId: string,
    dto: BalanceReturnDto,
    userId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const summary = await this.computeCuttingSummary(tx, productionId);
      if (summary.openCuttings > 0) {
        throw new ConflictException({
          code: 'OPEN_CUTTINGS_EXIST',
          message:
            'Finish every cutting first: end bits are known only after all cuttings are submitted',
        });
      }
      const qty = round3(Number(dto.qty));
      if (!(qty > 0)) {
        throw new BadRequestException({
          code: 'INVALID_RETURN_QTY',
          message: 'Enter the qty to return (> 0)',
        });
      }
      if (qty > summary.endBitsAvailable) {
        throw new ConflictException({
          code: 'INSUFFICIENT_END_BITS',
          message: `Only ${summary.endBitsAvailable} left to return`,
        });
      }

      const prod = await tx.production.findUniqueOrThrow({
        where: { id: productionId },
        include: {
          takes: { select: { qty: true, rate: true } },
          balanceReturns: { select: { id: true } },
        },
      });
      if (!prod.takes.length) {
        throw new ConflictException({
          code: 'NO_PRODUCTION_FABRIC',
          message: 'This production has no allocated fabric',
        });
      }

      const totalTaken = prod.takes.reduce((sum, t) => sum + Number(t.qty), 0);
      const totalCost = prod.takes.reduce(
        (sum, t) => sum + Number(t.qty) * Number(t.rate),
        0,
      );
      const rate = totalTaken > 0 ? round2(totalCost / totalTaken) : 0;

      const pieceType = dto.type ?? PieceType.Lump;
      const n = prod.balanceReturns.length + 1;
      const retNo = `RET/${prod.no}/${n}`;
      const pieceCode = `${retNo}-${pieceType === PieceType.Roll ? 'R' : 'L'}1`;
      const todayUtc = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);

      const inward = await tx.inward.create({
        data: {
          no: retNo,
          noNormalized: retNo.toLowerCase(),
          grd: todayUtc,
          supplier: `Balance from ${prod.no}`,
          supplierNormalized: `balance from ${prod.no.toLowerCase()}`,
          billNo: null,
          billDate: todayUtc,
          billAmount: round2(qty * rate),
          billUnit: prod.measure,
          billQty: qty,
          kind: InwardKind.balanceReturn,
          status: InwardStatus.ACTIVE,
          productionId: prod.id,
          createdById: userId,
        },
      });

      const fabric = await tx.inwardFabric.create({
        data: {
          inwardId: inward.id,
          name: prod.fabricName,
          nameNormalized: prod.fabricNameNormalized,
          price: rate,
          sortOrder: 0,
        },
      });

      const piece = await tx.inwardPiece.create({
        data: {
          inwardId: inward.id,
          fabricId: fabric.id,
          code: pieceCode,
          sno: 1,
          type: pieceType,
          unit: prod.measure,
          qty,
          usedQty: 0,
          rate,
        },
      });

      const balanceReturn = await tx.productionBalanceReturn.create({
        data: {
          productionId: prod.id,
          inwardId: inward.id,
          pieceId: piece.id,
          qty,
          rate,
          pieceType,
          createdById: userId,
        },
      });

      await tx.stockMovement.create({
        data: {
          inwardId: inward.id,
          pieceId: piece.id,
          movementType: StockMovementType.PRODUCTION_RETURN,
          stockKey: `${prod.measure}:${prod.fabricNameNormalized}`,
          measure: prod.measure,
          qtyDelta: qty,
          unitRate: rate,
          referenceNo: retNo,
          note: `Balance returned from ${prod.no}`,
          createdById: userId,
        },
      });

      return {
        id: balanceReturn.id,
        productionId: prod.id,
        inwardId: inward.id,
        inwardNo: inward.no,
        pieceId: piece.id,
        pieceCode,
        pieceType,
        qty: Number(balanceReturn.qty),
        rate: Number(balanceReturn.rate),
        returnedAt: balanceReturn.returnedAt,
      };
    });
  }

  async addCutting(productionId: string, dto: CreateCuttingDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const maxRow = await tx.productionCutting.aggregate({
        where: { productionId },
        _max: { no: true },
      });
      const nextNo = (maxRow._max.no ?? 0) + 1;
      const created = await this.createCuttingInTx(tx, productionId, nextNo, dto);
      return this.serializeCutting(created);
    });
  }

  async createCuttingInTx(
    tx: Prisma.TransactionClient,
    productionId: string,
    no: number,
    dto: CreateCuttingDto,
  ): Promise<CuttingWithRelations> {
    const grid = this.cleanSizeGrid(dto.sizeGrid);
    const groups = this.cleanSizeGroups(dto.sizeGroups ?? undefined, grid);
    const { resolvedStyleId, resolvedStyleSnapshot } =
      await this.resolveCuttingStyle(tx, dto.styleId, dto.styleSnapshot, dto.colour);
    const resolvedPersonId = await this.resolveActivePersonId(tx, dto.personId);

    return tx.productionCutting.create({
      data: {
        productionId,
        no,
        isEndBits: false,
        colour: (dto.colour ?? '').trim(),
        styleId: resolvedStyleId,
        styleSnapshot: resolvedStyleSnapshot as Prisma.InputJsonValue,
        sizeGrid: grid as unknown as Prisma.InputJsonValue,
        sizeGroups: groups
          ? (groups as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        layMarkingAvg: round3(Math.max(0, Number(dto.layMarkingAvg) || 0)),
        fabricToUse:
          dto.fabricToUse != null && dto.fabricToUse > 0
            ? round3(dto.fabricToUse)
            : null,
        bom: (dto.bom ?? []) as unknown as Prisma.InputJsonValue,
        charges: (dto.charges ?? {}) as Prisma.InputJsonValue,
        personId: resolvedPersonId,
        status: CuttingStatus.notSent,
      },
      include: CUTTING_INCLUDE,
    });
  }

  async updateCutting(
    productionId: string,
    cuttingId: string,
    dto: UpdateCuttingDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const existing = await this.findCuttingOrThrow(tx, productionId, cuttingId);

      if (
        existing.status !== CuttingStatus.notSent &&
        existing.status !== CuttingStatus.sent
      ) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${existing.no} was already received by the cutting master`,
        });
      }

      const nextGrid =
        dto.sizeGrid !== undefined
          ? this.cleanSizeGrid(dto.sizeGrid)
          : (existing.sizeGrid as unknown as CleanSizeCell[]);

      const nextGroups =
        dto.sizeGroups !== undefined
          ? dto.sizeGroups === null
            ? null
            : (this.cleanSizeGroups(dto.sizeGroups, nextGrid) ?? null)
          : dto.sizeGrid !== undefined
            ? (this.cleanSizeGroups(
                (existing.sizeGroups as unknown as CutSizeGroupDto[] | null) ??
                  undefined,
                nextGrid,
              ) ?? null)
            : undefined;

      const data: Prisma.ProductionCuttingUpdateInput = {};

      if (dto.colour !== undefined) {
        data.colour = dto.colour.trim();
      }
      if (dto.styleId !== undefined || dto.styleSnapshot !== undefined) {
        const nextColour = dto.colour !== undefined ? dto.colour : existing.colour;
        const { resolvedStyleId, resolvedStyleSnapshot } =
          await this.resolveCuttingStyle(
            tx,
            dto.styleId !== undefined ? dto.styleId : existing.styleId,
            dto.styleSnapshot ??
              (existing.styleSnapshot as Record<string, unknown>),
            nextColour,
            dto.styleId !== undefined && dto.styleId !== existing.styleId,
          );
        data.style = resolvedStyleId
          ? { connect: { id: resolvedStyleId } }
          : { disconnect: true };
        data.styleSnapshot = resolvedStyleSnapshot as Prisma.InputJsonValue;
      } else if (dto.colour !== undefined) {
        const snap = {
          ...(existing.styleSnapshot as Record<string, unknown>),
          ...(dto.colour.trim() ? { colour: dto.colour.trim() } : {}),
        };
        data.styleSnapshot = snap as Prisma.InputJsonValue;
      }

      if (dto.sizeGrid !== undefined) {
        data.sizeGrid = nextGrid as unknown as Prisma.InputJsonValue;
      }
      if (nextGroups !== undefined) {
        data.sizeGroups =
          nextGroups === null
            ? Prisma.JsonNull
            : (nextGroups as unknown as Prisma.InputJsonValue);
      }
      if (dto.layMarkingAvg !== undefined) {
        data.layMarkingAvg = round3(Math.max(0, Number(dto.layMarkingAvg) || 0));
      }
      if (dto.fabricToUse !== undefined) {
        data.fabricToUse =
          dto.fabricToUse === null || dto.fabricToUse <= 0
            ? null
            : round3(dto.fabricToUse);
      }
      if (dto.bom !== undefined) {
        data.bom = dto.bom as unknown as Prisma.InputJsonValue;
      }
      if (dto.charges !== undefined) {
        data.charges = dto.charges as Prisma.InputJsonValue;
      }
      if (dto.personId !== undefined) {
        const resolvedPersonId = await this.resolveActivePersonId(tx, dto.personId);
        data.person = resolvedPersonId
          ? { connect: { id: resolvedPersonId } }
          : { disconnect: true };
      }

      const updated = await tx.productionCutting.update({
        where: { id: existing.id },
        data,
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async deleteCutting(productionId: string, cuttingId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const existing = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (existing.status !== CuttingStatus.notSent) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${existing.no} was already sent to cutting`,
        });
      }
      await tx.productionCutting.delete({ where: { id: existing.id } });
      return { deleted: true, id: existing.id, no: existing.no };
    });
  }

  async sendCutting(productionId: string, cuttingId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const c = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (c.status !== CuttingStatus.notSent) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${c.no} is already ${c.status}`,
        });
      }
      if (!c.personId) {
        throw new BadRequestException({
          code: 'CUTTING_PERSON_REQUIRED',
          message: `Choose the cutting person for C${c.no}`,
        });
      }
      const person = await tx.productionPerson.findUnique({
        where: { id: c.personId },
      });
      if (!person || !person.active) {
        throw new BadRequestException({
          code: 'INVALID_PERSON_REFERENCE',
          message: 'Assigned cutting person was not found or is inactive',
        });
      }
      let resolvedColour = c.colour.trim();
      if (!resolvedColour) {
        const takes = await tx.productionTake.findMany({
          where: { productionId },
          include: { piece: { include: { fabric: true } } },
        });
        const foundColours = new Map<string, string>();
        for (const t of takes) {
          const raw = (t.piece?.colour ?? t.piece?.fabric?.colour ?? '').trim();
          if (!raw) continue;
          const key = raw.toLowerCase();
          if (!foundColours.has(key)) foundColours.set(key, raw);
        }
        if (foundColours.size === 0) {
          throw new BadRequestException({
            code: 'CUTTING_COLOUR_REQUIRED',
            message: `Enter the colour of C${c.no} or allocate fabric rolls with colour metadata`,
          });
        }
        if (foundColours.size > 1) {
          throw new BadRequestException({
            code: 'CONFLICTING_ALLOCATED_COLOURS',
            message: `Allocated rolls for C${c.no} contain conflicting colours (${[...foundColours.values()].join(', ')}). Specify colour or create separate colour-specific cuttings.`,
          });
        }
        resolvedColour = [...foundColours.values()][0];
      }
      const snap = (c.styleSnapshot ?? {}) as Record<string, unknown>;
      if (
        !String(snap.styleName ?? '').trim() &&
        !String(snap.styleId ?? '').trim()
      ) {
        throw new BadRequestException({
          code: 'CUTTING_STYLE_REQUIRED',
          message: `Choose the style of C${c.no}`,
        });
      }
      const grid = (c.sizeGrid as unknown as CleanSizeCell[]) ?? [];
      const perLay = grid.reduce(
        (sum, cell) => sum + (cell.size.trim() ? Math.max(0, Math.round(cell.value || 0)) : 0),
        0,
      );
      if (!(perLay > 0)) {
        throw new BadRequestException({
          code: 'LAY_MARKING_SIZES_REQUIRED',
          message: `Fill the lay marking sizes of C${c.no}`,
        });
      }
      if (!(Number(c.layMarkingAvg) > 0)) {
        throw new BadRequestException({
          code: 'LAY_MARKING_AVG_REQUIRED',
          message: `Enter the Lay Marking AVG of C${c.no}`,
        });
      }

      const updated = await tx.productionCutting.update({
        where: { id: c.id },
        data: {
          status: CuttingStatus.sent,
          sentAt: new Date(),
          ...(resolvedColour !== c.colour ? { colour: resolvedColour } : {}),
        },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async recallCutting(productionId: string, cuttingId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const c = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (c.status !== CuttingStatus.sent) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${c.no} cannot be recalled from status "${c.status}"`,
        });
      }
      const updated = await tx.productionCutting.update({
        where: { id: c.id },
        data: { status: CuttingStatus.notSent, sentAt: null },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async receiveCutting(
    productionId: string,
    cuttingId: string,
    user: AuthenticatedUser,
  ) {
    this.assertCanAccessCutting(user);
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const c = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (c.status !== CuttingStatus.sent) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${c.no} is not waiting to be received`,
        });
      }
      const updated = await tx.productionCutting.update({
        where: { id: c.id },
        data: { status: CuttingStatus.received, receivedAt: new Date() },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async saveCuttingForm(
    productionId: string,
    cuttingId: string,
    dto: CuttingFormDto,
    user: AuthenticatedUser,
  ) {
    this.assertCanAccessCutting(user);
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const c = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (
        c.status !== CuttingStatus.received &&
        c.status !== CuttingStatus.sentBack
      ) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${c.no} form cannot be edited in status "${c.status}"`,
        });
      }
      const cleaned = this.cleanCuttingForm(c, dto);
      const updated = await tx.productionCutting.update({
        where: { id: c.id },
        data: { form: cleaned as unknown as Prisma.InputJsonValue },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async submitCutting(
    productionId: string,
    cuttingId: string,
    dto: CuttingFormDto,
    user: AuthenticatedUser,
  ) {
    this.assertCanAccessCutting(user);
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const c = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (
        c.status !== CuttingStatus.received &&
        c.status !== CuttingStatus.sentBack
      ) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${c.no} cannot be submitted from status "${c.status}"`,
        });
      }
      const cleaned = this.cleanCuttingForm(c, dto);
      if (!(cleaned.cuttingQty > 0)) {
        throw new BadRequestException({
          code: 'INVALID_CUTTING_QTY',
          message: 'Enter the Cutting Quantity (> 0)',
        });
      }
      const totalBySize = cleaned.cutBySize.reduce((sum, r) => sum + r.pcs, 0);
      if (totalBySize !== cleaned.cuttingQty) {
        throw new BadRequestException({
          code: 'CUTTING_QTY_MISMATCH',
          message: `Cut pieces by size total ${totalBySize}, but Cutting Quantity is ${cleaned.cuttingQty}`,
        });
      }

      const updated = await tx.productionCutting.update({
        where: { id: c.id },
        data: {
          form: cleaned as unknown as Prisma.InputJsonValue,
          status: CuttingStatus.submitted,
          submittedAt: new Date(),
        },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async confirmCutting(productionId: string, cuttingId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const c = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (c.status !== CuttingStatus.submitted) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${c.no} is not waiting for confirmation`,
        });
      }
      const updated = await tx.productionCutting.update({
        where: { id: c.id },
        data: {
          status: CuttingStatus.confirmed,
          confirmedAt: new Date(),
          sendBackNote: null,
        },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async sendBackCutting(
    productionId: string,
    cuttingId: string,
    dto: SendBackCuttingDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      const c = await this.findCuttingOrThrow(tx, productionId, cuttingId);
      if (c.status !== CuttingStatus.submitted) {
        throw new ConflictException({
          code: 'INVALID_CUTTING_TRANSITION',
          message: `C${c.no} is not waiting for confirmation`,
        });
      }
      const updated = await tx.productionCutting.update({
        where: { id: c.id },
        data: {
          status: CuttingStatus.sentBack,
          sendBackNote: dto.note.trim(),
        },
        include: CUTTING_INCLUDE,
      });
      return this.serializeCutting(updated);
    });
  }

  async listNotes(
    productionId: string,
    cuttingId: string,
    user: AuthenticatedUser,
  ) {
    this.assertCanAccessCutting(user);
    await this.findCuttingOrThrow(this.prisma, productionId, cuttingId);
    const notes = await this.prisma.cuttingNote.findMany({
      where: { cuttingId },
      include: {
        createdBy: { select: { id: true, username: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return notes.map((n) => ({
      id: n.id,
      cuttingId: n.cuttingId,
      text: n.text,
      createdById: n.createdById,
      createdByName: n.createdBy.fullName,
      updatedById: n.updatedById,
      at: n.createdAt,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    }));
  }

  async addNote(
    productionId: string,
    cuttingId: string,
    dto: CreateCuttingNoteDto,
    user: AuthenticatedUser,
  ) {
    this.assertCanAccessCutting(user);
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      await this.findCuttingOrThrow(tx, productionId, cuttingId);
      const note = await tx.cuttingNote.create({
        data: {
          cuttingId,
          text: dto.text.trim(),
          createdById: user.id,
        },
        include: {
          createdBy: { select: { id: true, username: true, fullName: true } },
        },
      });
      return {
        id: note.id,
        cuttingId: note.cuttingId,
        text: note.text,
        createdById: note.createdById,
        createdByName: note.createdBy.fullName,
        updatedById: note.updatedById,
        at: note.createdAt,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      };
    });
  }

  async updateNote(
    productionId: string,
    cuttingId: string,
    noteId: string,
    dto: UpdateCuttingNoteDto,
    user: AuthenticatedUser,
  ) {
    this.assertCanAccessCutting(user);
    return this.prisma.$transaction(async (tx) => {
      await this.lockOpenProduction(tx, productionId);
      await this.findCuttingOrThrow(tx, productionId, cuttingId);
      const existing = await tx.cuttingNote.findFirst({
        where: { id: noteId, cuttingId },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'CUTTING_NOTE_NOT_FOUND',
          message: 'Cutting note not found',
        });
      }
      const updated = await tx.cuttingNote.update({
        where: { id: existing.id },
        data: {
          text: dto.text.trim(),
          updatedById: user.id,
        },
        include: {
          createdBy: { select: { id: true, username: true, fullName: true } },
        },
      });
      return {
        id: updated.id,
        cuttingId: updated.cuttingId,
        text: updated.text,
        createdById: updated.createdById,
        createdByName: updated.createdBy.fullName,
        updatedById: updated.updatedById,
        at: updated.createdAt,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      };
    });
  }

  private async assertProductionExists(
    client: PrismaService | Prisma.TransactionClient,
    productionId: string,
  ) {
    const p = await client.production.findUnique({
      where: { id: productionId },
      select: { id: true },
    });
    if (!p) {
      throw new NotFoundException({
        code: 'PRODUCTION_NOT_FOUND',
        message: 'Production not found',
      });
    }
  }

  private async lockOpenProduction(
    tx: Prisma.TransactionClient,
    productionId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM productions WHERE id = ${productionId} FOR UPDATE`;
    const p = await tx.production.findUnique({
      where: { id: productionId },
      select: { id: true, no: true, closedAt: true },
    });
    if (!p) {
      throw new NotFoundException({
        code: 'PRODUCTION_NOT_FOUND',
        message: 'Production not found',
      });
    }
    if (p.closedAt) {
      throw new ConflictException({
        code: 'PRODUCTION_CLOSED',
        message: `${p.no} is closed`,
      });
    }
    return p;
  }

  private async findCuttingOrThrow(
    client: PrismaService | Prisma.TransactionClient,
    productionId: string,
    cuttingId: string,
  ) {
    const cutting = await client.productionCutting.findFirst({
      where: { id: cuttingId, productionId },
    });
    if (!cutting) {
      throw new NotFoundException({
        code: 'CUTTING_NOT_FOUND',
        message: 'Cutting not found',
      });
    }
    return cutting;
  }

  private cleanSizeGrid(grid: SizeCellDto[]): CleanSizeCell[] {
    const cleaned = (grid ?? [])
      .map((cell) => ({
        size: String(cell.size ?? '').trim(),
        value: Math.max(0, Math.round(Number(cell.value) || 0)),
      }))
      .filter((cell) => cell.size.length > 0);

    const seen = new Set<string>();
    for (const cell of cleaned) {
      const key = cell.size.toLowerCase();
      if (seen.has(key)) {
        throw new BadRequestException({
          code: 'DUPLICATE_SIZE_IN_GRID',
          message: `Size ${cell.size} appears more than once in sizeGrid`,
        });
      }
      seen.add(key);
    }
    return cleaned;
  }

  private cleanSizeGroups(
    groups: CutSizeGroupDto[] | undefined,
    grid: CleanSizeCell[],
  ): CleanSizeGroup[] | undefined {
    if (!groups?.length) return undefined;
    const validSizes = new Set(grid.map((c) => c.size));
    const cleaned = groups
      .map((g) => ({
        name: String(g.name ?? '').trim(),
        sizes: (g.sizes ?? []).filter((z) => validSizes.has(z)),
      }))
      .filter((g) => g.name.length > 0 && g.sizes.length > 0);

    const used = new Set<string>();
    for (const g of cleaned) {
      for (const z of g.sizes) {
        if (used.has(z)) {
          throw new BadRequestException({
            code: 'DUPLICATE_SIZE_IN_GROUPS',
            message: `Size ${z} is assigned to more than one size group`,
          });
        }
        used.add(z);
      }
    }
    return cleaned.length ? cleaned : undefined;
  }

  private cleanCuttingForm(
    cutting: { sizeGrid: Prisma.JsonValue },
    form: CuttingFormDto,
  ): CleanCuttingForm {
    const n3 = (v: number) => round3(Math.max(0, Number(v) || 0));
    const nInt = (v: number) => Math.max(0, Math.round(Number(v) || 0));
    const gridSizes = new Set(
      ((cutting.sizeGrid as unknown as CleanSizeCell[]) ?? []).map((g) => g.size),
    );
    return {
      rollWeight: n3(form.rollWeight),
      layMarkingQty: nInt(form.layMarkingQty),
      onePcAvg: n3(form.onePcAvg),
      layQty: nInt(form.layQty),
      cuttingQty: nInt(form.cuttingQty),
      consumedFabric: n3(form.consumedFabric),
      balance: n3(form.balance),
      cutBySize: (form.cutBySize ?? [])
        .filter((r) => gridSizes.has(r.size))
        .map((r) => ({ size: r.size, pcs: nInt(r.pcs) })),
    };
  }

  private async resolveCuttingStyle(
    tx: Prisma.TransactionClient,
    styleId: string | null | undefined,
    styleSnapshot: Record<string, unknown> | undefined,
    colour?: string,
    preferMasterSnapshot = false,
  ): Promise<{
    resolvedStyleId: string | null;
    resolvedStyleSnapshot: Record<string, unknown>;
  }> {
    let resolvedStyleId: string | null = null;
    let snap: Record<string, unknown> = styleSnapshot ? { ...styleSnapshot } : {};

    if (styleId?.trim()) {
      const style = await tx.style.findUnique({ where: { id: styleId.trim() } });
      if (!style || !style.isActive) {
        throw new BadRequestException({
          code: 'INVALID_STYLE_REFERENCE',
          message: `Style ${styleId} was not found or is inactive`,
        });
      }
      resolvedStyleId = style.id;
      if (preferMasterSnapshot || !styleSnapshot) {
        snap = {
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

    if (colour?.trim()) {
      snap = { ...snap, colour: colour.trim() };
    }
    return { resolvedStyleId, resolvedStyleSnapshot: snap };
  }

  private async resolveActivePersonId(
    tx: Prisma.TransactionClient,
    personId: string | null | undefined,
  ): Promise<string | null> {
    if (!personId?.trim()) return null;
    const person = await tx.productionPerson.findUnique({
      where: { id: personId.trim() },
    });
    if (!person || !person.active) {
      throw new BadRequestException({
        code: 'INVALID_PERSON_REFERENCE',
        message: `Production person ${personId} was not found or is inactive`,
      });
    }
    return person.id;
  }

  private serializeCutting(c: CuttingWithRelations) {
    const form = c.form as CleanCuttingForm | null;
    return {
      id: c.id,
      productionId: c.productionId,
      no: c.no,
      label: `C${c.no}`,
      isEndBits: c.isEndBits,
      colour: c.colour,
      styleId: c.styleId,
      styleSnapshot: c.styleSnapshot,
      sizeGrid: c.sizeGrid,
      sizeGroups: c.sizeGroups,
      layMarkingAvg: Number(c.layMarkingAvg),
      fabricToUse: c.fabricToUse != null ? Number(c.fabricToUse) : null,
      bom: c.bom,
      charges: c.charges,
      personId: c.personId,
      person: c.person
        ? { id: c.person.id, name: c.person.name, type: c.person.type }
        : null,
      status: c.status,
      form: form
        ? {
            ...form,
            layMarkingAvg: Number(c.layMarkingAvg),
          }
        : null,
      notes: c.notes.map((n) => ({
        id: n.id,
        cuttingId: n.cuttingId,
        text: n.text,
        createdById: n.createdById,
        createdByName: n.createdBy.fullName,
        updatedById: n.updatedById,
        at: n.createdAt,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      })),
      sendBackNote: c.sendBackNote,
      sentAt: c.sentAt,
      receivedAt: c.receivedAt,
      submittedAt: c.submittedAt,
      confirmedAt: c.confirmedAt,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }
}
