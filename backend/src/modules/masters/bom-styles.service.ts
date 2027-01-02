import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BomChargeSection, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  BomListQueryDto,
  CreateBomTemplateDto,
  CreateStyleDto,
  ImportStylesDto,
  StyleListQueryDto,
  UpdateBomTemplateDto,
  UpdateStyleDto,
} from './dto/bom-styles.dto';

function normText(value: string): string {
  return value.trim().toLowerCase();
}

function normStyleNo(value: string): string {
  return value.trim().replace(/\s+/g, '').toUpperCase();
}

function optStr(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const STYLE_INCLUDE = {
  sizeGroups: { orderBy: { sortOrder: 'asc' as const } },
  bomItems: { orderBy: { sortOrder: 'asc' as const } },
  processCharges: { orderBy: { sortOrder: 'asc' as const } },
};

const BOM_INCLUDE = {
  materials: { orderBy: { sortOrder: 'asc' as const } },
  charges: { orderBy: { sortOrder: 'asc' as const } },
  sizePrices: { orderBy: { sortOrder: 'asc' as const } },
};

type StyleWithRelations = Prisma.StyleGetPayload<{
  include: typeof STYLE_INCLUDE;
}>;

type BomWithRelations = Prisma.BomTemplateGetPayload<{
  include: typeof BOM_INCLUDE;
}>;

@Injectable()
export class BomStylesService {
  constructor(private readonly prisma: PrismaService) {}

  /* ==================== Styles ==================== */

  async listStyles(query: StyleListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.StyleWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.category?.trim()
        ? { productCategory: { equals: query.category.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.product?.trim()
        ? { product: { contains: query.product.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.fabric?.trim()
        ? { fabric: { contains: query.fabric.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.status?.trim()
        ? { status: { equals: query.status.trim(), mode: 'insensitive' } }
        : {}),
      ...(term
        ? {
            OR: [
              { styleName: { contains: term, mode: 'insensitive' } },
              { styleNo: { contains: term, mode: 'insensitive' } },
              { product: { contains: term, mode: 'insensitive' } },
              { fabric: { contains: term, mode: 'insensitive' } },
              { pattern: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.style.findMany({
        where,
        include: STYLE_INCLUDE,
        orderBy: [{ styleNo: 'asc' }, { pattern: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.style.count({ where }),
    ]);

    return {
      items: items.map((s) => this.serializeStyle(s)),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async getStyle(id: string) {
    const found = await this.prisma.style.findUnique({
      where: { id },
      include: STYLE_INCLUDE,
    });
    if (!found) {
      throw new NotFoundException({
        message: `Style "${id}" was not found`,
        code: 'STYLE_NOT_FOUND',
      });
    }
    return this.serializeStyle(found);
  }

  async createStyle(dto: CreateStyleDto) {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await this.validateStyleReferences(tx, dto);
        return tx.style.create({
          data: {
            styleName: dto.styleName.trim(),
            styleNo: dto.styleNo.trim(),
            styleNoNormalized: normStyleNo(dto.styleNo),
            styleNoRevised: optStr(dto.styleNoRevised),
            product: dto.product.trim(),
            productCategory: optStr(dto.productCategory),
            productCategoryId: optStr(dto.productCategoryId),
            productTypeId: optStr(dto.productTypeId),
            fit: optStr(dto.fit),
            sleeves: optStr(dto.sleeves),
            fabric: dto.fabric.trim(),
            fabricType: optStr(dto.fabricType),
            fabricMasterId: optStr(dto.fabricMasterId),
            colour: optStr(dto.colour),
            gsm: optStr(dto.gsm),
            reedPick: optStr(dto.reedPick),
            width: optStr(dto.width),
            pattern: dto.pattern?.trim() ?? '',
            patternNormalized: normText(dto.pattern ?? ''),
            status: dto.status?.trim() || 'Regular',
            boxMode: optStr(dto.boxMode),
            fabricPerPiece: dto.fabricPerPiece ?? null,
            fabricPerPieceUnit: dto.fabricPerPieceUnit ?? null,
            defaultMethod: optStr(dto.defaultMethod),
            inHousePerPiece: dto.inHousePerPiece ?? null,
            outsidePerPiece: dto.outsidePerPiece ?? null,
            hiddenFields: dto.hiddenFields ?? [],
            customFields: (dto.customFields as Prisma.InputJsonValue) ?? undefined,
            applicableUnits: dto.applicableUnits ?? [],
            charges: (dto.charges as Prisma.InputJsonValue) ?? {},
            sizeGroups: {
              create: (dto.sizeGroups ?? []).map((g, idx) => ({
                sizeMasterId: optStr(g.sizeMasterId),
                label: g.label.trim(),
                sizes: g.sizes.map((s) => s.trim()).filter(Boolean),
                fabricPerPiece: g.fabricPerPiece,
                makingRate: g.makingRate ?? null,
                sortOrder: idx,
              })),
            },
            bomItems: {
              create: (dto.bom ?? []).map((b, idx) => ({
                rawMaterialId: optStr(b.rawMaterialId),
                item: b.item.trim(),
                qtyPerPiece: b.qtyPerPiece,
                unit: b.unit.trim(),
                rate: b.rate,
                consumeUnit: optStr(b.consumeUnit),
                conversionFactor: b.conversionFactor ?? null,
                availableStock: b.availableStock ?? null,
                sortOrder: idx,
              })),
            },
            processCharges: {
              create: (dto.processCharges ?? []).map((pc, idx) => ({
                key: pc.key.trim(),
                label: optStr(pc.label),
                enabled: pc.enabled ?? true,
                rate: pc.rate,
                basis: pc.basis?.trim() || 'per_piece',
                doneBy: pc.doneBy?.trim() || 'own',
                vendor: optStr(pc.vendor),
                effectiveDate: optStr(pc.effectiveDate),
                sortOrder: idx,
              })),
            },
          },
          include: STYLE_INCLUDE,
        });
      });
      return this.serializeStyle(created);
    } catch (error) {
      this.rethrowConflict(
        error,
        `Style "${dto.styleNo.trim()}" already exists`,
        'DUPLICATE_STYLE',
      );
      throw error;
    }
  }

  async updateStyle(id: string, dto: UpdateStyleDto) {
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.style.findUnique({
          where: { id },
          include: STYLE_INCLUDE,
        });
        if (!existing) {
          throw new NotFoundException({
            message: `Style "${id}" was not found`,
            code: 'STYLE_NOT_FOUND',
          });
        }

        await this.validateStyleReferences(tx, dto, {
          productCategoryId: existing.productCategoryId,
          productTypeId: existing.productTypeId,
          fabricMasterId: existing.fabricMasterId,
        });

        const nextStyleNo =
          dto.styleNo !== undefined ? dto.styleNo.trim() : existing.styleNo;
        const nextPattern =
          dto.pattern !== undefined ? dto.pattern.trim() : existing.pattern;

        if (dto.sizeGroups) {
          await tx.styleSizeGroup.deleteMany({ where: { styleId: id } });
        }
        if (dto.bom) {
          await tx.styleBomItem.deleteMany({ where: { styleId: id } });
        }
        if (dto.processCharges) {
          await tx.styleProcessCharge.deleteMany({ where: { styleId: id } });
        }

        return tx.style.update({
          where: { id },
          data: {
            ...(dto.styleName !== undefined ? { styleName: dto.styleName.trim() } : {}),
            styleNo: nextStyleNo,
            styleNoNormalized: normStyleNo(nextStyleNo),
            ...(dto.styleNoRevised !== undefined
              ? { styleNoRevised: optStr(dto.styleNoRevised) }
              : {}),
            ...(dto.product !== undefined ? { product: dto.product.trim() } : {}),
            ...(dto.productCategory !== undefined
              ? { productCategory: optStr(dto.productCategory) }
              : {}),
            ...(dto.productCategoryId !== undefined
              ? { productCategoryId: optStr(dto.productCategoryId) }
              : {}),
            ...(dto.productTypeId !== undefined
              ? { productTypeId: optStr(dto.productTypeId) }
              : {}),
            ...(dto.fit !== undefined ? { fit: optStr(dto.fit) } : {}),
            ...(dto.sleeves !== undefined ? { sleeves: optStr(dto.sleeves) } : {}),
            ...(dto.fabric !== undefined ? { fabric: dto.fabric.trim() } : {}),
            ...(dto.fabricType !== undefined
              ? { fabricType: optStr(dto.fabricType) }
              : {}),
            ...(dto.fabricMasterId !== undefined
              ? { fabricMasterId: optStr(dto.fabricMasterId) }
              : {}),
            ...(dto.colour !== undefined ? { colour: optStr(dto.colour) } : {}),
            ...(dto.gsm !== undefined ? { gsm: optStr(dto.gsm) } : {}),
            ...(dto.reedPick !== undefined ? { reedPick: optStr(dto.reedPick) } : {}),
            ...(dto.width !== undefined ? { width: optStr(dto.width) } : {}),
            pattern: nextPattern,
            patternNormalized: normText(nextPattern),
            ...(dto.status !== undefined ? { status: dto.status.trim() } : {}),
            ...(dto.boxMode !== undefined ? { boxMode: optStr(dto.boxMode) } : {}),
            ...(dto.fabricPerPiece !== undefined
              ? { fabricPerPiece: dto.fabricPerPiece }
              : {}),
            ...(dto.fabricPerPieceUnit !== undefined
              ? { fabricPerPieceUnit: dto.fabricPerPieceUnit }
              : {}),
            ...(dto.defaultMethod !== undefined
              ? { defaultMethod: optStr(dto.defaultMethod) }
              : {}),
            ...(dto.inHousePerPiece !== undefined
              ? { inHousePerPiece: dto.inHousePerPiece }
              : {}),
            ...(dto.outsidePerPiece !== undefined
              ? { outsidePerPiece: dto.outsidePerPiece }
              : {}),
            ...(dto.hiddenFields !== undefined
              ? { hiddenFields: dto.hiddenFields }
              : {}),
            ...(dto.customFields !== undefined
              ? {
                  customFields:
                    dto.customFields === null
                      ? Prisma.JsonNull
                      : (dto.customFields as Prisma.InputJsonValue),
                }
              : {}),
            ...(dto.applicableUnits !== undefined
              ? { applicableUnits: dto.applicableUnits }
              : {}),
            ...(dto.charges !== undefined
              ? { charges: dto.charges as Prisma.InputJsonValue }
              : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
            ...(dto.sizeGroups
              ? {
                  sizeGroups: {
                    create: dto.sizeGroups.map((g, idx) => ({
                      sizeMasterId: optStr(g.sizeMasterId),
                      label: g.label.trim(),
                      sizes: g.sizes.map((s) => s.trim()).filter(Boolean),
                      fabricPerPiece: g.fabricPerPiece,
                      makingRate: g.makingRate ?? null,
                      sortOrder: idx,
                    })),
                  },
                }
              : {}),
            ...(dto.bom
              ? {
                  bomItems: {
                    create: dto.bom.map((b, idx) => ({
                      rawMaterialId: optStr(b.rawMaterialId),
                      item: b.item.trim(),
                      qtyPerPiece: b.qtyPerPiece,
                      unit: b.unit.trim(),
                      rate: b.rate,
                      consumeUnit: optStr(b.consumeUnit),
                      conversionFactor: b.conversionFactor ?? null,
                      availableStock: b.availableStock ?? null,
                      sortOrder: idx,
                    })),
                  },
                }
              : {}),
            ...(dto.processCharges
              ? {
                  processCharges: {
                    create: dto.processCharges.map((pc, idx) => ({
                      key: pc.key.trim(),
                      label: optStr(pc.label),
                      enabled: pc.enabled ?? true,
                      rate: pc.rate,
                      basis: pc.basis?.trim() || 'per_piece',
                      doneBy: pc.doneBy?.trim() || 'own',
                      vendor: optStr(pc.vendor),
                      effectiveDate: optStr(pc.effectiveDate),
                      sortOrder: idx,
                    })),
                  },
                }
              : {}),
          },
          include: STYLE_INCLUDE,
        });
      });
      return this.serializeStyle(updated);
    } catch (error) {
      this.rethrowConflict(
        error,
        'Style number & pattern combination already exists',
        'DUPLICATE_STYLE',
      );
      throw error;
    }
  }

  async deleteStyle(id: string) {
    const existing = await this.prisma.style.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Style "${id}" was not found`,
        code: 'STYLE_NOT_FOUND',
      });
    }
    const updated = await this.prisma.style.update({
      where: { id },
      data: { isActive: false },
      include: STYLE_INCLUDE,
    });
    return this.serializeStyle(updated);
  }

  async importStyles(dto: ImportStylesDto) {
    const seenBatch = new Map<string, number>();
    for (let i = 0; i < dto.rows.length; i++) {
      const row = dto.rows[i];
      const key = `${normStyleNo(row.styleNo)}::${normText(row.pattern ?? '')}`;
      if (seenBatch.has(key)) {
        throw new BadRequestException({
          message: `Row ${i + 1} duplicates styleNo "${row.styleNo}" and pattern from row ${seenBatch.get(key)! + 1}`,
          code: 'DUPLICATE_IMPORT_ROW',
          rowIndex: i,
        });
      }
      seenBatch.set(key, i);
    }

    return this.prisma.$transaction(async (tx) => {
      let added = 0;
      let updated = 0;
      const items: ReturnType<BomStylesService['serializeStyle']>[] = [];

      for (let i = 0; i < dto.rows.length; i++) {
        const row = dto.rows[i];
        try {
          await this.validateStyleReferences(tx, row);
        } catch (err) {
          if (err instanceof BadRequestException) {
            const resp = err.getResponse() as Record<string, unknown>;
            throw new BadRequestException({
              ...resp,
              message: `Row ${i + 1}: ${resp.message}`,
              rowIndex: i,
            });
          }
          throw err;
        }

        const styleNoNormalized = normStyleNo(row.styleNo);
        const patternNormalized = normText(row.pattern ?? '');
        const existing = await tx.style.findUnique({
          where: {
            styleNoNormalized_patternNormalized: {
              styleNoNormalized,
              patternNormalized,
            },
          },
        });

        if (existing) {
          if (row.sizeGroups) {
            await tx.styleSizeGroup.deleteMany({ where: { styleId: existing.id } });
          }
          if (row.bom) {
            await tx.styleBomItem.deleteMany({ where: { styleId: existing.id } });
          }
          if (row.processCharges) {
            await tx.styleProcessCharge.deleteMany({ where: { styleId: existing.id } });
          }
          const saved = await tx.style.update({
            where: { id: existing.id },
            data: {
              styleName: row.styleName.trim(),
              styleNo: row.styleNo.trim(),
              product: row.product.trim(),
              productCategory: optStr(row.productCategory),
              productCategoryId: optStr(row.productCategoryId),
              productTypeId: optStr(row.productTypeId),
              fit: optStr(row.fit),
              sleeves: optStr(row.sleeves),
              fabric: row.fabric.trim(),
              fabricType: optStr(row.fabricType),
              fabricMasterId: optStr(row.fabricMasterId),
              colour: optStr(row.colour),
              gsm: optStr(row.gsm),
              reedPick: optStr(row.reedPick),
              width: optStr(row.width),
              pattern: row.pattern?.trim() ?? '',
              status: row.status?.trim() || existing.status,
              boxMode:
                row.boxMode !== undefined
                  ? optStr(row.boxMode)
                  : existing.boxMode,
              ...(row.styleNoRevised !== undefined
                ? { styleNoRevised: optStr(row.styleNoRevised) }
                : {}),
              ...(row.fabricPerPiece !== undefined
                ? { fabricPerPiece: row.fabricPerPiece }
                : {}),
              ...(row.fabricPerPieceUnit !== undefined
                ? { fabricPerPieceUnit: row.fabricPerPieceUnit }
                : {}),
              ...(row.defaultMethod !== undefined
                ? { defaultMethod: optStr(row.defaultMethod) }
                : {}),
              ...(row.inHousePerPiece !== undefined
                ? { inHousePerPiece: row.inHousePerPiece }
                : {}),
              ...(row.outsidePerPiece !== undefined
                ? { outsidePerPiece: row.outsidePerPiece }
                : {}),
              ...(row.hiddenFields !== undefined
                ? { hiddenFields: row.hiddenFields }
                : {}),
              ...(row.customFields !== undefined
                ? {
                    customFields:
                      row.customFields === null
                        ? Prisma.JsonNull
                        : (row.customFields as Prisma.InputJsonValue),
                  }
                : {}),
              ...(row.applicableUnits !== undefined
                ? { applicableUnits: row.applicableUnits }
                : {}),
              ...(row.charges !== undefined
                ? { charges: row.charges as Prisma.InputJsonValue }
                : {}),
              isActive: true,
              ...(row.sizeGroups
                ? {
                    sizeGroups: {
                      create: row.sizeGroups.map((g, idx) => ({
                        sizeMasterId: optStr(g.sizeMasterId),
                        label: g.label.trim(),
                        sizes: g.sizes.map((s) => s.trim()).filter(Boolean),
                        fabricPerPiece: g.fabricPerPiece,
                        makingRate: g.makingRate ?? null,
                        sortOrder: idx,
                      })),
                    },
                  }
                : {}),
              ...(row.bom
                ? {
                    bomItems: {
                      create: row.bom.map((b, idx) => ({
                        rawMaterialId: optStr(b.rawMaterialId),
                        item: b.item.trim(),
                        qtyPerPiece: b.qtyPerPiece,
                        unit: b.unit.trim(),
                        rate: b.rate,
                        consumeUnit: optStr(b.consumeUnit),
                        conversionFactor: b.conversionFactor ?? null,
                        availableStock: b.availableStock ?? null,
                        sortOrder: idx,
                      })),
                    },
                  }
                : {}),
              ...(row.processCharges
                ? {
                    processCharges: {
                      create: row.processCharges.map((pc, idx) => ({
                        key: pc.key.trim(),
                        label: optStr(pc.label),
                        enabled: pc.enabled ?? true,
                        rate: pc.rate,
                        basis: pc.basis?.trim() || 'per_piece',
                        doneBy: pc.doneBy?.trim() || 'own',
                        vendor: optStr(pc.vendor),
                        effectiveDate: optStr(pc.effectiveDate),
                        sortOrder: idx,
                      })),
                    },
                  }
                : {}),
            },
            include: STYLE_INCLUDE,
          });
          updated++;
          items.push(this.serializeStyle(saved));
        } else {
          const saved = await tx.style.create({
            data: {
              styleName: row.styleName.trim(),
              styleNo: row.styleNo.trim(),
              styleNoNormalized,
              styleNoRevised: optStr(row.styleNoRevised),
              product: row.product.trim(),
              productCategory: optStr(row.productCategory),
              productCategoryId: optStr(row.productCategoryId),
              productTypeId: optStr(row.productTypeId),
              fit: optStr(row.fit),
              sleeves: optStr(row.sleeves),
              fabric: row.fabric.trim(),
              fabricType: optStr(row.fabricType),
              fabricMasterId: optStr(row.fabricMasterId),
              colour: optStr(row.colour),
              gsm: optStr(row.gsm),
              reedPick: optStr(row.reedPick),
              width: optStr(row.width),
              pattern: row.pattern?.trim() ?? '',
              patternNormalized,
              status: row.status?.trim() || 'Regular',
              boxMode: optStr(row.boxMode),
              fabricPerPiece: row.fabricPerPiece ?? null,
              fabricPerPieceUnit: row.fabricPerPieceUnit ?? null,
              defaultMethod: optStr(row.defaultMethod),
              inHousePerPiece: row.inHousePerPiece ?? null,
              outsidePerPiece: row.outsidePerPiece ?? null,
              hiddenFields: row.hiddenFields ?? [],
              customFields: (row.customFields as Prisma.InputJsonValue) ?? undefined,
              applicableUnits: row.applicableUnits ?? [],
              charges: (row.charges as Prisma.InputJsonValue) ?? {},
              sizeGroups: {
                create: (row.sizeGroups ?? []).map((g, idx) => ({
                  sizeMasterId: optStr(g.sizeMasterId),
                  label: g.label.trim(),
                  sizes: g.sizes.map((s) => s.trim()).filter(Boolean),
                  fabricPerPiece: g.fabricPerPiece,
                  makingRate: g.makingRate ?? null,
                  sortOrder: idx,
                })),
              },
              bomItems: {
                create: (row.bom ?? []).map((b, idx) => ({
                  rawMaterialId: optStr(b.rawMaterialId),
                  item: b.item.trim(),
                  qtyPerPiece: b.qtyPerPiece,
                  unit: b.unit.trim(),
                  rate: b.rate,
                  consumeUnit: optStr(b.consumeUnit),
                  conversionFactor: b.conversionFactor ?? null,
                  availableStock: b.availableStock ?? null,
                  sortOrder: idx,
                })),
              },
              processCharges: {
                create: (row.processCharges ?? []).map((pc, idx) => ({
                  key: pc.key.trim(),
                  label: optStr(pc.label),
                  enabled: pc.enabled ?? true,
                  rate: pc.rate,
                  basis: pc.basis?.trim() || 'per_piece',
                  doneBy: pc.doneBy?.trim() || 'own',
                  vendor: optStr(pc.vendor),
                  effectiveDate: optStr(pc.effectiveDate),
                  sortOrder: idx,
                })),
              },
            },
            include: STYLE_INCLUDE,
          });
          added++;
          items.push(this.serializeStyle(saved));
        }
      }

      return {
        added,
        updated,
        totalProcessed: added + updated,
        items,
      };
    });
  }

  /* ==================== BOM Templates ==================== */

  async listBoms(query: BomListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.BomTemplateWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.styleId?.trim() ? { styleId: query.styleId.trim() } : {}),
      ...(query.productCategory?.trim()
        ? { productCategory: { equals: query.productCategory.trim(), mode: 'insensitive' } }
        : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { styleName: { contains: term, mode: 'insensitive' } },
              { styleNo: { contains: term, mode: 'insensitive' } },
              { brand: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.bomTemplate.findMany({
        where,
        include: BOM_INCLUDE,
        orderBy: [{ name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.bomTemplate.count({ where }),
    ]);

    return {
      items: items.map((b) => this.serializeBom(b)),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async getBom(id: string) {
    const found = await this.prisma.bomTemplate.findUnique({
      where: { id },
      include: BOM_INCLUDE,
    });
    if (!found) {
      throw new NotFoundException({
        message: `BOM template "${id}" was not found`,
        code: 'BOM_NOT_FOUND',
      });
    }
    return this.serializeBom(found);
  }

  async createBom(dto: CreateBomTemplateDto) {
    const name = dto.name.trim();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await this.validateBomReferences(tx, dto);
        return tx.bomTemplate.create({
          data: {
            name,
            nameNormalized: normText(name),
            styleId: optStr(dto.styleId),
            styleName: optStr(dto.styleName),
            styleNo: optStr(dto.styleNo),
            brand: optStr(dto.brand),
            productCategory: optStr(dto.productCategory),
            productType: optStr(dto.productType),
            productCategoryId: optStr(dto.productCategoryId),
            productTypeId: optStr(dto.productTypeId),
            fabricType: optStr(dto.fabricType),
            fabricMasterId: optStr(dto.fabricMasterId),
            fabricRate: dto.fabricRate ?? 0,
            materials: {
              create: (dto.materials ?? []).map((m, idx) => ({
                rawMaterialId: optStr(m.rawMaterialId),
                name: m.name.trim(),
                qty: m.qty,
                unit: m.unit?.trim() || 'pcs',
                rate: m.rate,
                sortOrder: idx,
              })),
            },
            charges: {
              create: [
                ...(dto.jobWorkCharges ?? []).map((c, idx) => ({
                  chargeSection: BomChargeSection.JOB_WORK,
                  name: c.name.trim(),
                  qty: c.qty,
                  rate: c.rate,
                  sortOrder: idx,
                })),
                ...(dto.additionalCharges ?? []).map((c, idx) => ({
                  chargeSection: BomChargeSection.ADDITIONAL,
                  name: c.name.trim(),
                  qty: c.qty,
                  rate: c.rate,
                  sortOrder: idx,
                })),
              ],
            },
            sizePrices: {
              create: (dto.sizePrices ?? []).map((s, idx) => ({
                sizeLabel: s.sizeLabel.trim(),
                fabAvg: s.fabAvg,
                rmCost: s.rmCost ?? null,
                abcAmount: s.abcAmount ?? null,
                landingPrice: s.landingPrice ?? null,
                sortOrder: idx,
              })),
            },
          },
          include: BOM_INCLUDE,
        });
      });
      return this.serializeBom(created);
    } catch (error) {
      this.rethrowConflict(
        error,
        `BOM template "${name}" already exists`,
        'DUPLICATE_BOM',
      );
      throw error;
    }
  }

  async updateBom(id: string, dto: UpdateBomTemplateDto) {
    let nextName = '';
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.bomTemplate.findUnique({ where: { id } });
        if (!existing) {
          throw new NotFoundException({
            message: `BOM template "${id}" was not found`,
            code: 'BOM_NOT_FOUND',
          });
        }

        await this.validateBomReferences(tx, dto, {
          productCategoryId: existing.productCategoryId,
          productTypeId: existing.productTypeId,
          fabricMasterId: existing.fabricMasterId,
        });
        nextName = dto.name !== undefined ? dto.name.trim() : existing.name;

        if (dto.materials) {
          await tx.bomTemplateMaterial.deleteMany({ where: { bomTemplateId: id } });
        }
        if (dto.jobWorkCharges || dto.additionalCharges) {
          const sectionsToDelete: BomChargeSection[] = [];
          if (dto.jobWorkCharges) sectionsToDelete.push(BomChargeSection.JOB_WORK);
          if (dto.additionalCharges) sectionsToDelete.push(BomChargeSection.ADDITIONAL);
          await tx.bomTemplateCharge.deleteMany({
            where: { bomTemplateId: id, chargeSection: { in: sectionsToDelete } },
          });
        }
        if (dto.sizePrices) {
          await tx.bomTemplateSizeRow.deleteMany({ where: { bomTemplateId: id } });
        }

        return tx.bomTemplate.update({
          where: { id },
          data: {
            name: nextName,
            nameNormalized: normText(nextName),
            ...(dto.styleId !== undefined ? { styleId: optStr(dto.styleId) } : {}),
            ...(dto.styleName !== undefined ? { styleName: optStr(dto.styleName) } : {}),
            ...(dto.styleNo !== undefined ? { styleNo: optStr(dto.styleNo) } : {}),
            ...(dto.brand !== undefined ? { brand: optStr(dto.brand) } : {}),
            ...(dto.productCategory !== undefined
              ? { productCategory: optStr(dto.productCategory) }
              : {}),
            ...(dto.productType !== undefined
              ? { productType: optStr(dto.productType) }
              : {}),
            ...(dto.productCategoryId !== undefined
              ? { productCategoryId: optStr(dto.productCategoryId) }
              : {}),
            ...(dto.productTypeId !== undefined
              ? { productTypeId: optStr(dto.productTypeId) }
              : {}),
            ...(dto.fabricType !== undefined
              ? { fabricType: optStr(dto.fabricType) }
              : {}),
            ...(dto.fabricMasterId !== undefined
              ? { fabricMasterId: optStr(dto.fabricMasterId) }
              : {}),
            ...(dto.fabricRate !== undefined ? { fabricRate: dto.fabricRate } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
            ...(dto.materials
              ? {
                  materials: {
                    create: dto.materials.map((m, idx) => ({
                      rawMaterialId: optStr(m.rawMaterialId),
                      name: m.name.trim(),
                      qty: m.qty,
                      unit: m.unit?.trim() || 'pcs',
                      rate: m.rate,
                      sortOrder: idx,
                    })),
                  },
                }
              : {}),
            ...(dto.jobWorkCharges || dto.additionalCharges
              ? {
                  charges: {
                    create: [
                      ...(dto.jobWorkCharges ?? []).map((c, idx) => ({
                        chargeSection: BomChargeSection.JOB_WORK,
                        name: c.name.trim(),
                        qty: c.qty,
                        rate: c.rate,
                        sortOrder: idx,
                      })),
                      ...(dto.additionalCharges ?? []).map((c, idx) => ({
                        chargeSection: BomChargeSection.ADDITIONAL,
                        name: c.name.trim(),
                        qty: c.qty,
                        rate: c.rate,
                        sortOrder: idx,
                      })),
                    ],
                  },
                }
              : {}),
            ...(dto.sizePrices
              ? {
                  sizePrices: {
                    create: dto.sizePrices.map((s, idx) => ({
                      sizeLabel: s.sizeLabel.trim(),
                      fabAvg: s.fabAvg,
                      rmCost: s.rmCost ?? null,
                      abcAmount: s.abcAmount ?? null,
                      landingPrice: s.landingPrice ?? null,
                      sortOrder: idx,
                    })),
                  },
                }
              : {}),
          },
          include: BOM_INCLUDE,
        });
      });
      return this.serializeBom(updated);
    } catch (error) {
      this.rethrowConflict(
        error,
        `BOM template "${nextName || dto.name || ''}" already exists`,
        'DUPLICATE_BOM',
      );
      throw error;
    }
  }

  async deleteBom(id: string) {
    const existing = await this.prisma.bomTemplate.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `BOM template "${id}" was not found`,
        code: 'BOM_NOT_FOUND',
      });
    }
    const updated = await this.prisma.bomTemplate.update({
      where: { id },
      data: { isActive: false },
      include: BOM_INCLUDE,
    });
    return this.serializeBom(updated);
  }

  /* ==================== Reference Validation ==================== */

  private async validateCategoryTypeAndFabric(
    tx: Prisma.TransactionClient,
    categoryId: string | null,
    typeId: string | null,
    fabricMasterId: string | null,
  ) {
    if (categoryId) {
      const cat = await tx.productCategory.findFirst({
        where: { id: categoryId, isActive: true },
        select: { id: true },
      });
      if (!cat) {
        throw new BadRequestException({
          message: `Active product category "${categoryId}" does not exist`,
          code: 'INVALID_CATEGORY_REFERENCE',
        });
      }
    }
    if (typeId) {
      const pt = await tx.productType.findFirst({
        where: {
          id: typeId,
          isActive: true,
          ...(categoryId ? { categoryId } : {}),
        },
        select: { id: true },
      });
      if (!pt) {
        throw new BadRequestException({
          message: `Active product type "${typeId}" does not exist${categoryId ? ' in the selected category' : ''}`,
          code: 'INVALID_PRODUCT_TYPE_REFERENCE',
        });
      }
    }
    if (fabricMasterId) {
      const fab = await tx.fabricMaster.findFirst({
        where: { id: fabricMasterId, isActive: true },
        select: { id: true },
      });
      if (!fab) {
        throw new BadRequestException({
          message: `Active fabric master "${fabricMasterId}" does not exist`,
          code: 'INVALID_FABRIC_REFERENCE',
        });
      }
    }
  }

  private async validateStyleReferences(
    tx: Prisma.TransactionClient,
    dto: CreateStyleDto | UpdateStyleDto,
    existing?: {
      productCategoryId: string | null;
      productTypeId: string | null;
      fabricMasterId: string | null;
    },
  ) {
    const checkCategoryId =
      dto.productCategoryId !== undefined
        ? optStr(dto.productCategoryId)
        : existing && dto.productTypeId !== undefined
          ? existing.productCategoryId
          : null;
    const checkTypeId =
      dto.productTypeId !== undefined
        ? optStr(dto.productTypeId)
        : existing && dto.productCategoryId !== undefined
          ? existing.productTypeId
          : null;
    const checkFabricId =
      dto.fabricMasterId !== undefined ? optStr(dto.fabricMasterId) : null;

    await this.validateCategoryTypeAndFabric(
      tx,
      checkCategoryId,
      checkTypeId,
      checkFabricId,
    );

    const sizeIds = Array.from(
      new Set(
        (dto.sizeGroups ?? [])
          .map((g) => optStr(g.sizeMasterId))
          .filter((id): id is string => Boolean(id)),
      ),
    );
    if (sizeIds.length > 0) {
      const found = await tx.sizeMaster.findMany({
        where: { id: { in: sizeIds }, isActive: true },
        select: { id: true },
      });
      const foundSet = new Set(found.map((s) => s.id));
      const missing = sizeIds.find((id) => !foundSet.has(id));
      if (missing) {
        throw new BadRequestException({
          message: `Active size master "${missing}" does not exist`,
          code: 'INVALID_SIZE_REFERENCE',
        });
      }
    }

    const matIds = Array.from(
      new Set(
        (dto.bom ?? [])
          .map((b) => optStr(b.rawMaterialId))
          .filter((id): id is string => Boolean(id)),
      ),
    );
    await this.validateRawMaterials(tx, matIds);
  }

  private async validateBomReferences(
    tx: Prisma.TransactionClient,
    dto: CreateBomTemplateDto | UpdateBomTemplateDto,
    existing?: {
      productCategoryId: string | null;
      productTypeId: string | null;
      fabricMasterId: string | null;
    },
  ) {
    const styleId = optStr(dto.styleId);
    if (styleId) {
      const style = await tx.style.findFirst({
        where: { id: styleId, isActive: true },
        select: { id: true },
      });
      if (!style) {
        throw new BadRequestException({
          message: `Active style "${styleId}" does not exist`,
          code: 'INVALID_STYLE_REFERENCE',
        });
      }
    }

    const checkCategoryId =
      dto.productCategoryId !== undefined
        ? optStr(dto.productCategoryId)
        : existing && dto.productTypeId !== undefined
          ? existing.productCategoryId
          : null;
    const checkTypeId =
      dto.productTypeId !== undefined
        ? optStr(dto.productTypeId)
        : existing && dto.productCategoryId !== undefined
          ? existing.productTypeId
          : null;
    const checkFabricId =
      dto.fabricMasterId !== undefined ? optStr(dto.fabricMasterId) : null;

    await this.validateCategoryTypeAndFabric(
      tx,
      checkCategoryId,
      checkTypeId,
      checkFabricId,
    );

    const matIds = Array.from(
      new Set(
        (dto.materials ?? [])
          .map((m) => optStr(m.rawMaterialId))
          .filter((id): id is string => Boolean(id)),
      ),
    );
    await this.validateRawMaterials(tx, matIds);
  }

  private async validateRawMaterials(
    tx: Prisma.TransactionClient,
    matIds: string[],
  ) {
    if (matIds.length === 0) return;
    const found = await tx.rawMaterial.findMany({
      where: { id: { in: matIds }, isActive: true },
      select: { id: true },
    });
    const foundSet = new Set(found.map((m) => m.id));
    const missing = matIds.find((id) => !foundSet.has(id));
    if (missing) {
      throw new BadRequestException({
        message: `Active raw material "${missing}" does not exist`,
        code: 'INVALID_MATERIAL_REFERENCE',
      });
    }
  }

  /* ==================== Serializers ==================== */

  private serializeStyle(s: StyleWithRelations) {
    const { bomItems, ...rest } = s;
    return {
      ...rest,
      fabricPerPiece: s.fabricPerPiece !== null ? Number(s.fabricPerPiece) : null,
      inHousePerPiece: s.inHousePerPiece !== null ? Number(s.inHousePerPiece) : null,
      outsidePerPiece: s.outsidePerPiece !== null ? Number(s.outsidePerPiece) : null,
      sizeGroups: s.sizeGroups.map((g) => ({
        ...g,
        fabricPerPiece: Number(g.fabricPerPiece),
        makingRate: g.makingRate !== null ? Number(g.makingRate) : null,
      })),
      bom: bomItems.map((b) => ({
        ...b,
        qtyPerPiece: Number(b.qtyPerPiece),
        rate: Number(b.rate),
        conversionFactor:
          b.conversionFactor !== null ? Number(b.conversionFactor) : null,
        availableStock: b.availableStock !== null ? Number(b.availableStock) : null,
      })),
      processCharges: s.processCharges.map((pc) => ({
        ...pc,
        rate: Number(pc.rate),
      })),
    };
  }

  private serializeBom(b: BomWithRelations) {
    const fabricRate = Number(b.fabricRate);
    const materials = b.materials.map((m) => ({
      ...m,
      qty: Number(m.qty),
      rate: Number(m.rate),
      amount: round2(Number(m.qty) * Number(m.rate)),
    }));
    const jobWorkCharges = b.charges
      .filter((c) => c.chargeSection === BomChargeSection.JOB_WORK)
      .map((c) => ({
        id: c.id,
        name: c.name,
        qty: Number(c.qty),
        rate: Number(c.rate),
        amount: round2(Number(c.qty) * Number(c.rate)),
        sortOrder: c.sortOrder,
      }));
    const additionalCharges = b.charges
      .filter((c) => c.chargeSection === BomChargeSection.ADDITIONAL)
      .map((c) => ({
        id: c.id,
        name: c.name,
        qty: Number(c.qty),
        rate: Number(c.rate),
        amount: round2(Number(c.qty) * Number(c.rate)),
        sortOrder: c.sortOrder,
      }));

    const materialTotalCost = round2(
      materials.reduce((sum, m) => sum + m.amount, 0),
    );
    const jobWorkTotalCharges = round2(
      jobWorkCharges.reduce((sum, c) => sum + c.amount, 0),
    );
    const totalAdditionalCharges = round2(
      additionalCharges.reduce((sum, c) => sum + c.amount, 0),
    );
    const grandTotalABC = round2(
      materialTotalCost + jobWorkTotalCharges + totalAdditionalCharges,
    );

    const sizePrices = b.sizePrices.map((row) => {
      const fabAvg = Number(row.fabAvg);
      const rmCost =
        row.rmCost !== null
          ? Number(row.rmCost)
          : round2(fabAvg * fabricRate);
      const abcAmount =
        row.abcAmount !== null ? Number(row.abcAmount) : grandTotalABC;
      const landingPrice =
        row.landingPrice !== null
          ? Number(row.landingPrice)
          : round2(rmCost + abcAmount);
      return {
        id: row.id,
        sizeLabel: row.sizeLabel,
        fabAvg,
        rmCost,
        abcAmount,
        landingPrice,
        sortOrder: row.sortOrder,
      };
    });

    return {
      id: b.id,
      name: b.name,
      styleId: b.styleId,
      styleName: b.styleName,
      styleNo: b.styleNo,
      brand: b.brand,
      productCategory: b.productCategory,
      productType: b.productType,
      productCategoryId: b.productCategoryId,
      productTypeId: b.productTypeId,
      fabricType: b.fabricType,
      fabricMasterId: b.fabricMasterId,
      fabricRate,
      isActive: b.isActive,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
      materials,
      jobWorkCharges,
      additionalCharges,
      sizePrices,
      costSummary: {
        materialTotalCost,
        jobWorkTotalCharges,
        totalAdditionalCharges,
        grandTotalABC,
      },
    };
  }

  private rethrowConflict(error: unknown, message: string, code: string): never | void {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException({ message, code });
    }
  }
}
