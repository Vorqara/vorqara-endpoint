import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class AgentLoginDto {
  @ApiProperty({
    description: 'Unique Endpoint identifier returned during enrollment',
    example: 'ep-7231-uuid',
  })
  @IsString({ message: 'endpointId must be a string' })
  @IsNotEmpty({ message: 'endpointId is required' })
  endpointId: string;

  @ApiProperty({
    description: 'Raw device secret returned during enrollment',
    example: 'vorq_devsec_82fae10c...',
  })
  @IsString({ message: 'deviceSecret must be a string' })
  @IsNotEmpty({ message: 'deviceSecret is required' })
  deviceSecret: string;

  @ApiPropertyOptional({
    description: 'Agent software version',
    example: '0.4.0',
  })
  @IsOptional()
  @IsString({ message: 'agentVersion must be a string' })
  agentVersion?: string;
}
