import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateEnrollmentTokenDto {
  @ApiProperty({
    description: 'Human-readable name or label for the enrollment token (e.g. Finance Desktops)',
    example: 'HQ Windows 11 Workstations',
  })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({
    description: 'Maximum number of device enrollments allowed with this token',
    default: 1,
    minimum: 1,
    maximum: 10000,
  })
  @IsNumber()
  @IsOptional()
  @Min(1)
  @Max(10000)
  maxUses?: number;

  @ApiPropertyOptional({
    description: 'Token lifespan in days from creation',
    default: 14,
    minimum: 1,
    maximum: 365,
  })
  @IsNumber()
  @IsOptional()
  @Min(1)
  @Max(365)
  expiresInDays?: number;
}
