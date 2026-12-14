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
import { ClientRefusedError, isClientRefusedError } from '@uluops/sdk-core';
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
  const scope = nock(BASE_URL).persist().get(/.*/).reply(200, list()).post(/.*/).reply(201, { data: {} });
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
  ])('NC: baseUrl %s throws at runtime', (_l, value) => {
    expect(() => OpsClient.forDelegation({ ...opts(), baseUrl: value as unknown as string })).toThrow(/requires baseUrl/);
  });

  it('NC: accessToken missing throws (a delegation root always carries the user)', () => {
    const { accessToken: _a, ...rest } = opts();
    expect(() => OpsClient.forDelegation(rest as DelegationOptions)).toThrow(/requires accessToken/);
  });

  it('NC: serviceCredential missing throws', () => {
    const { serviceCredential: _s, ...rest } = opts();
    expect(() => OpsClient.forDelegation(rest as DelegationOptions)).toThrow(/requires serviceCredential/);
  });

  it.each([
    ['apiKey', { apiKey: 'ulr_test-api-key-12345' }],
    ['orgSlug', { orgSlug: 'acme' }],
    ['sessionToken', { sessionToken: 'tok' }],
    ['defaultHeaders', { defaultHeaders: { 'X-A': 'b' } }],
  ])('NC: an option outside DelegationOptions (%s) is refused', (_l, extra) => {
    expect(() => OpsClient.forDelegation({ ...opts(), ...extra } as DelegationOptions)).toThrow(/does not accept/);
  });

  it('NC: malformed credentials are refused by sdk-core, as ClientRefusedError', () => {
    for (const bad of [{ serviceCredential: 'ulr_test-api-key-12345' }, { accessToken: 'ulor_x_0123456789abcdef' }, { forwardedFor: '::1' }]) {
      let caught: unknown;
      try { OpsClient.forDelegation(opts(bad)); } catch (e) { caught = e; }
      expect(isClientRefusedError(caught)).toBe(true);
    }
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
