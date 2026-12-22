import { getInitialAdminConfiguration } from './super-admin';

const validEnvironment = {
  INITIAL_ADMIN_EMAIL: 'admin@example.test',
  INITIAL_ADMIN_PASSWORD: 'Stage-Only_Admin-Password-2026!',
};

describe('initial administrator configuration', () => {
  it('accepts explicitly configured valid email and strong password', () => {
    expect(getInitialAdminConfiguration(validEnvironment)).toMatchObject({
      email: 'admin@example.test',
      password: 'Stage-Only_Admin-Password-2026!',
    });
  });

  it.each([undefined, '', 'not-an-email'])(
    'rejects missing, empty, or invalid email configuration: %s',
    (email) => {
      expect(() =>
        getInitialAdminConfiguration({
          ...validEnvironment,
          INITIAL_ADMIN_EMAIL: email,
        }),
      ).toThrow('INITIAL_ADMIN_EMAIL');
    },
  );

  it.each([undefined, '', '   '])(
    'rejects missing or empty password configuration',
    (password) => {
      expect(() =>
        getInitialAdminConfiguration({
          ...validEnvironment,
          INITIAL_ADMIN_PASSWORD: password,
        }),
      ).toThrow('INITIAL_ADMIN_PASSWORD');
    },
  );

  it('rejects the legacy development password regardless of environment', () => {
    expect(() =>
      getInitialAdminConfiguration({
        ...validEnvironment,
        INITIAL_ADMIN_PASSWORD: 'Admin@12345',
      }),
    ).toThrow('INITIAL_ADMIN_PASSWORD');
  });

  it('does not disclose the configured password in validation errors', () => {
    const unsafePassword = 'weak-secret';

    try {
      getInitialAdminConfiguration({
        ...validEnvironment,
        INITIAL_ADMIN_PASSWORD: unsafePassword,
      });
      throw new Error('Expected invalid configuration to throw.');
    } catch (error) {
      expect((error as Error).message).not.toContain(unsafePassword);
    }
  });
});
