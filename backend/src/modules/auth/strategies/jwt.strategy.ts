import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../../users/users.service';

export interface JwtPayload {
  sub: string;
  type?: string;
  email?: string;
  role?: string;
  permissions?: string[];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),

      ignoreExpiration: false,

      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    if (
      !payload ||
      typeof payload !== 'object' ||
      payload.type === 'agent' ||
      typeof payload.sub !== 'string' ||
      payload.sub.trim().length === 0
    ) {
      return null;
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user) {
      return null;
    }

    const permissions = await this.usersService.getUserPermissions(user.id);

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      permissions,
    };
  }
}
