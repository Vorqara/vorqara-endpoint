import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';

export const CurrentOrganizationId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ organizationId?: unknown }>();
    const organizationId = request.organizationId;

    if (typeof organizationId !== 'string' || organizationId.length === 0) {
      throw new ForbiddenException('Organization context is required.');
    }

    return organizationId;
  },
);
