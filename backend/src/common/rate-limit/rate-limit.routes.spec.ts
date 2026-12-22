import { RATE_LIMIT_POLICY, RateLimitPolicy } from './rate-limit.constants';
import { AgentAuthController } from '../../modules/agent-auth/agent-auth.controller';
import { AuthController } from '../../modules/auth/auth.controller';
import { InvitationAcceptanceController } from '../../modules/invitations/invitations.controller';
import { EnrollmentTokensController } from '../../modules/enrollment-tokens/enrollment-tokens.controller';

function policyFor(
  controller: object,
  methodName: string,
): RateLimitPolicy | undefined {
  const handler = (controller as Record<string, unknown>)[methodName];
  return typeof handler === 'function'
    ? Reflect.getMetadata(RATE_LIMIT_POLICY, handler)
    : undefined;
}

describe('public API rate-limit route policies', () => {
  it.each([
    [AuthController.prototype, 'login', 'auth-login', 'email'],
    [AuthController.prototype, 'register', 'auth-register', undefined],
    [
      InvitationAcceptanceController.prototype,
      'accept',
      'invitation-accept',
      'token',
    ],
    [
      EnrollmentTokensController.prototype,
      'enroll',
      'agent-enroll',
      'enrollmentToken',
    ],
    [AgentAuthController.prototype, 'login', 'agent-auth-login', 'endpointId'],
    [
      AgentAuthController.prototype,
      'rotateSecret',
      'agent-secret-rotate',
      'operationId',
    ],
  ] as const)(
    '%s.%s has its independent policy',
    (controller, methodName, name, identifierField) => {
      const policy = policyFor(controller, methodName);

      expect(policy?.name).toBe(name);
      if (identifierField) {
        expect(policy?.identifier?.field).toBe(identifierField);
      } else {
        expect(policy?.identifier).toBeUndefined();
      }
    },
  );
});
