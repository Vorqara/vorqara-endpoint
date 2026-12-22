import { PrismaClient } from '@prisma/client';

import { seedSuperAdmin } from './super-admin.seed';

const validEnvironment = {
  INITIAL_ADMIN_EMAIL: 'admin@example.test',
  INITIAL_ADMIN_PASSWORD: 'Stage-Only_Admin-Password-2026!',
};

describe('seedSuperAdmin', () => {
  const originalEmail = process.env.INITIAL_ADMIN_EMAIL;
  const originalPassword = process.env.INITIAL_ADMIN_PASSWORD;

  afterEach(() => {
    if (originalEmail === undefined) {
      delete process.env.INITIAL_ADMIN_EMAIL;
    } else {
      process.env.INITIAL_ADMIN_EMAIL = originalEmail;
    }

    if (originalPassword === undefined) {
      delete process.env.INITIAL_ADMIN_PASSWORD;
    } else {
      process.env.INITIAL_ADMIN_PASSWORD = originalPassword;
    }
  });

  function makeDatabase(
    existingAtEmail?: { id: string; role: string },
    existingAdmin?: { id: string },
  ) {
    const transaction = {
      user: {
        findUnique: jest.fn().mockResolvedValue(existingAtEmail ?? null),
        findFirst: jest.fn().mockResolvedValue(existingAdmin ?? null),
        create: jest.fn().mockResolvedValue({ id: 'admin-1' }),
      },
    };

    const prisma = {
      $transaction: jest.fn(
        async (callback: (tx: typeof transaction) => Promise<void>) =>
          callback(transaction),
      ),
    } as unknown as PrismaClient;

    return { prisma, transaction };
  }

  beforeEach(() => {
    process.env.INITIAL_ADMIN_EMAIL = validEnvironment.INITIAL_ADMIN_EMAIL;
    process.env.INITIAL_ADMIN_PASSWORD =
      validEnvironment.INITIAL_ADMIN_PASSWORD;
  });

  it('creates the initial administrator only when one does not already exist', async () => {
    const { prisma, transaction } = makeDatabase();

    await seedSuperAdmin(prisma);

    expect(transaction.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: validEnvironment.INITIAL_ADMIN_EMAIL,
          role: 'SUPER_ADMIN',
        }),
      }),
    );
  });

  it('is idempotent and preserves the existing administrator without updating it', async () => {
    const { prisma, transaction } = makeDatabase({
      id: 'existing-admin',
      role: 'SUPER_ADMIN',
    });

    await seedSuperAdmin(prisma);

    expect(transaction.user.create).not.toHaveBeenCalled();
    expect(transaction.user.findFirst).not.toHaveBeenCalled();
  });

  it('refuses to create another administrator under a different email', async () => {
    const { prisma, transaction } = makeDatabase(undefined, {
      id: 'existing-admin',
    });

    await expect(seedSuperAdmin(prisma)).rejects.toThrow(
      'refusing to create another',
    );
    expect(transaction.user.create).not.toHaveBeenCalled();
  });

  it('refuses to modify a non-administrator account using the configured email', async () => {
    const { prisma, transaction } = makeDatabase({
      id: 'existing-user',
      role: 'USER',
    });

    await expect(seedSuperAdmin(prisma)).rejects.toThrow(
      'refusing to modify it',
    );
    expect(transaction.user.create).not.toHaveBeenCalled();
  });
});
