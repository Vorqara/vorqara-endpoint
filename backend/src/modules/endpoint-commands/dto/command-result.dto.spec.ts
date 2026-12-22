import { validate } from 'class-validator';

import { CommandResultDto } from './command-result.dto';

describe('CommandResultDto', () => {
  it('accepts JSON object and array output', async () => {
    const objectErrors = await validate(
      Object.assign(new CommandResultDto(), {
        success: true,
        output: { hostname: 'WIN-01' },
        exitCode: 0,
      }),
    );
    const arrayErrors = await validate(
      Object.assign(new CommandResultDto(), {
        success: true,
        output: [{ pid: 1 }],
        exitCode: 0,
      }),
    );

    expect(objectErrors).toHaveLength(0);
    expect(arrayErrors).toHaveLength(0);
  });

  it('rejects scalar output', async () => {
    const errors = await validate(
      Object.assign(new CommandResultDto(), {
        success: true,
        output: 'not-json-container',
        exitCode: 0,
      }),
    );

    expect(errors.some((error) => error.property === 'output')).toBe(true);
  });
});
