import { UserRole } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  mustChangePassword: boolean;
  modules: string[];
  stages: string[];
}
