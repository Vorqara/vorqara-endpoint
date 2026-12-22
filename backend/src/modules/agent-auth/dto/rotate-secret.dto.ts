import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class RotateSecretDto {
  @ApiProperty({ description: 'Stable idempotency identifier for this rotation' })
  @IsUUID()
  operationId: string;

  @ApiProperty({
    description: 'Current raw device secret for authentication verification before rotation',
    example: 'vorq_devsec_82fae10c...',
  })
  @IsString()
  @IsNotEmpty()
  currentDeviceSecret: string;
}
