import { Prisma } from '@prisma/client';

export const ENDPOINT_PUBLIC_SELECT = {
  id: true,
  hostname: true,
  deviceName: true,
  operatingSystem: true,
  osVersion: true,
  agentVersion: true,
  serialNumber: true,
  ipAddress: true,
  macAddress: true,
  username: true,
  status: true,
  connectivityStatus: true,
  lastSeenAt: true,
  registeredAt: true,
  organizationId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.EndpointSelect;
