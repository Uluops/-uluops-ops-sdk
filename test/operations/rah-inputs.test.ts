/**
 * analytics.getRahInputs (tier-rate-limits checklist D-sdk-rah, 7.5.0; D-sdk-rah-2, 7.6.0).
 *
 * The fixtures are bodies the ROUTE produced, gzip saved as served, from ops-api's own route test
 * T1 (`rah-inputs-route.test.ts`) against a private MySQL 8.4. Synthetic test data, so they can live
 * in a public package. Not built from this SDK's field list: a self-consistent fixture cannot show
 * that the schema keeps what the server sends.
 * - `rah-inputs-v2-route.json.gz` (version 2, read since 7.6.0): ops-api `95785216`, the deployed
 *   D-api-rah-3 build, with `?inputsVersion=2`.
 * - `rah-inputs-route.json.gz` (version 1, read by 7.5.0): ops-api `6c01e8e3`. Kept to show that
 *   7.6.0 refuses a version-1 body by name.
 *
 * Negative controls (recorded in the tier-rate-limits D-sdk-rah and D-sdk-rah-2 evidence): drop the
 * inputsVersion check and the version tests fail (a ZodError arrives, not RahInputsVersionError);
 * make the agentPerformance row `.passthrough()` and the extra-field test parses.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import nock from 'nock';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { OpsHttpClient } from '../../src/http/http-client.js';
import * as analyticsOps from '../../src/operations/analytics.js';
import { RahInputsVersionError, RateLimitError, ValidationError } from '../../src/errors/errors.js';
import { BASE_URL, TEST_API_KEY } from '../setup.js';

type Row = Record<string, unknown>;
type Body = { data: Row & { issues: Row[]; runs: Row[]; agentPerformance: Row[]; latestRuns: Array<Row & { run: Row; agents: Row[]; recommendations: Row[] }>; projects: Row[] } };

const GZ = readFileSync(new URL('../fixtures/wire/rah-inputs-v2-route.json.gz', import.meta.url));
const GZ_V1 = readFileSync(new URL('../fixtures/wire/rah-inputs-route.json.gz', import.meta.url));
const wire = (): Body => JSON.parse(gunzipSync(GZ).toString('utf8')) as Body;
const PATH = '/analytics/rah/inputs';
const Q = { inputsVersion: '2' };
/** Every interceptor requires exactly `?inputsVersion=2`: a request without it, or with more, matches none. */
const route = () => nock(BASE_URL).get(PATH).query(Q);

