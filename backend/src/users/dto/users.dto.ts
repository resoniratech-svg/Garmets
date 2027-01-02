import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class PaginationQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit: number = 20;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class EmployeeQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'CUTTING' })
  @IsString()
  @IsOptional()
  stageCode?: string;
}

export class CreateAdminDto {
  @ApiProperty({ example: 'inward_admin' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  username!: string;

  @ApiProperty({ example: 'Ramesh Kumar' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName!: string;

  @ApiPropertyOptional({ example: 'ramesh@garments.local' })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  phone?: string;

  @ApiProperty({ example: 'TempPass@123', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ type: [String], example: ['INWARD', 'EMPLOYEES'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  moduleCodes!: string[];

  @ApiProperty({ type: [String], example: ['CUTTING', 'STITCHING'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  stageCodes!: string[];
}

export class UpdateAdminDto {
  @ApiPropertyOptional({ example: 'Ramesh Kumar' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @IsOptional()
  fullName?: string;

  @ApiPropertyOptional({ example: 'ramesh@garments.local' })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ example: '9876543210' })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class SetAdminPermissionsDto {
  @ApiProperty({ type: [String], example: ['INWARD', 'PRODUCTION', 'EMPLOYEES'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  moduleCodes!: string[];

  @ApiProperty({ type: [String], example: ['CUTTING', 'STITCHING'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  stageCodes!: string[];
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'NewTempPass@123', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}

export class CreateEmployeeDto {
  @ApiProperty({ example: 'EMP-001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  employeeCode!: string;

  @ApiProperty({ example: 'Suresh Master' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'suresh_cut' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  username!: string;

  @ApiProperty({ example: 'EmpPass@123', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ example: '9876501234' })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: 'Senior Cutting Operator' })
  @IsString()
  @MaxLength(80)
  @IsOptional()
  designation?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [String], example: ['CUTTING'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  stageCodes!: string[];
}

export class UpdateEmployeeDto {
  @ApiPropertyOptional({ example: 'Suresh Master' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @IsOptional()
  fullName?: string;

  @ApiPropertyOptional({ example: '9876501234' })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: 'Senior Cutting Operator' })
  @IsString()
  @MaxLength(80)
  @IsOptional()
  designation?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class SetEmployeeStagesDto {
  @ApiProperty({ type: [String], example: ['CUTTING', 'STITCHING'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  stageCodes!: string[];
}
