#!/usr/bin/env node
/**
 * Coverage floors for the parts of the desktop app that carry the most.
 *
 * CI's one floor was 4% of the whole app, which the agent code could fall far
 * below without anyone hearing. Each area here has its own, set just under
 * what it had when recorded. Raise a floor when its area has grown past it.
 *
 *   pnpm test:coverage --coverage.reporter=json-summary && node scripts/check-coverage.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Per cent of lines and of branches, by folder. */
export const FLOORS = JSON.parse(
  readFileSync(path.join(ROOT, 'scripts/coverage-floors.json'), 'utf8')
);

/** Each area's own numbers, from the summary's per-file ones. */
export function byArea(summary, areas) {
  const out = {};
  for (const area of areas) {
    const sum = { lines: [0, 0], branches: [0, 0] };
    for (const [file, found] of Object.entries(summary)) {
      if (!file.replaceAll('\\', '/').includes(`/${area}/`)) continue;
      for (const kind of ['lines', 'branches']) {
        sum[kind][0] += found[kind].covered;
        sum[kind][1] += found[kind].total;
      }
    }
    const pct = ([covered, total]) => (total === 0 ? 0 : (100 * covered) / total);
    out[area] = { lines: pct(sum.lines), branches: pct(sum.branches) };
  }
  return out;
}

export const below = (areas, floors) =>
  Object.entries(floors).flatMap(([area, floor]) =>
    Object.keys(floor)
      .filter((kind) => areas[area][kind] < floor[kind])
      .map((kind) => `${area}: ${areas[area][kind].toFixed(1)}% of ${kind}, floor ${floor[kind]}%`)
  );

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const summary = JSON.parse(
    readFileSync(path.join(ROOT, 'coverage/coverage-summary.json'), 'utf8')
  );
  const areas = byArea(summary, Object.keys(FLOORS));
  for (const [area, { lines, branches }] of Object.entries(areas)) {
    console.log(`  ${area}: ${lines.toFixed(1)}% of lines, ${branches.toFixed(1)}% of branches`);
  }
  const failed = below(areas, FLOORS);
  for (const line of failed) console.error(`  ✗ ${line}`);
  process.exit(failed.length > 0 ? 1 : 0);
}
