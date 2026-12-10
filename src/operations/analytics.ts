import { z } from 'zod';
import type { OpsHttpClient } from '../http/http-client.js';
import { toApiQuery } from '../http/http-client.js';
import { InputValidationError, OpsApiError, RahInputsVersionError, UnsupportedContractError } from '../errors/errors.js';
import { RahInputsSchema, RAH_INPUTS_VERSION, type RahInputs } from '../types/rah-inputs.js';
import { parseAnalyticsMetric, AnalyticsListSchemas } from '../types/analytics-metrics.js';
import { CostCoverageResponseSchema } from '../types/cost-coverage.js';
import type {
  AnalyticsQuery,
  AnalyticsMetricQuery,
  AgentInfo,
  AgentLifecycleEntry,
  AgentPerformance,
  AgentReliabilityQuery,
  AgentMatrixQuery,
  BurndownQuery,
  DiscoveryQuery,
  TrendSummary,
  VelocityQuery,
} from '../types/analytics.js';
import {
  AgentPerformanceResponseSchema,
  AgentLifecycleEntryResponseSchema,
  AgentReliabilityResultResponseSchema,
  ResolutionRateResponseSchema,
  FileHotspotResponseSchema,
  TaxonomyDistributionResponseSchema,
  FullTaxonomyAnalyticsResponseSchema,
  BurndownResultResponseSchema,
  VelocityResultResponseSchema,
  DiscoveryResultResponseSchema,
  AgentMatrixResultResponseSchema,
  TrendSummaryResponseSchema,
} from '../types/response-schemas.js';

/**
 * Get agent performance metrics (scores, pass rates, issue counts).
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: project, days (default 30), limit
 * @returns Array of agent performance records with name, averageScore, passRate, totalRuns
 */
export async function getAgentPerformance(
  client: OpsHttpClient,
  query?: AnalyticsQuery
): Promise<AgentPerformance[]> {
  return (z.array(AgentPerformanceResponseSchema)).parse(await client.get<unknown>(
    '/analytics/agents/performance',
    toApiQuery(query)
  ));
}

/**
 * Get agent reliability statistics (false positive rates, resolution rates).
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: agent name, days (default 90)
 * @returns `{ agents: AgentReliability[] }` with reliabilityScore per agent
 */
export async function getAgentReliability(
  client: OpsHttpClient,
  query?: AgentReliabilityQuery
): Promise<z.infer<typeof AgentReliabilityResultResponseSchema>> {
  return AgentReliabilityResultResponseSchema.parse(await client.get<unknown>(
    '/analytics/agents/reliability',
    toApiQuery(query)
  ));
}

/**
 * Get agent lifecycle trajectory — version history with performance per version.
 *
 * @param client - HTTP client instance
 * @param agentName - Agent name (e.g. 'code-validator')
 * @param query - Optional filters: project, days
 * @returns Array of lifecycle entries with definitionVersion, firstSeenAt, runs, avgScore, passRate
 */
export async function getAgentLifecycle(
  client: OpsHttpClient,
  agentName: string,
  query?: AnalyticsQuery,
): Promise<AgentLifecycleEntry[]> {
  return (z.array(AgentLifecycleEntryResponseSchema)).parse(await client.get<unknown>(
    `/agents/${encodeURIComponent(agentName)}/lifecycle`,
    toApiQuery(query)
  ));
}

/**
 * Get issue resolution rates by project.
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: project, days (default 30)
 * @returns Array of `{ project, resolved, total, rate }` records
 */
export async function getResolutionRates(
  client: OpsHttpClient,
  query?: AnalyticsQuery
): Promise<z.infer<typeof ResolutionRateResponseSchema>[]> {
  return (z.array(ResolutionRateResponseSchema)).parse(await client.get<unknown>(
    '/analytics/projects/resolution-rates',
    toApiQuery(query)
  ));
}

/**
 * Get files with most issues (hotspots).
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: project, days, limit
 * @returns Array of `{ filePath, issueCount, failureDomains }` ordered by issueCount desc
 */
export async function getFileHotspots(
  client: OpsHttpClient,
  query?: AnalyticsQuery
): Promise<z.infer<typeof FileHotspotResponseSchema>[]> {
  return (z.array(FileHotspotResponseSchema)).parse(await client.get<unknown>(
    '/analytics/files/hotspots',
    toApiQuery(query)
  ));
}

