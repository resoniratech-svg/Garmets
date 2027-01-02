import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Measure } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const nullableNumberTransform = ({ value }: { value: unknown }) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const num = Number(trimmed);
    return Number.isNaN(num) ? value : num;
  }
  return value;
};

const normalizeMeasure = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const lower = value.trim().toLowerCase();
  if (lower === 'kg' || lower === 'kgs') return Measure.kg;
  if (lower === 'm' || lower === 'mtr') return Measure.m;
  return value;
};

const isPresent = (_: unknown, value: unknown) =>
  value !== null && value !== undefined;

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateFabricMasterDto {
  @ApiProperty({ example: 'Dot Net 180' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ example: 'Knitted' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  fabricType?: string;

  @ApiPropertyOptional({ example: 'Cotton' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ example: 'Solid Plain' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  description?: string;

  @ApiPropertyOptional({ example: 'Sri Lakshmi Mills' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  supplierName?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierId?: string;

  @ApiProperty({ enum: Measure, example: Measure.kg })
  @Transform(normalizeMeasure)
  @IsEnum(Measure)
  purchaseUnit!: Measure;

  @ApiProperty({ example: 220 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  purchaseRate!: number;

  @ApiPropertyOptional({ example: '180' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  gsm?: string;

  @ApiPropertyOptional({ example: '60"' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  width?: string;

  @ApiPropertyOptional({ example: '100% Cotton' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  composition?: string;

  @ApiPropertyOptional({ example: 'Open Roll' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  fabricMode?: string;

  @ApiPropertyOptional({ example: '/api/v1/uploads/med_123' })
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional()
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  mediaAssetId?: string;
}

export class UpdateFabricMasterDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(60)
  fabricType?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(80)
  category?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(150)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(150)
  supplierName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  supplierId?: string | null;

  @ApiPropertyOptional({ enum: Measure })
  @Transform(normalizeMeasure)
  @IsOptional()
  @IsEnum(Measure)
  purchaseUnit?: Measure;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  purchaseRate?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(40)
  gsm?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(40)
  width?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(150)
  composition?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(60)
  fabricMode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(64)
  mediaAssetId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateRawMaterialDto {
  @ApiProperty({ example: '14mm Pearl Button' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 'gross' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  unit!: string;

  @ApiProperty({ example: 120 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;

  @ApiPropertyOptional({ example: 50 })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  stockQty?: number | null;
}

export class UpdateRawMaterialDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional()
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate?: number;

  @ApiPropertyOptional({ nullable: true })
  @Transform(nullableNumberTransform)
  @IsOptional()
  @ValidateIf(isPresent)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  stockQty?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
