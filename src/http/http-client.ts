/**
 * OpsHttpClient — HTTP subclass of sdk-core's HttpClient.
 *
 * Passes ops-sdk defaults (baseUrl, sdkName, loggerPrefix) and adds
 * multi-tenancy headers. The SDK's substantial surface — input validation,
 * Zod response schemas, analytics operations, auth management — lives
 * above this layer.
 */

import { HttpClient, type RequestOptions, type ResponseContext, type WithResponseContext } from '@uluops/sdk-core/http';
import type { SecurityEventHandler } from '@uluops/sdk-core/http';
import { DEFAULT_BASE_URL, SDK_VERSION } from '../config/constants.js';
import { InputValidationError } from '../config/validators.js';

// Re-export query utilities so operations can continue to import from here
export { toQuery, type QueryParams, type QueryParamValue } from '@uluops/sdk-core/utils';

// Re-export the structured security-event types so consumers can type their
// onSecurityEvent handler (the channel is forwarded to sdk-core via the config
// spread in the OpsHttpClient constructor).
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
} from '@uluops/sdk-core/http';

import { type QueryParams as _QP } from '@uluops/sdk-core/utils';
import { toSnakeCase } from '../utils/helpers.js';

/**
 * Convert a camelCase query object to snake_case QueryParams for the API.
 *
 * @remarks
 * Values of `'all'` are intentionally stripped — the API interprets an absent
 * filter parameter as "return all", so `status: 'all'` and omitting `status`
 * produce the same result. This convention is used by `StatusFilter` and
 * `PriorityFilter` union types which include `'all'` for consumer ergonomics.
 *
 * `'all'` is passed through as a literal because the API's `/issues` endpoint
 * defaults to open-only when status is absent. The repository layer treats
 * `status=all` as the explicit "no status filter" sentinel.
 */
export function toApiQuery(query: object | undefined): _QP | undefined {
  if (!query) return undefined;
  const params: _QP = {};
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      params[toSnakeCase(key)] = value;
    } else if (Array.isArray(value)) {
      // Serialize arrays as comma-separated values (common API convention)
      const primitives = value.filter(v => typeof v === 'string' || typeof v === 'number');
      if (primitives.length > 0) {
        params[toSnakeCase(key)] = primitives.join(',');
      }
    }
    // Objects and other non-primitive values are intentionally skipped
  }
  return Object.keys(params).length > 0 ? params : undefined;
}

/**
 * HTTP client configuration — shared base for OpsClient and OpsHttpClient.
 * OpsClientConfig extends this with higher-level options.
 */
export interface HttpClientConfig {
  /** API base URL (defaults to production; localhost:3100 when NODE_ENV=development) */
  baseUrl?: string;
  /** Request timeout in ms */
  timeout?: number;
  /** Total attempts per request for transient errors, first try included (default 3; 1 = no retry) */
  retries?: number;
  /** Enable debug logging */
  debug?: boolean;
  /** API key for authentication (preferred) */
  apiKey?: string;
  /** Email for session-based auth */
  email?: string;
  /** Password for session-based auth */
  password?: string;
  /** Existing session token */
  sessionToken?: string;
  /** Callback when session token is refreshed */
  onTokenRefresh?: (token: string) => void;
  /** Called when rate limit remaining drops below threshold (default: 10%) */
  onRateLimitApproaching?: (info: import('@uluops/sdk-core').RateLimitInfo) => void;
  /** Ratio of remaining/limit that triggers the rate limit callback (default: 0.1) */
  rateLimitThreshold?: number;
  /** Called before each retry attempt with attempt info and backoff delay */
  onRetry?: (info: { attempt: number; maxAttempts: number; error: Error; delayMs: number }) => void;
  /**
   * Called when a security-relevant event occurs — a rejected credential, a
   * blocked upstream redirect, a failed token refresh, or a credential swap.
   * Structured, routable telemetry (see `SecurityEvent`). Forwarded to sdk-core.
   */
  onSecurityEvent?: SecurityEventHandler;
  /** Org slug for multi-tenancy — sets X-Org-Slug header on all requests */
  orgSlug?: string;
  /**
   * The end user's IPv4 address, sent as `X-Forwarded-For` on every request
   * (org-scoped `withOrg` views included). For a server that calls the API on
   * a user's behalf (the remote MCP host), so the API's
   * per-IP limits and audit see the user, not the server. The API trusts the
   * header only from a proxy it is configured to trust (ops-api: loopback).
   *
   * Validated by sdk-core with `net.isIPv4` (dotted quad only: no IPv6, no
   * list, no whitespace). An invalid value throws `ClientRefusedError` at
   * construction. A per-request `X-Forwarded-For` header is always refused
   * (sdk-core 0.24.0); this field is the only way to send one.
   */
  forwardedFor?: string;
  /**
   * The remote MCP host's `ulsvc_` service credential (mcp-uluops-ai R1), sent as
   * `Authorization: Bearer ulsvc_…` by sdk-core's `ServiceCredentialAuth`. Exclusive with
   * `apiKey`, `sessionToken`, `email` and `password`. Low-level only: `OpsClient` takes it
   * through {@link OpsClient.forDelegation}, never through its constructor.
   */
  serviceCredential?: string;
  /**
   * The delegated user's `uloa_` access token, sent as `X-Ulu-Access-Token` beside the service
   * credential (sdk-core 0.25.0). Requires `serviceCredential`. A caller-supplied
   * `X-Ulu-Access-Token` header is always refused; this field is the only way to send one.
   */
  accessToken?: string;
}

