# Low power (`src-tauri/src/power.rs`, `lib/appActivity.ts`)

The app's own idle cost, desk and phone, measured in the harness
(`agents-heavy`, production build): hidden, ~0 main-thread time and no
timers firing; in the background, only status loops (loaders, the key).

- **On battery** (IOKit's power source, read at most every 30 s, no process
  spawned), non-urgent background polls wait longer (`power::Poll`): usage
  reads 10 → 20 min, free disk 2 → 5 min (every turn still reads it fresh),
  the phone's projects list 2 → 4 s. Never stretched: turns
  in progress, routines and "When…" checks the user timed, card expiry, and closing idle dev servers or browsers.
- **One wake-up a minute.** The minute loops (check-ins, "When…" checks,
  card expiry) sleep to the minute boundary (`power::sleep_aligned`)
  so they wake together. The phone's projects watch has no timer while no
  phone is in the foreground.
- **Desk, window hidden** (`data-app-hidden`): every CSS animation pauses,
  `usePolling` holds (catching up on its own cadence when seen; `whileHidden`
  for the two polls with an effect outside the window). **In the background** (`data-app-background`, another app focused):
  the working line's shimmer and a key's Needs-your-OK pulse pause; status
  loops keep going. **Off-screen** (`lib/offscreen.ts`): the working loader
  holds still. Agent keys have no timers at all: a state is a data attribute,
  and the only animation is that pulse, in CSS.
- **Phone**: the spinner, typing dots, shimmer, avatar and key loop only
  while the app is in front and their screen is showing (`lib/moving.ts`);
  live-view polling and "2 min ago" clocks have no timer in the background.
