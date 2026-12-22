import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsRoot = join(backendRoot, 'prisma', 'migrations');
const schema = readFileSync(
  join(backendRoot, 'prisma', 'schema.prisma'),
  'utf8',
);
const lock = readFileSync(join(migrationsRoot, 'migration_lock.toml'), 'utf8');
const migrationNames = readdirSync(migrationsRoot)
  .filter((name) => /^\d{14}_.+$/.test(name))
  .sort();
const migrationTimestamps = migrationNames.map((name) => name.slice(0, 14));
const migration9 = readFileSync(
  join(
    migrationsRoot,
    '20261116100000_multi_tenant_enrollment_and_device_credentials',
    'migration.sql',
  ),
  'utf8',
);
const identifierMigration = readFileSync(
  join(
    migrationsRoot,
    '20261216090000_normalize_and_scope_endpoint_identifiers',
    'migration.sql',
  ),
  'utf8',
);

const failures = [];
if (!/provider\s*=\s*"postgresql"/.test(lock)) {
  failures.push('Prisma migration provider is not PostgreSQL.');
}
if (
  migrationNames.length === 0 ||
  new Set(migrationTimestamps).size !== migrationTimestamps.length
) {
  failures.push(
    'Canonical migrations are missing or have duplicate timestamps.',
  );
}
if (
  !schema.includes('@@unique([organizationId, serialNumber])') ||
  !schema.includes('@@unique([organizationId, macAddress])')
) {
  failures.push(
    'Prisma schema is missing tenant-scoped endpoint identifier uniqueness.',
  );
}
const normalizedMigration9 = migration9.replace(/\s+/g, ' ').toLowerCase();
for (const requiredCheck of [
  `"id" = '00000000-0000-0000-0000-000000000001' and "slug" <> 'beta-default'`,
  `"slug" = 'beta-default' and "id" <> '00000000-0000-0000-0000-000000000001'`,
  `"id" = '00000000-0000-0000-0000-000000000001' and "slug" = 'beta-default'`,
  'canonical beta organization id already belongs to a different slug',
  'beta-default slug already belongs to a different organization id',
  'endpoint rows with null organizationid require explicit tenant ownership mapping',
]) {
  if (!normalizedMigration9.includes(requiredCheck)) {
    failures.push(`Migration 9 is missing a required safety check: ${requiredCheck}`);
  }
}
if (
  !/^\s*begin\s*;/i.test(migration9) ||
  !/commit\s*;\s*$/i.test(migration9)
) {
  failures.push('Migration 9 is not wrapped in an explicit PostgreSQL transaction.');
}
if (
  /UPDATE\s+"public"\."Endpoint"\s+SET\s+"organizationId"\s*=\s*'00000000-0000-0000-0000-000000000001'\s+WHERE\s+"organizationId"\s+IS\s+NULL/i.test(
    migration9,
  )
) {
  failures.push('Migration 9 must not automatically assign orphan endpoints.');
}
for (const requiredCheck of [
  'Expected beta-default organization',
  'WHERE "organizationId" IS NULL',
  'Duplicate normalized serial numbers',
  'Duplicate normalized MAC addresses',
  'CREATE UNIQUE INDEX "Endpoint_organizationId_serialNumber_key"',
  'CREATE UNIQUE INDEX "Endpoint_organizationId_macAddress_key"',
]) {
  if (!identifierMigration.includes(requiredCheck)) {
    failures.push(
      `Identifier migration is missing required precondition: ${requiredCheck}`,
    );
  }
}

if (failures.length > 0) {
  console.error('Static database preflight failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log('Static database preflight passed.');
  console.log(
    `Checked ${migrationNames.length} timestamped PostgreSQL migrations.`,
  );
  console.log(
    'Confirmed migration 9 ownership guards and tenant-scoped identifier safeguards.',
  );
  console.log('No database connection was opened; no credentials were read.');
}

console.warn(
  'Live data checks were not run. Verify the beta-default ID/slug, explicitly map every endpoint to verified tenant ownership before migration 9, check duplicate normalized user and organization emails, identifier collisions, and pending-migration constraints against the confirmed staging project. The identifier migration fails rather than selecting a duplicate endpoint owner.',
);
