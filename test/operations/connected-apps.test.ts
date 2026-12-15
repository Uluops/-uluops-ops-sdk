/**
 * P1a-0b (mcp-uluops-ai checklist v0.1.11, D6): `orgs.getConnectedApps` and
 * `orgs.setDelegatedAccess`, for the dashboard's org connected-apps page (P4b2).
 *
 * The server half (ops-api P3f2) does not exist yet, so the wire shape lives in
 * the fixtures below (settled 2026-12-14, see `src/types/connected-apps.ts`).
 * Assertions are on the OUTGOING REQUEST as nock sees it (method, path, strict
 * body) and on VALUES that survived the parse. `nock.isDone()` / pending mocks
 * prove a refusal happened before sending, not after.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import nock from 'nock';
import { ZodError } from 'zod';
import { ClientRefusedError } from '@uluops/sdk-core/errors';
import { OpsClient } from '../../src/client.js';
import { OpsHttpClient } from '../../src/http/http-client.js';
import * as orgOps from '../../src/operations/orgs.js';
import { InputValidationError } from '../../src/config/validators.js';
import { BASE_URL, TEST_API_KEY } from '../setup.js';

const USER_A = '00000000-0000-4000-8000-0000000000a1';
const USER_B = '00000000-0000-4000-8000-0000000000b2';

const connectedAppsBody = {
  data: {
    refusesDelegation: false,
    grants: [
      {
        member: { userId: USER_A, email: 'a@example.com', name: 'A', username: 'a' },
        clientName: 'Claude',
        scopes: ['read', 'write'],
        createdAt: '2026-12-01T10:00:00.000Z',
        lastUsedAt: '2026-12-14T09:00:00.000Z',
      },
      {
        // Never used; identity fields absent on the user row; a scope this SDK has never heard of.
        member: { userId: USER_B, email: null, name: null, username: null },
        clientName: 'Claude',
        scopes: ['read', 'some-future-scope'],
        createdAt: '2026-12-02T10:00:00.000Z',
        lastUsedAt: null,
      },
    ],
  },
  count: 2,
};

describe('orgs.getConnectedApps — GET /orgs/:slug/connected-apps', () => {
  let client: OpsHttpClient;
  beforeEach(() => { client = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY }); });
  afterEach(() => nock.cleanAll());

  it('GETs the path and returns the parsed data (never-used grant, unknown scope survive)', async () => {
    const scope = nock(BASE_URL).get('/orgs/acme/connected-apps').reply(200, connectedAppsBody);

    const result = await orgOps.getConnectedApps(client, 'acme');

    expect(scope.isDone()).toBe(true);
    expect(result.refusesDelegation).toBe(false);
    expect(result.grants.map(g => g.member.userId)).toEqual([USER_A, USER_B]);
    expect(result.grants[1]!.lastUsedAt).toBeNull();
    expect(result.grants[1]!.member.email).toBeNull();
    expect(result.grants[1]!.scopes).toEqual(['read', 'some-future-scope']);
  });

  it('encodes the slug: a "/" cannot reach another route', async () => {
    const scope = nock(BASE_URL).get('/orgs/acme%2Fmembers/connected-apps').reply(200, connectedAppsBody);

    await orgOps.getConnectedApps(client, 'acme/members');

    expect(scope.isDone()).toBe(true);
  });

  it('refuses a ".." slug before a request is built (sdk-core dot-segment check)', async () => {
    const scope = nock(BASE_URL).get(/.*/).reply(200, connectedAppsBody);

    await expect(orgOps.getConnectedApps(client, '..')).rejects.toBeInstanceOf(ClientRefusedError);

    expect(scope.isDone()).toBe(false);
  });

  it('refuses an empty slug before sending', async () => {
    const scope = nock(BASE_URL).get(/.*/).reply(200, connectedAppsBody);

    await expect(orgOps.getConnectedApps(client, '')).rejects.toBeInstanceOf(InputValidationError);

    expect(scope.isDone()).toBe(false);
  });

  it('rejects a response missing refusesDelegation', async () => {
    nock(BASE_URL).get('/orgs/acme/connected-apps').reply(200, { data: { grants: [] }, count: 0 });

    await expect(orgOps.getConnectedApps(client, 'acme')).rejects.toBeInstanceOf(ZodError);
  });

  it('sends the trimmed slug it validated', async () => {
    const scope = nock(BASE_URL).get('/orgs/acme/connected-apps').reply(200, connectedAppsBody);

    await orgOps.getConnectedApps(client, ' acme ');

    expect(scope.isDone()).toBe(true);
  });
});

