#!/usr/bin/env node
/**
 * Which screens a change altered: every harness scenario drawn before and
 * after, compared.
 *
 * A refactor that moves code should change no screen; a change that means to
 * alter one should alter only that one. This draws each scenario on two
 * running harnesses (the base and the change), settles its animations, and
 * compares what the page holds (its markup, with ids and inline styles that
 * differ between runs taken out) and how it looks (a screenshot). It doesn't
 * fail anything: it lists the screens that differ, with both pictures, for a
 * person to look at.
 *
 *   node scripts/check-screens.mjs capture <origin> <out dir> [--shard i/n] [filter]
 *   node scripts/check-screens.mjs compare <base dir> <change dir> <report dir>
 *
 * Capture also checks that the screen tells the truth: the "Needs you" numbers
 * it shows (the bell and the sidebar row) must equal what the shared counting
 * function (`needsYouCount`, the one the phone uses too) gets from the very
 * data the harness's backend sent. A mismatch is listed under "Not the truth"
 * and fails `compare --truth`, because a wrong number is wrong on its own,
 * not just different from before.
 *
 * Start each harness with SHIPSTUDIO_HARNESS_PORT=<port> pnpm harness, from
 * its own checkout. Used on 21 Dec 2026 to check that splitting the chat
 * screen changed none of 139 chat screens.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome } from './headless-chrome.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Markup with what differs from run to run taken out: generated ids, inline styles, motion flags. */
