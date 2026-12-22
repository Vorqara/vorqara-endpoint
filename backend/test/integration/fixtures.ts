import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RoleType } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';

export const INTEGRATION_PASSWORD = 'integration-only-password-62chars';

export interface FixtureLedger {
  organizationIds: string[];
  userIds: string[];
  memberIds: string[];
  enrollmentTokenIds: string[];
  endpointIds: string[];
  invitationIds: string[];
  rolePermissionIds: string[];
  createdRoleIds: string[];
  createdPermissionIds: string[];
  enrollmentOperationIds: string[];
  credentialOperationIds: string[];
}

export interface IntegrationHarness {
  app: INestApplication;
  prisma: PrismaService;
  runId: string;
  idPrefix: string;
  ledger: FixtureLedger;
}

export interface FixtureOrganization {
  id: string;
  slug: string;
}

export interface FixtureActor {
  id: string;
  email: string;
  password: string;
  organizationId?: string;
  membershipRoleId?: string;
}

export function fixtureId(
  harness: IntegrationHarness,
  kind: string,
  name: string,
): string {
  return `${harness.idPrefix}_${kind}_${name}`;
}

export function fixtureEmail(
  harness: IntegrationHarness,
  name: string,
): string {
  return `${harness.runId.slice(0, 12)}.${name}@example.com`;
}

export async function createIntegrationHarness(
  suiteName: string,
): Promise<IntegrationHarness> {
  assertLocalIntegrationUrl();

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  try {
    await app.init();
    const prisma = app.get(PrismaService);
    await assertDatabaseIdentity(prisma);

    const runId = randomUUID().replace(/-/g, '');
    const idPrefix = `it_${suiteName}_${runId}`;
    return {
      app,
      prisma,
      runId,
      idPrefix,
      ledger: {
        organizationIds: [],
        userIds: [],
        memberIds: [],
        enrollmentTokenIds: [],
        endpointIds: [],
        invitationIds: [],
        rolePermissionIds: [],
        createdRoleIds: [],
        createdPermissionIds: [],
        enrollmentOperationIds: [],
        credentialOperationIds: [],
      },
    };
  } catch (error) {
    await app.close();
    throw error;
  }
}

