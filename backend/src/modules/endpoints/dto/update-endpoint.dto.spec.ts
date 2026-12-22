import { validate } from 'class-validator';
import { EndpointStatus } from '@prisma/client';

import { UpdateEndpointDto } from './update-endpoint.dto';

describe('UpdateEndpointDto', () => {
  it('rejects lifecycle status as a non-whitelisted update field', async () => {
    const dto = Object.assign(new UpdateEndpointDto(), {
      status: EndpointStatus.RETIRED,
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors.some((error) => error.property === 'status')).toBe(true);
  });
});
