/**
 * mcp-uluops-ai P1a-0-0: the status sets ops-sdk exports for the remote MCP's grant check.
 */
import { RESOLVING_STATUSES, RUN_REOPENABLE_STATUSES, SUPPRESSING_STATUSES, STATUSES } from '../src/index.js';

const sorted = (s: ReadonlySet<string>) => [...s].sort();

describe('status sets (P1a-0-0)', () => {
  it('RESOLVING_STATUSES is completed, wontfix, false-positive', () => {
    expect(sorted(RESOLVING_STATUSES)).toEqual(['completed', 'false-positive', 'wontfix']);
  });

  it('RUN_REOPENABLE_STATUSES is completed', () => {
    expect(sorted(RUN_REOPENABLE_STATUSES)).toEqual(['completed']);
  });

  it('SUPPRESSING_STATUSES is exactly wontfix, false-positive, observation, and excludes deferred', () => {
    expect(sorted(SUPPRESSING_STATUSES)).toEqual(['false-positive', 'observation', 'wontfix']);
    expect(SUPPRESSING_STATUSES.has('deferred')).toBe(false);
  });

  it('every member is a known status', () => {
    for (const s of [...RESOLVING_STATUSES, ...RUN_REOPENABLE_STATUSES, ...SUPPRESSING_STATUSES]) {
      expect(STATUSES).toContain(s);
    }
  });
});