describe('analytics.getRahInputs (route-produced wire body)', () => {
  let client: OpsHttpClient;
  beforeEach(() => {
    nock.cleanAll();
    client = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, retries: 1 });
  });

  it('control: the fixture is the route\'s body: version 2, every member populated, nulls present', () => {
    const d = wire().data;
    expect(d['inputsVersion']).toBe(2);
    expect(Object.keys(d)).toEqual(['asOf', 'inputsVersion', 'projects', 'latestRuns', 'agentPerformance', 'runs', 'issues']);
    expect(d.agentPerformance.length).toBeGreaterThan(0);
    expect(Object.keys(d.agentPerformance[0]!)).toEqual(['name', 'totalRuns', 'averageScore', 'passRate', 'totalIssuesFound']);
    expect(d.projects.length).toBeGreaterThan(0);
    expect(d.latestRuns.length).toBeGreaterThan(0);
    expect(d.latestRuns[0]!.agents.length).toBeGreaterThan(0);
    expect(d.latestRuns[0]!.recommendations.length).toBeGreaterThan(0);
    expect(d.runs.length).toBeGreaterThan(0);
    expect(d.issues.length).toBeGreaterThan(0);
    expect(Object.values(d.issues[0]!)).toContain(null);
  });

  it('a gzip body parses to every field, nothing stripped', async () => {
    route().reply(200, GZ, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' });
    const got = await analyticsOps.getRahInputs(client);
    expect(JSON.parse(JSON.stringify(got))).toEqual(wire().data);
  });

  it('every field the OpenAPI marks nullable accepts null', async () => {
    const body = wire();
    const run = body.data.runs[0]!;
    run['allGatesPassed'] = null; run['averageScore'] = null;
    const agent = body.data.latestRuns[0]!.agents[0]!;
    for (const k of ['score', 'maxScore', 'model', 'inputTokens', 'outputTokens', 'cacheCreationTokens', 'cacheReadTokens', 'totalEffectiveTokens', 'durationMs']) agent[k] = null;
    const issue = body.data.issues[0]!;
    const ap = body.data.agentPerformance[0]!;
    ap['averageScore'] = null; ap['passRate'] = null;
    for (const k of ['severity', 'failureCode', 'failureDomain', 'failureMode', 'failureSeverityCode', 'category', 'agent', 'type', 'filePath', 'lineNumber', 'firstSeenRunId', 'lastSeenRunId', 'resolvedAt']) issue[k] = null;
    route().reply(200, body);
    const got = await analyticsOps.getRahInputs(client);
    expect(got.runs[0]!.allGatesPassed).toBeNull();
    expect(got.latestRuns[0]!.agents[0]!.score).toBeNull();
    expect(got.issues[0]!.resolvedAt).toBeNull();
    expect(got.agentPerformance[0]!.averageScore).toBeNull();
    expect(got.agentPerformance[0]!.passRate).toBeNull();
  });

  it('the request carries inputsVersion=2 and nothing else', async () => {
    let seen: string | undefined;
    const full = `${new URL(BASE_URL).pathname}${PATH}`;
    nock(BASE_URL).get((uri) => { seen = uri; return uri.startsWith(full); }).reply(200, wire());
    await analyticsOps.getRahInputs(client);
    expect(seen).toBe(`${full}?inputsVersion=2`);
  });

  it('an agentPerformance row with an extra field throws (the row is strict)', async () => {
    const body = wire();
    body.data.agentPerformance[0]!['passMark'] = 80;
    route().reply(200, body);
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow(/passMark/);
  });

  it.each(['name', 'totalRuns', 'averageScore', 'passRate', 'totalIssuesFound'])('an agentPerformance row missing %s throws', async (k) => {
    const body = wire();
    delete body.data.agentPerformance[0]![k];
    route().reply(200, body);
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow(new RegExp(k));
  });

  it('a body without agentPerformance throws', async () => {
    const body = wire();
    delete (body.data as Row)['agentPerformance'];
    route().reply(200, body);
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow(/agentPerformance/);
  });

  it('a version-1 body the route produced throws RahInputsVersionError naming 1', async () => {
    route().reply(200, GZ_V1, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' });
    const err = await analyticsOps.getRahInputs(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RahInputsVersionError);
    expect((err as RahInputsVersionError).received).toBe(1);
    expect((err as RahInputsVersionError).expected).toBe(2);
    expect((err as Error).message).toContain('inputsVersion 1');
  });

  it('an ops-api without version 2 answers 400, and that is a ValidationError, not a fallback', async () => {
    route().reply(400, { error: { message: 'Validation failed', code: 'VALIDATION_ERROR', errors: [{ path: 'inputsVersion', message: 'Unrecognized key' }] } });
    const err = await analyticsOps.getRahInputs(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).statusCode).toBe(400);
  });

  it('a row missing a required field throws (the schema declares every member)', async () => {
    const body = wire();
    delete body.data.issues[0]!['title'];
    route().reply(200, body);
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow(/title/);
  });

  it.each([[1], [3], [0], ['2'], [undefined]])('inputsVersion %j throws RahInputsVersionError naming it', async (v) => {
    const body = wire();
    if (v === undefined) delete body.data['inputsVersion']; else body.data['inputsVersion'] = v;
    route().reply(200, body);
    const err = await analyticsOps.getRahInputs(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RahInputsVersionError);
    expect((err as RahInputsVersionError).received).toBe(v);
    expect((err as Error).message).toContain(`inputsVersion ${JSON.stringify(v)}`);
  });

  it('a truncated body throws', async () => {
    const text = gunzipSync(GZ).toString('utf8');
    route().reply(200, text.slice(0, Math.floor(text.length / 2)), { 'Content-Type': 'application/json' });
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow(/Invalid JSON/);
  });

  it('a truncated gzip stream throws', async () => {
    route().reply(200, gzipSync(gunzipSync(GZ)).subarray(0, Math.floor(GZ.length / 2)), { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' });
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow();
  });

  it('an empty body throws', async () => {
    route().reply(200, '', { 'Content-Type': 'application/json' });
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow();
  });

  it('a 429 keeps Retry-After', async () => {
    route().reply(429, { error: { message: 'Too many inputs reads for this organization', code: 'RATE_LIMITED' } }, { 'Retry-After': '17' });
    const err = await analyticsOps.getRahInputs(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfter).toBe(17);
  });
});
