/**
 * sdk-core 0.24.0 (ops-sdk 7.7.0): ClientRefusedError is re-exported, is sdk-core's own class (one
 * copy in the tree, so instanceof holds across the boundary), and an OpsClient call whose path
 * argument is '..' is refused before anything is sent.
 */
import { describe, it, expect, afterEach } from 'vitest';
import nock from 'nock';
import * as core from '@uluops/sdk-core/errors';
import * as errors from '../../src/errors/errors.js';
import * as root from '../../src/index.js';
import { OpsClient } from '../../src/client.js';

describe('ClientRefusedError re-export', () => {
  it('is sdk-core\'s class and guard, from errors and root', () => {
    expect(errors.ClientRefusedError).toBe(core.ClientRefusedError);
    expect(errors.isClientRefusedError).toBe(core.isClientRefusedError);
    expect(root.ClientRefusedError).toBe(core.ClientRefusedError);
    expect(root.isClientRefusedError).toBe(core.isClientRefusedError);
  });
});

describe('OpsClient refuses a dot-segment path argument before sending', () => {
  afterEach(() => nock.cleanAll());

  it('projects.get("..") throws ClientRefusedError and sends nothing', async () => {
    const sent: string[] = [];
    const scope = nock('https://api.example.com').persist().get(/.*/).reply(200, { data: {} });
    scope.on('request', (req: { path: string }) => sent.push(req.path));
    const client = new OpsClient({ baseUrl: 'https://api.example.com/api/v1', apiKey: 'ulr_' + 'a'.repeat(32), retries: 1 });
    const e = await client.projects.get('..').then(() => undefined, (x: unknown) => x);
    expect(errors.isClientRefusedError(e)).toBe(true);
    expect(errors.isValidationError(e)).toBe(true);
    expect((e as errors.ValidationError).code).toBe('CLIENT_REFUSED');
    expect(sent).toEqual([]);
    // control: the same recorder sees a request that is sent
    await client.projects.get('real-project').catch(() => undefined);
    expect(sent.length).toBe(1);
  });
});
