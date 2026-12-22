#!/usr/bin/env node
/**
 * The fast checks a coding agent runs before it says it's done.
 *
 * Only for what this session changed (tracked changes against HEAD, plus new
 * files), and only the checks that answer in seconds: formatting, lint and
 * types for TypeScript, rustfmt for Rust, and the ratchets (file size,
 * swallowed errors, CSS tokens) for everything. The slow ones (Rust tests,
 * clippy, the whole-conversation tests) stay in CI.
 *
 *   node scripts/agent-checks/checks.mjs          run, print what failed, exit 1 on a failure
 *   node scripts/agent-checks/checks.mjs --stop   as a Claude Code Stop hook: exit 2, so the
 *                                                 agent is told and keeps going
 *
 * Wired in .claude/settings.json (Claude Code) and named in AGENTS.md (Codex
 * and others), so every coding agent in this repo meets the same bar.
 */
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const run = promisify(execFile);
const CACHE = 'node_modules/.cache';

/** What this session changed: tracked edits against HEAD, and new files. */
export function changedFiles(root = ROOT) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const files = new Set([
    ...git('diff', '--name-only', 'HEAD'),
    ...git('ls-files', '--others', '--exclude-standard'),
  ]);
  return [...files].filter((f) => existsSync(path.join(root, f)));
}

const TS = /\.(ts|tsx|mts|cts|js|jsx|mjs)$/;
const FORMATTED = /\.(ts|tsx|mts|cts|js|jsx|mjs|css|json|md)$/;

/** Which checks the changed files need, as [name, command, args]. */
export function plan(files) {
  // Linted as CI lints them: the app with the main config, the shared code,
  // services and extension with the other one; nothing else is linted in CI.
  const src = files.filter((f) => TS.test(f) && f.startsWith('src/'));
  const other = files.filter(
    (f) => TS.test(f) && /^(packages|services|chrome-extension)\//.test(f)
  );
  const pretty = files.filter((f) => FORMATTED.test(f) && !f.endsWith('.generated.md'));
  const rust = files.filter((f) => f.endsWith('.rs'));
  const bin = (name) => path.join('node_modules/.bin', name);
  const steps = [];
  if (files.length === 0) return steps;
  steps.push(['file sizes', 'node', ['scripts/check-file-sizes.mjs']]);
  steps.push(['swallowed errors', 'node', ['scripts/check-swallowed-errors.mjs']]);
  if (files.some((f) => f.endsWith('.css') || f.endsWith('.tsx'))) {
    steps.push(['CSS tokens', 'node', ['scripts/check-css-tokens.mjs']]);
  }
  if (pretty.length) steps.push(['formatting', bin('prettier'), ['--check', ...pretty]]);
  if (src.length) {
    steps.push([
      'lint',
      bin('eslint'),
      ['--cache', '--cache-location', `${CACHE}/agent-checks-eslint`, ...src],
    ]);
  }
  if (other.length) {
    steps.push([
      'lint (shared code)',
      bin('eslint'),
      [
        '-c',
        'eslint.other.config.js',
        '--cache',
        '--cache-location',
        `${CACHE}/agent-checks-eslint-other`,
        ...other,
      ],
    ]);
  }
  if (src.length || other.some((f) => f.startsWith('packages/'))) {
    steps.push([
      'types',
      bin('tsc'),
      [
        '--noEmit',
        '-p',
        '.',
        '--incremental',
        '--tsBuildInfoFile',
        `${CACHE}/agent-checks.tsbuildinfo`,
      ],
    ]);
  }
  if (rust.length)
    steps.push(['Rust formatting', 'rustfmt', ['--check', '--edition', '2021', ...rust]]);
  return steps;
}

/** The end of a long output: the part that says what broke. */
export function tail(text, lines = 25) {
  const all = text.trim().split('\n');
  return (all.length > lines ? ['…', ...all.slice(-lines)] : all).join('\n');
}

async function main() {
  const stop = process.argv.includes('--stop');
  // Claude Code hands the hook its context on stdin. `stop_hook_active`: the
  // agent was already told once and stopped again (it may have been asked
  // not to touch those files). Then it isn't blocked a second time; the
  // person sees what still fails instead of a loop.
  let told = false;
  if (stop) {
    try {
      told = JSON.parse(readFileSync(0, 'utf8') || '{}').stop_hook_active === true;
    } catch {
      // No input, or not JSON: run as a plain check.
    }
  }
  const files = changedFiles();
  const steps = plan(files);
  if (steps.length === 0) process.exit(0);
  const env = { ...process.env, NODE_OPTIONS: '--no-experimental-webstorage', FORCE_COLOR: '0' };
  const results = await Promise.all(
    steps.map(async ([name, cmd, args]) => {
      try {
        await run(cmd, args, { cwd: ROOT, env, maxBuffer: 32 * 1024 * 1024 });
        return { name, ok: true };
      } catch (e) {
        return { name, ok: false, out: tail(`${e.stdout ?? ''}\n${e.stderr ?? ''}`) };
      }
    })
  );
  const failed = results.filter((r) => !r.ok);
  if (failed.length === 0) {
    console.log(
      `Agent checks passed (${results.map((r) => r.name).join(', ')}) for ${files.length} changed files.`
    );
    process.exit(0);
  }
  const report = [
    `These checks fail for the files you changed. Fix them before you finish; the same checks run in CI. If the person asked you not to touch these files, say which checks fail and stop:`,
    ...failed.map((r) => `\n## ${r.name}\n${r.out}`),
    `\nRun \`node scripts/agent-checks/checks.mjs\` to check again.`,
  ].join('\n');
  if (stop && told) {
    const names = failed.map((r) => r.name).join(', ');
    process.stdout.write(
      JSON.stringify({
        systemMessage: `Agent checks still fail (${names}). Run node scripts/agent-checks/checks.mjs to see them.`,
      })
    );
    process.exit(0);
  }
  console.error(report);
  process.exit(stop ? 2 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
