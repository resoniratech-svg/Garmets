import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

export class AuthUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'superadmin' })
  username!: string;

  @ApiProperty({ example: 'Super Admin' })
  fullName!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.SUPER_ADMIN })
  role!: UserRole;

  @ApiProperty({ example: false })
  mustChangePassword!: boolean;

  @ApiProperty({ type: [String], example: ['DASHBOARD', 'INWARD', 'EMPLOYEES'] })
  modules!: string[];

  @ApiProperty({ type: [String], example: ['CUTTING', 'STITCHING'] })
  stages!: string[];
}

export class LoginResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ example: 900 })
  expiresInSeconds!: number;

  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;
}

export class RefreshResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ example: 900 })
  expiresInSeconds!: number;
}

export class LogoutResponseDto {
  @ApiProperty({ example: true })
  loggedOut!: boolean;
}

export class ChangePasswordResponseDto {
  @ApiProperty({ example: true })
  updated!: boolean;
}

export class ModuleCatalogItemDto {
  @ApiProperty({ example: 'INWARD' })
  code!: string;

  @ApiProperty({ example: 'Fabric Inward' })
  name!: string;

  @ApiPropertyOptional({ example: 'Supplier inward bills, fabrics, and pieces' })
  description?: string | null;
}

export class StageCatalogItemDto {
  @ApiProperty({ example: 'CUTTING' })
  code!: string;

  @ApiProperty({ example: 'Cutting Master' })
  name!: string;

  @ApiProperty({ example: 'Cutting' })
  shortName!: string;

  @ApiProperty({ example: 1 })
  sortOrder!: number;
}

export class PermissionsCatalogDto {
  @ApiProperty({ type: [ModuleCatalogItemDto] })
  modules!: ModuleCatalogItemDto[];

  @ApiProperty({ type: [StageCatalogItemDto] })
  stages!: StageCatalogItemDto[];
}
