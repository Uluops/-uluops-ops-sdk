/**
 * mcp-uluops-ai P1a-0-1 (spec §6.2): `forwardedFor` on `OpsClient`.
 *
 * sdk-core 0.24.0 owns the mechanism (validation, the X-Forwarded-For default header, the refusal of a
 * per-request one on all four fetch paths; its test/forwarded-for.test.ts). What this file proves is
 * that ops-sdk's surfaces carry it: the public constructor, an org-scoped `withOrg` view (a
 * prototype-chained object, so a header that lived on the wrong layer would vanish there), and the
 * construction-time refusal reaching an `OpsClient` caller. Every assertion is on the request nock
 * sees; `badheaders` proves absence.
 */
import { describe, it, expect } from 'vitest';
import nock from 'nock';
import { isClientRefusedError } from '@uluops/sdk-core';
import { OpsClient } from '../src/client.js';
import { OpsHttpClient, ORG_SLUG_HEADER } from '../src/http/http-client.js';
import { BASE_URL, TEST_API_KEY, createMockProject } from './setup.js';

const IP = '203.0.113.9';
const project = (): object => ({ data: createMockProject({ name: 'p' }) });
const list = (): object => ({ data: [], total: 0, count: 0 });

describe('OpsClient forwardedFor (P1a-0-1)', () => {
  it('sends the configured address as X-Forwarded-For', async () => {
    const scope = nock(BASE_URL).get('/projects').matchHeader('x-forwarded-for', IP).reply(200, list());
    await new OpsClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP }).projects.list();
    expect(scope.isDone()).toBe(true);
  });

  it('sends it on a write too', async () => {
    const scope = nock(BASE_URL).post('/projects').matchHeader('x-forwarded-for', IP).reply(201, project());
    await new OpsClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP }).projects.create({ name: 'p' });
    expect(scope.isDone()).toBe(true);
  });

  it('sends it through a per-call org (withOrg view), beside X-Org-Slug', async () => {
    const scope = nock(BASE_URL)
      .get('/projects')
      .matchHeader('x-forwarded-for', IP)
      .matchHeader(ORG_SLUG_HEADER, 'ulu-labs')
      .reply(200, list());
    await new OpsClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP }).projects.list({ org: 'ulu-labs' });
    expect(scope.isDone()).toBe(true);
  });

  it('sends it from a withOrg view of the low-level client', async () => {
    const root = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP });
    const scope = nock(BASE_URL).get('/projects').matchHeader('x-forwarded-for', IP).reply(200, list());
    await root.withOrg('ulu-labs').get('/projects');
    expect(scope.isDone()).toBe(true);
  });

  // requestRaw/requestBinary/requestStream bypass the view's `request` override (they skip X-Org-Slug
  // on a view, see withOrg), so the header reaches them only through the root's defaultHeaders read via
  // the prototype. Pin it (review run, code-auditor + test-architect).
  it.each([
    ['requestRaw', (c: OpsHttpClient) => c.requestRaw('GET', '/projects')],
    ['requestBinary', (c: OpsHttpClient) => c.requestBinary('GET', '/projects')],
    ['requestStream', (c: OpsHttpClient) => c.requestStream('GET', '/projects')],
  ] as const)('sends it from a withOrg view through %s', async (_name, call) => {
    const root = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP });
    const scope = nock(BASE_URL).get('/projects').matchHeader('x-forwarded-for', IP).reply(200, list());
    await call(root.withOrg('ulu-labs'));
    expect(scope.isDone()).toBe(true);
  });

  it('sends no X-Forwarded-For without the field', async () => {
    const scope = nock(BASE_URL, { badheaders: ['x-forwarded-for'] }).get('/projects').reply(200, list());
    await new OpsClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY }).projects.list();
    expect(scope.isDone()).toBe(true);
  });

  it.each(['2001:db8::1', 'not-an-ip', '203.0.113.9, 10.0.0.1', '', '256.1.1.1'])(
    'refuses %j at construction with a ClientRefusedError',
    (v) => {
      let caught: unknown;
      try {
        new OpsClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, forwardedFor: v });
      } catch (e) {
        caught = e;
      }
      expect(isClientRefusedError(caught)).toBe(true);
      expect((caught as Error).message).toBe('Invalid forwardedFor: must be a dotted-quad IPv4 address');
    },
  );

  it('refuses a per-request X-Forwarded-For before sending, even with the field set', async () => {
    const sent: string[] = [];
    const scope = nock(BASE_URL).persist().get(/.*/).reply(200, list());
    scope.on('request', (req: { path: string }) => sent.push(req.path));
    const root = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, forwardedFor: IP });
    const err = await root.request('GET', '/projects', undefined, { headers: { 'x-forwarded-for': '198.51.100.7' } }).catch((e: unknown) => e);
    expect(isClientRefusedError(err)).toBe(true);
    expect(sent).toEqual([]);
    // Control: the recorder fills when a request is sent, so the empty list above means "not sent".
    await root.request('GET', '/projects');
    expect(sent).toEqual(['/api/v1/projects']);
    nock.cleanAll();
  });
});
