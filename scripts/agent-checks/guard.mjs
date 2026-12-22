#!/usr/bin/env node
/**
 * A Claude Code PreToolUse hook: a coding agent may not edit the files that
 * hold the ratchets' numbers, nor generated files, by hand.
 *
 * The ratchets (file size, swallowed errors, clippy, coverage, styles) only
 * work if their recorded numbers can't be raised to make a check pass. Their
 * own `--update` lowers them after an improvement; raising one is a person's
 * decision, in a reviewed commit. Generated files are rebuilt by their script.
 *
 * Reads the hook input on stdin; prints a deny decision, or nothing.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const GUARDED = [
  'scripts/file-size-baseline.json',
  'scripts/swallowed-errors-baseline.json',
  'scripts/clippy-baseline.json',
  'scripts/coverage-floors.json',
  'scripts/inline-style-baseline.json',
  'scripts/loc-baseline.json',
  'scripts/token-layer-baseline.json',
  'scripts/a11y-baseline.json',
];

/** Why `file` may not be edited by hand, or null. */
export function refusal(file, root = ROOT) {
  if (!file) return null;
  const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
  if (GUARDED.includes(rel)) {
    return `${rel} records a check's numbers, and may only go down through its own --update after an improvement. Fix the code instead; if the number really must rise, ask the person you're working with.`;
  }
  if (/\.generated\.[a-z]+$/.test(rel)) {
    return `${rel} is generated: change its source and rebuild it with its script.`;
  }
  return null;
}

/** The files a tool call would write. */
export function targets(input) {
  const t = input?.tool_input ?? {};
  if (Array.isArray(t.edits) && t.file_path) return [t.file_path];
  return [t.file_path, t.notebook_path, t.path].filter(Boolean);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.exit(0);
  }
  const why = targets(input)
    .map((f) => refusal(f))
    .find(Boolean);
  if (why) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: why,
        },
      })
    );
  }
}
