#!/usr/bin/env node
/**
 * File-size guard: large source files stop growing.
 *
 * Every production source file stays within LIMIT lines. The files already
 * over it are recorded in file-size-baseline.json at the size they had, and
 * fail once they are more than ROOM lines past it, so a small fix in a large
 * file still goes in. A Rust file's trailing `mod tests` isn't counted.
 *
 * Why ROOM is 100: replayed over the last 200 commits on main (20 Nov to
 * 19 Dec 2026), no room would have stopped 80 of them, 100 lines 22.
 *
 *   node scripts/check-file-sizes.mjs            check (part of pnpm check:loc)
 *   node scripts/check-file-sizes.mjs --update   record files that shrank; never raises a number
 *
 * To let a file grow on purpose, edit its number by hand, so the raise shows
 * up in review.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMIT = 1200;
export const ROOM = 100;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'scripts/file-size-baseline.json');
const AREAS = ['src', 'src-tauri/src', 'mobile/src', 'packages', 'services', 'chrome-extension'];

/** Production code: not tests, test helpers, the harness, generated files or type declarations. */
export function isProduction(file) {
  if (!/\.(rs|tsx?|mjs|js)$/.test(file) || /\.(d|gen)\.ts$/.test(file)) return false;
  if (/(^|\/)(tests?|__tests__|testdata|fixtures|harness|vendor)\//.test(file)) return false;
  return !/(\.test\.|\.spec\.|(^|[_/])tests?\.rs$|(^|\/)(testkit|fixtures)\.rs$)/.test(file);
}

/** Lines that count: for Rust, everything before a trailing `mod tests`. */
export function countLines(file, text) {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (!file.endsWith('.rs')) return lines.length;
  const at = lines.findIndex((line, i) => {
    if (line.trim() !== '#[cfg(test)]') return false;
    let next = i + 1;
    while (/^#\[/.test(lines[next] ?? '')) next += 1;
    return /^(pub(\([a-z]+\))? )?mod \w+ \{/.test(lines[next] ?? '');
  });
  if (at === -1) return lines.length;
  // Only when the module is the end of the file: code after it still counts.
  const close = lines.findIndex((line, i) => i > at && line === '}');
  return close !== -1 && lines.slice(close + 1).every((l) => l.trim() === '') ? at : lines.length;
}

/** What is over its ceiling, and what shrank below its recorded number. */
export function compare(sizes, baseline, limit = LIMIT, room = ROOM) {
  const grew = [];
  const shrank = [];
  for (const [file, lines] of Object.entries(sizes)) {
    const recorded = Object.hasOwn(baseline, file) ? baseline[file] : undefined;
    const ceiling = recorded === undefined ? limit : recorded + room;
    if (lines > ceiling) grew.push({ file, lines, ceiling });
    else if (recorded !== undefined && lines < recorded) shrank.push({ file, lines, recorded });
  }
  const gone = Object.keys(baseline).filter((file) => !Object.hasOwn(sizes, file));
  return { grew, shrank, gone };
}

/** The baseline after files shrank, were split or went: numbers only fall. */
export function lowered(sizes, baseline, limit = LIMIT) {
  return Object.fromEntries(
    Object.entries(baseline)
      .filter(([file]) => Object.hasOwn(sizes, file) && sizes[file] > limit)
      .map(([file, recorded]) => [file, Math.min(recorded, sizes[file])])
      .sort(([a], [b]) => (a < b ? -1 : 1))
  );
}

function measure() {
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...AREAS],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  const files = [...new Set(listed.split('\n'))].filter(
    (f) => f && isProduction(f) && existsSync(path.join(ROOT, f))
  );
  return Object.fromEntries(
    files.map((f) => [f, countLines(f, readFileSync(path.join(ROOT, f), 'utf8'))])
  );
}

function main() {
  const sizes = measure();
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8')).files;
  if (process.argv.includes('--update')) {
    const files = lowered(sizes, baseline);
    writeFileSync(BASELINE, `${JSON.stringify({ limit: LIMIT, files }, null, 2)}\n`);
    console.log(`Recorded ${Object.keys(files).length} files over ${LIMIT} lines.`);
  }
  const { grew, shrank, gone } = compare(sizes, JSON.parse(readFileSync(BASELINE, 'utf8')).files);
  for (const { file, lines, ceiling } of grew) {
    console.error(`  ✗ ${file}: ${lines} lines (ceiling ${ceiling})`);
  }
  if (shrank.length + gone.length > 0) {
    console.log(
      `  ${shrank.length + gone.length} recorded file(s) got smaller or went: run "pnpm check:loc:update" to keep the gain.`
    );
  }
  if (grew.length > 0) {
    console.error(
      `FAIL: ${grew.length} file(s) past their ceiling. Move the new code to a file of its own, or raise the number in scripts/file-size-baseline.json on purpose.`
    );
    process.exit(1);
  }
  console.log(`OK: ${Object.keys(sizes).length} source files within their ceilings.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
