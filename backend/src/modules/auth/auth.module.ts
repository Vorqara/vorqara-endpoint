import { Module } from '@nestjs/common';

import { JwtModule } from '@nestjs/jwt';

import { PassportModule } from '@nestjs/passport';

import { ConfigModule, ConfigService } from '@nestjs/config';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

import { UsersModule } from '../users/users.module';

import { JwtStrategy } from './strategies/jwt.strategy';

const jwtDurationUnitsInMilliseconds: Record<string, number> = {
  ms: 1,
  msec: 1,
  msecs: 1,
  millisecond: 1,
  milliseconds: 1,
  s: 1000,
  sec: 1000,
  secs: 1000,
  second: 1000,
  seconds: 1000,
  m: 60 * 1000,
  min: 60 * 1000,
  mins: 60 * 1000,
  minute: 60 * 1000,
  minutes: 60 * 1000,
  h: 60 * 60 * 1000,
  hr: 60 * 60 * 1000,
  hrs: 60 * 60 * 1000,
  hour: 60 * 60 * 1000,
  hours: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
  days: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  weeks: 7 * 24 * 60 * 60 * 1000,
  y: 365.25 * 24 * 60 * 60 * 1000,
  yr: 365.25 * 24 * 60 * 60 * 1000,
  yrs: 365.25 * 24 * 60 * 60 * 1000,
  year: 365.25 * 24 * 60 * 60 * 1000,
  years: 365.25 * 24 * 60 * 60 * 1000,
};

export function parseUserJwtExpiration(value: string | undefined): number {
  const invalidConfiguration = () =>
    new Error(
      'JWT_EXPIRES_IN must be explicitly configured as a finite positive duration of at least one second.',
    );

  if (typeof value !== 'string' || value.trim().length === 0) {
    throw invalidConfiguration();
  }

  const normalized = value.trim();
  const numericValue = /^(\d+(?:\.\d+)?)$/.exec(normalized);
  let durationInMilliseconds: number;

  if (numericValue) {
    durationInMilliseconds = Number(numericValue[1]);
  } else {
    const durationValue =
      /^(\d+(?:\.\d+)?)\s*(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)$/i.exec(
        normalized,
      );
    if (!durationValue) {
      throw invalidConfiguration();
    }

    const unit = durationValue[2].toLowerCase();
    durationInMilliseconds =
      Number(durationValue[1]) * jwtDurationUnitsInMilliseconds[unit];
  }

  if (
    !Number.isFinite(durationInMilliseconds) ||
    durationInMilliseconds < 1000
  ) {
    throw invalidConfiguration();
  }

  const durationInSeconds = Math.floor(durationInMilliseconds / 1000);
  if (!Number.isSafeInteger(durationInSeconds) || durationInSeconds <= 0) {
    throw invalidConfiguration();
  }

  return durationInSeconds;
}

export function createUserJwtOptions(configService: ConfigService) {
  return {
    secret: configService.get<string>('JWT_SECRET')!,
    signOptions: {
      expiresIn: parseUserJwtExpiration(
        configService.get<string>('JWT_EXPIRES_IN'),
      ),
    },
  };
}

@Module({
  imports: [
    ConfigModule,

    UsersModule,

    PassportModule,

    JwtModule.registerAsync({
      imports: [ConfigModule],

      inject: [ConfigService],

      useFactory: createUserJwtOptions,
    }),
  ],

  controllers: [AuthController],

  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
