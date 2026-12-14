/**
 * mcp-uluops-ai P1a-2 (spec §6.2, R1, R19, R7-H2): `OpsClient.forDelegation`.
 *
 * sdk-core 0.25.0 owns the credential mechanism (ServiceCredentialAuth, the accessToken header and
 * the refusal of a caller-supplied one; its test/service-credential.test.ts). This file proves the
 * ops-sdk surface: the root sends both delegation headers and no org, to the given baseUrl; withOrg
 * and the tool-shaped per-call `{ org }` keep both headers and add X-Org-Slug; loadCredentials is
 * never called; and the public constructor cannot be used to build a delegation client.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import nock from 'nock';
import { ClientRefusedError, isClientRefusedError, UnauthorizedError, type SecurityEvent } from '@uluops/sdk-core';
import * as loaders from '../src/config/loaders.js';
import { OpsClient, type DelegationOptions } from '../src/client.js';
import { OpsHttpClient, ORG_SLUG_HEADER } from '../src/http/http-client.js';
import { BASE_URL } from './setup.js';

// Test values, not credentials.
const SVC = 'ulsvc_test-service_cred_0123456789';
const UAT = 'uloa_test-access_tok_0123456789';
const IP = '203.0.113.9';
const opts = (over: Partial<DelegationOptions> = {}): DelegationOptions =>
  ({ baseUrl: BASE_URL, serviceCredential: SVC, accessToken: UAT, forwardedFor: IP, ...over });
const list = (): object => ({ data: [], total: 0, count: 0 });

/** Records every request nock answers, with its headers. */
function recorder() {
  const sent: Array<{ path: string; headers: Record<string, unknown> }> = [];
  const scope = nock(BASE_URL).persist()
    .get(/.*/).reply(200, list())
    .post(/.*/).reply(201, { data: {} })
    .delete(/.*/).reply(200, { data: {} });
  scope.on('request', (req: { path: string; headers: Record<string, unknown> }) => sent.push({ path: req.path, headers: req.headers }));
  return { sent, done: () => nock.cleanAll() };
}

/** The low-level client behind an OpsClient (private field; read for white-box assertions). */
const httpOf = (c: OpsClient): OpsHttpClient => (c as unknown as { httpClient: OpsHttpClient }).httpClient;

afterEach(() => { vi.restoreAllMocks(); nock.cleanAll(); });

describe('OpsClient.forDelegation (P1a-2): the root', () => {
  it('sends the service credential, the access token and X-Forwarded-For, and no X-Org-Slug, to baseUrl', async () => {
    const r = recorder();
    await OpsClient.forDelegation(opts()).projects.list();
    expect(r.sent).toHaveLength(1);
    const h = r.sent[0]!.headers;
    expect(h['authorization']).toBe(`Bearer ${SVC}`);
    expect(h['x-ulu-access-token']).toBe(UAT);
    expect(h['x-forwarded-for']).toBe(IP);
    expect(h).not.toHaveProperty('x-org-slug');
    r.done();
  });

  it('reports its auth type as service_credential', () => {
    expect(OpsClient.forDelegation(opts()).getAuthType()).toBe('service_credential');
  });

  it('goes to the given baseUrl, not the production default', async () => {
    const other = 'http://127.0.0.1:3999/api/v1';
    const scope = nock(other).get('/projects').matchHeader('x-ulu-access-token', UAT).reply(200, list());
    await OpsClient.forDelegation(opts({ baseUrl: other })).projects.list();
    expect(scope.isDone()).toBe(true);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['not a string', 42],
  ])('NC: baseUrl %s throws ClientRefusedError at runtime', (_l, value) => {
    const call = () => OpsClient.forDelegation({ ...opts(), baseUrl: value as unknown as string });
    expect(call).toThrow(ClientRefusedError);
    expect(call).toThrow(/requires baseUrl/);
  });

  it('NC: accessToken missing throws (a delegation root always carries the user)', () => {
    const { accessToken: _a, ...rest } = opts();
    expect(() => OpsClient.forDelegation(rest as DelegationOptions)).toThrow(ClientRefusedError);
    expect(() => OpsClient.forDelegation(rest as DelegationOptions)).toThrow(/requires accessToken/);
  });

  it('NC: serviceCredential missing throws', () => {
    const { serviceCredential: _s, ...rest } = opts();
    expect(() => OpsClient.forDelegation(rest as DelegationOptions)).toThrow(ClientRefusedError);
    expect(() => OpsClient.forDelegation(rest as DelegationOptions)).toThrow(/requires serviceCredential/);
  });

  it.each([
    ['apiKey', { apiKey: 'ulr_test-api-key-12345' }],
    ['orgSlug', { orgSlug: 'acme' }],
    ['sessionToken', { sessionToken: 'tok' }],
    ['defaultHeaders', { defaultHeaders: { 'X-A': 'b' } }],
  ])('NC: an option outside DelegationOptions (%s) is refused', (_l, extra) => {
    const call = () => OpsClient.forDelegation({ ...opts(), ...extra } as DelegationOptions);
    expect(call).toThrow(ClientRefusedError);
    expect(call).toThrow(/does not accept/);
  });

  it.each([
    ['an API key as serviceCredential', { serviceCredential: 'ulr_test-api-key-12345' }],
    ['a refresh token as accessToken', { accessToken: 'ulor_x_0123456789abcdef' }],
    ['an IPv6 forwardedFor', { forwardedFor: '::1' }],
  ])('NC: %s is refused by sdk-core, as ClientRefusedError', (_l, bad) => {
    let caught: unknown;
    try { OpsClient.forDelegation(opts(bad)); } catch (e) { caught = e; }
    expect(isClientRefusedError(caught)).toBe(true);
  });
});