/** Alphanumeric + hyphens/underscores, 1–100 chars */
export const ORG_SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;

/** The header the tracker's org-context middleware reads (after `:slug` and `X-Org-Id`). */
export const ORG_SLUG_HEADER = 'X-Org-Slug';

/**
 * sdk-core `HttpClient` instance fields that are WRITTEN during operation and
 * must be shared by every {@link OpsHttpClient.withOrg} view (see there). The
 * list is the census of `this.<field> =` assignments in sdk-core 0.17.0's
 * http-client outside the constructor; a new mutable field in sdk-core needs a
 * row here, which is why the org-scope tests exercise refresh dedup and
 * rate-limit visibility through views rather than trusting this list.
 */
const SHARED_CLIENT_STATE = ['refreshPromise', 'lastRateLimitInfo', 'rateLimitWarningFired', 'authStrategy'] as const;

function assertOrgSlug(value: string, path: string): void {
  if (!ORG_SLUG_PATTERN.test(value)) {
    throw new InputValidationError(
      `Invalid ${path}: must be 1-100 alphanumeric characters, hyphens, or underscores`,
      [{ code: 'custom', path: [path], message: 'must be 1-100 alphanumeric characters, hyphens, or underscores' }]
    );
  }
}

/**
 * HTTP client for ops-uluops-api using native fetch
 */
export class OpsHttpClient extends HttpClient {
  /**
   * Construct a low-level HTTP client for ops-uluops-api.
   *
   * @param config - {@link HttpClientConfig}. When `orgSlug` is provided it is
   *   validated against `^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$` and set as the
   *   `X-Org-Slug` header on every request; the strict pattern prevents header
   *   injection via CRLF or whitespace.
   * @throws {InputValidationError} If `orgSlug` is present but not 1–100
   *   alphanumeric characters, hyphens, or underscores.
   */
  /**
   * Per-call org override (project-org-routing-and-rehome spec §3.2, 6.2.0).
   * Set only on views minted by {@link withOrg}; the root client never has one.
   */
  private orgOverride?: string;
  /**
   * Set instead of throwing when `withOrg` is handed an invalid slug: every
   * method on OpsClient returns a Promise, so the caller's `.catch`/`await`
   * must see the error — a synchronous throw from inside a non-async arrow
   * would escape both. Surfaced as a rejection of the view's first request.
   */
  private orgInvalid?: InputValidationError;
  /**
   * The client a view was minted from; `undefined` on the root itself. Views
   * of views chain to the one root, never to each other.
   */
  private orgRoot?: OpsHttpClient;

  constructor(config: HttpClientConfig = {}) {
    if (config.orgSlug) assertOrgSlug(config.orgSlug, 'orgSlug');
    super({
      ...config,
      baseUrl: config.baseUrl ?? DEFAULT_BASE_URL,
      sdkName: '@uluops/ops-sdk',
      sdkVersion: SDK_VERSION,
      loggerPrefix: '[ops-sdk:http]',
      defaultHeaders: {
        ...(config.orgSlug ? { [ORG_SLUG_HEADER]: config.orgSlug } : {}),
      },
    });
  }