export function normalise(html) {
  return html
    .replace(/_r_[a-z0-9]+_|:r[a-z0-9]+:/g, 'ID')
    .replace(/local-[0-9a-f-]+/g, 'LOCAL')
    .replace(/ style="[^"]*"/g, '')
    .replace(/blob:[^"]+/g, 'BLOB')
    .replace(/ data-(stream|gliding|arrived|entering|leaving|fade)[a-z-]*="[^"]*"/g, '');
}

/** The numbers a "Needs you" label shows: "Needs you · 3", "2 need you", "Nothing right now". */
export function shownCount(text) {
  const t = text.replace(/\s+/g, ' ');
  if (/nothing right now/i.test(t)) return 0;
  const m = t.match(/Needs you · (\d+)(\+?)/) ?? t.match(/(\d+)(\+?) needs? you/);
  if (!m) return null;
  // "99+": the row's cap, saying "at least 99".
  return m[2] ? { atLeast: Number(m[1]) } : Number(m[1]);
}

/** Each place on the screen that shows a number and the number it should show; [] when they agree. */
export function untruths(truth) {
  if (!truth) return [];
  return truth.shown
    .map((s) => ({ ...s, count: shownCount(s.text) }))
    .filter((s) => s.count !== null)
    .filter((s) =>
      typeof s.count === 'object' ? truth.expected < s.count.atLeast : s.count !== truth.expected
    )
    .map((s) => ({ ...s, count: typeof s.count === 'object' ? `${s.count.atLeast}+` : s.count }))
    .map((s) => `${s.where} shows ${s.count}, the data says ${truth.expected}`);
}

/** How two captures of one screen compare. */
export function verdict(base, change) {
  if (!base || !change) return base ? 'gone' : 'new';
  if (base.markup === change.markup && base.pixels === change.pixels) return 'same';
  if (base.markup === change.markup) return 'looks different';
  return 'changed';
}

const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

class Page {
  #ws;
  #id = 0;
  #pending = new Map();
  static async attach(url) {
    const page = new Page();
    page.#ws = new WebSocket(url);
    await new Promise((res, rej) => {
      page.#ws.addEventListener('open', res, { once: true });
      page.#ws.addEventListener('error', rej, { once: true });
    });
    page.#ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      const p = msg.id && page.#pending.get(msg.id);
      if (!p) return;
      page.#pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    });
    return page;
  }
  send(method, params = {}) {
    const id = ++this.#id;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails)
      throw new Error(res.exceptionDetails.exception?.description ?? 'evaluate failed');
    return res.result.value;
  }
  close() {
    this.#ws.close();
  }
}

const TRUTH = `(() => {
  const t = window.__harness && window.__harness.truth;
  const o = window.__harnessReplies && window.__harnessReplies.agents_overview;
  if (!t || !o || !Array.isArray(o.agents)) return null;
  const setup = window.__harnessReplies.agents_team_setup ?? null;
  const shown = [];
  for (const el of document.querySelectorAll('.agents-inflight [aria-label^="Needs you"]'))
    shown.push({ where: 'the bell', text: el.getAttribute('aria-label') });
  for (const el of document.querySelectorAll('.agents-needs-you-row'))
    shown.push({ where: 'the Needs you row', text: el.textContent });
  return { expected: t.needsYouCount(o.agents, setup), shown };
})()`;

/** `Date` stopped at one moment: 21 Dec 2026, 15:00 UTC. Timers still run. */
const FROZEN_CLOCK = `(() => {
  const T = Date.UTC(2026, 11, 21, 15, 0, 0);
  const D = Date;
  function F(...a) { return new.target ? new D(...(a.length ? a : [T])) : new D(T).toString(); }
  F.prototype = D.prototype;
  F.now = () => T;
  F.parse = D.parse;
  F.UTC = D.UTC;
  globalThis.Date = F;
})();`;

const SETTLE = `(() => { for (const a of document.getAnimations()) { const t = a.effect && a.effect.getComputedTiming(); if (t && Number.isFinite(t.endTime)) a.finish(); } return true; })()`;

async function capture(origin, out, shardArg, filter) {
  const [shard, shards] = (shardArg ?? '1/1').split('/').map(Number);
  mkdirSync(out, { recursive: true });
  const chrome = await launchChrome({
    tool: 'check-screens',
    basePort: Number(process.env.HARNESS_CDP_PORT ?? 9533),
    args: [
      '--window-size=1440,900',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      'about:blank',
    ],
  });
  const { webSocketDebuggerUrl } = await (
    await fetch(`http://127.0.0.1:${chrome.port}/json/version`)
  ).json();
  const browser = await Page.attach(webSocketDebuggerUrl);
  async function open(url, viewport) {
    const { browserContextId } = await browser.send('Target.createBrowserContext', {});
    const { targetId } = await browser.send('Target.createTarget', {
      url: 'about:blank',
      browserContextId,
    });
    const page = await Page.attach(`ws://127.0.0.1:${chrome.port}/devtools/page/${targetId}`);
    await page.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    // One fixed moment for every page, so a fixture written "now" and a
    // "5 min ago" read the same in both runs (they differed by the second).
    await page.send('Page.enable');
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FROZEN_CLOCK });
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: viewport?.width ?? 1280,
      height: viewport?.height ?? 820,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.send('Page.navigate', { url });
    return {
      page,
      close: () =>
        browser.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}),
    };
  }
  const probe = await open(`${origin}/harness.html?chrome=off`);
  const deadline = Date.now() + 30_000;
  while (!(await probe.page.eval('!!window.__harness').catch(() => false))) {
    if (Date.now() > deadline) throw new Error(`no harness at ${origin}`);
    await sleep(200);
  }
  const all = JSON.parse(
    await probe.page.eval(
      'JSON.stringify(window.__harness.scenarios.map(s=>({id:s.id,command:s.command,viewport:s.viewport})))'
    )
  );
  probe.page.close();
  await probe.close();
  const scenarios = all
    .filter((s) => s.id.startsWith(filter ?? ''))
    .filter((_, i) => i % shards === shard - 1);
  const index = {};
  let next = 0;
  await Promise.all(
    Array.from({ length: Number(process.env.SCREENS_TABS ?? 4) }, async () => {
      while (next < scenarios.length) {
        const s = scenarios[next++];
        const url =
          `${origin}/harness.html?chrome=off&theme=light&scenario=${s.id}` +
          (s.command ? `&command=${encodeURIComponent(s.command)}` : '');
        const { page, close } = await open(url, s.viewport);
        try {
          const until = Date.now() + 25_000;
          while (
            !(await page.eval('!!window.__harnessReady').catch(() => false)) &&
            Date.now() < until
          ) {
            await sleep(150);
          }
          await sleep(600);
          await page.eval(SETTLE);
          await sleep(150);
          await page.eval(SETTLE);
          const html = await page.eval('document.body.innerHTML');
          // SCREENS_DUMP=1: keep the markup as compared, to see why two runs differ.
          if (process.env.SCREENS_DUMP)
            writeFileSync(path.join(out, `${s.id}.html`), normalise(html));
          const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
          writeFileSync(path.join(out, `${s.id}.png`), Buffer.from(data, 'base64'));
          const wrong = untruths(await page.eval(TRUTH).catch(() => null));
          index[s.id] = {
            markup: sha(normalise(html)),
            pixels: sha(data),
            ...(wrong.length ? { wrong } : {}),
          };
        } catch (e) {
          index[s.id] = { error: e.message };
        } finally {
          page.close();
          await close();
        }
      }
    })
  );
  browser.close();
  chrome.close();
  const file = path.join(out, `index-${shard}.json`);
  writeFileSync(file, JSON.stringify(index, null, 1));
  console.log(`${Object.keys(index).length} screens captured from ${origin} into ${out}`);
}

