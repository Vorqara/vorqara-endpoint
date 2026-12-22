import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class RecoverSecretDto {
  @ApiProperty()
  @IsUUID()
  operationId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  endpointId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  currentDeviceSecret: string;
}
