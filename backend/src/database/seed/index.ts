import { PrismaClient } from '@prisma/client';

import { permissions } from './permissions';
import { roles } from './roles';
import { getInitialAdminConfiguration } from './super-admin';
import { seedSuperAdmin } from './super-admin.seed';

import { seedRolePermissions } from './role-permissions';

const prisma = new PrismaClient();

async function seedPermissions() {
  console.log('🌱 Seeding permissions...');

  for (const permission of permissions) {
    await prisma.permission.upsert({
      where: {
        name: permission,
      },
      update: {},
      create: {
        name: permission,
        description: permission,
      },
    });
  }

  console.log('✅ Permissions seeded.');
}

async function seedRoles() {
  console.log('🌱 Seeding roles...');

  for (const role of roles) {
    await prisma.role.upsert({
      where: {
        name_type: {
          name: role.name,
          type: 'SYSTEM',
        },
      },
      update: {
        description: role.description,
      },
      create: {
        name: role.name,
        description: role.description,
        type: 'SYSTEM',
      },
    });
  }

  console.log('✅ Roles seeded.');
}

async function main() {
  getInitialAdminConfiguration();

  console.log('🚀 Starting Vorqara seed...');

  await seedPermissions();

  await seedRoles();

  await seedSuperAdmin(prisma);

  await seedRolePermissions(prisma);

  console.log(
    '🎉 Vorqara database seeded successfully.',
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