describe('orgs.setDelegatedAccess — PUT /orgs/:slug/delegated-access', () => {
  let client: OpsHttpClient;
  beforeEach(() => { client = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY }); });
  afterEach(() => nock.cleanAll());

  it.each([true, false])('PUTs exactly {refused: %s} and returns the state after the write', async (refused) => {
    const scope = nock(BASE_URL)
      .put('/orgs/acme/delegated-access', (body) => JSON.stringify(body) === JSON.stringify({ refused }))
      .reply(200, { data: { refusesDelegation: refused } });

    const result = await orgOps.setDelegatedAccess(client, 'acme', refused);

    expect(scope.isDone()).toBe(true);
    expect(result).toEqual({ refusesDelegation: refused });
  });

  it.each([['the string "true"', 'true'], ['1', 1], ['undefined', undefined]])(
    'refuses %s for refused before sending',
    async (_label, value) => {
      const scope = nock(BASE_URL).put(/.*/).reply(200, { data: { refusesDelegation: true } });

      await expect(orgOps.setDelegatedAccess(client, 'acme', value as unknown as boolean))
        .rejects.toBeInstanceOf(InputValidationError);

      expect(scope.isDone()).toBe(false);
    },
  );

  it('refuses an empty slug before sending', async () => {
    const scope = nock(BASE_URL).put(/.*/).reply(200, { data: { refusesDelegation: true } });

    await expect(orgOps.setDelegatedAccess(client, '  ', true)).rejects.toBeInstanceOf(InputValidationError);

    expect(scope.isDone()).toBe(false);
  });

  it('sends the trimmed slug it validated', async () => {
    const scope = nock(BASE_URL).put('/orgs/acme/delegated-access').reply(200, { data: { refusesDelegation: true } });

    await orgOps.setDelegatedAccess(client, 'acme ', true);

    expect(scope.isDone()).toBe(true);
  });

  it('encodes the slug', async () => {
    const scope = nock(BASE_URL).put('/orgs/a%2Fb/delegated-access').reply(200, { data: { refusesDelegation: true } });

    await orgOps.setDelegatedAccess(client, 'a/b', true);

    expect(scope.isDone()).toBe(true);
  });
});

describe('OpsClient.orgs wiring', () => {
  afterEach(() => nock.cleanAll());

  it('client.orgs.getConnectedApps and setDelegatedAccess reach their routes', async () => {
    const client = new OpsClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY });
    const get = nock(BASE_URL).get('/orgs/acme/connected-apps').reply(200, connectedAppsBody);
    const put = nock(BASE_URL)
      .put('/orgs/acme/delegated-access', (body) => JSON.stringify(body) === JSON.stringify({ refused: true }))
      .reply(200, { data: { refusesDelegation: true } });

    const apps = await client.orgs.getConnectedApps('acme');
    const state = await client.orgs.setDelegatedAccess('acme', true);

    expect(get.isDone() && put.isDone()).toBe(true);
    expect(apps.grants).toHaveLength(2);
    expect(state.refusesDelegation).toBe(true);
  });

  it('a schema mismatch through the client carries response context, as sibling org ops do', async () => {
    const client = new OpsClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY });
    nock(BASE_URL).get('/orgs/acme/connected-apps').reply(200, { data: { grants: [] }, count: 0 });

    const err = await client.orgs.getConnectedApps('acme').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ZodError);
    expect(err).toHaveProperty('responseContext');
  });
});
