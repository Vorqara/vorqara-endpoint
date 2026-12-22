import * as bcrypt from 'bcrypt';

interface InitialAdminEnvironment {
  INITIAL_ADMIN_EMAIL?: string;
  INITIAL_ADMIN_PASSWORD?: string;
  INITIAL_ADMIN_FIRST_NAME?: string;
  INITIAL_ADMIN_LAST_NAME?: string;
  INITIAL_ADMIN_PHONE?: string;
}

export interface InitialAdminConfiguration {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export function getInitialAdminConfiguration(
  env: InitialAdminEnvironment = process.env,
): InitialAdminConfiguration {
  const email = env.INITIAL_ADMIN_EMAIL?.trim();
  const password = env.INITIAL_ADMIN_PASSWORD;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(
      'INITIAL_ADMIN_EMAIL must be explicitly configured as a valid email address.',
    );
  }

  if (!password || password.trim().length === 0) {
    throw new Error(
      'INITIAL_ADMIN_PASSWORD must be explicitly configured.',
    );
  }

  if (
    password.length < 16 ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password) ||
    password === 'Admin@12345'
  ) {
    throw new Error(
      'INITIAL_ADMIN_PASSWORD must be at least 16 characters and include uppercase, lowercase, numeric, and non-alphanumeric characters.',
    );
  }

  return {
    email,
    password,
    firstName: env.INITIAL_ADMIN_FIRST_NAME || 'Vorqara',
    lastName: env.INITIAL_ADMIN_LAST_NAME || 'Administrator',
    phone: env.INITIAL_ADMIN_PHONE || '+10000000000',
  };
}

export async function superAdmin() {
  const config = getInitialAdminConfiguration();

  return {
    firstName: config.firstName,
    lastName: config.lastName,
    email: config.email,

    passwordHash: await bcrypt.hash(
      config.password,
      12,
    ),

    phone: config.phone,

    role: 'SUPER_ADMIN',

    isActive: true,

    isEmailVerified: true,
  };
}
