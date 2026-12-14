/**
 * @uluops/ops-sdk — Public API surface
 *
 * - OpsClient: High-level client with namespaced operations (runs, projects, issues, analytics, taxonomy)
 * - OpsHttpClient: Low-level HTTP client for advanced/custom usage
 * - Errors: Typed error hierarchy (NotFoundError, RateLimitError, etc.) with type guards
 * - Types: All domain interfaces (Run, Issue, AgentInput, SaveRunInput, etc.)
 * - Config: Credential loading and environment variable helpers
 */

// Main client — the primary entry point for most consumers
export { OpsClient, type OpsClientConfig, type LoginOptions, type DelegationOptions } from './client.js';

// HTTP client — for consumers who need direct HTTP access or custom auth strategies
export { OpsHttpClient, type HttpClientConfig, type QueryParams, type QueryParamValue } from './http/http-client.js';
export type {
  SecurityEvent,
  SecurityEventType,
  SecurityEventHandler,
  AuthType,
  ConcreteAuthType,
  AuthFailureEvent,
  RedirectRejectedEvent,
  TokenRefreshFailedEvent,
  AuthStrategyReplacedEvent,
} from './http/http-client.js';
export { ApiKeyAuth, JwtSessionAuth, createAuthStrategy, type AuthStrategy, type AuthConfig } from './http/auth-strategy.js';

// Errors — typed error classes and type guards for precise error handling
export * from './errors/errors.js';

// Types — all domain interfaces, input/output shapes, and enums
export * from './types/index.js';

// Analytics metric type and validation (for getByMetric consumers)
export { isValidMetric, ANALYTICS_METRICS, type AnalyticsMetric } from './operations/analytics.js';

// Config — credential loading from env vars, .env files, and ~/.uluops/credentials.json
export { loadCredentials, loadConfig, loadEnvFiles, type Credentials, type SdkConfig } from './config/loaders.js';
export { DEFAULT_BASE_URL, API_KEY_PREFIX, ENV_VARS } from './config/constants.js';
export {
  resolveWorkspaceOrg,
  findWorkspaceOrgFile,
  readWorkspaceOrgFile,
  readWorkspaceFile,
  WORKSPACE_ORG_FILE,
  PERSONAL_ORG_SENTINEL,
  type WorkspaceFile,
  type WorkspaceOrgResolution,
  type WorkspaceOrgSource,
  type ResolveWorkspaceOrgOptions,
} from './config/workspace-org.js';

// Writer stamps (v7.4.0, D56): every client layer appends its own `name@version` with this.
export { appendWriterStamp, OPS_SDK_WRITER_STAMP } from './operations/runs.js';
// Artifact REQUEST types (v7.4.0), re-exported from @uluops/sdk-core/artifacts (type-only): what you send.
export type { ArtifactDeclaration, ArtifactKind, ArtifactKindSource, ArtifactRole, ArtifactRevisionOfSource, ArtifactProvenance, StageRole, RunPurpose } from '@uluops/sdk-core/artifacts';
// The READ type is this SDK's own (types/runs.ts): what getDetails / validate return, with open strings.

export type { DiscoveryPage, DiscoveryQuery, ProjectDiscoveryQuery, IssueDiscoveryQuery, IssueSearchPageQuery, RunDiscoveryQuery, AnalysisDiscoveryQuery, AgentDiscoveryQuery, AgentDiscoveryPage } from './operations/discovery.js';
