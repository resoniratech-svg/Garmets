import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Measure, PieceType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const emptyStringToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

export class CreateInwardFabricDto {
  @ApiPropertyOptional({
    description: 'Optional client temporary ID used by pieces[].fabricId',
    example: 'fab-1',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  id?: string;

  @ApiProperty({ example: 'Dot Net' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 180 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  price!: number;

  @ApiPropertyOptional({ example: 'Black' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  colour?: string;

  @ApiPropertyOptional({ example: '180' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  gsm?: string;

  @ApiPropertyOptional({ example: '60"' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  width?: string;

  @ApiPropertyOptional({ example: '/api/v1/uploads/med_123' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional()
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  mediaAssetId?: string;
}

export class CreateInwardPieceDto {
  @ApiProperty({
    description: 'References CreateInwardFabricDto.id (or 0-based index if matching)',
    example: 'fab-1',
  })
  @IsString()
  @IsNotEmpty()
  fabricId!: string;

  @ApiPropertyOptional({ example: 'INW001-L1' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  code?: string;

  @ApiProperty({ enum: PieceType, example: PieceType.Lump })
  @IsEnum(PieceType)
  type!: PieceType;

  @ApiPropertyOptional({
    enum: Measure,
    description: 'Per-piece unit (kg or m). Defaults to inward billUnit when omitted.',
  })
  @IsOptional()
  @IsEnum(Measure)
  unit?: Measure;

  @ApiProperty({ example: 62.5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  qty!: number;

  @ApiPropertyOptional({
    example: 1,
    description: 'Number of physical lumps/rolls combined in this piece row (defaults to 1)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  pcsCount?: number;

  @ApiPropertyOptional({ example: 'Black' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  colour?: string;

  @ApiPropertyOptional({ example: 'P-12' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  parcelNo?: string;

  @ApiPropertyOptional({ example: 55 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  layQty?: number;

  @ApiPropertyOptional({ example: 240 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  altQty?: number;

  @ApiPropertyOptional({ enum: Measure })
  @IsOptional()
  @IsEnum(Measure)
  altMeasure?: Measure;

  @ApiPropertyOptional({ example: 'Fresh roll' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(250)
  remarks?: string;
}

export class CreateInwardDto {
  @ApiProperty({ example: 'INW-2026-001' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  no!: string;

  @ApiProperty({
    description: 'Goods Received Date (YYYY-MM-DD)',
    example: '2026-12-21',
  })
  @IsDateString()
  grd!: string;

  @ApiProperty({ example: 'Sri Lakshmi Mills' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  supplier!: string;

  @ApiPropertyOptional({ example: 'Tiruppur' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  supplierLocation?: string;

  @ApiPropertyOptional({ example: 'KPN Travels' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  transport?: string;

  @ApiPropertyOptional({ example: 'LR-8841' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lrNo?: string;

  @ApiPropertyOptional({
    description: 'Whole number of parcels/bags in the lot',
    example: 6,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  lot?: number;

  @ApiPropertyOptional({ example: 'INV-9021' })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  billNo?: string;

  @ApiPropertyOptional({
    description: 'Supplier Bill Date (YYYY-MM-DD)',
    example: '2026-12-20',
  })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsDateString()
  billDate?: string;

  @ApiPropertyOptional({ example: 55800 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  billAmount?: number;

  @ApiProperty({ enum: Measure, example: Measure.kg })
  @IsEnum(Measure)
  billUnit!: Measure;

  @ApiProperty({ example: 310 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  billQty!: number;

  @ApiPropertyOptional({ example: 450 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  transportFreight?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  transportFreightPaid?: boolean;

  @ApiPropertyOptional({
    description: 'Optional Purchase Order ID to link this Inward receipt against',
  })
  @Transform(emptyStringToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  purchaseOrderId?: string;

  @ApiProperty({ type: [CreateInwardFabricDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateInwardFabricDto)
  fabrics!: CreateInwardFabricDto[];

  @ApiProperty({ type: [CreateInwardPieceDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateInwardPieceDto)
  pieces!: CreateInwardPieceDto[];
}
