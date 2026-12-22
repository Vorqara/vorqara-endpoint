import { IsArray, IsBoolean, IsNumber, IsString, Max, Min } from 'class-validator';

export class SecurityEvidenceDto {
  @IsNumber() @Min(0) @Max(100) cpuUsage: number;
  @IsNumber() @Min(0) @Max(100) memoryUsage: number;
  @IsNumber() @Min(0) @Max(100) diskUsage: number;
  @IsNumber() @Min(0) uptimeSeconds: number;
  @IsBoolean() defenderEnabled: boolean;
  @IsBoolean() firewallEnabled: boolean;
  @IsBoolean() bitlockerEnabled: boolean;
  @IsBoolean() secureBootEnabled: boolean;
  @IsBoolean() tpmEnabled: boolean;
  @IsBoolean() agentRunning: boolean;
  @IsBoolean() networkConnected: boolean;
  @IsBoolean() pendingRestart: boolean;
  @IsArray() @IsString({ each: true }) findings: string[];
}
