/**
 * Issue priority levels
 */
export const Priority = {
  Critical: 'critical',
  High: 'high',
  Suggested: 'suggested',
  Backlog: 'backlog',
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];
export const PRIORITIES = ['critical', 'high', 'suggested', 'backlog'] as const;

/**
 * Issue status values
 */
export const Status = {
  Open: 'open',
  Completed: 'completed',
  Deferred: 'deferred',
  Wontfix: 'wontfix',
  Merged: 'merged',
  FalsePositive: 'false-positive',
  Observation: 'observation',
} as const;
export type Status = (typeof Status)[keyof typeof Status];
export const STATUSES = ['open', 'completed', 'deferred', 'wontfix', 'merged', 'false-positive', 'observation'] as const;

/**
 * Statuses that resolve an issue. Copy of ops-api `RESOLVING_STATUSES`
 * (`src/business-objects/enums.ts:59`); the API is upstream of the SDK, as for
 * `STATUS_REASON_MAX_LENGTH`. mcp-uluops-ai P3e2-6 holds the copies equal.
 */
export const RESOLVING_STATUSES: ReadonlySet<Status> = new Set<Status>(['completed', 'wontfix', 'false-positive']);

/**
 * Resolved statuses a later run that re-sees the finding reopens. Copy of ops-api
 * `RUN_REOPENABLE_STATUSES` (`src/business-objects/enums.ts:81`).
 */
export const RUN_REOPENABLE_STATUSES: ReadonlySet<Status> = new Set<Status>(['completed']);

/**
 * Statuses that silence a finding: a later run re-seeing it does not reopen it.
 * `wontfix` and `false-positive` resolve without reopening; `observation` freezes the
 * lifecycle without resolving (ops-api `enums.ts:21`). `deferred` is parked work and
 * reopens, so it is not here. A remote MCP caller needs the stronger grant to set these
 * (mcp-uluops-ai R6/R22/R31/R32).
 *
 * Written out, not derived: `RESOLVING_STATUSES` minus `RUN_REOPENABLE_STATUSES` (the
 * v0.1.10 definition) has no `observation`, because observation does not resolve.
 */
export const SUPPRESSING_STATUSES: ReadonlySet<Status> = new Set<Status>(['wontfix', 'false-positive', 'observation']);

/**
 * Status filter type (includes 'all' for query parameters)
 */
export type StatusFilter = Status | 'all';

/**
 * Issue severity levels
 */
export const Severity = {
  Critical: 'critical',
  High: 'high',
  Medium: 'medium',
  Low: 'low',
  Info: 'info',
} as const;
export type Severity = (typeof Severity)[keyof typeof Severity];
export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;

/**
 * Well-known failure taxonomy domains.
 *
 * The canonical taxonomy is server-authoritative — use `client.taxonomy.get()`
 * to fetch the full taxonomy with modes and descriptions. These constants are
 * convenience snapshots for autocomplete and type safety; validation accepts
 * any well-formed domain, not just these four.
 *
 * @see {@link https://docs.uluops.ai/specs/failure-taxonomy} for the taxonomy specification
 */
export const FailureDomain = {
  STR: 'STR', // Structural
  SEM: 'SEM', // Semantic
  PRA: 'PRA', // Pragmatic
  EPI: 'EPI', // Epistemic
} as const;
export type FailureDomain = (typeof FailureDomain)[keyof typeof FailureDomain];
export const FAILURE_DOMAINS = ['STR', 'SEM', 'PRA', 'EPI'] as const;

/**
 * Failure severity codes (single letter)
 */
export const FailureSeverityCode = {
  Critical: 'C',
  High: 'H',
  Medium: 'M',
  Low: 'L',
  Info: 'I',
} as const;
export type FailureSeverityCode = (typeof FailureSeverityCode)[keyof typeof FailureSeverityCode];
export const FAILURE_SEVERITY_CODES = ['C', 'H', 'M', 'L', 'I'] as const;

/**
 * Issue types
 */
export const IssueType = {
  Feature: 'feature',
  Bug: 'bug',
  Refactor: 'refactor',
  Config: 'config',
  Docs: 'docs',
  Infra: 'infra',
  Security: 'security',
  Test: 'test',
  Observation: 'observation',
  Deficiency: 'deficiency',
  Ambiguity: 'ambiguity',
} as const;
export type IssueType = (typeof IssueType)[keyof typeof IssueType];
export const ISSUE_TYPES = [
  'feature',
  'bug',
  'refactor',
  'config',
  'docs',
  'infra',
  'security',
  'test',
  'observation',
  'deficiency',
  'ambiguity',
] as const;

/**
 * Issue note types
 */
export const NoteType = {
  Context: 'context',
  Resolution: 'resolution',
  Blocker: 'blocker',
} as const;
export type NoteType = (typeof NoteType)[keyof typeof NoteType];
export const NOTE_TYPES = ['context', 'resolution', 'blocker'] as const;

/**
 * Classification confidence levels
 */
export const ClassificationConfidence = {
  High: 'high',
  Medium: 'medium',
  Low: 'low',
} as const;
export type ClassificationConfidence =
  (typeof ClassificationConfidence)[keyof typeof ClassificationConfidence];

/**
 * Classification sources
 */
