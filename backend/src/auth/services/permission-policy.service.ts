import { ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export interface ProductionStepAccessTarget {
  productionId: string;
  stageCode: string;
  status: string;
}

@Injectable()
export class PermissionPolicyService {
  hasRole(user: AuthenticatedUser, allowedRoles: UserRole[]): boolean {
    if (!allowedRoles.length) return true;
    return allowedRoles.includes(user.role);
  }

  hasRequiredModules(
    user: AuthenticatedUser,
    requiredModules: string[],
  ): boolean {
    if (!requiredModules.length) return true;
    if (user.role === UserRole.SUPER_ADMIN) return true;
    if (user.role !== UserRole.ADMIN) return false;
    return requiredModules.every((mod) => user.modules.includes(mod));
  }

  hasAnyRequiredModule(
    user: AuthenticatedUser,
    requiredAnyModules: string[],
  ): boolean {
    if (!requiredAnyModules.length) return true;
    if (user.role === UserRole.SUPER_ADMIN) return true;
    if (user.role !== UserRole.ADMIN) return false;
    return requiredAnyModules.some((mod) => user.modules.includes(mod));
  }

  hasRequiredStages(
    user: AuthenticatedUser,
    requiredStages: string[],
  ): boolean {
    if (!requiredStages.length) return true;
    if (user.role === UserRole.SUPER_ADMIN) return true;
    return requiredStages.every((stage) => user.stages.includes(stage));
  }

  /**
   * Enforces that an EMPLOYEE (or stage-scoped ADMIN) holds the target stage.
   * Reusable across future production endpoints.
   */
  assertCanAccessStage(user: AuthenticatedUser, stageCode: string): void {
    if (user.role === UserRole.SUPER_ADMIN) return;
    if (!user.stages.includes(stageCode)) {
      throw new ForbiddenException(
        `Access denied for manufacturing stage "${stageCode}"`,
      );
    }
  }

  /**
   * Enforces both stage assignment AND specific production-record step linkage
   * so stage membership alone never grants access to unrelated productions.
   */
  assertCanAccessProductionStep(
    user: AuthenticatedUser,
    step: ProductionStepAccessTarget,
    expectedProductionId: string,
    requireActiveStatus = false,
  ): void {
    this.assertCanAccessStage(user, step.stageCode);

    if (step.productionId !== expectedProductionId) {
      throw new ForbiddenException(
        'Stage record does not belong to the requested production',
      );
    }

    if (step.status === 'not_started') {
      throw new ForbiddenException(
        'Production has not been sent to this manufacturing stage',
      );
    }

    if (
      requireActiveStatus &&
      step.status !== 'sent' &&
      step.status !== 'received'
    ) {
      throw new ForbiddenException(
        'Production stage is not currently open for unit action',
      );
    }
  }

  /**
   * Strict Subset Rule:
   * - SUPER_ADMIN can manage any employee (including 0-stage unassigned employees).
   * - ADMIN must hold EMPLOYEES module AND target employee must have >= 1 stage
   *   with all assigned stages inside the Admin's AdminStageScope.
   */
  assertAdminCanManageEmployee(
    actor: AuthenticatedUser,
    employeeStages: string[],
  ): void {
    if (actor.role === UserRole.SUPER_ADMIN) return;

    if (actor.role !== UserRole.ADMIN || !actor.modules.includes('EMPLOYEES')) {
      throw new ForbiddenException(
        'EMPLOYEES module permission is required to manage employees',
      );
    }

    if (employeeStages.length === 0) {
      throw new ForbiddenException(
        'Only SUPER_ADMIN can view or manage unassigned employees',
      );
    }

    const allWithinScope = employeeStages.every((stage) =>
      actor.stages.includes(stage),
    );
    if (!allWithinScope) {
      throw new ForbiddenException(
        'Cannot access or modify an employee with stages outside your AdminStageScope',
      );
    }
  }

  /**
   * Validates stage assignments on employee create or stage update:
   * - ADMIN cannot create an unassigned (0-stage) employee or clear all stages.
   * - ADMIN cannot assign or remove stages outside AdminStageScope.
   */
  assertAdminCanAssignStages(
    actor: AuthenticatedUser,
    currentStages: string[],
    requestedStages: string[],
    isCreate: boolean,
  ): void {
    if (actor.role === UserRole.SUPER_ADMIN) return;

    if (actor.role !== UserRole.ADMIN || !actor.modules.includes('EMPLOYEES')) {
      throw new ForbiddenException(
        'EMPLOYEES module permission is required to assign employee stages',
      );
    }

    if (!isCreate) {
      this.assertAdminCanManageEmployee(actor, currentStages);
    }

    if (requestedStages.length === 0) {
      throw new ForbiddenException(
        'ADMIN must assign at least one manufacturing stage; only SUPER_ADMIN can manage unassigned employees',
      );
    }

    const outOfScope = requestedStages.filter(
      (stage) => !actor.stages.includes(stage),
    );
    if (outOfScope.length > 0) {
      throw new ForbiddenException(
        `Stage assignment exceeds AdminStageScope: ${outOfScope.join(', ')}`,
      );
    }
  }

  canViewFinancials(user: AuthenticatedUser): boolean {
    if (user.role === UserRole.SUPER_ADMIN) return true;
    if (user.role === UserRole.ADMIN) return user.modules.includes('COSTING');
    return false;
  }
}
