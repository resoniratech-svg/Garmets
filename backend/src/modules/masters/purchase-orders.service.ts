import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PurchaseOrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreatePurchaseOrderDto,
  PurchaseOrderItemDto,
  PurchaseOrderQueryDto,
  UpdatePurchaseOrderDto,
} from './dto/purchase-orders.dto';
import { recalculatePurchaseOrderTx } from './po-reconciliation.helper';

const norm = (s: string) => s.trim().toLowerCase();
const optStr = (v: string | null | undefined): string | null => {
  if (v === undefined || v === null) return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
};
const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;
const toDateOnly = (iso: string): Date => new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
const formatDateOnly = (d: Date | null | undefined): string | null =>
  d ? d.toISOString().slice(0, 10) : null;

type PoWithRelations = Prisma.PurchaseOrderGetPayload<{
  include: {
    items: true;
    inwards: {
      select: {
        id: true;
        no: true;
        grd: true;
        status: true;
        billQty: true;
        billUnit: true;
        cancelledAt: true;
        cancelReason: true;
      };
    };
  };
}>;

@Injectable()
export class PurchaseOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async getNextPoNo() {
    const nextNo = await this.computeNextPoNo(this.prisma);
    return { nextPoNo: nextNo };
  }

  async list(query: PurchaseOrderQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();

    const where: Prisma.PurchaseOrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(term
        ? {
            OR: [
              { poNo: { contains: term, mode: 'insensitive' } },
              { supplierName: { contains: term, mode: 'insensitive' } },
              { supplierLocation: { contains: term, mode: 'insensitive' } },
              { transportName: { contains: term, mode: 'insensitive' } },
              {
                items: {
                  some: { fabricName: { contains: term, mode: 'insensitive' } },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        include: {
          items: { orderBy: [{ createdAt: 'asc' }] },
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
        orderBy: [{ poDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return {
      items: items.map((po) => this.serializePo(po)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(id: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        items: { orderBy: [{ createdAt: 'asc' }] },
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
    if (!po) {
      throw new NotFoundException({
        message: `Purchase Order "${id}" was not found`,
        code: 'PO_NOT_FOUND',
      });
    }
    return this.serializePo(po);
  }

  async create(dto: CreatePurchaseOrderDto, userId: string) {
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('purchase_orders_no_gen'))`;

      const poNo = optStr(dto.poNo) ?? (await this.computeNextPoNo(tx));
      const poNoNormalized = norm(poNo);

      const dup = await tx.purchaseOrder.findUnique({
        where: { poNoNormalized },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException({
          message: `Purchase Order number "${poNo}" already exists`,
          code: 'DUPLICATE_PO_NO',
        });
      }

      const supplierName = dto.supplierName.trim();
      const supplierId = await this.resolveSupplierId(
        tx,
        dto.supplierId,
        supplierName,
      );
      const transportName = optStr(dto.transportName);
      const transportId = await this.resolveTransportId(
        tx,
        dto.transportId,
        transportName,
      );

      const resolvedItems = await this.resolveItems(tx, dto.items);

      return tx.purchaseOrder.create({
        data: {
          poNo,
          poNoNormalized,
          poDate: toDateOnly(dto.poDate),
          expectedDate: dto.expectedDate ? toDateOnly(dto.expectedDate) : null,
          supplierId,
          supplierName,
          supplierLocation: optStr(dto.supplierLocation),
          gstStateCode: optStr(dto.gstStateCode),
          transportId,
          transportName,
          crossingTransport: optStr(dto.crossingTransport),
          status: dto.status ?? PurchaseOrderStatus.ORDERED,
          notes: optStr(dto.notes),
          createdById: userId,
          items: {
            create: resolvedItems.map((item) => ({
              fabricMasterId: item.fabricMasterId,
              fabricName: item.fabricName,
              fabricNameNormalized: item.fabricNameNormalized,
              imageUrl: item.imageUrl,
              mediaAssetId: item.mediaAssetId,
              colour: item.colour,
              gsm: item.gsm,
              width: item.width,
              qty: item.qty,
              receivedQty: 0,
              unit: item.unit,
              rate: item.rate,
            })),
          },
        },
        include: {
          items: { orderBy: [{ createdAt: 'asc' }] },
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
    });

    return this.serializePo(created);
  }

  async update(id: string, dto: UpdatePurchaseOrderDto, userId: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${id} FOR UPDATE`;

      const existing = await tx.purchaseOrder.findUnique({
        where: { id },
        include: { items: true, inwards: { select: { id: true, status: true } } },
      });

      if (!existing) {
        throw new NotFoundException({
          message: `Purchase Order "${id}" was not found`,
          code: 'PO_NOT_FOUND',
        });
      }

      const nextPoNo = dto.poNo !== undefined ? dto.poNo.trim() : existing.poNo;
      const nextPoNoNormalized = norm(nextPoNo);
      if (nextPoNoNormalized !== existing.poNoNormalized) {
        const dup = await tx.purchaseOrder.findUnique({
          where: { poNoNormalized: nextPoNoNormalized },
          select: { id: true },
        });
        if (dup && dup.id !== id) {
          throw new ConflictException({
            message: `Purchase Order number "${nextPoNo}" already exists`,
            code: 'DUPLICATE_PO_NO',
          });
        }
      }

      const nextSupplierName =
        dto.supplierName !== undefined ? dto.supplierName.trim() : existing.supplierName;
      let nextSupplierId = existing.supplierId;
      if (dto.supplierId !== undefined) {
        nextSupplierId =
          dto.supplierId === null
            ? null
            : await this.resolveSupplierId(tx, dto.supplierId, nextSupplierName);
      } else if (dto.supplierName !== undefined) {
        nextSupplierId = await this.resolveSupplierId(tx, undefined, nextSupplierName);
      }

      const nextTransportName =
        dto.transportName !== undefined
          ? optStr(dto.transportName)
          : existing.transportName;
      let nextTransportId = existing.transportId;
      if (dto.transportId !== undefined) {
        nextTransportId =
          dto.transportId === null
            ? null
            : await this.resolveTransportId(tx, dto.transportId, nextTransportName);
      } else if (dto.transportName !== undefined) {
        nextTransportId = await this.resolveTransportId(tx, undefined, nextTransportName);
      }

      if (dto.items !== undefined) {
        const hasActiveReceipts = existing.inwards.some((i) => i.status === 'ACTIVE');
        if (hasActiveReceipts) {
          throw new ConflictException({
            message: `Cannot replace items on Purchase Order "${existing.poNo}" while active Inward receipts exist`,
            code: 'PO_HAS_ACTIVE_RECEIPTS',
          });
        }
        const resolvedItems = await this.resolveItems(tx, dto.items);
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
        await tx.purchaseOrderItem.createMany({
          data: resolvedItems.map((item) => ({
            purchaseOrderId: id,
            fabricMasterId: item.fabricMasterId,
            fabricName: item.fabricName,
            fabricNameNormalized: item.fabricNameNormalized,
            imageUrl: item.imageUrl,
            mediaAssetId: item.mediaAssetId,
            colour: item.colour,
            gsm: item.gsm,
            width: item.width,
            qty: item.qty,
            receivedQty: 0,
            unit: item.unit,
            rate: item.rate,
          })),
        });
      }

      await tx.purchaseOrder.update({
        where: { id },
        data: {
          poNo: nextPoNo,
          poNoNormalized: nextPoNoNormalized,
          ...(dto.poDate !== undefined ? { poDate: toDateOnly(dto.poDate) } : {}),
          ...(dto.expectedDate !== undefined
            ? { expectedDate: dto.expectedDate ? toDateOnly(dto.expectedDate) : null }
            : {}),
          supplierId: nextSupplierId,
          supplierName: nextSupplierName,
          ...(dto.supplierLocation !== undefined
            ? { supplierLocation: optStr(dto.supplierLocation) }
            : {}),
          ...(dto.gstStateCode !== undefined
            ? { gstStateCode: optStr(dto.gstStateCode) }
            : {}),
          transportId: nextTransportId,
          transportName: nextTransportName,
          ...(dto.crossingTransport !== undefined
            ? { crossingTransport: optStr(dto.crossingTransport) }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.notes !== undefined ? { notes: optStr(dto.notes) } : {}),
          updatedById: userId,
        },
      });

      const hasReceipts = existing.inwards.some((i) => i.status === 'ACTIVE');
      if (hasReceipts && dto.status !== PurchaseOrderStatus.CANCELLED) {
        return (await recalculatePurchaseOrderTx(tx, id))!;
      }

      return (await tx.purchaseOrder.findUnique({
        where: { id },
        include: {
          items: { orderBy: [{ createdAt: 'asc' }] },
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
      }))!;
    });

    return this.serializePo(updated);
  }

  async remove(id: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${id} FOR UPDATE`;
      const po = await tx.purchaseOrder.findUnique({
        where: { id },
        include: { inwards: { select: { id: true } } },
      });
      if (!po) {
        throw new NotFoundException({
          message: `Purchase Order "${id}" was not found`,
          code: 'PO_NOT_FOUND',
        });
      }
      if (po.inwards.length > 0) {
        throw new ConflictException({
          message: `Cannot delete Purchase Order "${po.poNo}" because it has linked Inward records`,
          code: 'PO_HAS_LINKED_INWARDS',
        });
      }
      await tx.purchaseOrder.delete({ where: { id } });
    });

    return { deleted: true, id };
  }

  private async computeNextPoNo(
    db: Prisma.TransactionClient | PrismaService,
  ): Promise<string> {
    const existing = await db.purchaseOrder.findMany({
      select: { poNo: true },
    });
    let maxNum = 0;
    for (const row of existing) {
      const m = row.poNo.match(/(\d+)$/);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    return `PO-${String(maxNum + 1).padStart(4, '0')}`;
  }

  private async resolveSupplierId(
    tx: Prisma.TransactionClient,
    supplierId: string | undefined,
    supplierName: string,
  ): Promise<string | null> {
    if (supplierId) {
      const sup = await tx.supplier.findUnique({
        where: { id: supplierId },
        select: { id: true, isActive: true },
      });
      if (!sup || !sup.isActive) {
        throw new BadRequestException({
          message: `Supplier "${supplierId}" does not exist or is inactive`,
          code: 'INVALID_SUPPLIER_REFERENCE',
        });
      }
      return sup.id;
    }
    const matched = await tx.supplier.findFirst({
      where: { nameNormalized: norm(supplierName), isActive: true },
      select: { id: true },
    });
    return matched?.id ?? null;
  }

  private async resolveTransportId(
    tx: Prisma.TransactionClient,
    transportId: string | undefined,
    transportName: string | null,
  ): Promise<string | null> {
    if (transportId) {
      const tr = await tx.transport.findUnique({
        where: { id: transportId },
        select: { id: true, isActive: true },
      });
      if (!tr || !tr.isActive) {
        throw new BadRequestException({
          message: `Transport "${transportId}" does not exist or is inactive`,
          code: 'INVALID_TRANSPORT_REFERENCE',
        });
      }
      return tr.id;
    }
    if (!transportName) return null;
    const matched = await tx.transport.findFirst({
      where: { nameNormalized: norm(transportName), isActive: true },
      select: { id: true },
    });
    return matched?.id ?? null;
  }

  private async resolveItems(
    tx: Prisma.TransactionClient,
    items: PurchaseOrderItemDto[],
  ) {
    const out: Array<{
      fabricMasterId: string | null;
      fabricName: string;
      fabricNameNormalized: string;
      imageUrl: string | null;
      mediaAssetId: string | null;
      colour: string | null;
      gsm: string | null;
      width: string | null;
      qty: number;
      unit: PurchaseOrderItemDto['unit'];
      rate: number;
    }> = [];

    for (const item of items) {
      const fabricName = item.fabricName.trim();
      const fabricNameNormalized = norm(fabricName);
      let fabricMasterId: string | null = null;
      if (item.fabricMasterId) {
        const fab = await tx.fabricMaster.findUnique({
          where: { id: item.fabricMasterId },
          select: { id: true },
        });
        if (!fab) {
          throw new BadRequestException({
            message: `FabricMaster "${item.fabricMasterId}" does not exist`,
            code: 'INVALID_FABRIC_REFERENCE',
          });
        }
        fabricMasterId = fab.id;
      } else {
        const matched = await tx.fabricMaster.findUnique({
          where: { nameNormalized: fabricNameNormalized },
          select: { id: true },
        });
        fabricMasterId = matched?.id ?? null;
      }

      const mediaAssetId = optStr(item.mediaAssetId);
      let imageUrl = optStr(item.imageUrl);
      if (mediaAssetId) {
        await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${mediaAssetId} FOR UPDATE`;
        const asset = await tx.mediaAsset.findUnique({
          where: { id: mediaAssetId },
          select: { id: true, url: true },
        });
        if (!asset) {
          throw new BadRequestException({
            message: `Media asset "${mediaAssetId}" does not exist`,
            code: 'INVALID_MEDIA_ASSET',
          });
        }
        imageUrl = imageUrl ?? asset.url;
      }

      out.push({
        fabricMasterId,
        fabricName,
        fabricNameNormalized,
        imageUrl,
        mediaAssetId,
        colour: optStr(item.colour),
        gsm: optStr(item.gsm),
        width: optStr(item.width),
        qty: round3(item.qty),
        unit: item.unit,
        rate: Math.round((item.rate + Number.EPSILON) * 100) / 100,
      });
    }
    return out;
  }

  private serializePo(po: PoWithRelations) {
    return {
      id: po.id,
      poNo: po.poNo,
      poDate: formatDateOnly(po.poDate),
      expectedDate: formatDateOnly(po.expectedDate),
      supplierId: po.supplierId,
      supplierName: po.supplierName,
      supplierLocation: po.supplierLocation,
      gstStateCode: po.gstStateCode,
      transportId: po.transportId,
      transportName: po.transportName,
      crossingTransport: po.crossingTransport,
      status: po.status,
      notes: po.notes,
      linkedInwardId: po.linkedInwardId,
      linkedInwardNo: po.linkedInwardNo,
      createdAt: po.createdAt,
      updatedAt: po.updatedAt,
      items: po.items.map((item) => {
        const qty = Number(item.qty);
        const receivedQty = Number(item.receivedQty);
        return {
          id: item.id,
          fabricMasterId: item.fabricMasterId,
          fabricName: item.fabricName,
          imageUrl: item.imageUrl,
          mediaAssetId: item.mediaAssetId,
          colour: item.colour,
          gsm: item.gsm,
          width: item.width,
          qty,
          receivedQty,
          remainingQty: round3(Math.max(0, qty - receivedQty)),
          unit: item.unit,
          rate: Number(item.rate),
        };
      }),
      inwards: po.inwards.map((inw) => ({
        id: inw.id,
        no: inw.no,
        grd: formatDateOnly(inw.grd),
        status: inw.status,
        billQty: Number(inw.billQty),
        billUnit: inw.billUnit,
        cancelledAt: inw.cancelledAt,
        cancelReason: inw.cancelReason,
      })),
    };
  }
}
