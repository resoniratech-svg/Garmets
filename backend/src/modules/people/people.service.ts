import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreatePersonDto,
  CreateVendorRateDto,
  PeopleListQueryDto,
  UpdatePersonDto,
  UpdateVendorRateDto,
  VendorRateListQueryDto,
} from './dto/people.dto';

function norm(value: string): string {
  return value.trim().toLowerCase();
}

function optStr(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class PeopleService {
  constructor(private readonly prisma: PrismaService) {}

  /* ==================== ProductionPerson ==================== */

  async listPeople(query: PeopleListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();

    const where: Prisma.ProductionPersonWhereInput = {
      ...(query.active !== undefined ? { active: query.active } : {}),
      ...(query.type !== undefined ? { type: query.type } : {}),
      ...(query.section ? { sections: { has: query.section } } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { phone: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.productionPerson.findMany({
        where,
        orderBy: [{ name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.productionPerson.count({ where }),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async getPerson(id: string) {
    const found = await this.prisma.productionPerson.findUnique({ where: { id } });
    if (!found) {
      throw new NotFoundException({
        message: `Person "${id}" was not found`,
        code: 'PERSON_NOT_FOUND',
      });
    }
    return found;
  }

  async createPerson(dto: CreatePersonDto) {
    const name = dto.name.trim();
    const sections = Array.from(new Set(dto.sections));
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.validatePersonReferences(
          tx,
          optStr(dto.employeeProfileId),
          optStr(dto.jobWorkUnitId),
        );
        return tx.productionPerson.create({
          data: {
            name,
            nameNormalized: norm(name),
            type: dto.type,
            sections,
            phone: optStr(dto.phone),
            active: dto.active ?? true,
            employeeProfileId: optStr(dto.employeeProfileId),
            jobWorkUnitId: optStr(dto.jobWorkUnitId),
          },
        });
      });
    } catch (error) {
      this.rethrowConflict(
        error,
        `${name} is already in People`,
        'DUPLICATE_PERSON',
      );
      throw error;
    }
  }

  async updatePerson(id: string, dto: UpdatePersonDto) {
    let nextName = '';
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.productionPerson.findUnique({ where: { id } });
        if (!existing) {
          throw new NotFoundException({
            message: `Person "${id}" was not found`,
            code: 'PERSON_NOT_FOUND',
          });
        }

        await this.validatePersonReferences(
          tx,
          dto.employeeProfileId !== undefined
            ? optStr(dto.employeeProfileId)
            : null,
          dto.jobWorkUnitId !== undefined ? optStr(dto.jobWorkUnitId) : null,
        );

        nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
        return tx.productionPerson.update({
          where: { id },
          data: {
            name: nextName,
            nameNormalized: norm(nextName),
            ...(dto.type !== undefined ? { type: dto.type } : {}),
            ...(dto.sections !== undefined
              ? { sections: Array.from(new Set(dto.sections)) }
              : {}),
            ...(dto.phone !== undefined ? { phone: optStr(dto.phone) } : {}),
            ...(dto.active !== undefined ? { active: dto.active } : {}),
            ...(dto.employeeProfileId !== undefined
              ? { employeeProfileId: optStr(dto.employeeProfileId) }
              : {}),
            ...(dto.jobWorkUnitId !== undefined
              ? { jobWorkUnitId: optStr(dto.jobWorkUnitId) }
              : {}),
          },
        });
      });
    } catch (error) {
      this.rethrowConflict(
        error,
        `${nextName || dto.name || ''} is already in People`,
        'DUPLICATE_PERSON',
      );
      throw error;
    }
  }

  async deletePerson(id: string) {
    const existing = await this.prisma.productionPerson.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Person "${id}" was not found`,
        code: 'PERSON_NOT_FOUND',
      });
    }
    return this.prisma.productionPerson.update({
      where: { id },
      data: { active: false },
    });
  }

  /* ==================== VendorRate ==================== */

  async listVendorRates(query: VendorRateListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const term = query.search?.trim();

    const where: Prisma.VendorRateWhereInput = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.vendor?.trim()
        ? { vendor: { contains: query.vendor.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.chargeKey?.trim()
        ? { chargeKeyNormalized: norm(query.chargeKey) }
        : {}),
      ...(query.style?.trim()
        ? { style: { contains: query.style.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.product?.trim()
        ? { product: { contains: query.product.trim(), mode: 'insensitive' } }
        : {}),
      ...(term
        ? {
            OR: [
              { vendor: { contains: term, mode: 'insensitive' } },
              { chargeKey: { contains: term, mode: 'insensitive' } },
              { label: { contains: term, mode: 'insensitive' } },
              { style: { contains: term, mode: 'insensitive' } },
              { product: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.vendorRate.findMany({
        where,
        orderBy: [{ vendor: 'asc' }, { chargeKey: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.vendorRate.count({ where }),
    ]);

    return {
      items: items.map((r) => this.serializeVendorRate(r)),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async getVendorRate(id: string) {
    const found = await this.prisma.vendorRate.findUnique({ where: { id } });
    if (!found) {
      throw new NotFoundException({
        message: `Vendor rate "${id}" was not found`,
        code: 'VENDOR_RATE_NOT_FOUND',
      });
    }
    return this.serializeVendorRate(found);
  }

  async createVendorRate(dto: CreateVendorRateDto) {
    const vendor = dto.vendor.trim();
    const chargeKey = dto.chargeKey.trim();
    const style = optStr(dto.style);
    const product = optStr(dto.product);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const personId = optStr(dto.personId);
        if (personId) {
          await this.assertActivePersonExists(tx, personId);
        }

        return tx.vendorRate.create({
          data: {
            vendor,
            vendorNormalized: norm(vendor),
            chargeKey,
            chargeKeyNormalized: norm(chargeKey),
            label: optStr(dto.label),
            rate: dto.rate,
            basis: dto.basis?.trim() || 'per_piece',
            style,
            styleNormalized: style ? norm(style) : '',
            product,
            productNormalized: product ? norm(product) : '',
            personId,
          },
        });
      });
      return this.serializeVendorRate(created);
    } catch (error) {
      this.rethrowConflict(
        error,
        'Vendor rate already exists for this vendor, charge, style, and product scope',
        'DUPLICATE_VENDOR_RATE',
      );
      throw error;
    }
  }

  async updateVendorRate(id: string, dto: UpdateVendorRateDto) {
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.vendorRate.findUnique({ where: { id } });
        if (!existing) {
          throw new NotFoundException({
            message: `Vendor rate "${id}" was not found`,
            code: 'VENDOR_RATE_NOT_FOUND',
          });
        }

        if (dto.personId !== undefined && optStr(dto.personId)) {
          await this.assertActivePersonExists(tx, optStr(dto.personId)!);
        }

        const nextVendor =
          dto.vendor !== undefined ? dto.vendor.trim() : existing.vendor;
        const nextChargeKey =
          dto.chargeKey !== undefined
            ? dto.chargeKey.trim()
            : existing.chargeKey;
        const nextStyle =
          dto.style !== undefined ? optStr(dto.style) : existing.style;
        const nextProduct =
          dto.product !== undefined ? optStr(dto.product) : existing.product;

        return tx.vendorRate.update({
          where: { id },
          data: {
            vendor: nextVendor,
            vendorNormalized: norm(nextVendor),
            chargeKey: nextChargeKey,
            chargeKeyNormalized: norm(nextChargeKey),
            ...(dto.label !== undefined ? { label: optStr(dto.label) } : {}),
            ...(dto.rate !== undefined ? { rate: dto.rate } : {}),
            ...(dto.basis !== undefined ? { basis: dto.basis.trim() } : {}),
            style: nextStyle,
            styleNormalized: nextStyle ? norm(nextStyle) : '',
            product: nextProduct,
            productNormalized: nextProduct ? norm(nextProduct) : '',
            ...(dto.personId !== undefined
              ? { personId: optStr(dto.personId) }
              : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
        });
      });
      return this.serializeVendorRate(updated);
    } catch (error) {
      this.rethrowConflict(
        error,
        'Vendor rate already exists for this vendor, charge, style, and product scope',
        'DUPLICATE_VENDOR_RATE',
      );
      throw error;
    }
  }

  async deleteVendorRate(id: string) {
    const existing = await this.prisma.vendorRate.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        message: `Vendor rate "${id}" was not found`,
        code: 'VENDOR_RATE_NOT_FOUND',
      });
    }
    const updated = await this.prisma.vendorRate.update({
      where: { id },
      data: { isActive: false },
    });
    return this.serializeVendorRate(updated);
  }

  /* ==================== Helpers ==================== */

  private async validatePersonReferences(
    tx: Prisma.TransactionClient,
    employeeProfileId: string | null,
    jobWorkUnitId: string | null,
  ) {
    if (employeeProfileId) {
      const emp = await tx.employeeProfile.findFirst({
        where: { id: employeeProfileId, isActive: true },
        select: { id: true },
      });
      if (!emp) {
        throw new BadRequestException({
          message: `Active employee profile "${employeeProfileId}" does not exist`,
          code: 'INVALID_EMPLOYEE_REFERENCE',
        });
      }
    }
    if (jobWorkUnitId) {
      const jwu = await tx.jobWorkUnit.findFirst({
        where: { id: jobWorkUnitId, isActive: true },
        select: { id: true },
      });
      if (!jwu) {
        throw new BadRequestException({
          message: `Active job work unit "${jobWorkUnitId}" does not exist`,
          code: 'INVALID_JOB_UNIT_REFERENCE',
        });
      }
    }
  }

  private async assertActivePersonExists(
    tx: Prisma.TransactionClient,
    personId: string,
  ) {
    const person = await tx.productionPerson.findFirst({
      where: { id: personId, active: true },
      select: { id: true },
    });
    if (!person) {
      throw new BadRequestException({
        message: `Active person "${personId}" does not exist`,
        code: 'INVALID_PERSON_REFERENCE',
      });
    }
  }

  private serializeVendorRate(r: Prisma.VendorRateGetPayload<object>) {
    return {
      ...r,
      rate: Number(r.rate),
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