function assertLocalIntegrationUrl(): void {
  const integrationUrl = process.env.INTEGRATION_DATABASE_URL;
  const databaseUrl = process.env.DATABASE_URL;
  if (!integrationUrl || databaseUrl !== integrationUrl) {
    throw new Error(
      'The validated local integration URL is not configured; no database connection was attempted.',
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(integrationUrl);
  } catch {
    throw new Error(
      'The integration URL failed local validation; no database connection was attempted.',
    );
  }

  if (
    !['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
    parsedUrl.hostname !== '127.0.0.1' ||
    parsedUrl.port !== '55439' ||
    parsedUrl.pathname !== '/vorqara_rehearsal'
  ) {
    throw new Error(
      'The integration URL is outside the approved local database; no database connection was attempted.',
    );
  }
}

async function assertDatabaseIdentity(prisma: PrismaService): Promise<void> {
  let identity: Array<{ databaseName: string; serverVersion: string }>;
  try {
    identity = await prisma.$queryRaw<
      Array<{ databaseName: string; serverVersion: string }>
    >`
      SELECT
        current_database() AS "databaseName",
        current_setting('server_version') AS "serverVersion"
    `;
  } catch (error) {
    throwSafeDatabaseCheckError(
      'Read-only PostgreSQL identity verification failed before fixture creation',
      error,
    );
  }

  const databaseName = identity[0]?.databaseName ?? 'unavailable';
  const serverVersion = identity[0]?.serverVersion ?? 'unavailable';
  if (
    identity.length !== 1 ||
    databaseName !== 'vorqara_rehearsal' ||
    !/^17\.12(?:\s|$)/.test(serverVersion)
  ) {
    throw new Error(
      `PostgreSQL identity verification failed; received database ${databaseName} on server version ${serverVersion}; expected vorqara_rehearsal on PostgreSQL 17.12.`,
    );
  }

  let migrationRows: Array<{ migrationCount: number }>;
  try {
    migrationRows = await prisma.$queryRaw<Array<{ migrationCount: number }>>`
      SELECT COUNT(*)::integer AS "migrationCount"
      FROM public."_prisma_migrations"
      WHERE finished_at IS NOT NULL
        AND rolled_back_at IS NULL
    `;
  } catch (error) {
    throwSafeDatabaseCheckError(
      'Read-only migration inventory verification failed before fixture creation',
      error,
    );
  }

  if (migrationRows.length !== 1 || migrationRows[0].migrationCount !== 16) {
    throw new Error(
      'Migration verification failed; expected exactly 16 successfully applied migrations.',
    );
  }
}

function throwSafeDatabaseCheckError(context: string, error: unknown): never {
  let candidateCode: unknown;
  if (typeof error === 'object' && error !== null) {
    const prismaError = error as { code?: unknown; errorCode?: unknown };
    candidateCode =
      typeof prismaError.code === 'string'
        ? prismaError.code
        : prismaError.errorCode;
  }
  const prismaCode =
    typeof candidateCode === 'string' && /^P\d{4}$/.test(candidateCode)
      ? candidateCode
      : 'UNKNOWN';
  const rawMessage = error instanceof Error ? error.message.toLowerCase() : '';

  let safeMessage: string;
  switch (prismaCode) {
    case 'P1000':
      safeMessage =
        'Database authentication failed; credential details withheld.';
      break;
    case 'P1001':
      safeMessage =
        'Could not reach the PostgreSQL server; endpoint details withheld.';
      break;
    case 'P1002':
      safeMessage =
        'The PostgreSQL connection timed out; endpoint details withheld.';
      break;
    case 'P1003':
      safeMessage =
        'The configured database was not found; database details withheld.';
      break;
    case 'P1008':
      safeMessage =
        'The database operation timed out; connection details withheld.';
      break;
    case 'P1010':
      safeMessage = 'The database denied access; credential details withheld.';
      break;
    case 'P1011':
      safeMessage =
        'The PostgreSQL secure connection failed; connection details withheld.';
      break;
    case 'P1013':
      safeMessage =
        'Prisma rejected the database connection configuration; details withheld.';
      break;
    case 'P1017':
      safeMessage =
        'The PostgreSQL server closed the connection; details withheld.';
      break;
    case 'P2024':
      safeMessage =
        'Timed out waiting for a Prisma database connection; details withheld.';
      break;
    case 'P2037':
      safeMessage =
        'The database connection limit was reached; details withheld.';
      break;
    default:
      if (
        /authentication failed|password authentication|invalid.*credentials/.test(
          rawMessage,
        )
      ) {
        safeMessage =
          'Database authentication failed; credential details withheld.';
      } else if (
        /can't reach|cannot reach|connection refused|timed out|timeout/.test(
          rawMessage,
        )
      ) {
        safeMessage =
          'Could not establish a PostgreSQL connection; endpoint details withheld.';
      } else {
        safeMessage =
          'Prisma could not execute the read-only PostgreSQL query; diagnostic details withheld.';
      }
  }

  throw new Error(`${context} (Prisma code: ${prismaCode}): ${safeMessage}`);
}

export async function assertFixtureNamespaceAvailable(
  harness: IntegrationHarness,
  names: {
    organizations: string[];
    users: string[];
    members: string[];
  },
): Promise<void> {
  const organizationIds = names.organizations.map((name) =>
    fixtureId(harness, 'org', name),
  );
  const slugs = names.organizations.map(
    (name) => `${harness.idPrefix}-${name}`,
  );
  const userIds = names.users.map((name) => fixtureId(harness, 'user', name));
  const emails = names.users.map((name) => fixtureEmail(harness, name));
  const memberIds = names.members.map((name) =>
    fixtureId(harness, 'member', name),
  );

  const [organizations, users, memberships] = await Promise.all([
    harness.prisma.organization.findMany({
      where: { OR: [{ id: { in: organizationIds } }, { slug: { in: slugs } }] },
      select: { id: true },
    }),
    harness.prisma.user.findMany({
      where: { OR: [{ id: { in: userIds } }, { email: { in: emails } }] },
      select: { id: true },
    }),
    harness.prisma.organizationMember.findMany({
      where: { id: { in: memberIds } },
      select: { id: true },
    }),
  ]);

  if (organizations.length || users.length || memberships.length) {
    throw new Error(
      'Integration fixture namespace collision detected; no fixture writes were made.',
    );
  }
}

export async function createOrganization(
  harness: IntegrationHarness,
  name: string,
): Promise<FixtureOrganization> {
  const organization = await harness.prisma.organization.create({
    data: {
      id: fixtureId(harness, 'org', name),
      name: `Integration ${name}`,
      slug: `${harness.idPrefix}-${name}`,
      status: 'ACTIVE',
    },
    select: { id: true, slug: true },
  });
  harness.ledger.organizationIds.push(organization.id);
  return organization;
}

export async function ensureRole(
  harness: IntegrationHarness,
  name: string,
): Promise<{ id: string; name: string }> {
  const existing = await harness.prisma.role.findUnique({
    where: { name_type: { name, type: RoleType.SYSTEM } },
    select: { id: true, name: true },
  });
  if (existing) return existing;

  const role = await harness.prisma.role.create({
    data: {
      name,
      type: RoleType.SYSTEM,
      description: 'Integration test fixture role',
    },
    select: { id: true, name: true },
  });
  harness.ledger.createdRoleIds.push(role.id);
  return role;
}

export function expectHttpStatus(
  response: { status: number; body?: unknown },
  expectedStatus: number,
  operation: string,
): void {
  if (response.status !== expectedStatus) {
    throw new Error(
      `${operation} expected HTTP ${expectedStatus}; ${safeHttpResponseDetails(response)}`,
    );
  }
}

function safeHttpResponseDetails(response: {
  status: number;
  body?: unknown;
}): string {
  const body = response.body;
  const details: string[] = [];

  if (typeof body === 'object' && body !== null) {
    const fields = body as { error?: unknown; message?: unknown };
    if (typeof fields.error === 'string') details.push(fields.error);
    if (typeof fields.message === 'string') details.push(fields.message);
    if (Array.isArray(fields.message)) {
      details.push(
        ...fields.message.filter(
          (message): message is string => typeof message === 'string',
        ),
      );
    }
  }

  const sanitized = details
    .join('; ')
    .replace(/\b(?:postgres(?:ql)?|https?):\/\/[^\s"'<>]+/gi, '[URL redacted]')
    .replace(
      /\b(?:integration_)?database_url\b\s*[:=]\s*[^\s,;]+/gi,
      'DATABASE_URL=[redacted]',
    )
    .replace(
      /\b(password|username|user|device.?secret|invitation.?token|access.?token|token|jwt|authorization|credential)\b(?:\s*[:=]\s*|\s+)[^\s,;]+/gi,
      '$1=[redacted]',
    )
    .replace(
      /\bvorq_(?:devsec|enroll)_[a-z0-9_-]+\b/gi,
      '[credential redacted]',
    )
    .replace(
      /\beyJ[a-z0-9_-]*\.[a-z0-9_-]+\.[a-z0-9_-]+\b/gi,
      '[credential redacted]',
    )
    .replace(/\b[a-z0-9_-]{32,}\b/gi, '[long value redacted]')
    .slice(0, 240);

  return sanitized
    ? `HTTP ${response.status}; ${sanitized}`
    : `HTTP ${response.status}; no safe error details available`;
}

async function ensurePermission(
  harness: IntegrationHarness,
  name: string,
): Promise<{ id: string }> {
  const existing = await harness.prisma.permission.findUnique({
    where: { name },
    select: { id: true },
  });
  if (existing) return existing;

  const permission = await harness.prisma.permission.create({
    data: { name, description: 'Integration test fixture permission' },
    select: { id: true },
  });
  harness.ledger.createdPermissionIds.push(permission.id);
  return permission;
}

async function ensureRolePermission(
  harness: IntegrationHarness,
  roleId: string,
  permissionId: string,
): Promise<void> {
  const existing = await harness.prisma.rolePermission.findUnique({
    where: { roleId_permissionId: { roleId, permissionId } },
    select: { id: true },
  });
  if (existing) return;

  const relation = await harness.prisma.rolePermission.create({
    data: { roleId, permissionId },
    select: { id: true },
  });
  harness.ledger.rolePermissionIds.push(relation.id);
}

export async function createActor(
  harness: IntegrationHarness,
  options: {
    name: string;
    globalRole: string;
    organization?: FixtureOrganization;
    membershipRole?: string;
    membershipPermissions?: string[];
    globalPermissions?: string[];
  },
): Promise<FixtureActor> {
  await ensureRole(harness, options.globalRole);
  let membershipRoleId: string | undefined;
  if (options.organization && options.membershipRole) {
    const role = await ensureRole(harness, options.membershipRole);
    membershipRoleId = role.id;
    for (const permissionName of options.membershipPermissions ?? []) {
      const permission = await ensurePermission(harness, permissionName);
      await ensureRolePermission(harness, role.id, permission.id);
    }
  }

  for (const permissionName of options.globalPermissions ?? []) {
    const permission = await ensurePermission(harness, permissionName);
    const globalRole = await ensureRole(harness, options.globalRole);
    await ensureRolePermission(harness, globalRole.id, permission.id);
  }

  const id = fixtureId(harness, 'user', options.name);
  const email = fixtureEmail(harness, options.name);
  const password = INTEGRATION_PASSWORD;
  const user = await harness.prisma.user.create({
    data: {
      id,
      firstName: 'Integration',
      lastName: options.name,
      email,
      passwordHash: await bcrypt.hash(password, 4),
      role: options.globalRole,
    },
    select: { id: true, email: true },
  });
  harness.ledger.userIds.push(user.id);

  if (options.organization && membershipRoleId) {
    const member = await harness.prisma.organizationMember.create({
      data: {
        id: fixtureId(harness, 'member', options.name),
        organizationId: options.organization.id,
        userId: user.id,
        roleId: membershipRoleId,
        joinedAt: new Date(),
      },
      select: { id: true },
    });
    harness.ledger.memberIds.push(member.id);
  }

  return {
    id: user.id,
    email: user.email,
    password,
    organizationId: options.organization?.id,
    membershipRoleId,
  };
}

export async function loginActor(
  harness: IntegrationHarness,
  actor: FixtureActor,
): Promise<string> {
  const response = await request(harness.app.getHttpServer())
    .post('/api/auth/login')
    .send({ email: actor.email, password: actor.password });

  if (response.status !== 201) {
    throw new Error(
      `Integration dashboard login failed; ${safeHttpResponseDetails(response)}`,
    );
  }
  if (typeof response.body.accessToken !== 'string') {
    throw new Error(
      'Integration dashboard login returned no access token after successful authentication.',
    );
  }
  return response.body.accessToken;
}

export async function createEnrollmentToken(
  harness: IntegrationHarness,
  organizationId: string,
  actorToken: string,
  options: { name: string; maxUses?: number },
): Promise<{ id: string; rawToken: string }> {
  const response = await request(harness.app.getHttpServer())
    .post(`/api/organizations/${organizationId}/enrollment-tokens`)
    .set('Authorization', `Bearer ${actorToken}`)
    .set('x-organization-id', organizationId)
    .send({ name: options.name, maxUses: options.maxUses ?? 10 });

  if (response.status !== 201) {
    throw new Error(
      `Integration enrollment-token creation failed; ${safeHttpResponseDetails(response)}`,
    );
  }
  if (
    typeof response.body.id !== 'string' ||
    typeof response.body.rawToken !== 'string'
  ) {
    throw new Error(
      'Integration enrollment-token creation returned an invalid success response.',
    );
  }
  harness.ledger.enrollmentTokenIds.push(response.body.id);
  return { id: response.body.id, rawToken: response.body.rawToken };
}

export async function createOperationId(
  harness: IntegrationHarness,
  kind: 'enrollment' | 'credential',
): Promise<string> {
  const operationId = randomUUID();
  const existing =
    kind === 'enrollment'
      ? await harness.prisma.enrollmentRecovery.findUnique({
          where: { operationId },
          select: { id: true },
        })
      : await harness.prisma.agentCredentialRecovery.findUnique({
          where: { operationId },
          select: { id: true },
        });
  if (existing) {
    throw new Error('Integration operation ID collision detected.');
  }
  const ids =
    kind === 'enrollment'
      ? harness.ledger.enrollmentOperationIds
      : harness.ledger.credentialOperationIds;
  ids.push(operationId);
  return operationId;
}

export async function enrollEndpoint(
  harness: IntegrationHarness,
  rawToken: string,
  data: {
    operationId: string;
    hostname: string;
    serialNumber?: string;
    macAddress?: string;
    organizationId?: string;
  },
) {
  const response = await request(harness.app.getHttpServer())
    .post('/api/agent/enroll')
    .send({
      operationId: data.operationId,
      enrollmentToken: rawToken,
      hostname: data.hostname,
      operatingSystem: 'WINDOWS',
      ...(data.serialNumber === undefined
        ? {}
        : { serialNumber: data.serialNumber }),
      ...(data.macAddress === undefined ? {} : { macAddress: data.macAddress }),
      ...(data.organizationId === undefined
        ? {}
        : { organizationId: data.organizationId }),
    });

  if (
    response.status >= 200 &&
    response.status < 300 &&
    typeof response.body.endpointId === 'string' &&
    !harness.ledger.endpointIds.includes(response.body.endpointId)
  ) {
    harness.ledger.endpointIds.push(response.body.endpointId);
  }
  return response;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

async function assertNoRows(
  countRows: (ids: string[]) => Promise<number>,
  ids: string[],
  model: string,
): Promise<void> {
  if (ids.length > 0 && (await countRows(ids)) !== 0) {
    throw new Error(`Integration cleanup left fixture rows in ${model}.`);
  }
}

export async function cleanupIntegrationHarness(
  harness: IntegrationHarness,
): Promise<void> {
  const organizationIds = unique(harness.ledger.organizationIds);
  const [
    ownedEndpoints,
    ownedTokens,
    ownedInvitations,
    ownedMembers,
    recoveries,
    enrollmentRecoveries,
    auditEvents,
  ] = await Promise.all([
    organizationIds.length
      ? harness.prisma.endpoint.findMany({
          where: { organizationId: { in: organizationIds } },
          select: { id: true },
        })
      : [],
    organizationIds.length
      ? harness.prisma.enrollmentToken.findMany({
          where: { organizationId: { in: organizationIds } },
          select: { id: true },
        })
      : [],
    organizationIds.length
      ? harness.prisma.dashboardInvitation.findMany({
          where: { organizationId: { in: organizationIds } },
          select: { id: true },
        })
      : [],
    organizationIds.length
      ? harness.prisma.organizationMember.findMany({
          where: { organizationId: { in: organizationIds } },
          select: { id: true, userId: true },
        })
      : [],
    organizationIds.length || harness.ledger.credentialOperationIds.length
      ? harness.prisma.agentCredentialRecovery.findMany({
          where: {
            OR: [
              { organizationId: { in: organizationIds } },
              {
                operationId: {
                  in: harness.ledger.credentialOperationIds,
                },
              },
            ],
          },
          select: { id: true },
        })
      : [],
    organizationIds.length || harness.ledger.enrollmentOperationIds.length
      ? harness.prisma.enrollmentRecovery.findMany({
          where: {
            OR: [
              { organizationId: { in: organizationIds } },
              {
                operationId: {
                  in: harness.ledger.enrollmentOperationIds,
                },
              },
            ],
          },
          select: { id: true },
        })
      : [],
    organizationIds.length
      ? harness.prisma.securityAuditEvent.findMany({
          where: { organizationId: { in: organizationIds } },
          select: { id: true },
        })
      : [],
  ]);

  const endpointIds = unique([
    ...harness.ledger.endpointIds,
    ...ownedEndpoints.map(({ id }) => id),
  ]);
  const enrollmentTokenIds = unique([
    ...harness.ledger.enrollmentTokenIds,
    ...ownedTokens.map(({ id }) => id),
  ]);
  const invitationIds = unique([
    ...harness.ledger.invitationIds,
    ...ownedInvitations.map(({ id }) => id),
  ]);
  const memberIds = unique([
    ...harness.ledger.memberIds,
    ...ownedMembers.map(({ id }) => id),
  ]);
  const userIds = unique([
    ...harness.ledger.userIds,
    ...ownedMembers.map(({ userId }) => userId),
  ]);
  const agentRecoveryIds = recoveries.map(({ id }) => id);
  const enrollmentRecoveryIds = enrollmentRecoveries.map(({ id }) => id);
  const auditEventIds = auditEvents.map(({ id }) => id);

  await harness.prisma.$transaction(async (tx) => {
    if (agentRecoveryIds.length) {
      await tx.agentCredentialRecovery.deleteMany({
        where: { id: { in: agentRecoveryIds } },
      });
    }
    if (enrollmentRecoveryIds.length) {
      await tx.enrollmentRecovery.deleteMany({
        where: { id: { in: enrollmentRecoveryIds } },
      });
    }
    if (auditEventIds.length) {
      await tx.securityAuditEvent.deleteMany({
        where: { id: { in: auditEventIds } },
      });
    }
    if (invitationIds.length) {
      await tx.dashboardInvitation.deleteMany({
        where: { id: { in: invitationIds } },
      });
    }
    if (enrollmentTokenIds.length) {
      await tx.enrollmentToken.deleteMany({
        where: { id: { in: enrollmentTokenIds } },
      });
    }
    if (endpointIds.length) {
      await tx.endpoint.deleteMany({ where: { id: { in: endpointIds } } });
    }
    if (memberIds.length) {
      await tx.organizationMember.deleteMany({
        where: { id: { in: memberIds } },
      });
    }
    if (userIds.length) {
      await tx.user.deleteMany({
        where: { id: { in: userIds } },
      });
    }
    if (organizationIds.length) {
      await tx.organization.deleteMany({
        where: { id: { in: organizationIds } },
      });
    }
    if (harness.ledger.rolePermissionIds.length) {
      await tx.rolePermission.deleteMany({
        where: { id: { in: unique(harness.ledger.rolePermissionIds) } },
      });
    }
    if (harness.ledger.createdRoleIds.length) {
      await tx.role.deleteMany({
        where: { id: { in: unique(harness.ledger.createdRoleIds) } },
      });
    }
    if (harness.ledger.createdPermissionIds.length) {
      await tx.permission.deleteMany({
        where: { id: { in: unique(harness.ledger.createdPermissionIds) } },
      });
    }
  });

  await Promise.all([
    assertNoRows(
      (ids) =>
        harness.prisma.agentCredentialRecovery.count({
          where: { id: { in: ids } },
        }),
      agentRecoveryIds,
      'AgentCredentialRecovery',
    ),
    assertNoRows(
      (ids) =>
        harness.prisma.enrollmentRecovery.count({
          where: { id: { in: ids } },
        }),
      enrollmentRecoveryIds,
      'EnrollmentRecovery',
    ),
    assertNoRows(
      (ids) =>
        harness.prisma.securityAuditEvent.count({
          where: { id: { in: ids } },
        }),
      auditEventIds,
      'SecurityAuditEvent',
    ),
    assertNoRows(
      (ids) => harness.prisma.endpoint.count({ where: { id: { in: ids } } }),
      endpointIds,
      'Endpoint',
    ),
    assertNoRows(
      (ids) =>
        harness.prisma.enrollmentToken.count({
          where: { id: { in: ids } },
        }),
      enrollmentTokenIds,
      'EnrollmentToken',
    ),
    assertNoRows(
      (ids) =>
        harness.prisma.dashboardInvitation.count({
          where: { id: { in: ids } },
        }),
      invitationIds,
      'DashboardInvitation',
    ),
    assertNoRows(
      (ids) =>
        harness.prisma.organizationMember.count({
          where: { id: { in: ids } },
        }),
      memberIds,
      'OrganizationMember',
    ),
    assertNoRows(
      (ids) => harness.prisma.user.count({ where: { id: { in: ids } } }),
      userIds,
      'User',
    ),
    assertNoRows(
      (ids) =>
        harness.prisma.organization.count({ where: { id: { in: ids } } }),
      organizationIds,
      'Organization',
    ),
    assertNoRows(
      (ids) => harness.prisma.role.count({ where: { id: { in: ids } } }),
      unique(harness.ledger.createdRoleIds),
      'Role',
    ),
    assertNoRows(
      (ids) => harness.prisma.permission.count({ where: { id: { in: ids } } }),
      unique(harness.ledger.createdPermissionIds),
      'Permission',
    ),
    assertNoRows(
      (ids) =>
        harness.prisma.rolePermission.count({ where: { id: { in: ids } } }),
      unique(harness.ledger.rolePermissionIds),
      'RolePermission',
    ),
  ]);
}

export async function closeIntegrationHarness(
  harness: IntegrationHarness | undefined,
): Promise<void> {
  if (!harness) return;
  try {
    await cleanupIntegrationHarness(harness);
  } finally {
    await harness.app.close();
  }
}