function load(dir) {
  return Object.assign(
    {},
    ...readdirSync(dir)
      .filter((f) => /^index-\d+\.json$/.test(f))
      .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')))
  );
}

function compare(baseDir, changeDir, report, truth) {
  const base = load(baseDir);
  const change = load(changeDir);
  const ids = [...new Set([...Object.keys(base), ...Object.keys(change)])].sort();
  // One side drew (almost) nothing: its harness failed, not every screen.
  const drawn = (index) => Object.values(index).filter((v) => !v.error).length;
  if (drawn(base) < ids.length / 2 || drawn(change) < ids.length / 2) {
    const text = `## Screens: couldn't compare\n\nThe ${drawn(base) < ids.length / 2 ? 'before' : 'after'} side drew ${Math.min(drawn(base), drawn(change))} of ${ids.length} screens, so its harness failed to start or load. Nothing is listed; run again.\n`;
    mkdirSync(report, { recursive: true });
    writeFileSync(path.join(report, 'report.md'), text);
    if (process.env.GITHUB_STEP_SUMMARY)
      writeFileSync(process.env.GITHUB_STEP_SUMMARY, text, { flag: 'a' });
    console.log(text);
    if (truth) process.exitCode = 1;
    return;
  }
  const by = {};
  for (const id of ids) (by[verdict(base[id], change[id])] ??= []).push(id);
  mkdirSync(report, { recursive: true });
  for (const kind of ['changed', 'looks different', 'new']) {
    for (const id of by[kind] ?? []) {
      for (const [dir, side] of [
        [baseDir, 'before'],
        [changeDir, 'after'],
      ]) {
        const png = path.join(dir, `${id}.png`);
        if (existsSync(png)) copyFileSync(png, path.join(report, `${id}.${side}.png`));
      }
    }
  }
  const lies = ids.filter((id) => change[id]?.wrong?.length);
  const list = (kind) => (by[kind] ?? []).map((id) => `- \`${id}\``).join('\n') || '- none';
  const text = [
    `## Screens: ${(by.changed ?? []).length} changed, ${(by['looks different'] ?? []).length} look different, ${(by.same ?? []).length} the same`,
    '',
    `Of ${ids.length} harness screens. "Changed" means the page holds something different; "looks different" means the same content drawn differently (often a timing difference: open the pictures). Before and after pictures are in the screens artifact.`,
    '',
    '### Changed',
    list('changed'),
    '',
    '### Looks different',
    list('looks different'),
    ...((by.new ?? []).length ? ['', '### New screens', list('new')] : []),
    ...((by.gone ?? []).length ? ['', '### Screens no longer there', list('gone')] : []),
    '',
    '### Not the truth',
    ...(lies.length
      ? lies.flatMap((id) => change[id].wrong.map((w) => `- \`${id}\`: ${w}`))
      : ['- none: every "Needs you" number matches the data']),
  ].join('\n');
  writeFileSync(path.join(report, 'report.md'), `${text}\n`);
  if (process.env.GITHUB_STEP_SUMMARY)
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`, { flag: 'a' });
  console.log(text);
  if (truth && lies.length) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, ...rest] = process.argv.slice(2);
  const shardAt = rest.indexOf('--shard');
  const shard = shardAt === -1 ? undefined : rest.splice(shardAt, 2)[1];
  if (cmd === 'capture') await capture(rest[0], rest[1], shard, rest[2]);
  else if (cmd === 'compare') {
    const strict = rest.includes('--truth');
    const [b, c, out] = rest.filter((a) => a !== '--truth');
    compare(b, c, out, strict);
  } else {
    console.error(
      'Usage: check-screens.mjs capture <origin> <out> [--shard i/n] [filter] | compare <base> <change> <report>'
    );
    process.exit(2);
  }
}
