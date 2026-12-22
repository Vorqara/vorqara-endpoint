import { Prisma } from '@prisma/client';
import { IsEnum, IsObject, IsOptional, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum AllowedEndpointCommand {
  GET_SYSTEM_INFO = 'GET_SYSTEM_INFO',
  PROCESS_LIST = 'process.list',
  PROCESS_TERMINATE = 'process.terminate',
  POWERSHELL_RUN = 'powershell.run',
}

export class QueueCommandDto {
  @ApiProperty({
    enum: AllowedEndpointCommand,
    example: AllowedEndpointCommand.GET_SYSTEM_INFO,
    description: 'Restricted whitelisted command to execute on the endpoint',
  })
  @IsEnum(AllowedEndpointCommand, {
    message: 'Command must be one of: GET_SYSTEM_INFO, process.list',
  })
  command: AllowedEndpointCommand;

  @ApiProperty({
    required: false,
    example: {},
    description: 'Optional structured payload for the command',
  })
  @IsOptional()
  @IsObject()
  payload?: Prisma.InputJsonObject;

  @ApiProperty({
    required: false,
    example: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    description: 'Idempotency key for replay-safe command submission',
  })
  @IsOptional()
  @IsUUID()
  operationId?: string;
}
