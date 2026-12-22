import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const migration9 = readFileSync(
  join(
    backendRoot,
    'prisma',
    'migrations',
    '20261116100000_multi_tenant_enrollment_and_device_credentials',
    'migration.sql',
  ),
  'utf8',
);
const normalizedMigration9 = migration9.replace(/\s+/g, ' ').toLowerCase();

describe('migration 9 staging safety', () => {
  it('aborts if the canonical organization ID belongs to another slug', () => {
    assert.match(
      normalizedMigration9,
      /"id" = '00000000-0000-0000-0000-000000000001' and "slug" <> 'beta-default'/,
    );
    assert.match(
      normalizedMigration9,
      /canonical beta organization id already belongs to a different slug/,
    );
  });

  it('aborts if beta-default belongs to another organization ID', () => {
    assert.match(
      normalizedMigration9,
      /"slug" = 'beta-default' and "id" <> '00000000-0000-0000-0000-000000000001'/,
    );
    assert.match(
      normalizedMigration9,
      /beta-default slug already belongs to a different organization id/,
    );
  });

  it('leaves the exact canonical organization unchanged and creates it only when absent', () => {
    assert.match(
      normalizedMigration9,
      /if not exists \([\s\S]*?"id" = '00000000-0000-0000-0000-000000000001' and "slug" = 'beta-default'[\s\S]*?\) then insert into "public"\."organization"/,
    );
  });

  it('aborts on orphan endpoints without assigning them automatically', () => {
    assert.match(
      normalizedMigration9,
      /where "organizationid" is null[\s\S]*?raise exception[\s\S]*?explicit tenant ownership mapping outside this migration/,
    );
    assert.doesNotMatch(
      migration9,
      /UPDATE\s+"public"\."Endpoint"\s+SET\s+"organizationId"\s*=\s*'00000000-0000-0000-0000-000000000001'\s+WHERE\s+"organizationId"\s+IS\s+NULL/i,
    );
  });

  it('wraps the migration in a PostgreSQL transaction', () => {
    assert.match(migration9, /^\s*BEGIN\s*;/i);
    assert.match(migration9, /COMMIT\s*;\s*$/i);
  });
});
