// The same cases run in api/src/validation.rs, so browser and server validation cannot drift apart.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateReviewRequest } from '@/lib/form/schema';

const { cases } = JSON.parse(readFileSync(new URL('../../shared/validation-cases.json', import.meta.url), 'utf8')) as {
  cases: {
    name: string;
    input: Record<string, unknown>;
    ok?: Record<string, string>;
    errors?: Record<string, string>;
  }[];
};

describe('shared validation cases', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const result = validateReviewRequest(c.input);
    if (c.errors) {
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors).toEqual(c.errors);
    } else {
      expect(result.ok).toBe(true);
      if (result.ok)
        for (const [k, v] of Object.entries(c.ok ?? {}))
          expect((result.data as unknown as Record<string, unknown>)[k]).toBe(v);
    }
  });
});
