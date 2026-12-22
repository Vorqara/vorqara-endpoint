import { ApiProperty } from '@nestjs/swagger';

import {
  IsBoolean,
  IsNumber,
  IsOptional,
} from 'class-validator';

export class CalculateHealthDto {
  @ApiProperty({ example: 25 })
  @IsNumber()
  cpuUsage: number;

  @ApiProperty({ example: 48 })
  @IsNumber()
  memoryUsage: number;

  @ApiProperty({ example: 61 })
  @IsNumber()
  diskUsage: number;

  @ApiProperty({ example: 7200 })
  @IsNumber()
  uptimeSeconds: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  @IsOptional()
  defenderEnabled?: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  @IsOptional()
  firewallEnabled?: boolean;

  @ApiProperty({ example: false })
  @IsBoolean()
  @IsOptional()
  bitlockerEnabled?: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  @IsOptional()
  secureBootEnabled?: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  @IsOptional()
  tpmEnabled?: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  agentRunning: boolean;

  @ApiProperty({ example: true, required: false, nullable: true })
  @IsBoolean()
  @IsOptional()
  networkConnected?: boolean | null;

  @ApiProperty({ example: false, required: false, nullable: true })
  @IsBoolean()
  @IsOptional()
  pendingRestart?: boolean | null;
}