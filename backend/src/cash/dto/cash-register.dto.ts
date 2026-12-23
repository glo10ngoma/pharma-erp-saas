import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateCashRegisterDto {
  @ApiProperty()
  @IsUUID()
  siteId: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  registerName: string;

  @ApiPropertyOptional({ enum: ['USD', 'CDF'] })
  @IsOptional()
  @IsIn(['USD', 'CDF'])
  currencyCode?: 'USD' | 'CDF';
}

export class UpdateCashRegisterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  registerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
