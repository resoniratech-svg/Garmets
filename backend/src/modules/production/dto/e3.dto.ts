import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PieceType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class BalanceReturnDto {
  @ApiProperty({ example: 4.5, description: 'Quantity to return to stock (> 0, up to 3 decimals)' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  qty!: number;

  @ApiPropertyOptional({ enum: PieceType, default: PieceType.Lump })
  @IsOptional()
  @IsEnum(PieceType)
  type?: PieceType;
}

export class SlipSizeRowDto {
  @ApiProperty({ example: 'M' })
  @IsString()
  @MaxLength(30)
  size!: string;

  @ApiProperty({ example: '40' })
  @IsString()
  @MaxLength(30)
  pcs!: string;
}

export class UpdateSlipSettingsDto {
  @ApiProperty({ example: 'My Brand' })
  @IsString()
  @MaxLength(150)
  brand!: string;

  @ApiProperty({ example: '499' })
  @IsString()
  @MaxLength(40)
  mrp!: string;

  @ApiProperty({ example: '2026-12' })
  @IsString()
  @MaxLength(20)
  mfd!: string;

  @ApiProperty({ example: '1N' })
  @IsString()
  @MaxLength(40)
  netQty!: string;

  @ApiProperty({ type: [SlipSizeRowDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SlipSizeRowDto)
  sizes!: SlipSizeRowDto[];
}
