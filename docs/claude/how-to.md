# How to Do Things in Ship Studio

These are the canonical patterns. Follow them — a DX refactor established primitives so the same logic isn't re-invented in every component. New code that bypasses these patterns will get flagged in review.

## New modal → use `<ModalFrame>` from `src/components/primitives/ModalFrame.tsx`

Don't hand-roll overlay divs, ESC handling, or close buttons.

```tsx
// ❌ Don't
<div className="my-modal-overlay" onClick={onClose}>
  <div className="my-modal-content" onClick={(e) => e.stopPropagation()}>
    <h3>Title</h3>
    <button onClick={onClose}>×</button>
    ...
  </div>
</div>

// ✅ Do
import { ModalFrame } from './primitives/ModalFrame';

<ModalFrame isOpen={isOpen} onClose={onClose} title="Title">
  {/* body */}
</ModalFrame>
```

For toggling state, pair with `useModalState()` from `src/hooks/useModalState.ts`.

## Loading spinner → use `<Spinner>` from `src/components/primitives/Spinner.tsx`

Don't hand-roll `border-top-color` + `animation: spin` divs — there used to be 16 per-feature copies.

```tsx
import { Spinner } from './primitives/Spinner';

<Spinner size="sm" />                                  {/* 14px — inline, inside buttons */}
<Spinner />                                            {/* 20px — default */}
<Spinner size="lg" style={{ color: 'var(--accent-active)' }} /> {/* 32px — section loading */}
```