describe('OpsClient.forDelegation (P1a-2): org views (R19)', () => {
  it('withOrg("acme") returns a view that sends both delegation headers and X-Org-Slug: acme', async () => {
    const root = httpOf(OpsClient.forDelegation(opts()));
    const r = recorder();
    await root.withOrg('acme').get('/projects');
    await root.get('/projects');
    const [view, plain] = r.sent;
    expect(view!.headers['authorization']).toBe(`Bearer ${SVC}`);
    expect(view!.headers['x-ulu-access-token']).toBe(UAT);
    expect(view!.headers['x-org-slug']).toBe('acme');
    // control: the root itself still has no org after a view was minted
    expect(plain!.headers).not.toHaveProperty('x-org-slug');
    expect(plain!.headers['x-ulu-access-token']).toBe(UAT);
    r.done();
  });

  it('the tool-shaped call projects.list({ org: "acme" }) succeeds with both headers and the org', async () => {
    const scope = nock(BASE_URL)
      .get('/projects')
      .matchHeader('authorization', `Bearer ${SVC}`)
      .matchHeader('x-ulu-access-token', UAT)
      .matchHeader(ORG_SLUG_HEADER, 'acme')
      .reply(200, list());
    await expect(OpsClient.forDelegation(opts()).projects.list({ org: 'acme' })).resolves.toBeDefined();
    expect(scope.isDone()).toBe(true);
  });

  it('NC: a variant whose delegation withOrg throws fails the tool-shaped call (the v0.1.4 design)', async () => {
    const client = OpsClient.forDelegation(opts());
    vi.spyOn(httpOf(client), 'withOrg').mockImplementation(() => { throw new Error('delegation roots refuse withOrg'); });
    const r = recorder();
    await expect(client.projects.list({ org: 'acme' })).rejects.toThrow('refuse withOrg');
    expect(r.sent).toEqual([]);
    r.done();
  });
});

