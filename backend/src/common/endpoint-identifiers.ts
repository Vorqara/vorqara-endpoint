import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export function normalizeSerialNumber(value?: string | null): string | null {
  const normalized = value?.trim().toUpperCase();
  return normalized || null;
}

export function normalizeMacAddress(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  const compact = trimmed.replace(/[:-]/g, '');
  if (!/^[0-9a-fA-F]{12}$/.test(compact)) {
    throw new BadRequestException(
      'MAC address must contain 12 hexadecimal digits.',
    );
  }

  return Array.from({ length: 6 }, (_, index) =>
    compact.slice(index * 2, index * 2 + 2),
  )
    .join(':')
    .toLowerCase();
}

export function isEndpointIdentifierConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }

  const target = error.meta?.target;
  const fields = Array.isArray(target) ? target : [String(target ?? '')];
  if (
    !fields.some(
      (field) => field.includes('serialNumber') || field.includes('macAddress'),
    )
  ) {
    return false;
  }

  return true;
}

export function endpointIdentifierConflict(): ConflictException {
  return new ConflictException(
    'An endpoint with this serial number or MAC address already exists in this organization.',
  );
}
