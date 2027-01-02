import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateCustomerDto,
  CreateJobWorkUnitDto,
  CreateProductCategoryDto,
  CreateSizeMasterDto,
  CreateSupplierDto,
  CreateTransportDto,
  MasterListQueryDto,
  UpdateCustomerDto,
  UpdateJobWorkUnitDto,
  UpdateProductCategoryDto,
  UpdateSizeMasterDto,
  UpdateSupplierDto,
  UpdateTransportDto,
} from './dto/core-masters.dto';

function norm(value: string): string {
  return value.trim().toLowerCase();
}

function optStr(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class CoreMastersService {
  constructor(private readonly prisma: PrismaService) {}

  /* ==================== Product Categories & Types ==================== */

  async listCategories(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const where: Prisma.ProductCategoryWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: 'insensitive' } },
              {
                types: {
                  some: {
                    name: { contains: query.search.trim(), mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.productCategory.findMany({
        where,
        include: { types: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.productCategory.count({ where }),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async createCategory(dto: CreateProductCategoryDto) {
    const name = dto.name.trim();
    const nameNormalized = norm(name);
    const types = dto.types ?? [];
    this.assertUniqueTypeNames(types.map((t) => t.name));

    try {
      return await this.prisma.productCategory.create({
        data: {
          name,
          nameNormalized,
          sortOrder: dto.sortOrder ?? 0,
          types: {
            create: types.map((t, idx) => ({
              name: t.name.trim(),
              nameNormalized: norm(t.name),
              sortOrder: t.sortOrder ?? idx,
              isActive: t.isActive ?? true,
            })),
          },
        },
        include: { types: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
      });
    } catch (error) {
      this.rethrowConflict(error, 'Product category already exists', 'DUPLICATE_CATEGORY');
      throw error;
    }
  }

  async updateCategory(id: string, dto: UpdateProductCategoryDto) {
    if (dto.types) {
      this.assertUniqueTypeNames(dto.types.map((t) => t.name));
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM product_categories WHERE id = ${id} FOR UPDATE`;

        const existing = await tx.productCategory.findUnique({
          where: { id },
          include: { types: true },
        });
        if (!existing) {
          throw new NotFoundException({
            message: `Product category "${id}" was not found`,
            code: 'CATEGORY_NOT_FOUND',
          });
        }

        const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
        await tx.productCategory.update({
          where: { id },
          data: {
            name: nextName,
            nameNormalized: norm(nextName),
            ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
        });

        if (dto.types) {
          const existingById = new Map(existing.types.map((t) => [t.id, t]));
          const keptIds = new Set<string>();
          for (let idx = 0; idx < dto.types.length; idx++) {
            const tDto = dto.types[idx];
            const tName = tDto.name.trim();
            const matched = tDto.id ? existingById.get(tDto.id) : undefined;
            if (matched) {
              keptIds.add(matched.id);
              await tx.productType.update({
                where: { id: matched.id },
                data: {
                  name: tName,
                  nameNormalized: norm(tName),
                  sortOrder: tDto.sortOrder ?? idx,
                  isActive: tDto.isActive ?? matched.isActive,
                },
              });
            } else {
              const created = await tx.productType.create({
                data: {
                  categoryId: id,
                  name: tName,
                  nameNormalized: norm(tName),
                  sortOrder: tDto.sortOrder ?? idx,
                  isActive: tDto.isActive ?? true,
                },
              });
              keptIds.add(created.id);
            }
          }
          for (const oldType of existing.types) {
            if (!keptIds.has(oldType.id)) {
              await tx.productType.delete({ where: { id: oldType.id } });
            }
          }
        }

        return tx.productCategory.findUniqueOrThrow({
          where: { id },
          include: { types: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
        });
      });
    } catch (error) {
      this.rethrowConflict(error, 'Product category or type already exists', 'DUPLICATE_CATEGORY');
      throw error;
    }
  }

  async deleteCategory(id: string) {
    const existing = await this.prisma.productCategory.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Product category "${id}" was not found`,
        code: 'CATEGORY_NOT_FOUND',
      });
    }
    return this.prisma.productCategory.update({
      where: { id },
      data: { isActive: false },
      include: { types: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
    });
  }

  /* ==================== Sizes ==================== */

  async listSizes(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const where: Prisma.SizeMasterWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.search?.trim()
        ? { name: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.sizeMaster.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.sizeMaster.count({ where }),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async createSize(dto: CreateSizeMasterDto) {
    const name = dto.name.trim();
    try {
      return await this.prisma.sizeMaster.create({
        data: {
          name,
          nameNormalized: norm(name),
          sortOrder: dto.sortOrder ?? 0,
        },
      });
    } catch (error) {
      this.rethrowConflict(error, `Size "${name}" already exists`, 'DUPLICATE_SIZE');
      throw error;
    }
  }

  async updateSize(id: string, dto: UpdateSizeMasterDto) {
    const existing = await this.prisma.sizeMaster.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Size "${id}" was not found`,
        code: 'SIZE_NOT_FOUND',
      });
    }
    const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
    try {
      return await this.prisma.sizeMaster.update({
        where: { id },
        data: {
          name: nextName,
          nameNormalized: norm(nextName),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      this.rethrowConflict(error, `Size "${nextName}" already exists`, 'DUPLICATE_SIZE');
      throw error;
    }
  }

  async deleteSize(id: string) {
    const existing = await this.prisma.sizeMaster.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Size "${id}" was not found`,
        code: 'SIZE_NOT_FOUND',
      });
    }
    return this.prisma.sizeMaster.update({
      where: { id },
      data: { isActive: false },
    });
  }

  /* ==================== Transports ==================== */

  async listTransports(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.TransportWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { code: { contains: term, mode: 'insensitive' } },
              { city: { contains: term, mode: 'insensitive' } },
              { gstNo: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.transport.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.transport.count({ where }),
    ]);
    return {
      items: items.map((t) => this.serializeTransport(t)),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async createTransport(dto: CreateTransportDto) {
    const name = dto.name.trim();
    try {
      const created = await this.prisma.transport.create({
        data: {
          name,
          nameNormalized: norm(name),
          code: optStr(dto.code),
          address: optStr(dto.address),
          city: optStr(dto.city),
          gstNo: optStr(dto.gstNo),
          gstStateCode: optStr(dto.gstStateCode),
          transportType: optStr(dto.transportType),
          contactPerson: optStr(dto.contactPerson),
          mobile: optStr(dto.mobile),
          bookingLocation: optStr(dto.bookingLocation),
          deliveryLocation: optStr(dto.deliveryLocation),
          crossingDelivery: optStr(dto.crossingDelivery),
          chargePerKg: dto.chargePerKg ?? null,
          fixedParcelRate: dto.fixedParcelRate ?? null,
        },
      });
      return this.serializeTransport(created);
    } catch (error) {
      this.rethrowConflict(error, 'Transport code already exists', 'DUPLICATE_CODE');
      throw error;
    }
  }

  async updateTransport(id: string, dto: UpdateTransportDto) {
    const existing = await this.prisma.transport.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Transport "${id}" was not found`,
        code: 'TRANSPORT_NOT_FOUND',
      });
    }
    const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
    try {
      const updated = await this.prisma.transport.update({
        where: { id },
        data: {
          name: nextName,
          nameNormalized: norm(nextName),
          ...(dto.code !== undefined ? { code: optStr(dto.code) } : {}),
          ...(dto.address !== undefined ? { address: optStr(dto.address) } : {}),
          ...(dto.city !== undefined ? { city: optStr(dto.city) } : {}),
          ...(dto.gstNo !== undefined ? { gstNo: optStr(dto.gstNo) } : {}),
          ...(dto.gstStateCode !== undefined ? { gstStateCode: optStr(dto.gstStateCode) } : {}),
          ...(dto.transportType !== undefined ? { transportType: optStr(dto.transportType) } : {}),
          ...(dto.contactPerson !== undefined ? { contactPerson: optStr(dto.contactPerson) } : {}),
          ...(dto.mobile !== undefined ? { mobile: optStr(dto.mobile) } : {}),
          ...(dto.bookingLocation !== undefined ? { bookingLocation: optStr(dto.bookingLocation) } : {}),
          ...(dto.deliveryLocation !== undefined ? { deliveryLocation: optStr(dto.deliveryLocation) } : {}),
          ...(dto.crossingDelivery !== undefined ? { crossingDelivery: optStr(dto.crossingDelivery) } : {}),
          ...(dto.chargePerKg !== undefined ? { chargePerKg: dto.chargePerKg } : {}),
          ...(dto.fixedParcelRate !== undefined ? { fixedParcelRate: dto.fixedParcelRate } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      return this.serializeTransport(updated);
    } catch (error) {
      this.rethrowConflict(error, 'Transport code already exists', 'DUPLICATE_CODE');
      throw error;
    }
  }

  async deleteTransport(id: string) {
    const existing = await this.prisma.transport.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Transport "${id}" was not found`,
        code: 'TRANSPORT_NOT_FOUND',
      });
    }
    const activePo = await this.prisma.purchaseOrder.findFirst({
      where: { transportId: id, status: { not: 'CANCELLED' } },
      select: { poNo: true },
    });
    if (activePo) {
      throw new ConflictException({
        message: `Transport "${existing.name}" is referenced by Purchase Order "${activePo.poNo}"`,
        code: 'TRANSPORT_IN_USE',
      });
    }
    const updated = await this.prisma.transport.update({
      where: { id },
      data: { isActive: false },
    });
    return this.serializeTransport(updated);
  }

  /* ==================== Suppliers ==================== */

  async listSuppliers(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.SupplierWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { mobile: { contains: term, mode: 'insensitive' } },
              { city: { contains: term, mode: 'insensitive' } },
              { gstNo: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async createSupplier(dto: CreateSupplierDto) {
    const transportId = optStr(dto.transportId);
    if (transportId) {
      await this.assertTransportExists(transportId);
    }
    const name = dto.name.trim();
    return this.prisma.supplier.create({
      data: {
        name,
        nameNormalized: norm(name),
        mobile: optStr(dto.mobile),
        category: optStr(dto.category),
        address: optStr(dto.address),
        city: optStr(dto.city),
        pinNo: optStr(dto.pinNo),
        state: optStr(dto.state),
        gstNo: optStr(dto.gstNo),
        gstStateCode: optStr(dto.gstStateCode),
        transportName: optStr(dto.transportName),
        transports: this.normalizeTransportsList(dto.transports),
        crossingTransport: optStr(dto.crossingTransport),
        transportId,
      },
    });
  }

  async updateSupplier(id: string, dto: UpdateSupplierDto) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Supplier "${id}" was not found`,
        code: 'SUPPLIER_NOT_FOUND',
      });
    }
    if (dto.transportId !== undefined && dto.transportId !== null && dto.transportId.trim() !== '') {
      await this.assertTransportExists(dto.transportId.trim());
    }
    const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
    return this.prisma.supplier.update({
      where: { id },
      data: {
        name: nextName,
        nameNormalized: norm(nextName),
        ...(dto.mobile !== undefined ? { mobile: optStr(dto.mobile) } : {}),
        ...(dto.category !== undefined ? { category: optStr(dto.category) } : {}),
        ...(dto.address !== undefined ? { address: optStr(dto.address) } : {}),
        ...(dto.city !== undefined ? { city: optStr(dto.city) } : {}),
        ...(dto.pinNo !== undefined ? { pinNo: optStr(dto.pinNo) } : {}),
        ...(dto.state !== undefined ? { state: optStr(dto.state) } : {}),
        ...(dto.gstNo !== undefined ? { gstNo: optStr(dto.gstNo) } : {}),
        ...(dto.gstStateCode !== undefined ? { gstStateCode: optStr(dto.gstStateCode) } : {}),
        ...(dto.transportName !== undefined ? { transportName: optStr(dto.transportName) } : {}),
        ...(dto.transports !== undefined
          ? { transports: this.normalizeTransportsList(dto.transports) }
          : {}),
        ...(dto.crossingTransport !== undefined ? { crossingTransport: optStr(dto.crossingTransport) } : {}),
        ...(dto.transportId !== undefined ? { transportId: optStr(dto.transportId) } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async deleteSupplier(id: string) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Supplier "${id}" was not found`,
        code: 'SUPPLIER_NOT_FOUND',
      });
    }
    const activePo = await this.prisma.purchaseOrder.findFirst({
      where: { supplierId: id, status: { not: 'CANCELLED' } },
      select: { poNo: true },
    });
    if (activePo) {
      throw new ConflictException({
        message: `Supplier "${existing.name}" is referenced by Purchase Order "${activePo.poNo}"`,
        code: 'SUPPLIER_IN_USE',
      });
    }
    return this.prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });
  }

  /* ==================== Customers ==================== */

  async listCustomers(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.CustomerWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { mobile: { contains: term, mode: 'insensitive' } },
              { city: { contains: term, mode: 'insensitive' } },
              { gstNo: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return {
      items: items.map((c) => this.serializeCustomer(c)),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async createCustomer(dto: CreateCustomerDto) {
    const transportId = optStr(dto.transportId);
    if (transportId) {
      await this.assertTransportExists(transportId);
    }
    const name = dto.name.trim();
    const transportInput =
      dto.transport !== undefined ? dto.transport : dto.transportName;
    const created = await this.prisma.customer.create({
      data: {
        name,
        nameNormalized: norm(name),
        mobile: optStr(dto.mobile),
        address: optStr(dto.address),
        city: optStr(dto.city),
        gstNo: optStr(dto.gstNo),
        state: optStr(dto.state),
        transportName: optStr(transportInput),
        crossingTransport: optStr(dto.crossingTransport),
        transportId,
      },
    });
    return this.serializeCustomer(created);
  }

  async updateCustomer(id: string, dto: UpdateCustomerDto) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Customer "${id}" was not found`,
        code: 'CUSTOMER_NOT_FOUND',
      });
    }
    if (dto.transportId !== undefined && dto.transportId !== null && dto.transportId.trim() !== '') {
      await this.assertTransportExists(dto.transportId.trim());
    }
    const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
    const transportInput =
      dto.transport !== undefined ? dto.transport : dto.transportName;
    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        name: nextName,
        nameNormalized: norm(nextName),
        ...(dto.mobile !== undefined ? { mobile: optStr(dto.mobile) } : {}),
        ...(dto.address !== undefined ? { address: optStr(dto.address) } : {}),
        ...(dto.city !== undefined ? { city: optStr(dto.city) } : {}),
        ...(dto.gstNo !== undefined ? { gstNo: optStr(dto.gstNo) } : {}),
        ...(dto.state !== undefined ? { state: optStr(dto.state) } : {}),
        ...(transportInput !== undefined
          ? { transportName: optStr(transportInput) }
          : {}),
        ...(dto.crossingTransport !== undefined ? { crossingTransport: optStr(dto.crossingTransport) } : {}),
        ...(dto.transportId !== undefined ? { transportId: optStr(dto.transportId) } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    return this.serializeCustomer(updated);
  }

  async deleteCustomer(id: string) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Customer "${id}" was not found`,
        code: 'CUSTOMER_NOT_FOUND',
      });
    }
    const updated = await this.prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });
    return this.serializeCustomer(updated);
  }

  /* ==================== Job Work Units ==================== */

  async listJobWorkUnits(query: MasterListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();
    const where: Prisma.JobWorkUnitWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(term
        ? {
            OR: [
              { unitName: { contains: term, mode: 'insensitive' } },
              { code: { contains: term, mode: 'insensitive' } },
              { workerName: { contains: term, mode: 'insensitive' } },
              { city: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.jobWorkUnit.findMany({
        where,
        orderBy: [{ unitName: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.jobWorkUnit.count({ where }),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async createJobWorkUnit(dto: CreateJobWorkUnitDto) {
    const unitName = dto.unitName.trim();
    try {
      return await this.prisma.jobWorkUnit.create({
        data: {
          code: optStr(dto.code),
          unitName,
          unitNameNormalized: norm(unitName),
          workerName: optStr(dto.workerName),
          mobile: optStr(dto.mobile),
          address: optStr(dto.address),
          city: optStr(dto.city),
          gstNo: optStr(dto.gstNo),
          workTypes: (dto.workTypes ?? []).map((w) => w.trim()).filter(Boolean),
        },
      });
    } catch (error) {
      this.rethrowConflict(error, 'Job work unit code already exists', 'DUPLICATE_CODE');
      throw error;
    }
  }

  async updateJobWorkUnit(id: string, dto: UpdateJobWorkUnitDto) {
    const existing = await this.prisma.jobWorkUnit.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Job work unit "${id}" was not found`,
        code: 'JOB_UNIT_NOT_FOUND',
      });
    }
    const nextUnitName =
      dto.unitName !== undefined ? dto.unitName.trim() : existing.unitName;
    try {
      return await this.prisma.jobWorkUnit.update({
        where: { id },
        data: {
          ...(dto.code !== undefined ? { code: optStr(dto.code) } : {}),
          unitName: nextUnitName,
          unitNameNormalized: norm(nextUnitName),
          ...(dto.workerName !== undefined ? { workerName: optStr(dto.workerName) } : {}),
          ...(dto.mobile !== undefined ? { mobile: optStr(dto.mobile) } : {}),
          ...(dto.address !== undefined ? { address: optStr(dto.address) } : {}),
          ...(dto.city !== undefined ? { city: optStr(dto.city) } : {}),
          ...(dto.gstNo !== undefined ? { gstNo: optStr(dto.gstNo) } : {}),
          ...(dto.workTypes !== undefined
            ? { workTypes: dto.workTypes.map((w) => w.trim()).filter(Boolean) }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      this.rethrowConflict(error, 'Job work unit code already exists', 'DUPLICATE_CODE');
      throw error;
    }
  }

  async deleteJobWorkUnit(id: string) {
    const existing = await this.prisma.jobWorkUnit.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Job work unit "${id}" was not found`,
        code: 'JOB_UNIT_NOT_FOUND',
      });
    }
    return this.prisma.jobWorkUnit.update({
      where: { id },
      data: { isActive: false },
    });
  }

  /* ==================== Helpers ==================== */

  private assertUniqueTypeNames(names: string[]) {
    const seen = new Set<string>();
    for (const n of names) {
      const key = norm(n);
      if (seen.has(key)) {
        throw new BadRequestException({
          message: `Duplicate product type "${n.trim()}" within the same category`,
          code: 'DUPLICATE_PRODUCT_TYPE',
        });
      }
      seen.add(key);
    }
  }

  private normalizeTransportsList(values: string[] | null | undefined): string[] {
    if (!values || values.length === 0) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of values) {
      const clean = raw.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out;
  }

  private async assertTransportExists(transportId: string) {
    const found = await this.prisma.transport.findUnique({
      where: { id: transportId },
      select: { id: true },
    });
    if (!found) {
      throw new BadRequestException({
        message: `Transport "${transportId}" does not exist`,
        code: 'INVALID_TRANSPORT_REFERENCE',
      });
    }
  }

  private serializeCustomer(c: Prisma.CustomerGetPayload<object>) {
    return {
      ...c,
      transport: c.transportName,
    };
  }

  private serializeTransport(t: Prisma.TransportGetPayload<object>) {
    return {
      ...t,
      chargePerKg: t.chargePerKg !== null ? Number(t.chargePerKg) : null,
      fixedParcelRate: t.fixedParcelRate !== null ? Number(t.fixedParcelRate) : null,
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