The arc uses `currentColor` — set `color` on the spinner or let it inherit (inside a primary button it takes the accent's ink).

## New button → use the semantic button family from `src/components/primitives/`

Don't invent per-domain button classes (`foo-btn`, `xyz-action`, etc.) — they fragment the design system.

```tsx
// ❌ Don't
<button className="publish-btn primary" onClick={...}>Publish</button>

// ✅ Do
import { Button } from './primitives/Button';

<Button variant="primary" onClick={...}>Publish</Button>
```

`Button.tsx` is the component/API source of truth; the `base.css` `.button*` rules are its
token-driven implementation. Do not style an internal action by applying `.button` classes to a
raw element.

Variants: `default | primary | secondary | danger | ghost | warning | variable`. The default is
the neutral solid Figma button; `secondary` is the neutral outline treatment. Sizes:
`default | compact | large`; omitted `size` means the 30px `default`, while `compact` is reserved
for dense rows, toolbars, and tight popovers. Buttons hug their contents by default; use
`width="fill"` for full-width (`block` remains a backwards-compatible alias).

Choose by behavior: `Button` for actions, `IconButton` for icon-only actions, `ToggleButton` for
boolean state, `MenuButton` for dropdown triggers, and `SplitButton` for an action/menu pair. They
share the same appearance, variant, size, width, and token-driven states. Use `TextButton` for an
inline action in prose or metadata; it delegates button semantics and focus behavior to `Button`
but deliberately has no control surface, fixed height, radius, or shadow. Use `Tabs` for tab
navigation rather than hand-rolling `role="tab"` buttons, and `SegmentedControl` for mutually
exclusive filters or settings that update a value in place.

Use `PropertyField` for interactive values in the visual/CSS editors rather than treating them as
actions. Its `value` and `select` variants stay neutral. The `variable` variant uses the shared
purple variable tokens. Inherited/modified state is communicated by the accompanying label, not by
recoloring the field.

**When a raw `<button>` is fine** (don't force these into the button family):

- Geometry controls such as canvas handles, timeline points, and colour swatches
- Internals of another primitive where that primitive owns the interaction
- Large selection surfaces/cards with richer content than a normal label and icon
- Special equal-choice controls such as the conflict yours/theirs pair — changing their hierarchy is a design decision, not a cleanup

Everything else that's a standalone action button (CTA, submit, cancel, delete, confirm) uses `<Button variant>`.

## New workspace panel → give it a `dockSlotId` and let the rail place it

Don't position a panel yourself, and don't add a `grid-template-columns` rule
for it. Panels are placed by the workspace rail (`WorkspaceDock`), which the
user can rearrange per project.

```tsx
// ❌ Don't — a fixed column, in a fixed order, that nobody can move
<div className="preview-container--my-panel-pinned">…</div>

// ✅ Do
import { DockablePanel } from '../primitives/DockablePanel';
import { usePanelDockBinding } from '../../contexts/PanelDockContext';

const dock = usePanelDockBinding('myPanel');   // add the id to PANEL_META first
<DockablePanel dock={dock} docked={isDocked(layout, 'myPanel')} visible={isOpen} …>
```

Add the panel to `PANEL_META` and `DEFAULT_LAYOUT` in
[src/lib/workspaceLayout.ts](../../src/lib/workspaceLayout.ts); `normalizeLayout`
inserts it into every already-saved layout at that position. The rail then owns
its column, its width, its resize handle, and the header drag that moves it —
the panel owns only whether it is open and what it shows. Full design:
[docs/flexible-panels.md](../../docs/flexible-panels.md).

## Async state in components → use `useAsyncState` or `useInvoke`

Don't hand-roll `isLoading` + `error` + `data` state triples; they forget the mount guard, forget the `finally`, and drift.

```tsx
// ❌ Don't
const [data, setData] = useState(null);
const [isLoading, setIsLoading] = useState(false);
const [error, setError] = useState<string | null>(null);
const load = async () => {
  setIsLoading(true);
  try { setData(await invoke('cmd', {...})); } catch (e) { setError(String(e)); } finally { setIsLoading(false); }
};

// ✅ Do
import { useInvoke } from '../hooks/useInvoke';
const { data, isLoading, error, execute } = useInvoke<ResultType>('cmd');
// call execute({ args }) when ready
```

For non-Tauri promises use `useAsyncState(fn)` directly.

## Calling Tauri commands → prefer `useInvoke` in components

Reserve raw `invoke` calls for `src/lib/*.ts` wrappers. Components should call the wrapper functions (which can internally use `invoke` directly), and when the component needs loading/error state, they should use `useInvoke`.

## Copy-to-clipboard → use `useCopyToClipboard`

Don't call `navigator.clipboard.writeText` directly in components.

```tsx
// ✅ Do
const { copy, isCopied } = useCopyToClipboard({ onCopy: () => showToast('Copied', 'success') });
<button onClick={() => copy(text)}>{isCopied ? 'Copied!' : 'Copy'}</button>
```

## Polling → use `usePolling(fn, { intervalMs, enabled })`

Don't use raw `setInterval` in components — you'll forget the cleanup and you'll skip backoff on error.

```tsx
// ✅ Do
usePolling(async () => refreshStatus(path), { intervalMs: 3000, enabled: isFocused });
```

## CSS values → always use design tokens

Full token + primitive reference: [docs/design-system.md](../../docs/design-system.md)

Token import order is defined by [src/styles/global/token-manifest.json](../../src/styles/global/token-manifest.json). Definitions are split across core, semantic, component, and compatibility token files under `src/styles/global/`. Never use raw hex colors, raw spacing px, raw z-index numbers, or raw durations in consuming stylesheets.

```css
/* ❌ Don't */
.thing {
  color: #f59e0b;
  padding: 12px 16px;
  border-radius: 8px;
  z-index: 1000;
  box-shadow: 0 8px 24px rgba(0,0,0,0.4);
  transition: background 0.15s ease;
}

/* ✅ Do */
.thing {
  color: var(--accent-warning);
  padding: var(--spacing-md) var(--spacing-lg);
  border-radius: var(--radius-md);
  z-index: var(--z-modal-overlay);
  box-shadow: var(--shadow-md);
  transition: background var(--transition-interaction);
}
```

Need a value that doesn't exist yet? Add it to the correct layer named by the token manifest: reusable literals in `tokens-core.css`, product intent in `tokens-semantic.css`, and owner-specific contracts in `tokens-components.css`. `tokens-compatibility.css` holds only frozen legacy literals awaiting migration; never add to it.

**Raw color literals fail CI** (`pnpm check:patterns`). The rules:

- Colors used in 2+ files or belonging to a semantic family (status, info, purple, ANSI) → define a core color primitive and expose it through a semantic role. Alpha tints use the RGB-triplet companions; white tints and black scrims use the existing semantic overlay roles.
- Intentional one-off colors (brand hues, feature-specific accents) → a file-local token in a `:root` block at the top of that feature's CSS file, prefixed with the feature name (`--dm-failed-red`, `--setup-wizard-green`).
- A raw value that genuinely must stay (e.g. backgrounds matching xterm's theme) → tag the line with a `/* css-ok: reason */` comment.
- Font sizes use the type scale (`--font-size-xs` … `--font-size-3xl`). Off-scale sizes (15px, 17px…) are migration debt — round to the nearest token when touching that code.
- `@keyframes` names are **global** in CSS. Shared keyframes (`spin`, `fadeIn`, `skeleton-pulse`) live in base.css only; feature-specific ones must be feature-prefixed. Duplicates fail CI (a duplicate silently overrides every consumer app-wide based on import order).
- `var(--something)` referencing a token that's defined nowhere fails CI — an undefined var makes the declaration invalid and the style silently doesn't apply.

## Every control a person has, an agent has too

Julian, 19 Nov: agents manage everything. Any control a person has on desk or phone (tasks,
folders, pinning, conversations, model, independence, settings, notifications,
projects, routines, apps and logins, take over, pause, delete) also has an agent tool behind the
same approval wall (`mcp::decide`, the independence level, outside text capped). An agent's
change is shown as the agent's ("Mail added a task · 09:10"), never as the user's. Every design
spec has an **Agent control** section naming the tool and its card; a feature without one isn't
ready to build.

**Pills** only on the chat message box and on small tags and count chips. The chat header has no
chip: key, name and one muted line (the task line when there is open work), and a plain ⋯ icon
button. Every other button is the rectangular `Button`.

## Colour, theme and name → monochrome, both themes, name-free

Full model: [The accent](../../docs/design-system.md#the-accent) and [Themes](../../docs/design-system.md#themes-light-and-dark).

- **The accent is the Chief of Staff's colour**, scoped per agent (`useAccentScope`; `AccentScope` for portals). It means primary action, selection and "this is on" — **never status**. Running, success and info have their own roles (`--status-running`, `--accent-success`, `--status-info`); the Chief's colour may be red, amber or green.
- **Answers are neutral, never accent.** Allow on an approval, secret or prompt card is `variant="strong"`, never `primary` (`approvalNeutral.test.tsx`). Danger is told apart by an icon as well as hue.
- **Focus is neutral**: `--focus-ring`, never a hue or the accent.
- **Both themes, desktop and phone.** Semantic roles only, so light and dark both work; nothing assumes dark. `theme.test.ts` holds every role's light value and its contrast.
- **No literal colours or sizes in mobile.** Colours, radii, icon/avatar sizes and type sizes come from `mobile/src/lib/theme.ts`; scan tests in `mobile/__tests__/theme.node.test.ts` fail any literal.
- **The product name comes only from `brand.json`** (`BRAND.name` in TS, `brand::NAME` in Rust), and only where macOS or a connector needs a name. Copy says "the app", "here" or "this Mac". `scripts/check-brand-copy.mjs` (run by `pnpm check:patterns`) fails on the old name in `src/` copy and on brand-named files; `pnpm check:brand` checks the identity copies.
- **Tabs vs segmented**: underline `Tabs` for sections, segmented tabs in small dialogs, `SegmentedControl` for a value that changes in place — see [the rule](../../docs/design-system.md#underline-tabs-segmented-tabs-or-a-segmented-control).

## New CSS file → mind the folder structure

CSS lives under this folder structure:

```
src/styles/
├── global/      token layers and manifest, base rules, typography, shared keyframes
├── features/    branches/, dashboard/, publish/, workspace/, …
├── modes/       compact-mode, education-mode, code-mode
└── components/  modal, command-palette
```

Don't dump new files into `src/styles/` root unless they're genuinely cross-cutting.

## New Rust Tauri command → follow the four rules

1. **Return `Result<T, CommandError>`** — see [src-tauri/src/errors.rs](../../src-tauri/src/errors.rs). Don't return `Result<T, String>`; the frontend can't discriminate error variants.
2. **Validate paths** with `validate_project_path()` from `utils.rs` on any user-supplied filesystem path. Path traversal is a real threat model.
3. **Shell out via `run_with_timeout`** from [src-tauri/src/external_command.rs](../../src-tauri/src/external_command.rs) — gives you timeouts, structured stderr capture, and extended-PATH spawning for free.
4. **Add `#[tracing::instrument]`** to every command function — even trivial ones. Observability is cheaper than forensics.

## Modal state → use `ModalContext`

Don't add new `show*`/`open*`/`close*` triples to `App.tsx` or `useWorkspaceModals`. Use `useModal('myModalId')` from the `ModalContext` (see [src/contexts/ModalContext.tsx](../../src/contexts/ModalContext.tsx)); modals read their own open state rather than being passed `isOpen` props.

## New feature → contribute commands via `useCommands`

Every user-facing feature MUST expose its primary actions through the Cmd+K palette. The palette is a contract, not a screen — it's how users discover and invoke features without hunting toolbars.

Commands live next to the handlers that implement them. The pattern is always:

```tsx
// src/commands/useBranchCommands.tsx (or inline in the feature hook)
import { useCommands } from '../commands/useCommands';

export function useBranchCommands({ currentBranch, switchBranch, hasConflicts }: Params) {
  useCommands(
    () => [
      {
        id: 'branches.switch',                      // domain.verb, globally unique
        title: 'Switch branch…',
        icon: <BranchIcon size={14} />,
        category: 'branch',                         // drives tab + grouping
        when: 'project',                            // or (ctx) => boolean
        keywords: ['checkout', 'change'],
        run: () => switchBranch(),
      },
      {
        id: 'branches.resolveConflicts',
        title: 'Resolve merge conflicts',
        category: 'branch',
        when: ({ kind }) => kind === 'project' && hasConflicts,
        run: () => openConflictModal(),
      },
    ],
    [switchBranch, hasConflicts],
  );
}
```

**The six rules:**

1. **`id` is namespaced and globally unique** — format `domain.verb` (e.g. `branches.switch`, `devserver.restart`, `modal.env`). Collisions silently overwrite.
2. **`when` is static or a predicate** — `'home' | 'project'` for the common case, or `(ctx) => boolean` for stateful gating. Evaluated fresh at palette open / state change; never a stale snapshot.
3. **`run` surfaces failures via toast** — silent failures kill palette trust. If a command can fail, `try/catch` and call `showToast(err, 'error')`. Don't assume backend rejections will bubble anywhere visible.
4. **Opening a modal goes through `useOpenModal()`** — from `contexts/ModalContext.tsx`. It returns a stable `(id) => void`. Never reach around to a setter.
5. **Destructive actions need confirmation** — route through the existing confirm-modal pattern. The palette is low-friction by design; guardrails belong on the handler side.
6. **Deps array controls re-registration** — treat it exactly like `useEffect`'s. Missing a dep → stale closure. Too many deps → the bucket rebuilds constantly (no harm, but wasteful).

**How it shows** (`components/CommandPalette/paletteLayout.ts`, tested): anything namespaced `agents.` or `rooms.` is grouped under Agents (`paletteGroup`), which leads on the desk; inside a project the project's actions lead. Nothing typed: up to four recently run commands lead as Recent. Typed: groups are ordered by their best match, so Enter runs the best match overall. A command marked `fallback: true` is offered only when nothing matches and is handed the query (`run(query)`): that is "Ask the Chief of Staff", which puts the text in the Chief's message box, never sends it.

**Where to put it:**

- For a feature with ≤ 3 commands → call `useCommands` at the bottom of the feature's hook (if it's `.tsx`) or a sibling `useXxxCommands.tsx`.
- For simple modal-opener commands → batch them in `src/commands/useAppCommands.tsx` (already exists).
- For cross-cutting commands (e.g. "Check for updates") → `useAppCommands.tsx`.

**Out of scope for the palette** (don't register these):

- One-shot deep settings (e.g. "Toggle Slack CTA visibility") — leave inside their settings modal.
- Buttons whose label depends heavily on state and where the user is already looking at it (e.g. per-row delete buttons in a list).
- Anything that'd need more than two UI prompts after triggering — build a dedicated flow instead.

See `src/commands/` for the infra (registry, scorer, frecency, `useCommands`) and `src/commands/useAppCommands.tsx` for a canonical example.

**A second reason to follow this rule:** the UI harness sweeps the palette
registry to screenshot every feature (`node scripts/harness-capture.mjs
--commands`). A feature that registers its commands gets visual coverage for
free; one that doesn't is invisible to review. See
[docs/ui-harness.md](../../docs/ui-harness.md).

---
