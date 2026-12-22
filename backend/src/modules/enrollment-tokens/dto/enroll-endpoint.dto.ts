import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OperatingSystem } from '@prisma/client';
import {
  IsEnum,
  IsMACAddress,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class EnrollEndpointDto {
  @ApiProperty({
    description:
      'Stable idempotency identifier retained for enrollment recovery',
  })
  @IsUUID()
  operationId: string;

  @ApiProperty({
    description:
      'Raw cryptographic enrollment token provided by the organization administrator',
    example: 'vorq_enroll_8f293b1c...',
  })
  @IsString()
  @IsNotEmpty()
  enrollmentToken: string;

  @ApiProperty({
    description: 'Host network name of the machine',
    example: 'WIN-FINANCE-01',
  })
  @IsString()
  @IsNotEmpty()
  hostname: string;

  @ApiPropertyOptional({
    description: 'Operating system platform',
    enum: OperatingSystem,
    default: OperatingSystem.WINDOWS,
  })
  @IsEnum(OperatingSystem)
  @IsOptional()
  operatingSystem?: OperatingSystem;

  @ApiPropertyOptional({
    description: 'OS build version',
    example: 'Windows 11 Pro 10.0.26100',
  })
  @IsString()
  @IsOptional()
  osVersion?: string;

  @ApiPropertyOptional({
    description: 'Installed Vorqara Agent version',
    example: '0.4.0',
  })
  @IsString()
  @IsOptional()
  agentVersion?: string;

  @ApiPropertyOptional({
    description: 'Primary network interface MAC address',
    example: '00:15:5D:01:23:45',
  })
  @IsString()
  @IsMACAddress()
  @IsOptional()
  macAddress?: string;

  @ApiPropertyOptional({
    description: 'Hardware BIOS/Motherboard serial number',
    example: 'VMware-42 1a 8b...',
  })
  @IsString()
  @IsOptional()
  serialNumber?: string;

  @ApiPropertyOptional({
    description: 'Active console username on the machine',
    example: 'Administrator',
  })
  @IsString()
  @IsOptional()
  username?: string;
}
