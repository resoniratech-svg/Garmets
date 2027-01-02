import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthAuditAction, Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateAdminDto,
  PaginationQueryDto,
  ResetPasswordDto,
  SetAdminPermissionsDto,
  UpdateAdminDto,
} from './dto/users.dto';

const ADMIN_INCLUDE = {
  adminModules: {
    include: { module: { select: { code: true } } },
    orderBy: { module: { sortOrder: 'asc' as const } },
  },
  adminStageScopes: {
    include: { stage: { select: { code: true } } },
    orderBy: { stage: { sortOrder: 'asc' as const } },
  },
} satisfies Prisma.UserInclude;

type AdminWithPermissions = Prisma.UserGetPayload<{
  include: typeof ADMIN_INCLUDE;
}>;

@Injectable()
export class AdminsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actor: AuthenticatedUser, dto: CreateAdminDto) {
    const username = dto.username.trim().toLowerCase();
    const email = dto.email?.trim().toLowerCase() || null;

    const existingUsername = await this.prisma.user.findUnique({
      where: { username },
    });
    if (existingUsername) {
      throw new ConflictException('Username is already in use');
    }
    if (email) {
      const existingEmail = await this.prisma.user.findUnique({
        where: { email },
      });
      if (existingEmail) {
        throw new ConflictException('Email is already in use');
      }
    }

    const { modules, stages } = await this.resolveModulesAndStages(
      dto.moduleCodes,
      dto.stageCodes,
    );
    const passwordHash = await bcrypt.hash(dto.password, 12);

