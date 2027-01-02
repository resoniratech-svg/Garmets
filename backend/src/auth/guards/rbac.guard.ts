import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  REQUIRED_ANY_MODULES_KEY,
  REQUIRED_MODULES_KEY,
  REQUIRED_STAGES_KEY,
  ROLES_KEY,
} from '../decorators/roles.decorator';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { PermissionPolicyService } from '../services/permission-policy.service';

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly policy: PermissionPolicyService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const roles =
      this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const modules =
      this.reflector.getAllAndOverride<string[]>(REQUIRED_MODULES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const anyModules =
      this.reflector.getAllAndOverride<string[]>(REQUIRED_ANY_MODULES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const stages =
      this.reflector.getAllAndOverride<string[]>(REQUIRED_STAGES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    if (!roles.length && !modules.length && !anyModules.length && !stages.length) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Missing authenticated user context');
    }

    if (!this.policy.hasRole(user, roles)) {
      throw new ForbiddenException('Insufficient role permissions');
    }
    if (!this.policy.hasRequiredModules(user, modules)) {
      throw new ForbiddenException('Insufficient module permissions');
    }
    if (!this.policy.hasAnyRequiredModule(user, anyModules)) {
      throw new ForbiddenException('Insufficient module permissions');
    }
    if (!this.policy.hasRequiredStages(user, stages)) {
      throw new ForbiddenException('Insufficient manufacturing stage permissions');
    }

    return true;
  }
}
