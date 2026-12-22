import { IsBoolean, IsNumber, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SubmitHealthDto {
  @ApiProperty({ example: 45.5, description: 'Current CPU utilization percentage' })
  @IsNumber()
  cpuUsage: number;

  @ApiProperty({ example: 62.1, description: 'Current Memory utilization percentage' })
  @IsNumber()
  memoryUsage: number;

  @ApiProperty({ example: 78.4, description: 'Current Disk utilization percentage' })
  @IsNumber()
  diskUsage: number;

  @ApiProperty({ example: 86400, description: 'Endpoint uptime in seconds' })
  @IsNumber()
  uptimeSeconds: number;

  @ApiProperty({ example: true, description: 'Whether Microsoft Defender is active' })
  @IsBoolean()
  @IsOptional()
  defenderEnabled?: boolean;

  @ApiProperty({ example: true, description: 'Whether Windows Firewall is active' })
  @IsBoolean()
  @IsOptional()
  firewallEnabled?: boolean;

  @ApiProperty({ example: true, description: 'Whether BitLocker disk encryption is enabled' })
  @IsBoolean()
  @IsOptional()
  bitLockerEnabled?: boolean;

  @ApiProperty({ example: true, description: 'Whether UEFI Secure Boot is active' })
  @IsBoolean()
  @IsOptional()
  secureBootEnabled?: boolean;

  @ApiProperty({ example: true, description: 'Whether TPM 2.0 is present and enabled' })
  @IsBoolean()
  @IsOptional()
  tpmEnabled?: boolean;

  @ApiProperty({ example: true, description: 'Whether Vorqara Endpoint Agent is running' })
  @IsBoolean()
  agentRunning: boolean;

  @ApiProperty({ example: true, description: 'Whether network connection is active' })
  @IsBoolean()
  networkConnected: boolean;

  @ApiProperty({ example: false, description: 'Whether system restart is pending' })
  @IsBoolean()
  pendingRestart: boolean;
}