    const created = await this.prisma.$transaction(async (tx) => {
      const admin = await tx.user.create({
        data: {
          username,
          email,
          phone: dto.phone?.trim() || null,
          fullName: dto.fullName.trim(),
          passwordHash,
          role: UserRole.ADMIN,
          isActive: true,
          mustChangePassword: true,
          createdById: actor.id,
        },
      });

      if (modules.length > 0) {
        await tx.adminModulePermission.createMany({
          data: modules.map((m) => ({
            userId: admin.id,
            moduleId: m.id,
            grantedById: actor.id,
          })),
        });
      }

      if (stages.length > 0) {
        await tx.adminStageScope.createMany({
          data: stages.map((s) => ({
            userId: admin.id,
            stageId: s.id,
            grantedById: actor.id,
          })),
        });
      }

      await tx.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: admin.id,
          action: AuthAuditAction.ADMIN_CREATED,
          metadata: {
            moduleCodes: modules.map((m) => m.code),
            stageCodes: stages.map((s) => s.code),
          },
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: admin.id },
        include: ADMIN_INCLUDE,
      });
    });

    return this.formatAdmin(created);
  }

  async findAll(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      role: UserRole.ADMIN,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search
        ? {
            OR: [
              { username: { contains: search, mode: 'insensitive' } },
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: ADMIN_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items: items.map((a) => this.formatAdmin(a)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(id: string) {
    const admin = await this.prisma.user.findFirst({
      where: { id, role: UserRole.ADMIN },
      include: ADMIN_INCLUDE,
    });
    if (!admin) {
      throw new NotFoundException('Admin account not found');
    }
    return this.formatAdmin(admin);
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateAdminDto) {
    const existing = await this.prisma.user.findFirst({
      where: { id, role: UserRole.ADMIN },
    });
    if (!existing) {
      throw new NotFoundException('Admin account not found');
    }

    const email =
      dto.email !== undefined ? dto.email.trim().toLowerCase() || null : undefined;
    if (email && email !== existing.email) {
      const conflict = await this.prisma.user.findUnique({ where: { email } });
      if (conflict && conflict.id !== id) {
        throw new ConflictException('Email is already in use');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id },
        data: {
          ...(dto.fullName !== undefined
            ? { fullName: dto.fullName.trim() }
            : {}),
          ...(email !== undefined ? { email } : {}),
          ...(dto.phone !== undefined
            ? { phone: dto.phone.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: ADMIN_INCLUDE,
      });

      if (dto.isActive === false) {
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: id,
          action:
            dto.isActive !== undefined && dto.isActive !== existing.isActive
              ? AuthAuditAction.USER_STATUS_CHANGED
              : AuthAuditAction.ADMIN_UPDATED,
          metadata: { isActive: row.isActive },
        },
      });

      return row;
    });

    return this.formatAdmin(updated);
  }

  async setPermissions(
    actor: AuthenticatedUser,
    id: string,
    dto: SetAdminPermissionsDto,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: { id, role: UserRole.ADMIN },
    });
    if (!existing) {
      throw new NotFoundException('Admin account not found');
    }

    const { modules, stages } = await this.resolveModulesAndStages(
      dto.moduleCodes,
      dto.stageCodes,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.adminModulePermission.deleteMany({ where: { userId: id } });
      await tx.adminStageScope.deleteMany({ where: { userId: id } });

      if (modules.length > 0) {
        await tx.adminModulePermission.createMany({
          data: modules.map((m) => ({
            userId: id,
            moduleId: m.id,
            grantedById: actor.id,
          })),
        });
      }

      if (stages.length > 0) {
        await tx.adminStageScope.createMany({
          data: stages.map((s) => ({
            userId: id,
            stageId: s.id,
            grantedById: actor.id,
          })),
        });
      }

      await tx.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: id,
          action: AuthAuditAction.ADMIN_PERMISSIONS_UPDATED,
          metadata: {
            moduleCodes: modules.map((m) => m.code),
            stageCodes: stages.map((s) => s.code),
          },
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id },
        include: ADMIN_INCLUDE,
      });
    });

    return this.formatAdmin(updated);
  }

  async resetPassword(
    actor: AuthenticatedUser,
    id: string,
    dto: ResetPasswordDto,
  ): Promise<{ reset: true }> {
    const existing = await this.prisma.user.findFirst({
      where: { id, role: UserRole.ADMIN },
    });
    if (!existing) {
      throw new NotFoundException('Admin account not found');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: id,
          action: AuthAuditAction.PASSWORD_RESET,
        },
      }),
    ]);

    return { reset: true };
  }

  private async resolveModulesAndStages(
    moduleCodes: string[],
    stageCodes: string[],
  ) {
    const uniqueModuleCodes = [
      ...new Set(moduleCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)),
    ];
    const uniqueStageCodes = [
      ...new Set(stageCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)),
    ];

    const [modules, stages] = await Promise.all([
      uniqueModuleCodes.length
        ? this.prisma.systemModule.findMany({
            where: {
              code: { in: uniqueModuleCodes },
              isActive: true,
              isAssignableToAdmin: true,
            },
          })
        : Promise.resolve([]),
      uniqueStageCodes.length
        ? this.prisma.manufacturingStage.findMany({
            where: { code: { in: uniqueStageCodes }, isActive: true },
          })
        : Promise.resolve([]),
    ]);

    if (modules.length !== uniqueModuleCodes.length) {
      const found = new Set(modules.map((m) => m.code));
      const invalid = uniqueModuleCodes.filter((c) => !found.has(c));
      throw new BadRequestException(
        `Invalid or non-assignable module code(s): ${invalid.join(', ')}`,
      );
    }

    if (stages.length !== uniqueStageCodes.length) {
      const found = new Set(stages.map((s) => s.code));
      const invalid = uniqueStageCodes.filter((c) => !found.has(c));
      throw new BadRequestException(
        `Invalid manufacturing stage code(s): ${invalid.join(', ')}`,
      );
    }

    return { modules, stages };
  }

  private formatAdmin(admin: AdminWithPermissions) {
    return {
      id: admin.id,
      username: admin.username,
      fullName: admin.fullName,
      email: admin.email,
      phone: admin.phone,
      role: admin.role,
      isActive: admin.isActive,
      mustChangePassword: admin.mustChangePassword,
      lastLoginAt: admin.lastLoginAt,
      createdAt: admin.createdAt,
      modules: admin.adminModules.map((m) => m.module.code),
      stages: admin.adminStageScopes.map((s) => s.stage.code),
    };
  }
}
