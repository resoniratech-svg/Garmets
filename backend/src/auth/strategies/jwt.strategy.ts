import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { UserRole } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export interface JwtPayload {
  sub: string;
  role: UserRole;
  username: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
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

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or unavailable');
    }

    if (
      user.role === UserRole.EMPLOYEE &&
      (!user.employeeProfile || !user.employeeProfile.isActive)
    ) {
      throw new UnauthorizedException('Employee profile is inactive');
    }

    let modules: string[] = [];
    let stages: string[] = [];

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
      modules = allModules.map((m) => m.code);
      stages = allStages.map((s) => s.code);
    } else if (user.role === UserRole.ADMIN) {
      modules = user.adminModules.map((am) => am.module.code);
      stages = user.adminStageScopes.map((as) => as.stage.code);
    } else {
      stages =
        user.employeeProfile?.stageAssignments.map((sa) => sa.stage.code) ?? [];
    }

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      modules,
      stages,
    };
  }
}
