import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export class OpenCashSessionDto {
  @ApiProperty()
  @IsUUID()
  siteId: string;

  @ApiPropertyOptional({ description: 'Champ historique (devise de la caisse). Préférer openingBalanceUsd / openingBalanceCdf.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  openingBalance?: number;

  @ApiPropertyOptional({ description: 'Fonds de caisse en USD.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  openingBalanceUsd?: number;

  @ApiPropertyOptional({ description: 'Fonds de caisse en FC.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  openingBalanceCdf?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  cashRegisterId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  workstationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceUuid?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
