/**
 * Compile-only guard, checked by `npm run typecheck:types` (tsconfig.test-types.json), never run by
 * vitest. tsconfig.json excludes test/ and vitest strips types, so a config field that works at
 * runtime through the config spread (OpsHttpClient passes `...config` to sdk-core) could lose its
 * type with every test still green. 8.1.0's `forwardedFor` was exactly that: runtime since 8.0.0,
 * type only in 8.1.0 (review run, test-architect).
 */
import { OpsClient, type OpsClientConfig } from '../../src/index.js';

export const withForwardedFor: OpsClientConfig = { forwardedFor: '203.0.113.9' };
export const client = new OpsClient({ apiKey: 'ulr_x', forwardedFor: '203.0.113.9' });

// @ts-expect-error forwardedFor is a string (an IPv4 dotted quad), not a number
export const wrongType: OpsClientConfig = { forwardedFor: 123 };
