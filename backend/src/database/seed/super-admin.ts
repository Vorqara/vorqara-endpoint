import * as bcrypt from 'bcrypt';

export const superAdmin = async () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const email = process.env.INITIAL_ADMIN_EMAIL || 'admin@vorqara.com';
  const rawPassword = process.env.INITIAL_ADMIN_PASSWORD;

  if (isProduction && (!rawPassword || rawPassword === 'Admin@12345')) {
    throw new Error(
      'CRITICAL SECURITY ERROR: INITIAL_ADMIN_PASSWORD must be explicitly set to a strong unique secret in production.',
    );
  }

  const password = rawPassword || 'Admin@12345';

  if (!rawPassword) {
    console.warn(
      '⚠️  [SECURITY WARNING] Using default development administrator password. Set INITIAL_ADMIN_PASSWORD for production.',
    );
  }

  return {
    firstName: process.env.INITIAL_ADMIN_FIRST_NAME || 'Vorqara',
    lastName: process.env.INITIAL_ADMIN_LAST_NAME || 'Administrator',
    email,

    passwordHash: await bcrypt.hash(
      password,
      12,
    ),

    phone: process.env.INITIAL_ADMIN_PHONE || '+10000000000',

    role: 'SUPER_ADMIN',

    isActive: true,

    isEmailVerified: true,
  };
};
