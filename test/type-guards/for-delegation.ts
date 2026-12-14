/**
 * Compile-only guard for mcp-uluops-ai P1a-2 (R7-H2), checked by `npm run typecheck:types`, never
 * run by vitest. `forDelegation` without `baseUrl` must fail to type-check (the runtime refusal is
 * in test/for-delegation.test.ts), and the public constructor's config must not accept the
 * delegation pair.
 */
import { OpsClient, type OpsClientConfig } from '../../src/index.js';

const SVC = 'ulsvc_test-service_cred_0123456789';
const UAT = 'uloa_test-access_tok_0123456789';

export const ok = OpsClient.forDelegation({ baseUrl: 'http://127.0.0.1:3100/api/v1', serviceCredential: SVC, accessToken: UAT });

// @ts-expect-error baseUrl is required on a delegation root
export const noBaseUrl = OpsClient.forDelegation({ serviceCredential: SVC, accessToken: UAT });

// @ts-expect-error a delegation root takes no orgSlug (R19)
export const withOrgSlug = OpsClient.forDelegation({ baseUrl: 'http://127.0.0.1:3100/api/v1', serviceCredential: SVC, accessToken: UAT, orgSlug: 'acme' });

// @ts-expect-error the public constructor does not take the service credential
export const publicCtor: OpsClientConfig = { serviceCredential: SVC };
