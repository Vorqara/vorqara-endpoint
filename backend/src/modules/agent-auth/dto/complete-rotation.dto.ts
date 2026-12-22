import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CompleteRotationDto {
  @ApiProperty()
  @IsUUID()
  operationId: string;
}