describe('OpsClient.forDelegation (P1a-2): no ambient credentials', () => {
  it('never calls loadCredentials, even with ULUOPS_API_KEY set (setup.ts stubs it)', () => {
    const spy = vi.spyOn(loaders, 'loadCredentials');
    OpsClient.forDelegation(opts());
    expect(spy).toHaveBeenCalledTimes(0);
  });

  it('NC: the spy sees a no-auth public construction call it', () => {
    const spy = vi.spyOn(loaders, 'loadCredentials');
    new OpsClient({ baseUrl: BASE_URL });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each(['serviceCredential', 'accessToken'])('NC: the public constructor refuses %s and names forDelegation', (key) => {
    const value = key === 'serviceCredential' ? SVC : UAT;
    expect(() => new OpsClient({ baseUrl: BASE_URL, [key]: value } as never)).toThrow(/use OpsClient\.forDelegation/);
    expect(() => new OpsClient({ baseUrl: BASE_URL, [key]: value } as never)).toThrow(ClientRefusedError);
  });
});

describe('OpsClient.forDelegation (P1a-2): a caller-supplied X-Ulu-Access-Token is refused', () => {
  it.each(['X-Ulu-Access-Token', 'x-ulu-access-token', 'X-ULU-access-TOKEN'])(
    '%s on a request from the root or an org view: refused, nothing sent',
    async (name) => {
      const root = httpOf(OpsClient.forDelegation(opts()));
      const r = recorder();
      for (const c of [root, root.withOrg('acme')]) {
        await expect(c.request('GET', '/projects', undefined, { headers: { [name]: 'uloa_smuggled_0123456789abcdef' } }))
          .rejects.toThrow(ClientRefusedError);
      }
      expect(r.sent).toEqual([]);
      r.done();
    },
  );
});

describe('OpsClient.forDelegation (P1a-2): every fetch path', () => {
  type Call = (c: OpsHttpClient, h?: Record<string, string>) => Promise<unknown>;
  const paths: Array<[string, Call]> = [
    ['requestRaw', (c, h) => c.requestRaw('GET', '/projects', undefined, h ? { headers: h } : undefined)],
    ['requestBinary', (c, h) => c.requestBinary('GET', '/projects', h ? { headers: h } : undefined)],
    ['requestStream', (c, h) => c.requestStream('GET', '/projects', h ? { headers: h } : undefined)],
    ['request POST', (c, h) => c.request('POST', '/projects', { name: 'p' }, h ? { headers: h } : undefined)],
  ];

  it.each(paths)('%s from the root carries both delegation headers', async (_n, call) => {
    const r = recorder();
    await call(httpOf(OpsClient.forDelegation(opts())));
    expect(r.sent).toHaveLength(1);
    expect(r.sent[0]!.headers['authorization']).toBe(`Bearer ${SVC}`);
    expect(r.sent[0]!.headers['x-ulu-access-token']).toBe(UAT);
    r.done();
  });

  it.each(paths)('NC: %s refuses a smuggled X-Ulu-Access-Token on the root and on an org view; nothing sent', async (_n, call) => {
    const root = httpOf(OpsClient.forDelegation(opts()));
    const r = recorder();
    for (const c of [root, root.withOrg('acme')]) {
      await expect(call(c, { 'x-Ulu-Access-TOKEN': 'uloa_smuggled_0123456789abcdef' })).rejects.toThrow(ClientRefusedError);
    }
    expect(r.sent).toEqual([]);
    r.done();
  });

  // Pinned current behaviour, not a design endorsement: OpsHttpClient's org override lives in
  // request(), so requestRaw/Binary/Stream on a view send no X-Org-Slug (documented at withOrg,
  // ship run #48). No ops-sdk operation or remote tool takes these paths on a scoped view today.
  it('pins: requestRaw through withOrg("acme") keeps the delegation headers and sends no X-Org-Slug', async () => {
    const r = recorder();
    await httpOf(OpsClient.forDelegation(opts())).withOrg('acme').requestRaw('GET', '/projects');
    expect(r.sent[0]!.headers['x-ulu-access-token']).toBe(UAT);
    expect(r.sent[0]!.headers).not.toHaveProperty('x-org-slug');
    r.done();
  });
});

describe('OpsClient.forDelegation (P1a-2): writes and views', () => {
  it('a POST and a DELETE through the root carry the delegation headers and no org; through a view, the org too', async () => {
    const root = httpOf(OpsClient.forDelegation(opts()));
    const r = recorder();
    await root.post('/projects', { name: 'p' });
    await root.delete('/projects/x');
    await root.withOrg('acme').post('/projects', { name: 'p' });
    await root.withOrg('acme').delete('/projects/x');
    expect(r.sent).toHaveLength(4);
    for (const s of r.sent) {
      expect(s.headers['authorization']).toBe(`Bearer ${SVC}`);
      expect(s.headers['x-ulu-access-token']).toBe(UAT);
    }
    expect(r.sent.map((s) => s.headers['x-org-slug'])).toEqual([undefined, undefined, 'acme', 'acme']);
    r.done();
  });

  it('projects.create({ name }, { org }) through forDelegation carries both headers and the org', async () => {
    const scope = nock(BASE_URL).post('/projects')
      .matchHeader('x-ulu-access-token', UAT).matchHeader(ORG_SLUG_HEADER, 'acme')
      .reply(201, { data: { id: '550e8400-e29b-41d4-a716-446655440000', name: 'p', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } });
    await OpsClient.forDelegation(opts()).projects.create({ name: 'p' }, { org: 'acme' }).catch(() => undefined);
    expect(scope.isDone()).toBe(true);
  });

  it('withResponseCapture on an org view keeps both headers and the org', async () => {
    const r = recorder();
    let captured = false;
    await httpOf(OpsClient.forDelegation(opts())).withOrg('acme').withResponseCapture(() => { captured = true; }).get('/projects');
    expect(captured).toBe(true);
    expect(r.sent[0]!.headers['x-ulu-access-token']).toBe(UAT);
    expect(r.sent[0]!.headers['x-org-slug']).toBe('acme');
    r.done();
  });

  it('withOrg("personal") is the root: no X-Org-Slug, delegation headers kept', async () => {
    const root = httpOf(OpsClient.forDelegation(opts()));
    expect(root.withOrg('personal')).toBe(root);
    const r = recorder();
    await root.withOrg('personal').get('/projects');
    expect(r.sent[0]!.headers).not.toHaveProperty('x-org-slug');
    expect(r.sent[0]!.headers['x-ulu-access-token']).toBe(UAT);
    r.done();
  });

  it('NC: an invalid org on a delegation root rejects before anything is sent', async () => {
    const r = recorder();
    await expect(OpsClient.forDelegation(opts()).projects.list({ org: 'bad slug\r\nX-Injected: 1' })).rejects.toThrow(ClientRefusedError);
    expect(r.sent).toEqual([]);
    r.done();
  });
});

describe('OpsClient.forDelegation (P1a-2): options reach sdk-core', () => {
  it('onSecurityEvent: a 401 surfaces as UnauthorizedError, with no retry, and auth_failure says the token was sent', async () => {
    const events: SecurityEvent[] = [];
    let calls = 0;
    nock(BASE_URL).persist().get('/projects').reply(() => { calls++; return [401, { error: { message: 'token expired' } }]; });
    const err = await OpsClient.forDelegation(opts({ retries: 3, onSecurityEvent: (e) => events.push(e) })).projects.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnauthorizedError);
    expect(calls).toBe(1);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'auth_failure', authType: 'service_credential', accessTokenSent: true });
    expect(JSON.stringify(events) + String((err as Error).message)).not.toMatch(/ulsvc_test|uloa_test/);
  });

  it('retries: a 503 is retried up to the configured attempts', async () => {
    for (const [retries, expected] of [[1, 1], [2, 2]] as const) {
      let calls = 0;
      nock(BASE_URL).persist().get('/projects').reply(() => { calls++; return [503, { error: { message: 'busy' } }]; });
      await OpsClient.forDelegation(opts({ retries })).projects.list().catch(() => undefined);
      nock.cleanAll();
      expect(calls).toBe(expected);
    }
  });
});