  /**
   * A view of this client whose every request carries `X-Org-Slug: <org>`,
   * overriding the constructor-level `orgSlug` (per-request headers win over
   * `defaultHeaders` in sdk-core). The view shares this client's auth
   * strategy, fetch adapter and configuration — it is the same client, seen
   * through one org — so a session installed on the root is honoured here.
   *
   * Precedence on the wire, lowest to highest: personal org (no header) <
   * constructor `orgSlug` < this per-call `org`. An API key BOUND to an org
   * ignores both headers and 403s (`ORG_ACCESS_DENIED`) if they name a
   * different org — that is the platform's rule, surfaced verbatim.
   *
   * An invalid `org` (not 1–100 alphanumeric characters, hyphens, or
   * underscores — the same pattern as `orgSlug`; it is a header value, so
   * CRLF/whitespace can never reach the wire) does not throw here: the view's
   * requests REJECT with `InputValidationError` before anything is sent, so
   * `await client.projects.list({ org })` fails the way every other input
   * error does.
   */
  withOrg(org: string): OpsHttpClient {
    // `"personal"` is the reserved no-org value (the same sentinel the
    // workspace file uses): the root client, no per-call header. It does not
    // cancel a constructor-level `orgSlug` — that is a defaultHeader sdk-core
    // always sends; callers that need "personal despite a constructor org"
    // construct without one (the tracker MCP has none since 2.1.0).
    if (org === 'personal') return this;
    // Prototype-chained view: reads (auth strategy, adapter, config) fall
    // through to this instance; only the override fields are set on the view.
    // sdk-core's verbs (get/post/patch/put/delete) all delegate to `request`,
    // so the override below covers them. It does NOT cover requestRaw,
    // requestBinary or requestStream, which reach fetch directly: on a scoped
    // view those send no X-Org-Slug and skip the orgInvalid rejection. No
    // ops-sdk operation uses them on a scoped path today (ship run #48).
    const root = this.orgRoot ?? this;
    const view: OpsHttpClient = Object.create(root) as OpsHttpClient;
    view.orgRoot = root;
    // sdk-core keeps its resilience state in instance fields written through
    // `this` — the token-refresh dedup gate (`refreshPromise`), the last
    // rate-limit headers and the once-per-threshold warning latch, and the
    // auth strategy itself. A plain write through a prototype-chained view
    // creates an OWN property on the view and leaves the root's field
    // untouched, so N concurrent scoped 401s each started their own re-login
    // (which, under the API's single-session default, revoked each other) and
    // rate-limit state recorded through a view was invisible on the root
    // (ship run #48, code-auditor). Forward reads and writes of those fields
    // to the root so every view IS the root for state, and a view for headers.
    this.shareClientState(view, root);
    try {
      assertOrgSlug(org, 'org');
      view.orgOverride = org;
    } catch (err) {
      view.orgInvalid = err instanceof InputValidationError ? err : new InputValidationError(String(err), []);
    }
    return view;
  }

  /** The org this view is scoped to, or `undefined` on the root client. */
  get scopedOrg(): string | undefined {
    return this.orgOverride;
  }

  private shareClientState(view: OpsHttpClient, root: OpsHttpClient): void {
    for (const field of SHARED_CLIENT_STATE) {
      Object.defineProperty(view, field, {
        get: () => (root as unknown as Record<string, unknown>)[field],
        set: (value: unknown) => { (root as unknown as Record<string, unknown>)[field] = value; },
        enumerable: false,
        configurable: false,
      });
    }
  }

  private contextCapture?: (context: ResponseContext | null) => void;

  /** A fresh view used by one SDK operation, never stored on the shared client. */
  withResponseCapture(capture: (context: ResponseContext | null) => void): OpsHttpClient {
    const view: OpsHttpClient = Object.create(this) as OpsHttpClient;
    const root = this.orgRoot ?? this;
    view.orgRoot = root;
    this.shareClientState(view, root);
    view.contextCapture = capture;
    return view;
  }

  override request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', endpoint: string, data: object | undefined, options: RequestOptions & { withResponseContext: true }): Promise<WithResponseContext<T>>;
  override request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', endpoint: string, data?: object, options?: RequestOptions & { withResponseContext?: false }): Promise<T>;
  override request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', endpoint: string, data: object | undefined, options: RequestOptions): Promise<T | WithResponseContext<T>>;
  override async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', endpoint: string,
    data?: object, options?: RequestOptions
  ): Promise<T | WithResponseContext<T>> {
    // Clear preflight metadata before every request, including network failures.
    this.contextCapture?.(null);
    if (this.orgInvalid) throw this.orgInvalid;
    let wireOptions = options;
    if (this.orgOverride !== undefined) {
      const smuggled = Object.keys(options?.headers ?? {}).find(h => /^x-org-(slug|id)$/i.test(h));
      if (smuggled !== undefined) {
        throw new InputValidationError(
          `Refusing request header ${smuggled} on an org-scoped call: the per-call org (${this.orgOverride}) is the only org channel`,
          [{ code: 'custom', path: ['headers', smuggled], message: 'org headers may not be set per request on a scoped view' }]
        );
      }
      wireOptions = { ...options, headers: { ...(options?.headers ?? {}), [ORG_SLUG_HEADER]: this.orgOverride } };
    }
    if (!this.contextCapture) return super.request<T>(method, endpoint, data, wireOptions ?? {});
    const result = await super.request<T>(method, endpoint, data, { ...wireOptions, withResponseContext: true });
    this.contextCapture(result.context);
    return options?.withResponseContext ? result : result.data;
  }
}