export const ClassifiedBy = {
  Agent: 'agent',
  Classifier: 'classifier',
  Human: 'human',
} as const;
export type ClassifiedBy = (typeof ClassifiedBy)[keyof typeof ClassifiedBy];

/**
 * User roles
 */
export const UserRole = {
  User: 'user',
  Admin: 'admin',
  System: 'system',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];
export const USER_ROLES = ['user', 'admin', 'system'] as const;

/**
 * Subscription tiers
 */
export const SubscriptionTier = {
  Free: 'free',
  Hobbyist: 'hobbyist',
  Plus: 'plus',
  Pro: 'pro',
  Enterprise: 'enterprise',
} as const;
export type SubscriptionTier = (typeof SubscriptionTier)[keyof typeof SubscriptionTier];
export const SUBSCRIPTION_TIERS = ['free', 'hobbyist', 'plus', 'pro', 'enterprise'] as const;

/**
 * Avatar MIME types
 */
export const AvatarMimeType = {
  PNG: 'image/png',
  JPEG: 'image/jpeg',
  GIF: 'image/gif',
  WebP: 'image/webp',
} as const;
export type AvatarMimeType = (typeof AvatarMimeType)[keyof typeof AvatarMimeType];
export const AVATAR_MIME_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

/**
 * Trend directions for analytics
 */
export const Trend = {
  Improving: 'improving',
  Stable: 'stable',
  Degrading: 'degrading',
} as const;
export type Trend = (typeof Trend)[keyof typeof Trend];

/**
 * Time granularity for analytics
 */
export const Granularity = {
  Daily: 'daily',
  Weekly: 'weekly',
} as const;
export type Granularity = (typeof Granularity)[keyof typeof Granularity];

/**
 * Discovery grouping options
 */
export const DiscoveryGroupBy = {
  Day: 'day',
  Week: 'week',
  Month: 'month',
} as const;
export type DiscoveryGroupBy = (typeof DiscoveryGroupBy)[keyof typeof DiscoveryGroupBy];

/**
 * Bulk operation failure reasons
 */
export const BulkFailureReason = {
  NotFound: 'NOT_FOUND',
  SelfDeactivate: 'SELF_DEACTIVATE',
  LastAdmin: 'LAST_ADMIN',
  AlreadyDeactivated: 'ALREADY_DEACTIVATED',
} as const;
export type BulkFailureReason = (typeof BulkFailureReason)[keyof typeof BulkFailureReason];

/**
 * Failure code regex pattern
 * Format: DOMAIN-MODE/SEVERITY (e.g., STR-OMI/H)
 * Accepts any uppercase 3-letter domain — not restricted to well-known domains.
 */
export const FAILURE_CODE_PATTERN = /^[A-Z]{3}-[A-Z]{3}\/[CHMLI]$/;

/**
 * Failure mode pattern (without severity)
 * Format: DOMAIN-MODE (e.g., STR-OMI)
 * Accepts any uppercase 3-letter domain — not restricted to well-known domains.
 */
export const FAILURE_MODE_PATTERN = /^[A-Z]{3}-[A-Z]{3}$/;

/**
 * Map severity codes to severity values
 */
export const SEVERITY_CODE_MAP: Record<FailureSeverityCode, Severity> = {
  C: 'critical',
  H: 'high',
  M: 'medium',
  L: 'low',
  I: 'info',
};

/**
 * Convert one severity letter from a failure code to its public severity value.
 * @param code - `C`, `H`, `M`, `L` or `I`; nullish and unknown values are accepted.
 * @returns The mapped severity, or `null` when `code` is not a known severity letter.
 */
export function severityFromCode(code: string | null | undefined): Severity | null {
  if (!code || !(code in SEVERITY_CODE_MAP)) return null;
  return SEVERITY_CODE_MAP[code as FailureSeverityCode];
}

/**
 * Parse a failure code into its components.
 * Accepts any well-formed domain, not just the four well-known ones.
 * @param code - A `DOMAIN-MODE/SEVERITY` string such as `STR-OMI/M`.
 * @returns The parsed components, or `null` when the string does not match the failure-code format.
 */
export function parseFailureCode(code: string): {
  domain: string;
  mode: string;
  severityCode: FailureSeverityCode;
} | null {
  if (!FAILURE_CODE_PATTERN.test(code)) return null;

  const slashIndex = code.indexOf('/');
  const dashIndex = code.indexOf('-');

  if (slashIndex === -1 || dashIndex === -1) return null;

  const domain = code.slice(0, dashIndex);
  const mode = code.slice(dashIndex + 1, slashIndex);
  const severityCode = code.slice(slashIndex + 1);

  if (!FAILURE_SEVERITY_CODES.includes(severityCode as FailureSeverityCode)) return null;

  return {
    domain,
    mode,
    severityCode: severityCode as FailureSeverityCode,
  };
}

/**
 * Build a failure code from components.
 * @param domain - One of the SDK's known failure domains.
 * @param mode - Three-letter mode code; this helper does not validate the mode against the domain.
 * @param severityCode - One-letter severity code.
 * @returns The formatted `DOMAIN-MODE/SEVERITY` string.
 */
export function buildFailureCode(
  domain: FailureDomain,
  mode: string,
  severityCode: FailureSeverityCode
): string {
  return `${domain}-${mode}/${severityCode}`;
}
