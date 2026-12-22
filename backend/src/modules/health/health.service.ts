import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';

export const HEALTH_CHECK_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthService {
  private inFlightDatabaseCheck?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  async isDatabaseReady(): Promise<boolean> {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(
        () => reject(new Error('Database health check timed out.')),
        HEALTH_CHECK_TIMEOUT_MS,
      );
    });

    try {
      await Promise.race([this.checkDatabase(), timeout]);
      return true;
    } catch {
      return false;
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  private checkDatabase(): Promise<void> {
    if (!this.inFlightDatabaseCheck) {
      this.inFlightDatabaseCheck = this.prisma.$queryRaw`SELECT 1`
        .then(() => undefined)
        .finally(() => {
          this.inFlightDatabaseCheck = undefined;
        });
    }

    return this.inFlightDatabaseCheck;
  }
}
