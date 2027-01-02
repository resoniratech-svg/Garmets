import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MasterListQueryDto } from './dto/core-masters.dto';
import {
  CreateFabricMasterDto,
  CreateRawMaterialDto,
  UpdateFabricMasterDto,
  UpdateRawMaterialDto,
} from './dto/fabric-material-masters.dto';

function norm(value: string): string {
  return value.trim().toLowerCase();
}

function optStr(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class FabricMaterialMastersService {
  constructor(private readonly prisma: PrismaService) {}

  /* ==================== Fabric Master ==================== */

  async listFabrics(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.FabricMasterWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { fabricType: { contains: term, mode: 'insensitive' } },
              { category: { contains: term, mode: 'insensitive' } },
              { supplierName: { contains: term, mode: 'insensitive' } },
              { gsm: { contains: term, mode: 'insensitive' } },
              { composition: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.fabricMaster.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.fabricMaster.count({ where }),
    ]);

    return {
      items: items.map((f) => this.serializeFabric(f)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async createFabric(dto: CreateFabricMasterDto) {
    const supplierId = optStr(dto.supplierId);
    const mediaAssetId = optStr(dto.mediaAssetId);
    const name = dto.name.trim();

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        if (mediaAssetId) {
          await this.assertMediaExists(tx, mediaAssetId);
        }
        if (supplierId) {
          await this.assertSupplierExists(tx, supplierId);
        }

        return tx.fabricMaster.create({
          data: {
            name,
            nameNormalized: norm(name),
            fabricType: optStr(dto.fabricType),
            category: optStr(dto.category),
            description: optStr(dto.description),
            supplierName: optStr(dto.supplierName),
            supplierId,
            purchaseUnit: dto.purchaseUnit,
            purchaseRate: dto.purchaseRate,
            gsm: optStr(dto.gsm),
            width: optStr(dto.width),
            composition: optStr(dto.composition),
            fabricMode: optStr(dto.fabricMode),
            imageUrl: optStr(dto.imageUrl),
            mediaAssetId,
          },
        });
      });
      return this.serializeFabric(created);
    } catch (error) {
      this.rethrowConflict(
        error,
        `Fabric master "${name}" already exists`,
        'DUPLICATE_FABRIC',
      );
      throw error;
    }
  }

  async updateFabric(id: string, dto: UpdateFabricMasterDto) {
    let nextName = '';
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const mediaAssetId =
          dto.mediaAssetId !== undefined &&
          dto.mediaAssetId !== null &&
          dto.mediaAssetId.trim() !== ''
            ? dto.mediaAssetId.trim()
            : null;
        if (mediaAssetId) {
          await this.assertMediaExists(tx, mediaAssetId);
        }

        const existing = await tx.fabricMaster.findUnique({ where: { id } });
        if (!existing) {
          throw new NotFoundException({
            message: `Fabric master "${id}" was not found`,
            code: 'FABRIC_NOT_FOUND',
          });
        }

        if (
          dto.supplierId !== undefined &&
          dto.supplierId !== null &&
          dto.supplierId.trim() !== ''
        ) {
          await this.assertSupplierExists(tx, dto.supplierId.trim());
        }

        nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
        return tx.fabricMaster.update({
          where: { id },
          data: {
            name: nextName,
            nameNormalized: norm(nextName),
            ...(dto.fabricType !== undefined
              ? { fabricType: optStr(dto.fabricType) }
              : {}),
            ...(dto.category !== undefined
              ? { category: optStr(dto.category) }
              : {}),
            ...(dto.description !== undefined
              ? { description: optStr(dto.description) }
              : {}),
            ...(dto.supplierName !== undefined
              ? { supplierName: optStr(dto.supplierName) }
              : {}),
            ...(dto.supplierId !== undefined
              ? { supplierId: optStr(dto.supplierId) }
              : {}),
            ...(dto.purchaseUnit !== undefined
              ? { purchaseUnit: dto.purchaseUnit }
              : {}),
            ...(dto.purchaseRate !== undefined
              ? { purchaseRate: dto.purchaseRate }
              : {}),
            ...(dto.gsm !== undefined ? { gsm: optStr(dto.gsm) } : {}),
            ...(dto.width !== undefined ? { width: optStr(dto.width) } : {}),
            ...(dto.composition !== undefined
              ? { composition: optStr(dto.composition) }
              : {}),
            ...(dto.fabricMode !== undefined
              ? { fabricMode: optStr(dto.fabricMode) }
              : {}),
            ...(dto.imageUrl !== undefined
              ? { imageUrl: optStr(dto.imageUrl) }
              : {}),
            ...(dto.mediaAssetId !== undefined
              ? { mediaAssetId: optStr(dto.mediaAssetId) }
              : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
        });
      });
      return this.serializeFabric(updated);
    } catch (error) {
      this.rethrowConflict(
        error,
        `Fabric master "${nextName || dto.name || ''}" already exists`,
        'DUPLICATE_FABRIC',
      );
      throw error;
    }
  }

  async deleteFabric(id: string) {
    const existing = await this.prisma.fabricMaster.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Fabric master "${id}" was not found`,
        code: 'FABRIC_NOT_FOUND',
      });
    }
    const activePoItem = await this.prisma.purchaseOrderItem.findFirst({
      where: {
        fabricMasterId: id,
        purchaseOrder: { status: { not: 'CANCELLED' } },
      },
      select: { purchaseOrder: { select: { poNo: true } } },
    });
    if (activePoItem) {
      throw new ConflictException({
        message: `Fabric "${existing.name}" is referenced by Purchase Order "${activePoItem.purchaseOrder.poNo}"`,
        code: 'FABRIC_IN_USE',
      });
    }
    const updated = await this.prisma.fabricMaster.update({
      where: { id },
      data: { isActive: false },
    });
    return this.serializeFabric(updated);
  }

  /* ==================== Raw Materials ==================== */

  async listMaterials(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.RawMaterialWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { unit: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.rawMaterial.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.rawMaterial.count({ where }),
    ]);

    return {
      items: items.map((m) => this.serializeMaterial(m)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async createMaterial(dto: CreateRawMaterialDto) {
    const name = dto.name.trim();
    try {
      const created = await this.prisma.rawMaterial.create({
        data: {
          name,
          nameNormalized: norm(name),
          unit: dto.unit.trim(),
          rate: dto.rate,
          stockQty: dto.stockQty ?? null,
        },
      });
      return this.serializeMaterial(created);
    } catch (error) {
      this.rethrowConflict(
        error,
        `Raw material "${name}" already exists`,
        'DUPLICATE_MATERIAL',
      );
      throw error;
    }
  }

  async updateMaterial(id: string, dto: UpdateRawMaterialDto) {
    const existing = await this.prisma.rawMaterial.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Raw material "${id}" was not found`,
        code: 'MATERIAL_NOT_FOUND',
      });
    }
    const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
    try {
      const updated = await this.prisma.rawMaterial.update({
        where: { id },
        data: {
          name: nextName,
          nameNormalized: norm(nextName),
          ...(dto.unit !== undefined ? { unit: dto.unit.trim() } : {}),
          ...(dto.rate !== undefined ? { rate: dto.rate } : {}),
          ...(dto.stockQty !== undefined ? { stockQty: dto.stockQty } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      return this.serializeMaterial(updated);
    } catch (error) {
      this.rethrowConflict(
        error,
        `Raw material "${nextName}" already exists`,
        'DUPLICATE_MATERIAL',
      );
      throw error;
    }
  }

  async deleteMaterial(id: string) {
    const existing = await this.prisma.rawMaterial.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Raw material "${id}" was not found`,
        code: 'MATERIAL_NOT_FOUND',
      });
    }
    const updated = await this.prisma.rawMaterial.update({
      where: { id },
      data: { isActive: false },
    });
    return this.serializeMaterial(updated);
  }

  /* ==================== Helpers ==================== */

  private async assertSupplierExists(
    tx: Prisma.TransactionClient,
    supplierId: string,
  ) {
    const found = await tx.supplier.findFirst({
      where: { id: supplierId, isActive: true },
      select: { id: true },
    });
    if (!found) {
      throw new BadRequestException({
        message: `Active supplier "${supplierId}" does not exist`,
        code: 'INVALID_SUPPLIER_REFERENCE',
      });
    }
  }

  private async assertMediaExists(
    tx: Prisma.TransactionClient,
    mediaAssetId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${mediaAssetId} FOR UPDATE`;
    const found = await tx.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      select: { id: true },
    });
    if (!found) {
      throw new BadRequestException({
        message: `Media asset "${mediaAssetId}" does not exist`,
        code: 'INVALID_MEDIA_ASSET',
      });
    }
  }

  private serializeFabric(f: Prisma.FabricMasterGetPayload<object>) {
    return {
      ...f,
      purchaseRate: Number(f.purchaseRate),
    };
  }

  private serializeMaterial(m: Prisma.RawMaterialGetPayload<object>) {
    return {
      ...m,
      rate: Number(m.rate),
      stockQty: m.stockQty !== null ? Number(m.stockQty) : null,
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