/**
 * Get basic taxonomy distribution (issue counts by failure domain and mode).
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: project, days
 * @returns Array of `{ domain, mode, count }` records
 */
export async function getTaxonomyDistribution(
  client: OpsHttpClient,
  query?: AnalyticsQuery
): Promise<z.infer<typeof TaxonomyDistributionResponseSchema>[]> {
  return (z.array(TaxonomyDistributionResponseSchema)).parse(await client.get<unknown>(
    '/analytics/taxonomy/distribution',
    toApiQuery(query)
  ));
}

/**
 * Get comprehensive taxonomy analytics with all aggregations.
 * Returns unwrapped data directly (HttpClient auto-strips the `{ data }` envelope).
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: project, days
 * @returns FullTaxonomyAnalytics with byDomain, byMode, bySeverity, topFailureCodes, heatmap, period
 */
export async function getFullTaxonomy(
  client: OpsHttpClient,
  query?: AnalyticsQuery
): Promise<z.infer<typeof FullTaxonomyAnalyticsResponseSchema>> {
  return FullTaxonomyAnalyticsResponseSchema.parse(await client.get<unknown>(
    '/analytics/taxonomy/full',
    toApiQuery(query)
  ));
}

/**
 * Get taxonomy burndown time series by failure domain.
 *
 * @param client - HTTP client instance
 * @param query - Optional: project, days (default 30), granularity ('daily' | 'weekly')
 * @returns `{ timeSeries, trends }` — trends keyed by domain with trend direction and avgDailyChange
 */
export async function getBurndown(
  client: OpsHttpClient,
  query?: BurndownQuery
): Promise<z.infer<typeof BurndownResultResponseSchema>> {
  return BurndownResultResponseSchema.parse(await client.get<unknown>(
    '/analytics/taxonomy/burndown',
    toApiQuery(query)
  ));
}

/**
 * Get taxonomy velocity — rate of change per failure mode.
 *
 * @param client - HTTP client instance
 * @param query - Optional: project, days, alertThreshold (10-500, default 50)
 * @returns `{ items: VelocityItem[], summary: VelocitySummary }` — items have velocityPercent and alert flag (the wire's `period` is not part of the parsed shape)
 */
export async function getVelocity(
  client: OpsHttpClient,
  query?: VelocityQuery
): Promise<z.infer<typeof VelocityResultResponseSchema>> {
  return VelocityResultResponseSchema.parse(await client.get<unknown>(
    '/analytics/taxonomy/velocity',
    toApiQuery(query)
  ));
}

/**
 * Get discovery timeline — new vs recurring issues over time.
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: project, days, groupBy ('day' | 'week' | 'month')
 * @returns `{ timeSeries, summary }` — summary includes newRate, recurringRate, totalNew, totalRecurring
 */
export async function getDiscovery(
  client: OpsHttpClient,
  query?: DiscoveryQuery
): Promise<z.infer<typeof DiscoveryResultResponseSchema>> {
  const { groupBy, ...filters } = query ?? {};
  return DiscoveryResultResponseSchema.parse(await client.get<unknown>(
    '/analytics/taxonomy/discovery',
    { ...toApiQuery(filters), ...(groupBy !== undefined ? { groupBy } : {}) }
  ));
}

/**
 * Get agent-taxonomy coverage matrix showing which agents detect which failure modes.
 *
 * @param client - HTTP client instance
 * @param query - Optional: project, days (default 90), minIssues (default 5)
 * @returns `{ matrix: AgentMatrixRow[], analysis: { blindSpots, singlePoints, highOverlap } }`
 */
export async function getAgentMatrix(
  client: OpsHttpClient,
  query?: AgentMatrixQuery
): Promise<z.infer<typeof AgentMatrixResultResponseSchema>> {
  // This endpoint's public threshold key is camelCase, unlike generic queries.
  const { minIssues, ...filters } = query ?? {};
  return AgentMatrixResultResponseSchema.parse(await client.get<unknown>(
    '/analytics/taxonomy/agent-matrix',
    { ...toApiQuery(filters), ...(minIssues !== undefined ? { minIssues } : {}) }
  ));
}

/**
 * Get weekly trend summary with new issues, resolved issues, regressions, and average scores.
 *
 * @param client - HTTP client instance
 * @param query - Optional: project, days
 * @returns Array of TrendSummary entries with period, newIssues, resolvedIssues, regressions, averageScore
 */
