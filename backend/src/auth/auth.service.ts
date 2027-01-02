import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthAuditAction, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { CookieOptions, Request, Response } from 'express';
import { CookieSameSite } from '../config/env.validation';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto, LoginDto } from './dto/auth-request.dto';
import {
  AuthUserDto,
  LoginResponseDto,
  PermissionsCatalogDto,
  RefreshResponseDto,
} from './dto/auth-response.dto';
import { CSRF_COOKIE_NAME } from './guards/csrf-origin.guard';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';

export const REFRESH_COOKIE_NAME = 'garments_rt';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(
    dto: LoginDto,
    request: Request,
    response: Response,
  ): Promise<LoginResponseDto> {
    const username = dto.username.trim().toLowerCase();
    const ipAddress = this.getIp(request);
    const userAgent = request.headers['user-agent'] ?? null;

    const user = await this.prisma.user.findUnique({
      where: { username },
      include: {
        adminModules: {
          where: { module: { isActive: true } },
          include: { module: { select: { code: true } } },
        },
        adminStageScopes: {
          where: { stage: { isActive: true } },
          include: { stage: { select: { code: true } } },
        },
        employeeProfile: {
          include: {
            stageAssignments: {
              where: { stage: { isActive: true } },
              include: { stage: { select: { code: true } } },
            },
          },
        },
      },
    });

    const isPasswordValid =
      user && (await bcrypt.compare(dto.password, user.passwordHash));

    if (!user || !isPasswordValid) {
      await this.prisma.authAuditLog.create({
        data: {
          targetUserId: user?.id ?? null,
          action: AuthAuditAction.LOGIN_FAILED,
          metadata: { username },
          ipAddress,
        },
      });
      throw new UnauthorizedException('Invalid username or password');
    }

    if (
      !user.isActive ||
      (user.role === UserRole.EMPLOYEE && !user.employeeProfile?.isActive)
    ) {
      await this.prisma.authAuditLog.create({
        data: {
          targetUserId: user.id,
          action: AuthAuditAction.LOGIN_FAILED,
          metadata: { username, reason: 'inactive' },
          ipAddress,
        },
      });
      throw new UnauthorizedException('Account is inactive');
    }

    const hydrated = await this.hydratePermissions(user);
    const { accessToken, expiresInSeconds } =
      await this.signAccessToken(hydrated);

    const rawRefresh = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawRefresh);
    const refreshTtlMs = this.parseDurationMs(
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
      7 * 24 * 60 * 60 * 1000,
    );
    const expiresAt = new Date(Date.now() + refreshTtlMs);
    const familyId = randomUUID();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          familyId,
          tokenHash,
          expiresAt,
          userAgent,
          ipAddress,
        },
      });
      await tx.authAuditLog.create({
        data: {
          actorUserId: user.id,
          targetUserId: user.id,
          action: AuthAuditAction.LOGIN_SUCCESS,
          ipAddress,
        },
      });
    });

    this.setAuthCookies(response, rawRefresh, refreshTtlMs);

    return {
      accessToken,
      expiresInSeconds,
      user: hydrated,
    };
  }

  async refresh(
    request: Request,
    response: Response,
  ): Promise<RefreshResponseDto> {
    const rawCookie = request.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof rawCookie !== 'string' || !rawCookie) {
      throw new UnauthorizedException('Missing refresh token');
    }

    const tokenHash = this.hashToken(rawCookie);
    const now = new Date();
    const ipAddress = this.getIp(request);
    const userAgent = request.headers['user-agent'] ?? null;
    const rawNewRefresh = randomBytes(32).toString('hex');
    const newHash = this.hashToken(rawNewRefresh);
    const refreshTtlMs = this.parseDurationMs(
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
      7 * 24 * 60 * 60 * 1000,
    );
    const newExpiresAt = new Date(now.getTime() + refreshTtlMs);

    const outcome = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            include: {
              adminModules: {
                where: { module: { isActive: true } },
                include: { module: { select: { code: true } } },
              },
              adminStageScopes: {
                where: { stage: { isActive: true } },
                include: { stage: { select: { code: true } } },
              },
              employeeProfile: {
                include: {
                  stageAssignments: {
                    where: { stage: { isActive: true } },
                    include: { stage: { select: { code: true } } },
                  },
                },
              },
            },
          },
        },
      });

      if (!existing) {
        return { status: 'invalid' as const };
      }

      const claimed = await tx.refreshToken.updateMany({
        where: {
          id: existing.id,
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count === 0) {
        if (existing.usedAt !== null || existing.revokedAt !== null) {
          await tx.refreshToken.updateMany({
            where: { familyId: existing.familyId, revokedAt: null },
            data: { revokedAt: now },
          });
          await tx.authAuditLog.create({
            data: {
              actorUserId: existing.userId,
              targetUserId: existing.userId,
              action: AuthAuditAction.REFRESH_REUSE_DETECTED,
              metadata: { familyId: existing.familyId },
              ipAddress,
            },
          });
          return { status: 'reused' as const };
        }
        return { status: 'expired' as const };
      }

      const user = existing.user;
      if (
        !user.isActive ||
        (user.role === UserRole.EMPLOYEE && !user.employeeProfile?.isActive)
      ) {
        await tx.refreshToken.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: 'inactive' as const };
      }

      const nextRow = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          familyId: existing.familyId,
          tokenHash: newHash,
          expiresAt: newExpiresAt,
          userAgent,
          ipAddress,
        },
      });

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: nextRow.id },
      });

      await tx.authAuditLog.create({
        data: {
          actorUserId: existing.userId,
          targetUserId: existing.userId,
          action: AuthAuditAction.REFRESH_ROTATED,
          metadata: { familyId: existing.familyId },
          ipAddress,
        },
      });

      return { status: 'ok' as const, user };
    });

    if (outcome.status !== 'ok') {
      this.clearAuthCookies(response);
      if (outcome.status === 'reused') {
        throw new UnauthorizedException(
          'Refresh token reuse detected; session revoked',
        );
      }
      if (outcome.status === 'expired') {
        throw new UnauthorizedException('Refresh token expired');
      }
      if (outcome.status === 'inactive') {
        throw new UnauthorizedException('Account is inactive');
      }
      throw new UnauthorizedException('Invalid refresh token');
    }

    const hydrated = await this.hydratePermissions(outcome.user);
    const { accessToken, expiresInSeconds } =
      await this.signAccessToken(hydrated);
    this.setAuthCookies(response, rawNewRefresh, refreshTtlMs);

    return { accessToken, expiresInSeconds };
  }

  async logout(request: Request, response: Response): Promise<{ loggedOut: true }> {
    const rawCookie = request.cookies?.[REFRESH_COOKIE_NAME];
    const ipAddress = this.getIp(request);

    if (typeof rawCookie === 'string' && rawCookie) {
      const tokenHash = this.hashToken(rawCookie);
      const existing = await this.prisma.refreshToken.findUnique({
        where: { tokenHash },
      });
      if (existing) {
        const now = new Date();
        await this.prisma.$transaction([
          this.prisma.refreshToken.updateMany({
            where: { familyId: existing.familyId, revokedAt: null },
            data: { revokedAt: now },
          }),
          this.prisma.authAuditLog.create({
            data: {
              actorUserId: existing.userId,
              targetUserId: existing.userId,
              action: AuthAuditAction.LOGOUT,
              metadata: { familyId: existing.familyId },
              ipAddress,
            },
          }),
        ]);
      }
    }

    this.clearAuthCookies(response);
    return { loggedOut: true };
  }

  async changePassword(
    actor: AuthenticatedUser,
    dto: ChangePasswordDto,
    request: Request,
  ): Promise<{ updated: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.id },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is unavailable');
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'New password must differ from current password',
      );
    }

    const newHash = await bcrypt.hash(dto.newPassword, 12);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.authAuditLog.create({
        data: {
          actorUserId: user.id,
          targetUserId: user.id,
          action: AuthAuditAction.PASSWORD_CHANGED,
          ipAddress: this.getIp(request),
        },
      }),
    ]);

    return { updated: true };
  }

  async getPermissionsCatalog(
    actor: AuthenticatedUser,
  ): Promise<PermissionsCatalogDto> {
    const [allModules, allStages] = await Promise.all([
      this.prisma.systemModule.findMany({
        where: { isActive: true, isAssignableToAdmin: true },
        orderBy: { sortOrder: 'asc' },
        select: { code: true, name: true, description: true },
      }),
      this.prisma.manufacturingStage.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        select: { code: true, name: true, shortName: true, sortOrder: true },
      }),
    ]);

    if (actor.role === UserRole.SUPER_ADMIN) {
      return { modules: allModules, stages: allStages };
    }

    return {
      modules: allModules.filter((m) => actor.modules.includes(m.code)),
      stages: allStages.filter((s) => actor.stages.includes(s.code)),
    };
  }

  private async hydratePermissions(user: {
    id: string;
    username: string;
    fullName: string;
    role: UserRole;
    mustChangePassword: boolean;
    adminModules: { module: { code: string } }[];
    adminStageScopes: { stage: { code: string } }[];
    employeeProfile: {
      stageAssignments: { stage: { code: string } }[];
    } | null;
  }): Promise<AuthUserDto> {
    if (user.role === UserRole.SUPER_ADMIN) {
      const [allModules, allStages] = await Promise.all([
        this.prisma.systemModule.findMany({
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
          select: { code: true },
        }),
        this.prisma.manufacturingStage.findMany({
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
          select: { code: true },
        }),
      ]);
      return {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        modules: allModules.map((m) => m.code),
        stages: allStages.map((s) => s.code),
      };
    }

    if (user.role === UserRole.ADMIN) {
      return {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        modules: user.adminModules.map((am) => am.module.code),
        stages: user.adminStageScopes.map((as) => as.stage.code),
      };
    }

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      modules: [],
      stages:
        user.employeeProfile?.stageAssignments.map((sa) => sa.stage.code) ?? [],
    };
  }

  private async signAccessToken(user: AuthUserDto): Promise<{
    accessToken: string;
    expiresInSeconds: number;
  }> {
    const expiresIn = this.configService.get<string>(
      'JWT_ACCESS_EXPIRES_IN',
      '15m',
    );
    const expiresInSeconds = Math.floor(
      this.parseDurationMs(expiresIn, 15 * 60 * 1000) / 1000,
    );
    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        role: user.role,
        username: user.username,
      },
      {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: expiresInSeconds,
      },
    );
    return { accessToken, expiresInSeconds };
  }

  private setAuthCookies(
    response: Response,
    rawRefreshToken: string,
    maxAgeMs: number,
  ): void {
    const { secure, sameSite } = this.cookieSettings();
    const apiPrefix = this.configService
      .get<string>('API_PREFIX', 'api/v1')
      .replace(/^\/+|\/+$/g, '');

    const rtOptions: CookieOptions = {
      httpOnly: true,
      secure,
      sameSite,
      path: `/${apiPrefix}/auth`,
      maxAge: maxAgeMs,
    };
    response.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, rtOptions);

    const csrfToken = randomBytes(24).toString('hex');
    const csrfOptions: CookieOptions = {
      httpOnly: false,
      secure,
      sameSite,
      path: '/',
      maxAge: maxAgeMs,
    };
    response.cookie(CSRF_COOKIE_NAME, csrfToken, csrfOptions);
  }

  private clearAuthCookies(response: Response): void {
    const { secure, sameSite } = this.cookieSettings();
    const apiPrefix = this.configService
      .get<string>('API_PREFIX', 'api/v1')
      .replace(/^\/+|\/+$/g, '');

    response.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite,
      path: `/${apiPrefix}/auth`,
    });
    response.clearCookie(CSRF_COOKIE_NAME, {
      httpOnly: false,
      secure,
      sameSite,
      path: '/',
    });
  }

  private cookieSettings(): { secure: boolean; sameSite: CookieSameSite } {
    const secure = this.configService.get<boolean>('COOKIE_SECURE', false);
    const sameSite = this.configService.get<CookieSameSite>(
      'COOKIE_SAME_SITE',
      CookieSameSite.Lax,
    );
    return { secure, sameSite };
  }

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private getIp(request: Request): string | null {
    return request.ip || request.socket?.remoteAddress || null;
  }

  private parseDurationMs(value: string, fallbackMs: number): number {
    const match = /^(\d+)\s*([smhd])$/i.exec(value.trim());
    if (!match) return fallbackMs;
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multipliers: Record<string, number> = {
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };
    return amount * multipliers[unit];
  }
}