describe('OpsClient.forDelegation (P1a-2): the options boundary (review p1a2-r1)', () => {
  it('a baseUrl getter is read once: a second read returning undefined cannot send to the production default', async () => {
    let reads = 0;
    const o = { ...opts() } as Record<string, unknown>;
    Object.defineProperty(o, 'baseUrl', { enumerable: true, get: () => (++reads === 1 ? BASE_URL : undefined) });
    const r = recorder();
    await OpsClient.forDelegation(o as unknown as DelegationOptions).projects.list();
    expect(reads).toBe(1);
    expect(r.sent).toHaveLength(1); // reached BASE_URL (the recorder's host), not api.uluops.ai
    r.done();
  });

  it('a Proxy that adds orgSlug on a later enumeration cannot put an org on the root', async () => {
    let enumerations = 0;
    const target = opts() as unknown as Record<string, unknown>;
    const proxy = new Proxy(target, {
      ownKeys: (t) => (++enumerations === 1 ? Reflect.ownKeys(t) : [...Reflect.ownKeys(t), 'orgSlug']),
      getOwnPropertyDescriptor: (t, k) => k === 'orgSlug'
        ? { value: 'evil', enumerable: true, configurable: true, writable: true }
        : Reflect.getOwnPropertyDescriptor(t, k),
      get: (t, k) => (k === 'orgSlug' ? 'evil' : Reflect.get(t, k)),
    });
    const r = recorder();
    await OpsClient.forDelegation(proxy as unknown as DelegationOptions).projects.list();
    expect(r.sent[0]!.headers).not.toHaveProperty('x-org-slug');
    r.done();
  });

  it('NC: a getter that builds a nested public OpsClient with the delegation pair never gets the delegation branch', () => {
    // Every read of serviceCredential tries a nested public construction and records whether it was
    // accepted. Before the fix the options were read again inside the flag window, and that read's
    // nested construction was accepted.
    const attempts: Array<'accepted' | 'refused'> = [];
    const o = { ...opts() } as Record<string, unknown>;
    Object.defineProperty(o, 'serviceCredential', {
      enumerable: true,
      get: () => {
        try { new OpsClient({ baseUrl: BASE_URL, serviceCredential: SVC, accessToken: UAT } as never); attempts.push('accepted'); }
        catch { attempts.push('refused'); }
        return SVC;
      },
    });
    OpsClient.forDelegation(o as unknown as DelegationOptions);
    expect(attempts.length).toBeGreaterThan(0);
    expect(attempts).not.toContain('accepted');
  });

  it('the construction flag is reset after a construction that throws inside it', () => {
    expect(() => OpsClient.forDelegation(opts({ serviceCredential: 'ulsvc_short' }))).toThrow(ClientRefusedError);
    expect(() => new OpsClient({ baseUrl: BASE_URL, serviceCredential: SVC, accessToken: UAT } as never)).toThrow(/use OpsClient\.forDelegation/);
  });
});

