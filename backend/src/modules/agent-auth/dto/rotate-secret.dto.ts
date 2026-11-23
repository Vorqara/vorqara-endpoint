import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RotateSecretDto {
  @ApiProperty({
    description: 'Current raw device secret for authentication verification before rotation',
    example: 'vorq_devsec_82fae10c...',
  })
  @IsString()
  @IsNotEmpty()
  currentDeviceSecret: string;
}
