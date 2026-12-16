import { describe, expect, it } from 'vitest';
import { plainAgentName } from './plainAgent';

describe('plainAgentName', () => {
  it('is "Plain" when nothing has that name', () => {
    expect(plainAgentName(['Chief of Staff', 'Finance'])).toBe('Plain');
  });

  it('counts up past taken names, ignoring case and spaces', () => {
    expect(plainAgentName(['plain '])).toBe('Plain 2');
    expect(plainAgentName(['Plain', 'Plain 2', 'PLAIN 3'])).toBe('Plain 4');
  });
});