export async function getTrendSummary(
  client: OpsHttpClient,
  query?: AnalyticsQuery
): Promise<TrendSummary[]> {
  return (z.array(TrendSummaryResponseSchema)).parse(await client.get<unknown>(
    '/analytics/trends/summary',
    toApiQuery(query)
  ));
}

/**
 * Read every input rah-service's org snapshot needs, in one org-scoped request
 * (`GET /analytics/rah/inputs?inputsVersion=2`, ops-api since 2026-12-10).
 *
 * Buffered like the other analytics reads: sdk-core's request timeout (30 s by default) covers the
 * whole body. The body is large (ulu-labs, 2026-12-10: 43.6 MB of JSON) and is read in full before it
 * is parsed.
 *
 * - **Version 2 is requested, and only version 2 is read** (since 7.6.0; 7.5.0 read version 1). It adds
 *   `agentPerformance`, the org's `agent_performance` aggregate, so rah-service no longer drains the
 *   metric route. An ops-api older than 2026-12-10 does not know the parameter and answers **400**
 *   (`ValidationError`); this SDK does not fall back to version 1.
 * - `inputsVersion` is checked before the schema: any value but {@link RAH_INPUTS_VERSION} throws
 *   {@link RahInputsVersionError}, naming the value read.
 * - An `agentPerformance` row with a field the schema does not declare throws (the row is strict).
 * - A truncated or empty body throws (sdk-core: `Invalid JSON response`). A body cut off in
 *   transit is a `NetworkError`, which sdk-core retries under the client's `retries` setting, and a
 *   retry repeats the whole read: callers that must not repeat it build their client with
 *   `retries: 1`, as rah-service does.
 * - The route allows 6 reads a minute per org; a refusal is a `RateLimitError` with `retryAfter`.
 *
 * @param client - HTTP client instance (its org header selects the org)
 * @returns the inputs document: `asOf`, `inputsVersion`, `projects`, `latestRuns`, `agentPerformance`,
 *   `runs`, `issues`
 */
export async function getRahInputs(client: OpsHttpClient): Promise<RahInputs> {
  const body = await client.get<unknown>('/analytics/rah/inputs', { inputsVersion: String(RAH_INPUTS_VERSION) });
  const version = (body as { inputsVersion?: unknown } | null)?.inputsVersion;
  if (version !== RAH_INPUTS_VERSION) {
    throw new RahInputsVersionError(version, RAH_INPUTS_VERSION);
  }
  return RahInputsSchema.parse(body);
}

/**
 * List agents with summary info (derived from performance data).
 * Calls `getAgentPerformance` internally — O(n) where n = total agent records.
 *
 * @param client - HTTP client instance
 * @param query - Optional filters: project, days, limit
 * @returns Array of `{ name, totalRuns, averageScore }` agent summaries
 */
export async function listAgents(
  client: OpsHttpClient,
  query?: AnalyticsQuery
): Promise<AgentInfo[]> {
  const perf = await getAgentPerformance(client, query);
  return perf.map(v => ({
    name: v.name,
    totalRuns: v.totalRuns,
    averageScore: v.averageScore,
    passRate: v.passRate,
  }));
}

/**
 * Valid metric names for {@link getByMetric}.
 *
 * @example
 * ```typescript
 * import { ANALYTICS_METRICS, isValidMetric } from '@uluops/ops-sdk';
 *
 * console.log(ANALYTICS_METRICS); // all valid metric names
 * if (isValidMetric(userInput)) {
 *   const data = await client.analytics.getByMetric(userInput);
 * }
 * ```
 */
export const ANALYTICS_METRICS = [
  'agent_performance',
  'resolution_rates',
  'cross_project_patterns',
  'file_hotspots',
  'regression_analysis',
  'trend_summary',
  'cost_analysis',
  'taxonomy_distribution',
] as const;

export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];

/**
 * Check if a string is a valid analytics metric.
 *
 * @param metric - String to check
 * @returns Type-narrowed `true` if metric is a valid `AnalyticsMetric`
 * @example
 * ```typescript
 * if (isValidMetric(userInput)) {
 *   const data = await client.analytics.getByMetric(userInput);
 * }
 * ```
 */
export function isValidMetric(metric: string): metric is AnalyticsMetric {
  return ANALYTICS_METRICS.includes(metric as AnalyticsMetric);
}

