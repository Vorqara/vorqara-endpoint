import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { EndpointStatus } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';

@Injectable()
export class AgentJwtStrategy extends PassportStrategy(
  Strategy,
  'agent-jwt',
) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const jwtSecret = configService.getOrThrow<string>('JWT_SECRET');

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  async validate(payload: unknown) {
    if (
      !payload ||
      typeof payload !== 'object' ||
      !('type' in payload) ||
      !('sub' in payload) ||
      !('organizationId' in payload) ||
      !('credentialIssuedAt' in payload) ||
      payload.type !== 'agent' ||
      typeof payload.sub !== 'string' ||
      payload.sub.trim().length === 0 ||
      typeof payload.organizationId !== 'string' ||
      payload.organizationId.trim().length === 0 ||
      typeof payload.credentialIssuedAt !== 'number' ||
      !Number.isSafeInteger(payload.credentialIssuedAt)
    ) {
      return null;
    }

    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id: payload.sub },
    });

    if (
      !endpoint ||
      endpoint.organizationId !== payload.organizationId ||
      endpoint.status === EndpointStatus.RETIRED ||
      endpoint.credentialRevokedAt !== null ||
      !endpoint.deviceSecretHash ||
      endpoint.credentialIssuedAt.getTime() !== payload.credentialIssuedAt
    ) {
      return null;
    }

    return {
      ...payload,
      sub: endpoint.id,
      organizationId: endpoint.organizationId,
    };
  }
}