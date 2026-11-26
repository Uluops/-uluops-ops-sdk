/**
 * Run artifacts through the SDK, both directions (v7.4.0; effectiveness-analytics
 * checklist P3-1, P3-9).
 *
 * The control the checklist names: the outbound payload carries the new fields,
 * and a parsed response keeps them. On 7.3.1 both were dropped: `save()` built
 * its payload from an explicit field list without `writer`/`purpose`/`artifacts`,
 * and `z.object()` response schemas stripped every undeclared key with a 200.
 * These tests fail against 7.3.1 (verified by reverting src/ and running them).
 *
 * The response shapes are ops-api's own (b969e185): `run-controller.ts` folds
 * `runArtifacts` into `run`, `queries.ts` builds the instance fields, and
 * `run-artifacts.ts` `previewRunArtifacts` builds the validate echo.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import nock from 'nock';
import { OpsHttpClient } from '../../src/http/http-client.js';
import * as runOps from '../../src/operations/runs.js';
import { appendWriterStamp, OPS_SDK_WRITER_STAMP } from '../../src/operations/runs.js';
import { SDK_VERSION } from '../../src/config/generated-version.js';
import { InputValidationError } from '../../src/errors/errors.js';
import { BASE_URL, TEST_API_KEY } from '../setup.js';
import { TEST_IDS, createMockRun, createMockAgentSnapshot, resetMockIds } from '../contract-helpers.js';
import type { ArtifactDeclaration } from '@uluops/sdk-core/artifacts';

const DECL: ArtifactDeclaration = {
  kind: 'spec', kindSource: 'caller', repo: 'github.com/uluops/uluops-specifications',
  path: 'specs/x-spec-v0_2_0.md', hash: `sha256:${'a'.repeat(64)}`,
  revisionOf: 'specs/x-spec-v0_1_0.md', revisionOfSource: 'convention', role: 'primary',
};
const READ = {
  kind: 'spec', kindSource: 'caller', kindProvenance: 'declared', repo: DECL.repo, path: DECL.path,
  hash: DECL.hash, hashError: null, revisionOf: DECL.revisionOf, revisionOfSource: 'convention', linkProvenance: 'declared', role: 'primary',
};
const BACKFILLED = {
  kind: 'unknown', kindSource: null, kindProvenance: 'inferred', repo: null, path: null,
  hash: null, hashError: null, revisionOf: null, revisionOfSource: null, linkProvenance: null, role: 'primary',
};

describe('run artifacts (v7.4.0)', () => {
  let client: OpsHttpClient;
  beforeEach(() => {
    resetMockIds();
    client = new OpsHttpClient({ baseUrl: BASE_URL, apiKey: TEST_API_KEY });
  });

  const saveReply = () => {
    const run = createMockRun({ runNumber: 1 });
    return { data: { run, agents: [createMockAgentSnapshot({ runId: run.id })], correlation: { newIssues: 0, recurringIssues: 0, regressions: 0 }, deduplicated: false } };
  };

  it('save sends writer (stamped), purpose, run and instance artifacts, instance fields and finding refs', async () => {
    let sent: Record<string, any> = {};
    nock(BASE_URL).post('/runs', (b) => { sent = b; return true; }).reply(201, saveReply());
    await runOps.save(client, {
      project: 'p', workflowType: 'pre-implementation', writer: 'pdl-executor@2.3.0', purpose: 'validation', artifacts: [DECL],
      agents: [{ name: 'rev', score: 80, decision: 'PASS', agentId: 'a1', spawnOrdinal: 0, stageRole: 'review', seesPeerFindings: false, threshold: 80, artifacts: [DECL] }],
      recommendations: [{ agent: 'rev', title: 't', priority: 'suggested', agentRef: 'a1', artifact: 0 }],
    });
    expect(sent['writer']).toBe(`pdl-executor@2.3.0 ops-sdk@${SDK_VERSION}`);
    expect(sent['purpose']).toBe('validation');
    expect(sent['artifacts']).toEqual([DECL]);
    expect(sent['agents'][0]).toMatchObject({ agentId: 'a1', spawnOrdinal: 0, stageRole: 'review', seesPeerFindings: false, threshold: 80, artifacts: [DECL] });
    expect(sent['recommendations'][0]).toMatchObject({ agentRef: 'a1', artifact: 0 });
  });

  it('save with no writer of its own still stamps ops-sdk (D56: never unstamped through the SDK)', async () => {
    let sent: Record<string, any> = {};
    nock(BASE_URL).post('/runs', (b) => { sent = b; return true; }).reply(201, saveReply());
    await runOps.save(client, { project: 'p', workflowType: 'manual', agents: [{ name: 'a', decision: 'PASS' }], recommendations: [] });
    // literal, not the imported constant: on a base without the constant both sides are undefined and this passes vacuously
    expect(sent['writer']).toBe(`ops-sdk@${SDK_VERSION}`);
    expect(OPS_SDK_WRITER_STAMP).toBe(`ops-sdk@${SDK_VERSION}`);
  });

  it('validate sends the same fields and keeps preview.artifacts', async () => {
    let sent: Record<string, any> = {};
    const artifacts = {
      writer: `pdl-executor@2.3.0 ops-sdk@${SDK_VERSION}`, purpose: 'organic', run: [READ],
      agents: [{ index: 0, name: 'rev', agentId: 'a1', spawnOrdinal: null, stageRole: 'review', seesPeerFindings: null, threshold: 75.5, artifacts: [] }],
      findings: [{ index: 0, agentRef: 'a1', artifactRef: 0 }],
    };
    nock(BASE_URL).post('/runs/validate', (b) => { sent = b; return true; }).reply(200, {
      data: { wouldCreate: 1, wouldUpdate: 0, wouldRegress: 0, validationErrors: [], preview: { newIssues: [], recurringIssues: [], regressions: [], artifacts } },
    });
    const r = await runOps.validate(client, {
      project: 'p', workflowType: 'pre-implementation', writer: 'pdl-executor@2.3.0', artifacts: [DECL],
      agents: [{ name: 'rev', decision: 'PASS', agentId: 'a1', stageRole: 'review', threshold: 75.5 }],
      recommendations: [{ agent: 'rev', title: 't', priority: 'suggested', agentRef: 'a1' }],
    });
    expect([sent['writer'], sent['artifacts']]).toEqual([`pdl-executor@2.3.0 ops-sdk@${SDK_VERSION}`, [DECL]]);
    expect(r.preview.artifacts).toEqual(artifacts);
  });

  it('getDetails keeps run writer/purpose/artifacts, instance fields and artifacts, and finding refs', async () => {
    const run = { ...createMockRun(), rawMarkdown: null, definitionType: null, definitionName: null, definitionVersion: null, writer: 'ops-mcp@0.36.0 ops-sdk@7.4.0', purpose: 'organic', artifacts: [READ, BACKFILLED] };
    const agent = { ...createMockAgentSnapshot({ runId: run.id }), agentId: 'a1', spawnOrdinal: 2, stageRole: 'review', seesPeerFindings: true, threshold: 80, artifacts: [READ] };
    const rec = { issueId: TEST_IDS.issue1, title: 't', priority: 'suggested', agent: agent.name, status: 'new', agentRef: 'a1', artifactRef: 0 };
    nock(BASE_URL).get(`/runs/project/${TEST_IDS.proj1}/details`).reply(200, { data: { run, agents: [agent], recommendations: [rec] } });
    const d = await runOps.getDetails(client, TEST_IDS.proj1);
    expect(d.run).toMatchObject({ writer: run.writer, purpose: 'organic', artifacts: [READ, BACKFILLED] });
    expect(d.agents[0]).toMatchObject({ spawnOrdinal: 2, stageRole: 'review', seesPeerFindings: true, threshold: 80, artifacts: [READ] });
    expect(d.recommendations[0]).toMatchObject({ agentRef: 'a1', artifactRef: 0 });
  });

  it('getDetails still parses an API from before b969e185 (every new field absent)', async () => {
    const run = { ...createMockRun(), rawMarkdown: null, definitionType: null, definitionName: null, definitionVersion: null };
    nock(BASE_URL).get(`/runs/project/${TEST_IDS.proj1}/details`).reply(200, { data: { run, agents: [createMockAgentSnapshot({ runId: run.id })], recommendations: [] } });
    const d = await runOps.getDetails(client, TEST_IDS.proj1);
    expect(d.run.artifacts).toBeUndefined();
  });

  it('update sends run artifacts and instance fields; updateWithEcho returns the D64 warnings', async () => {
    let sent: Record<string, any> = {};
    const warning = { code: 'agent_id_unmatched', path: 'agents.0.agentId', agentId: 'zz', message: 'no instance has agentId zz; applied to the unmatched placeholder' };
    nock(BASE_URL).patch('/runs/update', (b) => { sent = b; return true; }).reply(200, { data: createMockRun({ runNumber: 3 }), warnings: [warning] });
    const r = await runOps.updateWithEcho(client, { project: 'p', runNumber: 3, artifacts: [DECL], agents: [{ name: 'rev', agentId: 'zz', stageRole: 'review', artifacts: [DECL] }] });
    expect(sent['artifacts']).toEqual([DECL]);
    expect(sent['agents'][0]).toMatchObject({ agentId: 'zz', stageRole: 'review', artifacts: [DECL] });
    expect(r.warnings).toEqual([warning]);
  });

  it('a misspelt artifact key is refused client-side, not stripped (the server would 400 it anyway)', async () => {
    const bad = { ...DECL, hsah: DECL.hash } as unknown as ArtifactDeclaration;
    await expect(runOps.save(client, { project: 'p', workflowType: 'm', agents: [{ name: 'a', decision: 'PASS' }], recommendations: [], artifacts: [bad] })).rejects.toBeInstanceOf(InputValidationError);
    const both = { ...DECL, hashError: 'x' } as ArtifactDeclaration;
    await expect(runOps.save(client, { project: 'p', workflowType: 'm', agents: [{ name: 'a', decision: 'PASS' }], recommendations: [], artifacts: [both] })).rejects.toBeInstanceOf(InputValidationError);
    const threeDecimals = { name: 'a', decision: 'PASS', threshold: 75.125 };
    await expect(runOps.save(client, { project: 'p', workflowType: 'm', agents: [threeDecimals], recommendations: [] })).rejects.toBeInstanceOf(InputValidationError);
  });

  it('updatePreview refuses artifacts client-side, as the API does (not an analysis concern)', async () => {
    await expect(runOps.previewUpdate(client, { project: 'p', runNumber: 1, artifacts: [DECL] } as never)).rejects.toThrow(/artifacts/);
  });
});

describe('appendWriterStamp (D56)', () => {
  it('appends, starts from nothing, and does not repeat its own last stamp', () => {
    expect(appendWriterStamp(undefined, 'ops-sdk@1.0.0')).toBe('ops-sdk@1.0.0');
    expect(appendWriterStamp('  ', 'ops-sdk@1.0.0')).toBe('ops-sdk@1.0.0');
    expect(appendWriterStamp('skill@2 ops-mcp@3', 'ops-sdk@1.0.0')).toBe('skill@2 ops-mcp@3 ops-sdk@1.0.0');
    expect(appendWriterStamp('skill@2 ops-sdk@1.0.0', 'ops-sdk@1.0.0')).toBe('skill@2 ops-sdk@1.0.0');
    // a stamp earlier in the chain is not the last one: a second pass through the same layer is recorded
    expect(appendWriterStamp('ops-sdk@1.0.0 core@2', 'ops-sdk@1.0.0')).toBe('ops-sdk@1.0.0 core@2 ops-sdk@1.0.0');
  });
});
