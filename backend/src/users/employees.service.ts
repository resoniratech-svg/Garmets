import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthAuditAction, Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { PermissionPolicyService } from '../auth/services/permission-policy.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateEmployeeDto,
  EmployeeQueryDto,
  ResetPasswordDto,
  SetEmployeeStagesDto,
  UpdateEmployeeDto,
} from './dto/users.dto';

const EMPLOYEE_INCLUDE = {
  user: {
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      isActive: true,
      mustChangePassword: true,
      lastLoginAt: true,
      createdAt: true,
    },
  },
  stageAssignments: {
    include: { stage: { select: { code: true, name: true, sortOrder: true } } },
    orderBy: { stage: { sortOrder: 'asc' as const } },
  },
} satisfies Prisma.EmployeeProfileInclude;

type EmployeeWithUser = Prisma.EmployeeProfileGetPayload<{
  include: typeof EMPLOYEE_INCLUDE;
}>;

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: PermissionPolicyService,
  ) {}

  async create(actor: AuthenticatedUser, dto: CreateEmployeeDto) {
    const username = dto.username.trim().toLowerCase();
    const employeeCode = dto.employeeCode.trim().toUpperCase();
    const uniqueStageCodes = [
      ...new Set(
        dto.stageCodes.map((c) => c.trim().toUpperCase()).filter(Boolean),
      ),
    ];

    // Enforce AdminStageScope & disallow 0-stage creation by ADMIN
    this.policy.assertAdminCanAssignStages(actor, [], uniqueStageCodes, true);

    const stages = await this.resolveStages(uniqueStageCodes);

    const [existingUser, existingCode] = await Promise.all([
      this.prisma.user.findUnique({ where: { username } }),
      this.prisma.employeeProfile.findUnique({ where: { employeeCode } }),
    ]);
    if (existingUser) {
      throw new ConflictException('Username is already in use');
    }
    if (existingCode) {
      throw new ConflictException('Employee code is already in use');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username,
          phone: dto.phone?.trim() || null,
          fullName: dto.fullName.trim(),
          passwordHash,
          role: UserRole.EMPLOYEE,
          isActive: true,
          mustChangePassword: true,
          createdById: actor.id,
        },
      });

      const profile = await tx.employeeProfile.create({
        data: {
          userId: user.id,
          employeeCode,
          designation: dto.designation?.trim() || null,
          phone: dto.phone?.trim() || null,
          notes: dto.notes?.trim() || null,
          createdByAdminId: actor.id,
          isActive: true,
        },
      });

      if (stages.length > 0) {
        await tx.employeeStageAssignment.createMany({
          data: stages.map((s) => ({
            employeeProfileId: profile.id,
            stageId: s.id,
            assignedById: actor.id,
          })),
        });
      }

      await tx.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: user.id,
          action: AuthAuditAction.EMPLOYEE_CREATED,
          metadata: {
            employeeCode,
            stageCodes: stages.map((s) => s.code),
          },
        },
      });

      return tx.employeeProfile.findUniqueOrThrow({
        where: { id: profile.id },
        include: EMPLOYEE_INCLUDE,
      });
    });

    return this.formatEmployee(created);
  }

  async findAll(actor: AuthenticatedUser, query: EmployeeQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();
    const stageCode = query.stageCode?.trim().toUpperCase();

    if (
      actor.role === UserRole.ADMIN &&
      stageCode &&
      !actor.stages.includes(stageCode)
    ) {
      throw new ForbiddenException(
        `Stage filter "${stageCode}" is outside your AdminStageScope`,
      );
    }

    const andFilters: Prisma.EmployeeProfileWhereInput[] = [];

    if (actor.role === UserRole.ADMIN) {
      andFilters.push({ stageAssignments: { some: {} } });
      andFilters.push({
        stageAssignments: {
          every: { stage: { code: { in: actor.stages } } },
        },
      });
    }

    if (stageCode) {
      andFilters.push({
        stageAssignments: { some: { stage: { code: stageCode } } },
      });
    }

    if (query.isActive !== undefined) {
      andFilters.push({ isActive: query.isActive });
    }

    if (search) {
      andFilters.push({
        OR: [
          { employeeCode: { contains: search, mode: 'insensitive' } },
          { user: { username: { contains: search, mode: 'insensitive' } } },
          { user: { fullName: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    const where: Prisma.EmployeeProfileWhereInput =
      andFilters.length > 0 ? { AND: andFilters } : {};

    const [total, items] = await Promise.all([
      this.prisma.employeeProfile.count({ where }),
      this.prisma.employeeProfile.findMany({
        where,
        include: EMPLOYEE_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items: items.map((e) => this.formatEmployee(e)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    const profile = await this.loadEmployeeOrThrow(id);
    const stageCodes = profile.stageAssignments.map((sa) => sa.stage.code);
    this.policy.assertAdminCanManageEmployee(actor, stageCodes);
    return this.formatEmployee(profile);
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateEmployeeDto) {
    const profile = await this.loadEmployeeOrThrow(id);
    const stageCodes = profile.stageAssignments.map((sa) => sa.stage.code);
    this.policy.assertAdminCanManageEmployee(actor, stageCodes);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: profile.userId },
        data: {
          ...(dto.fullName !== undefined
            ? { fullName: dto.fullName.trim() }
            : {}),
          ...(dto.phone !== undefined
            ? { phone: dto.phone.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      const nextProfile = await tx.employeeProfile.update({
        where: { id: profile.id },
        data: {
          ...(dto.designation !== undefined
            ? { designation: dto.designation.trim() || null }
            : {}),
          ...(dto.phone !== undefined
            ? { phone: dto.phone.trim() || null }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: EMPLOYEE_INCLUDE,
      });

      if (dto.isActive === false) {
        await tx.refreshToken.updateMany({
          where: { userId: profile.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: profile.userId,
          action:
            dto.isActive !== undefined && dto.isActive !== profile.isActive
              ? AuthAuditAction.USER_STATUS_CHANGED
              : AuthAuditAction.EMPLOYEE_UPDATED,
          metadata: { isActive: nextProfile.isActive },
        },
      });

      return nextProfile;
    });

    return this.formatEmployee(updated);
  }

  async setStages(
    actor: AuthenticatedUser,
    id: string,
    dto: SetEmployeeStagesDto,
  ) {
    const profile = await this.loadEmployeeOrThrow(id);
    const currentStages = profile.stageAssignments.map((sa) => sa.stage.code);
    const uniqueStageCodes = [
      ...new Set(
        dto.stageCodes.map((c) => c.trim().toUpperCase()).filter(Boolean),
      ),
    ];

    this.policy.assertAdminCanAssignStages(
      actor,
      currentStages,
      uniqueStageCodes,
      false,
    );

    const stages = await this.resolveStages(uniqueStageCodes);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.employeeStageAssignment.deleteMany({
        where: { employeeProfileId: profile.id },
      });

      if (stages.length > 0) {
        await tx.employeeStageAssignment.createMany({
          data: stages.map((s) => ({
            employeeProfileId: profile.id,
            stageId: s.id,
            assignedById: actor.id,
          })),
        });
      }

      await tx.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: profile.userId,
          action: AuthAuditAction.EMPLOYEE_STAGES_UPDATED,
          metadata: {
            previousStages: currentStages,
            stageCodes: stages.map((s) => s.code),
          },
        },
      });

      return tx.employeeProfile.findUniqueOrThrow({
        where: { id: profile.id },
        include: EMPLOYEE_INCLUDE,
      });
    });

    return this.formatEmployee(updated);
  }

  async resetPassword(
    actor: AuthenticatedUser,
    id: string,
    dto: ResetPasswordDto,
  ): Promise<{ reset: true }> {
    const profile = await this.loadEmployeeOrThrow(id);
    const currentStages = profile.stageAssignments.map((sa) => sa.stage.code);
    this.policy.assertAdminCanManageEmployee(actor, currentStages);

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: profile.userId },
        data: { passwordHash, mustChangePassword: true },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: profile.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.authAuditLog.create({
        data: {
          actorUserId: actor.id,
          targetUserId: profile.userId,
          action: AuthAuditAction.PASSWORD_RESET,
        },
      }),
    ]);

    return { reset: true };
  }

  private async loadEmployeeOrThrow(id: string): Promise<EmployeeWithUser> {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { id },
      include: EMPLOYEE_INCLUDE,
    });
    if (!profile || profile.user.role !== UserRole.EMPLOYEE) {
      throw new NotFoundException('Employee account not found');
    }
    return profile;
  }

  private async resolveStages(stageCodes: string[]) {
    if (!stageCodes.length) return [];
    const stages = await this.prisma.manufacturingStage.findMany({
      where: { code: { in: stageCodes }, isActive: true },
    });
    if (stages.length !== stageCodes.length) {
      const found = new Set(stages.map((s) => s.code));
      const invalid = stageCodes.filter((c) => !found.has(c));
      throw new BadRequestException(
        `Invalid manufacturing stage code(s): ${invalid.join(', ')}`,
      );
    }
    return stages;
  }

  private formatEmployee(profile: EmployeeWithUser) {
    return {
      id: profile.id,
      userId: profile.userId,
      employeeCode: profile.employeeCode,
      username: profile.user.username,
      fullName: profile.user.fullName,
      designation: profile.designation,
      phone: profile.phone,
      notes: profile.notes,
      isActive: profile.isActive && profile.user.isActive,
      mustChangePassword: profile.user.mustChangePassword,
      lastLoginAt: profile.user.lastLoginAt,
      createdAt: profile.createdAt,
      stages: profile.stageAssignments.map((sa) => sa.stage.code),
    };
  }
}
