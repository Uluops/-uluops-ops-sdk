/**
 * `GET /analytics/rah/inputs` — every input rah-service's org snapshot reads, in one document
 * (tier-rate-limits spec 0.3.25 D7b, wire table; ops-api route since `69328fc2`, 2026-12-08).
 *
 * The schema declares every wire field and nothing else: the route carries exactly the fields
 * rah-service's mappers read (`mappers.ts`), so the default strip would only matter if ops-api added
 * a member, and that bumps `inputsVersion` (checked before the schema; see `getRahInputs`).
 *
 * Nullability is the route's OpenAPI (ops-api `docs/openapi.yaml`, `RahInputs*`, fixed in `d9e06996`)
 * checked against the first production read (2026-12-08): `allGatesPassed` is null on 313 of 2,788
 * ulu-labs runs, so it is `boolean | null` here, as on this SDK's other run schemas.
 */
import { z } from 'zod';

/** The `inputsVersion` this SDK reads. A body with any other value throws `RahInputsVersionError`. */
export const RAH_INPUTS_VERSION = 1 as const;

// Ids and timestamps are plain strings: the format is the server's, and per-row format checks on
// ~50,000 issues would cost parse time for no check rah-service's mappers rely on.
const uuid = z.string();
const isoDateTime = z.string();

export const RahInputsRunSchema = z.object({
  id: uuid,
  projectId: uuid,
  runNumber: z.number().int(),
  workflowType: z.string(),
  timestamp: isoDateTime,
  allGatesPassed: z.boolean().nullable(),
  averageScore: z.number().nullable(),
});

export const RahInputsAgentSchema = z.object({
  id: uuid,
  runId: uuid,
  name: z.string(),
  score: z.number().nullable(),
  maxScore: z.number().nullable(),
  decision: z.string(),
  model: z.string().nullable(),
  inputTokens: z.number().int().nullable(),
  outputTokens: z.number().int().nullable(),
  cacheCreationTokens: z.number().int().nullable(),
  cacheReadTokens: z.number().int().nullable(),
  totalEffectiveTokens: z.number().int().nullable(),
  durationMs: z.number().int().nullable(),
});

export const RahInputsRecommendationSchema = z.object({
  issueId: uuid,
  title: z.string(),
  priority: z.string(),
  status: z.string(),
  agent: z.string(),
});

export const RahInputsLatestRunSchema = z.object({
  projectId: uuid,
  run: RahInputsRunSchema,
  agents: z.array(RahInputsAgentSchema),
  recommendations: z.array(RahInputsRecommendationSchema),
});

export const RahInputsIssueSchema = z.object({
  id: uuid,
  projectId: uuid,
  fingerprint: z.string(),
  title: z.string(),
  status: z.string(),
  priority: z.string(),
  severity: z.string().nullable(),
  failureCode: z.string().nullable(),
  failureDomain: z.string().nullable(),
  failureMode: z.string().nullable(),
  failureSeverityCode: z.string().nullable(),
  category: z.string().nullable(),
  agent: z.string().nullable(),
  type: z.string().nullable(),
  filePath: z.string().nullable(),
  lineNumber: z.number().int().nullable(),
  timesSeen: z.number().int(),
  firstSeenRunId: uuid.nullable(),
  lastSeenRunId: uuid.nullable(),
  resolvedAt: isoDateTime.nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

export const RahInputsSchema = z.object({
  asOf: isoDateTime,
  inputsVersion: z.literal(RAH_INPUTS_VERSION),
  projects: z.array(z.object({ id: uuid, name: z.string(), createdAt: isoDateTime })),
  latestRuns: z.array(RahInputsLatestRunSchema),
  runs: z.array(RahInputsRunSchema),
  issues: z.array(RahInputsIssueSchema),
});

export type RahInputs = z.infer<typeof RahInputsSchema>;
export type RahInputsRun = z.infer<typeof RahInputsRunSchema>;
export type RahInputsAgent = z.infer<typeof RahInputsAgentSchema>;
export type RahInputsRecommendation = z.infer<typeof RahInputsRecommendationSchema>;
export type RahInputsLatestRun = z.infer<typeof RahInputsLatestRunSchema>;
export type RahInputsIssue = z.infer<typeof RahInputsIssueSchema>;
