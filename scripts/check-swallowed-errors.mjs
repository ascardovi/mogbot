#!/usr/bin/env node
/**
 * Errors thrown away without a word may only get fewer.
 *
 * Counts, per production file, the places that drop an error silently: an
 * empty `catch`, a `.catch(() => {})`, and in Rust a statement ending in
 * `.ok();` or a store write under `let _ =`. A failed save nobody hears about
 * is how work goes missing. swallowed-errors-baseline.json holds today's
 * counts; a file that gains one fails.
 *
 * Meant it? Say why in a comment inside the empty catch (it then doesn't
 * count), or use `.or_log("what it was")` for a best-effort write in Rust.
 *
 *   node scripts/check-swallowed-errors.mjs            check (pnpm check:swallowed, in CI)
 *   node scripts/check-swallowed-errors.mjs --update   record files that improved; never raises a count
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countLines, isProduction } from './check-file-sizes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'scripts/swallowed-errors-baseline.json');
const AREAS = ['src', 'src-tauri/src', 'mobile/src', 'packages', 'services', 'chrome-extension'];

const SCRIPT = [
  /\bcatch\s*(\([^)]*\))?\s*\{\s*\}/g,
  /\.catch\(\s*(\([^)]*\)|\w+)\s*=>\s*(\{\s*\}|undefined|null)\s*\)/g,
];
const RUST = [/\.ok\(\);/g, /\blet _ = (?:\w+::)*store::\w+\(/g];

export function countSwallowed(file, text) {
  const rust = file.endsWith('.rs');
  const code = rust ? text.split('\n').slice(0, countLines(file, text)).join('\n') : text;
  return (rust ? RUST : SCRIPT).reduce((n, re) => n + (code.match(re)?.length ?? 0), 0);
}

export function compare(counts, baseline) {
  const more = [];
  let fewer = 0;
  for (const [file, count] of Object.entries(counts)) {
    const was = Object.hasOwn(baseline, file) ? baseline[file] : 0;
    if (count > was) more.push({ file, count, was });
    if (count < was) fewer += 1;
  }
  return { more, fewer };
}

/** Counts only fall; a file that is clean or gone leaves the list. */
export const lowered = (counts, baseline) =>
  Object.fromEntries(
    Object.entries(baseline)
      .map(([file, was]) => [file, Math.min(was, counts[file] ?? 0)])
      .filter(([, count]) => count > 0)
      .sort(([a], [b]) => (a < b ? -1 : 1))
  );

export function measure() {
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...AREAS],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  const counts = {};
  for (const file of new Set(listed.split('\n'))) {
    if (!file || !isProduction(file) || !existsSync(path.join(ROOT, file))) continue;
    counts[file] = countSwallowed(file, readFileSync(path.join(ROOT, file), 'utf8'));
  }
  return counts;
}

function main() {
  const counts = measure();
  let baseline = JSON.parse(readFileSync(BASELINE, 'utf8')).files;
  if (process.argv.includes('--update')) {
    baseline = lowered(counts, baseline);
    writeFileSync(BASELINE, `${JSON.stringify({ files: baseline }, null, 2)}\n`);
  }
  const { more, fewer } = compare(counts, baseline);
  for (const { file, count, was } of more) {
    console.error(`  ✗ ${file}: ${count} errors dropped silently (was ${was})`);
  }
  if (more.length > 0) {
    console.error(
      'FAIL: handle or log the error. If dropping it is right, say why in a comment inside the empty catch, or use .or_log("…") in Rust.'
    );
    process.exit(1);
  }
  if (fewer > 0) console.log(`  ${fewer} file(s) improved: run "pnpm check:swallowed:update".`);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`OK: no new errors dropped silently (${total} known).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
