import { ConfigService } from '@nestjs/config';
import { EndpointStatus } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { AgentJwtStrategy } from './agent-jwt.strategy';

describe('AgentJwtStrategy', () => {
  const issuedAt = new Date('2026-01-01T00:00:00.000Z');
  let strategy: AgentJwtStrategy;
  let endpoint: Record<string, any>;
  let prisma: {
    endpoint: {
      findUnique: jest.Mock;
    };
  };

  beforeEach(() => {
    endpoint = {
      id: 'ep-1',
      organizationId: 'org-1',
      status: EndpointStatus.ONLINE,
      credentialRevokedAt: null,
      credentialIssuedAt: issuedAt,
      deviceSecretHash: 'bcrypt-hash',
    };
    prisma = {
      endpoint: {
        findUnique: jest.fn().mockResolvedValue(endpoint),
      },
    };

    strategy = new AgentJwtStrategy(
      { getOrThrow: () => 'test-jwt-secret' } as unknown as ConfigService,
      prisma as unknown as PrismaService,
    );
  });

  it('rejects legacy or incomplete agent JWT claims before database lookup', async () => {
    await expect(
      strategy.validate({ type: 'agent', hostname: 'legacy-host' }),
    ).resolves.toBeNull();
    expect(prisma.endpoint.findUnique).not.toHaveBeenCalled();
  });

  it('accepts a JWT only when endpoint, organization, and credential version are current', async () => {
    await expect(
      strategy.validate({
        type: 'agent',
        sub: 'ep-1',
        organizationId: 'org-1',
        credentialIssuedAt: issuedAt.getTime(),
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        sub: 'ep-1',
        organizationId: 'org-1',
      }),
    );
  });

  it('rejects a JWT after endpoint credentials are revoked', async () => {
    endpoint.credentialRevokedAt = new Date();

    await expect(
      strategy.validate({
        type: 'agent',
        sub: 'ep-1',
        organizationId: 'org-1',
        credentialIssuedAt: issuedAt.getTime(),
      }),
    ).resolves.toBeNull();
  });

  it('rejects retired endpoints and tokens issued against an older credential', async () => {
    const claims = {
      type: 'agent',
      sub: 'ep-1',
      organizationId: 'org-1',
      credentialIssuedAt: issuedAt.getTime(),
    };

    endpoint.status = EndpointStatus.RETIRED;
    await expect(strategy.validate(claims)).resolves.toBeNull();

    endpoint.status = EndpointStatus.ONLINE;
    endpoint.credentialIssuedAt = new Date(issuedAt.getTime() + 1);
    await expect(strategy.validate(claims)).resolves.toBeNull();
  });

  it('rejects tokens whose organization claim does not match the endpoint', async () => {
    await expect(
      strategy.validate({
        type: 'agent',
        sub: 'ep-1',
        organizationId: 'org-other',
        credentialIssuedAt: issuedAt.getTime(),
      }),
    ).resolves.toBeNull();
  });
});
