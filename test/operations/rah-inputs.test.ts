/**
 * analytics.getRahInputs (tier-rate-limits checklist D-sdk-rah, 7.5.0).
 *
 * The fixture is a body the ROUTE produced (test/fixtures/wire/rah-inputs-route.json.gz): ops-api
 * origin/main `6c01e8e3` — whose rah route code is unchanged since deployed `13018a02` — running its
 * own route test T1 (`rah-inputs-route.test.ts`) against a private MySQL 8.4, gzip body saved as
 * served. Synthetic test data, so it can live in a public package. Not built from this SDK's field
 * list: a self-consistent fixture cannot show that the schema keeps what the server sends.
 *
 * Negative control (recorded in the tier-rate-limits D-sdk-rah evidence): drop the inputsVersion
 * check in getRahInputs and the version-2 test fails (a ZodError arrives, not RahInputsVersionError).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import nock from 'nock';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { OpsHttpClient } from '../../src/http/http-client.js';
import * as analyticsOps from '../../src/operations/analytics.js';
import { RahInputsVersionError, RateLimitError } from '../../src/errors/errors.js';
import { BASE_URL, TEST_API_KEY } from '../setup.js';

type Row = Record<string, unknown>;
type Body = { data: Row & { issues: Row[]; runs: Row[]; latestRuns: Array<Row & { run: Row; agents: Row[]; recommendations: Row[] }>; projects: Row[] } };

const GZ = readFileSync(new URL('../fixtures/wire/rah-inputs-route.json.gz', import.meta.url));
const wire = (): Body => JSON.parse(gunzipSync(GZ).toString('utf8')) as Body;
const PATH = '/analytics/rah/inputs';

describe('analytics.getRahInputs (route-produced wire body)', () => {
  let client: OpsHttpClient;
  beforeEach(() => {
    nock.cleanAll();
    client = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY, retries: 1 });
  });

  it('control: the fixture is the route\'s body: version 1, every member populated, nulls present', () => {
    const d = wire().data;
    expect(d['inputsVersion']).toBe(1);
    expect(d.projects.length).toBeGreaterThan(0);
    expect(d.latestRuns.length).toBeGreaterThan(0);
    expect(d.latestRuns[0]!.agents.length).toBeGreaterThan(0);
    expect(d.latestRuns[0]!.recommendations.length).toBeGreaterThan(0);
    expect(d.runs.length).toBeGreaterThan(0);
    expect(d.issues.length).toBeGreaterThan(0);
    expect(Object.values(d.issues[0]!)).toContain(null);
  });

  it('a gzip body parses to every field, nothing stripped', async () => {
    nock(BASE_URL).get(PATH).reply(200, GZ, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' });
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
    for (const k of ['severity', 'failureCode', 'failureDomain', 'failureMode', 'failureSeverityCode', 'category', 'agent', 'type', 'filePath', 'lineNumber', 'firstSeenRunId', 'lastSeenRunId', 'resolvedAt']) issue[k] = null;
    nock(BASE_URL).get(PATH).reply(200, body);
    const got = await analyticsOps.getRahInputs(client);
    expect(got.runs[0]!.allGatesPassed).toBeNull();
    expect(got.latestRuns[0]!.agents[0]!.score).toBeNull();
    expect(got.issues[0]!.resolvedAt).toBeNull();
  });

  it('a row missing a required field throws (the schema declares every member)', async () => {
    const body = wire();
    delete body.data.issues[0]!['title'];
    nock(BASE_URL).get(PATH).reply(200, body);
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow(/title/);
  });

  it.each([[2], [0], ['1'], [undefined]])('inputsVersion %j throws RahInputsVersionError naming it', async (v) => {
    const body = wire();
    if (v === undefined) delete body.data['inputsVersion']; else body.data['inputsVersion'] = v;
    nock(BASE_URL).get(PATH).reply(200, body);
    const err = await analyticsOps.getRahInputs(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RahInputsVersionError);
    expect((err as RahInputsVersionError).received).toBe(v);
    expect((err as Error).message).toContain(`inputsVersion ${JSON.stringify(v)}`);
  });

  it('a truncated body throws', async () => {
    const text = gunzipSync(GZ).toString('utf8');
    nock(BASE_URL).get(PATH).reply(200, text.slice(0, Math.floor(text.length / 2)), { 'Content-Type': 'application/json' });
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow(/Invalid JSON/);
  });

  it('a truncated gzip stream throws', async () => {
    nock(BASE_URL).get(PATH).reply(200, gzipSync(gunzipSync(GZ)).subarray(0, Math.floor(GZ.length / 2)), { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' });
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow();
  });

  it('an empty body throws', async () => {
    nock(BASE_URL).get(PATH).reply(200, '', { 'Content-Type': 'application/json' });
    await expect(analyticsOps.getRahInputs(client)).rejects.toThrow();
  });

  it('a 429 keeps Retry-After', async () => {
    nock(BASE_URL).get(PATH).reply(429, { error: { message: 'Too many inputs reads for this organization', code: 'RATE_LIMITED' } }, { 'Retry-After': '17' });
    const err = await analyticsOps.getRahInputs(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfter).toBe(17);
  });
});