/**
 * Get analytics by metric name via the generic `/:metric` endpoint.
 * Validates each metric while preserving its legacy shape and producer metadata.
 *
 * @param client - HTTP client instance
 * @param metric - One of: agent_performance, resolution_rates, cross_project_patterns, file_hotspots, regression_analysis, trend_summary, cost_analysis, taxonomy_distribution
 * @param query - Optional: project, days
 * @returns Validated metric data, or an explicitly selected list page
 * @throws {InputValidationError} If metric is not in ANALYTICS_METRICS
 *
 * @example
 * ```typescript
 * const rates = await client.analytics.getByMetric('resolution_rates', { project: 'my-project' });
 * // A list metric as one page (AnalyticsPage):
 * const page = await client.analytics.getByMetric('file_hotspots', { format: 'page', limit: 50 });
 * ```
 */
export async function getByMetric(
  client: OpsHttpClient,
  metric: AnalyticsMetric,
  query?: AnalyticsMetricQuery
): Promise<unknown> {
  if (!isValidMetric(metric)) {
    throw new InputValidationError(
      `Invalid analytics metric: "${metric}". Valid metrics: ${ANALYTICS_METRICS.join(', ')}`,
      [{ code: 'custom', path: ['metric'], message: `must be one of: ${ANALYTICS_METRICS.join(', ')}` }]
    );
  }
  const page = query?.format === 'page';
  const selection = z.object({
    format: z.literal('page').optional(),
    offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    limit: page ? z.number().int().min(1).max(100).optional() : z.number().optional(),
  }).safeParse(query ?? {});
  if (!selection.success) throw new InputValidationError('Invalid analytics page selection', selection.error.issues);
  if ((page && !Object.hasOwn(AnalyticsListSchemas, metric)) || (!page && query?.offset !== undefined)) {
    throw new InputValidationError('Analytics pages require a list metric and format=page', [{ code: 'custom', path: ['format'], message: 'Select format=page only for list metrics' }]);
  }
  if (page) await requireAnalyticsPage(client);
  if (query?.pricingContract !== undefined || query?.estimateModel !== undefined) {
    const selection = z.object({
      metric: z.literal('cost_analysis'), pricingContract: z.literal('coverage-v1'),
      estimateModel: z.enum(['haiku', 'sonnet', 'opus']).optional(),
    }).safeParse({ metric, ...query });
    if (!selection.success) {
      throw new InputValidationError('Invalid cost pricing selection', selection.error.issues);
    }
    await requirePricingContract(client);
    const { pricingContract, estimateModel, ...filters } = query;
    return CostCoverageResponseSchema.parse(await client.get(`/analytics/${metric}`, {
      ...toApiQuery(filters), pricingContract, ...(estimateModel && { estimateModel }),
    }));
  }
  const controls = page ? { limit: query?.limit ?? 50, offset: query?.offset ?? 0 } : undefined;
  return parseAnalyticsMetric(metric, await client.get(`/analytics/${metric}`, toApiQuery(page ? { ...query, ...controls } : query)), page, controls);
}

/** Negotiation belongs to this scoped operation, never a cross-org cache. */
async function requirePricingContract(client: OpsHttpClient): Promise<void> {
  let body: unknown;
  try {
    body = await client.request<unknown>('GET', '/capabilities', undefined, { rawEnvelope: true });
  } catch (error) {
    if (!(error instanceof OpsApiError) || error.statusCode !== 404 ||
        (error.code && error.code !== 'NOT_FOUND')) throw error;
    throw new UnsupportedContractError('pricing', 'coverage-v1');
  }
  const parsed = z.object({ contracts: z.object({ pricing: z.array(z.string()) }) }).safeParse(body);
  if (!parsed.success || !parsed.data.contracts.pricing.includes('coverage-v1')) {
    throw new UnsupportedContractError('pricing', 'coverage-v1');
  }
}

async function requireAnalyticsPage(client: OpsHttpClient): Promise<void> {
  let body: unknown;
  try {
    body = await client.request<unknown>('GET', '/capabilities', undefined, { rawEnvelope: true });
  } catch (error) {
    if (!(error instanceof OpsApiError) || error.statusCode !== 404 || (error.code && error.code !== 'NOT_FOUND')) throw error;
    throw new UnsupportedContractError('analytics', 'page-v1');
  }
  const parsed = z.object({ contracts: z.object({ analytics: z.array(z.string()) }) }).safeParse(body);
  if (!parsed.success || !parsed.data.contracts.analytics.includes('page-v1')) throw new UnsupportedContractError('analytics', 'page-v1');
}
