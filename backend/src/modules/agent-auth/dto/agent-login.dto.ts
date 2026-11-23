import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, ValidateIf } from 'class-validator';

export class AgentLoginDto {
  // --- Mode A: Per-Device Secret Authentication ---
  @ApiPropertyOptional({
    description: 'Unique Endpoint identifier returned during enrollment',
    example: 'ep-7231-uuid',
  })
  @ValidateIf((o) => !o.registrationKey)
  @IsString({ message: 'endpointId must be a string' })
  endpointId?: string;

  @ApiPropertyOptional({
    description: 'Raw device secret returned during enrollment',
    example: 'vorq_devsec_82fae10c...',
  })
  @ValidateIf((o) => !o.registrationKey)
  @IsString({ message: 'deviceSecret must be a string' })
  deviceSecret?: string;

  // --- Mode B: Legacy Beta Transition Authentication ---
  @ApiPropertyOptional({
    description: 'Legacy global registration key (deprecated)',
    example: 'vorqara-agent-dev',
  })
  @ValidateIf((o) => !o.endpointId)
  @IsString({ message: 'registrationKey must be a string' })
  registrationKey?: string;

  @ApiPropertyOptional({
    description: 'Hostname of the reporting device',
    example: 'DESKTOP-WIN11',
  })
  @ValidateIf((o) => !o.endpointId)
  @IsString({ message: 'hostname must be a string' })
  hostname?: string;

  @ApiPropertyOptional({
    description: 'Operating system of the reporting device',
    example: 'WINDOWS',
  })
  @ValidateIf((o) => !o.endpointId)
  @IsString({ message: 'operatingSystem must be a string' })
  operatingSystem?: string;

  @ApiPropertyOptional({
    description: 'Agent software version',
    example: '0.4.0',
  })
  @ValidateIf((o) => !o.endpointId)
  @IsString({ message: 'agentVersion must be a string' })
  agentVersion?: string;
}
