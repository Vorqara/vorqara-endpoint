import { IsEnum, IsObject, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum AllowedEndpointCommand {
  GET_SYSTEM_INFO = 'GET_SYSTEM_INFO',
  PROCESS_LIST = 'process.list',
  ENDPOINT_SCAN = 'endpoint:scan',
  ENDPOINT_ISOLATE = 'endpoint:isolate',
  ENDPOINT_RESTORE = 'endpoint:restore',
}

export class QueueCommandDto {
  @ApiProperty({
    enum: AllowedEndpointCommand,
    example: AllowedEndpointCommand.GET_SYSTEM_INFO,
    description: 'Restricted whitelisted command to execute on the endpoint',
  })
  @IsEnum(AllowedEndpointCommand, {
    message:
      'Command must be one of: GET_SYSTEM_INFO, process.list, endpoint:scan, endpoint:isolate, endpoint:restore',
  })
  command: AllowedEndpointCommand;

  @ApiProperty({
    required: false,
    example: {},
    description: 'Optional structured payload for the command',
  })
  @IsOptional()
  @IsObject()
  payload?: Record<string, any>;
}
