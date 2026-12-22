import { Prisma } from '@prisma/client';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';

function IsObjectOrArray(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isObjectOrArray',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return value !== null && typeof value === 'object';
        },
      },
    });
  };
}

export class CommandResultDto {
  @IsBoolean()
  success: boolean;

  @IsOptional()
  @IsBoolean()
  unsupported?: boolean;

  @IsOptional()
  @IsObjectOrArray()
  output?: Prisma.InputJsonValue;

  @IsOptional()
  @IsString()
  error?: string;

  @IsOptional()
  @IsInt()
  exitCode?: number;
}
