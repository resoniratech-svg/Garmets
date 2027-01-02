import { ApiPropertyOptional } from '@nestjs/swagger';
import { Measure, PieceType, StockMovementType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class StockSummaryQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: Measure })
  @IsOptional()
  @IsEnum(Measure)
  measure?: Measure;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeZero?: boolean = false;
}

export class StockMovementsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;

  @ApiPropertyOptional({ example: 'kg:dot net' })
  @IsOptional()
  @IsString()
  stockKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  inwardId?: string;

  @ApiPropertyOptional({ enum: StockMovementType })
  @IsOptional()
  @IsEnum(StockMovementType)
  movementType?: StockMovementType;
}

export class StockFabricDetailQueryDto {
  @ApiPropertyOptional({ enum: PieceType })
  @IsOptional()
  @IsEnum(PieceType)
  pieceType?: PieceType;
}
