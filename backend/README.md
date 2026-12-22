<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Agent credential recovery

Set `AGENT_RECOVERY_ENCRYPTION_KEY` to canonical base64 encoding of a randomly
generated 32-byte key before accepting agent enrollment or rotation requests.
The backend validates this key during startup and will not start if it is
missing or invalid. Configure the same stable value across replicas and
restarts.
Generate a value with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
and store it in the deployment secret manager; do not commit it. Every backend
replica must use the same stable key. Losing or rotating the key makes active
recovery records unreadable and can require endpoints to recover with their
previous credential after the 24-hour recovery window.

Apply the additive Prisma migration before deploying code that uses it. Recovery
secrets are encrypted with AES-256-GCM and erased after 24 hours; compact
operation-ID tombstones remain to prevent replay from creating a second
endpoint or rotating credentials again. Expired, unacknowledged rotations are
rolled back only if the endpoint still has the operation's credential version
and has not been revoked or retired.

The Windows agent retains an in-progress enrollment operation and its token
only in a DPAPI-protected, ACL-restricted sidecar until the issued endpoint
identity has been durably saved. It removes that sidecar after successful
persistence; it does not log the token.

## User JWT expiration

Set `JWT_EXPIRES_IN` to an explicit, finite positive duration of at least one
second (for example, `15m`). The backend rejects missing or invalid values at
startup; there is no fallback lifetime.

## Initial administrator provisioning

Public self-service registration is disabled. Dashboard users can be invited
through the organization invitation API. Issuance, listing, and revocation
require an authenticated organization administrator with the existing
`users:create` permission and an accepted `ORG_ADMIN` membership in the selected
organization; `SUPER_ADMIN` may select an explicit organization and may also
invite `ORG_ADMIN` or `SECURITY_ADMIN`. Organization administrators can invite
only `SECURITY_ANALYST`, `HELPDESK`, `AUDITOR`, or `VIEWER`. Invitations never
grant `SUPER_ADMIN`.

No email delivery integration is configured. The issuance response contains
the raw invitation token once; share it with the bound invitee securely out of
band. Tokens are stored only as SHA-256 hashes, expire after seven days, and
cannot be listed or retrieved again. An administrator can list and revoke
pending invitations. Acceptance requires the bound email and a new password
meeting the existing eight-character minimum, creates the user and
organization membership atomically, and returns a normal dashboard session.

Apply the dashboard invitation Prisma migration before deploying code that
uses these endpoints. Do not apply migrations to a database until its
disposable staging identity has been confirmed.

## Database migration preflight

Run `npm run db:preflight:static` from `backend` for a source-only check of the
PostgreSQL migration inventory, migration 9's canonical-organization and
endpoint-ownership safeguards, and the tenant-scoped endpoint identifier
migration. This command does not read `DATABASE_URL`, open a database
connection, or inspect live data.

The staging project reference has to be independently confirmed before any
live preflight or migration. Migration 9 preserves the canonical beta
organization ID `00000000-0000-0000-0000-000000000001` and slug `beta-default`,
leaves the exact existing organization unchanged, and aborts if either value
conflicts with a different organization. It also aborts if any endpoint has a
NULL `organizationId`; explicitly map each endpoint to its verified tenant
outside the migration before applying it. Do not assign orphan endpoints to
the default organization without confirming ownership. Also check for
duplicate normalized user and organization emails (`LOWER(BTRIM(email))`),
and any foreign-key or unique-key conflicts expected by the pending
migrations. Before applying the endpoint identifier migration, check for
invalid MAC addresses and collisions after trimming/case normalization within
each organization. The identifier migration aborts on unsafe preconditions
and normalizes only after validation.

Before running `npm run seed`, explicitly configure `INITIAL_ADMIN_EMAIL` and
`INITIAL_ADMIN_PASSWORD` for the intended database. The email must be valid.
The password must be at least 16 characters and include uppercase, lowercase,
numeric, and non-alphanumeric characters. Use a unique password generated and
stored in an approved password manager or secret manager; do not put it in
source control, command history, or logs. These values are required in every
environment; there is no development credential fallback.

The seed creates a SUPER_ADMIN only when none exists. Re-running it for the
same existing SUPER_ADMIN email is a no-op and does not change that user's
password or attributes. It refuses to modify a non-admin user with the
configured email or to create another SUPER_ADMIN under a different email.
Verify the target database before running the seed; never use production
credentials for local or staging setup.

## Dashboard authorization and organization lifecycle

`User.role` is used for global dashboard authorization, including the explicit
platform `SUPER_ADMIN` role. For tenant-scoped requests, the selected
organization's accepted `OrganizationMember` role is authoritative; permissions
from a user's global role or an older JWT do not grant tenant permissions.
`SUPER_ADMIN` may select an explicit organization, but tenant-scoped access is
still limited to organizations in `TRIAL` or `ACTIVE` status. `SUSPENDED`,
`ARCHIVED`, and deleted organizations are denied on tenant-scoped routes.
Platform administrators can still list non-deleted organizations and see their
status. There is currently no organization reactivation endpoint.

Dashboard JWT authentication reloads the account's current active/deleted
state and current global permissions on each request. Deactivating or deleting
a user therefore invalidates already-issued dashboard tokens on their next
request; inactive users also receive the same generic login failure as other
invalid credentials.

