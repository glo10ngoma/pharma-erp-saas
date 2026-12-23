import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CloseCashSessionDto {
  @ApiPropertyOptional({ description: 'Champ historique conserve pour retrocompatibilite.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  countedClosingBalance?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  countedClosingBalanceUsd?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  countedClosingBalanceCdf?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: "Motif de l'écart. Obligatoire si l'écart dépasse la tolérance de caisse." })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  discrepancyReason?: string;
}
