import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const REQUIRED_MODULES_KEY = 'requiredModules';
export const RequireModules = (...modules: string[]) =>
  SetMetadata(REQUIRED_MODULES_KEY, modules);

export const REQUIRED_ANY_MODULES_KEY = 'requiredAnyModules';
export const RequireAnyModule = (...modules: string[]) =>
  SetMetadata(REQUIRED_ANY_MODULES_KEY, modules);

export const REQUIRED_STAGES_KEY = 'requiredStages';
export const RequireStages = (...stages: string[]) =>
  SetMetadata(REQUIRED_STAGES_KEY, stages);