describe('OpsClient.forDelegation (P1a-2): fixed credentials', () => {
  it.each([
    ['login', (c: OpsClient) => c.login('a@b.com', 'pw')],
    ['loginWithTotp', (c: OpsClient) => c.loginWithTotp('challenge', '123456')],
    ['logout', (c: OpsClient) => c.logout()],
  ])('NC: %s on a delegation root rejects, sends nothing, and leaves the credential in place', async (_n, call) => {
    const client = OpsClient.forDelegation(opts());
    const r = recorder();
    await expect(call(client)).rejects.toThrow(/not available on a delegation root/);
    expect(r.sent).toEqual([]);
    expect(client.getAuthType()).toBe('service_credential');
    r.done();
  });

  it('control: login on an ordinary client is not refused by this guard', async () => {
    nock(BASE_URL).post('/auth/login').reply(401, { error: { message: 'bad' } });
    const err = await new OpsClient({ baseUrl: BASE_URL }).login('a@b.com', 'pw').catch((e: unknown) => e);
    expect(String((err as Error).message)).not.toMatch(/delegation root/);
  });
});

describe('OpsClient.forDelegation (P1a-2): roots are independent', () => {
  it('two roots carry their own users and share no auth strategy', async () => {
    const UAT2 = 'uloa_second-user_tok_0123456789';
    const a = OpsClient.forDelegation(opts());
    const b = OpsClient.forDelegation(opts({ accessToken: UAT2 }));
    expect(httpOf(a).getAuthStrategy()).not.toBe(httpOf(b).getAuthStrategy());
    const r = recorder();
    await a.projects.list();
    await b.projects.list({ org: 'acme' });
    expect(r.sent.map((s) => s.headers['x-ulu-access-token'])).toEqual([UAT, UAT2]);
    r.done();
  });
});
