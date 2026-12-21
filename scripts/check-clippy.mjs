#!/usr/bin/env node
/**
 * Clippy, where a kind of warning may only get rarer.
 *
 * Plain `cargo clippy` passed whatever it found, so warnings piled up unread.
 * clippy-baseline.json holds how many of each lint are left; one more of any
 * fails, and shows them all so the new one is easy to find.
 * Some code is only compiled on one system, so a count is the higher of macOS
 * and Linux (CI). Run --update only when both have fewer.
 *
 *   node scripts/check-clippy.mjs            check (CI and scripts/ci-local.sh rust)
 *   node scripts/check-clippy.mjs --update   record lints that got rarer; never raises a count
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'scripts/clippy-baseline.json');

/** Every warning clippy reported, by lint, from cargo's JSON lines. */
export function byLint(output) {
  const lints = {};
  for (const line of output.split('\n')) {
    if (!line.startsWith('{')) continue;
    const { reason, message } = JSON.parse(line);
    if (reason !== 'compiler-message' || message.level !== 'warning' || !message.code) continue;
    (lints[message.code.code] ??= []).push(message.rendered);
  }
  return lints;
}

/** Lints reported more often than recorded (one never recorded: more than none). */
export const more = (lints, baseline) =>
  Object.keys(lints).filter((lint) => lints[lint].length > (baseline[lint] ?? 0));

export const lowered = (lints, baseline) =>
  Object.fromEntries(
    Object.entries(baseline)
      .map(([lint, was]) => [lint, Math.min(was, lints[lint]?.length ?? 0)])
      .filter(([, count]) => count > 0)
  );

function main() {
  const run = spawnSync(
    'cargo',
    [
      'clippy',
      '--manifest-path',
      'src-tauri/Cargo.toml',
      '--message-format=json',
      '--',
      '-A',
      'clippy::uninlined_format_args',
    ],
    {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    }
  );
  if (run.status !== 0) {
    for (const line of run.stdout.split('\n')) {
      if (!line.startsWith('{')) continue;
      const { message } = JSON.parse(line);
      if (message?.level === 'error') console.error(message.rendered);
    }
    process.exit(run.status ?? 1);
  }
  const lints = byLint(run.stdout);
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8')).lints;
  if (process.argv.includes('--update')) {
    writeFileSync(BASELINE, `${JSON.stringify({ lints: lowered(lints, baseline) }, null, 2)}\n`);
  }
  const worse = more(lints, baseline);
  for (const lint of worse) {
    console.error(lints[lint].join('\n'));
    console.error(`  ✗ ${lint}: ${lints[lint].length} (was ${baseline[lint] ?? 0})`);
  }
  if (worse.length > 0) process.exit(1);
  const left = Object.values(lints).reduce((n, found) => n + found.length, 0);
  console.log(`OK: no new clippy warnings (${left} known).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
