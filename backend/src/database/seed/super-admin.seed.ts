import { Prisma, PrismaClient } from '@prisma/client';

import { superAdmin } from './super-admin';

export async function seedSuperAdmin(prisma: PrismaClient) {
  console.log('🌱 Seeding SUPER_ADMIN...');

  const admin = await superAdmin();

  await prisma.$transaction(
    async (tx) => {
      const existingAtEmail = await tx.user.findUnique({
        where: { email: admin.email },
        select: { id: true, role: true },
      });

      if (existingAtEmail) {
        if (existingAtEmail.role !== 'SUPER_ADMIN') {
          throw new Error(
            'INITIAL_ADMIN_EMAIL belongs to a non-administrator account; refusing to modify it.',
          );
        }

        return;
      }

      const existingSuperAdmin = await tx.user.findFirst({
        where: { role: 'SUPER_ADMIN' },
        select: { id: true },
      });

      if (existingSuperAdmin) {
        throw new Error(
          'An existing SUPER_ADMIN account was found; refusing to create another.',
        );
      }

      await tx.user.create({ data: admin });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  console.log(
    '✅ SUPER_ADMIN seed completed without overwriting existing users.',
  );
}