## Endpoint lifecycle and command support

General endpoint updates cannot change lifecycle status. Credential revocation
requires `devices:delete`, atomically revokes the device credential, and moves
the endpoint to `RETIRED`; retired endpoints cannot authenticate, heartbeat,
receive commands, or submit command results.

The Windows agent supports the allowlisted `GET_SYSTEM_INFO`, `process.list`,
`process.terminate`, and `powershell.run` commands. Process termination requires
a positive PID. PowerShell execution does not accept arbitrary scripts; only
`GET_WINDOWS_VERSION`, `GET_LAST_BOOT_TIME`, and `GET_MP_COMPUTER_STATUS`
operations are mapped to fixed scripts. Endpoint network isolation and
restore are not implemented by the agent: their API routes return HTTP 501,
record an unsuccessful audit event, and do not change endpoint status. Older
`ISOLATED` or `QUARANTINED` database markers are therefore shown as unverified;
they are not evidence of host or network enforcement. Genuine isolation
requires a separate Windows-specific implementation phase: define supported
Windows versions and the threat model; use a native, allowlisted network policy
mechanism rather than shell commands; preserve a recovery/management channel;
make apply and restore idempotent and recoverable across agent failure or
reboot; require human authorization; audit requested and agent-acknowledged
outcomes; and test actual traffic blocking and restoration on supported
Windows endpoints.

Command state transitions are `PENDING` to `RUNNING`, then to exactly one of
`COMPLETED`, `FAILED`, or `UNSUPPORTED`. Agent results must match the command
state and result shape; duplicate and replayed transitions are rejected.
`COMPLETED` records an accepted agent-reported success (including exit code 0
and output), not independent proof that an endpoint action occurred.

Commands may include an operation ID for replay-safe submission. Repeated
submissions return the original command record. Pending/running commands expire
after ten minutes; expired commands cannot transition to running or report
results.

## Public API rate limits

The backend applies fixed-window limits to user login/registration, invitation
acceptance, device enrollment, agent login, and credential rotation/recovery.
Excess requests receive HTTP 429 with a generic response and `Retry-After`.
Email, invitation token, enrollment token, endpoint ID, and operation ID
identifiers are normalized, combined with the direct peer IP where relevant,
and HMAC-obscured before they are used as in-memory keys. Raw credentials are
not used as keys or logged. Registration continues to return 403 within its
limit; an over-limit request receives 429.

The current store is in-memory and per Node.js process. It resets on restart,
does not coordinate across replicas, and therefore is not global protection.
The store interface is replaceable with a shared implementation later. Its
identifier-hashing key is process-local; a shared store would require a stable
secret shared by the backend instances. The in-memory store caps active keys
at 100,000, fails closed with 429 for new keys at capacity, and scans at most
256 entries during each scheduled cleanup pass.

Client IPs come only from the TCP peer address. Express proxy trust is
explicitly disabled and `X-Forwarded-For` is ignored. Behind a reverse proxy,
requests may therefore share the proxy's address and rate bucket; configure
rate limiting at a trusted edge or establish explicit trusted proxy CIDRs
before enabling forwarded-address handling. Do not rely on this per-instance
limiter for multi-instance protection.

## Health checks and production startup

`GET /api/health/live` is an unauthenticated liveness check. It returns
`{"status":"ok"}` without querying PostgreSQL. `GET /api/health/ready` performs
a read-only `SELECT 1` through Prisma and returns `{"status":"ready"}` when the
database is reachable. Database failures and checks taking longer than two
seconds return HTTP 503 with only `{"status":"unavailable"}`. Neither endpoint
returns infrastructure details or application data. Prisma connects lazily so
the application can start and report liveness/readiness while PostgreSQL is
temporarily unavailable.

Set `NODE_ENV` explicitly to `development`, `test`, or `production`. The
backend also requires a valid PostgreSQL `DATABASE_URL`, non-empty `JWT_SECRET`,
explicit finite `JWT_EXPIRES_IN`, and canonical base64
`AGENT_RECOVERY_ENCRYPTION_KEY` encoding exactly 32 bytes. Production requires
`JWT_SECRET` to be at least 32 UTF-8 bytes and requires an explicit,
comma-separated `ALLOWED_ORIGINS` list containing HTTPS origins only. Wildcard
origins and HTTP origins are rejected in production. In development, when
`ALLOWED_ORIGINS` is omitted, only the documented localhost origins are used.

AI recommendations are disabled until `AI_PROVIDER_API_KEY` and
`AI_PROVIDER_URL` are both configured. `AI_PROVIDER_MODEL` optionally selects
an OpenAI-compatible model name. The provider timeout is ten seconds. Responses
must contain a validated `recommendations` array and are never allowed to claim
that a scan or remediation occurred. Missing provider configuration returns a
clear disabled response with no fabricated recommendations.

The NestJS process listens for HTTP internally; production startup therefore
requires `TLS_TERMINATED_AT_TRUSTED_EDGE=true` as an explicit deployment
assertion. Set it only when a trusted ingress/reverse proxy terminates HTTPS and
the backend listener is not directly reachable from untrusted networks. The
assertion cannot verify network isolation by itself; enforce that boundary in
the deployment network policy. Do not forward credentials over an untrusted
HTTP connection.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
