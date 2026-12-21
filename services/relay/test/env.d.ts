import type { Env as RelayEnv } from '../src/env';

declare global {
  namespace Cloudflare {
    // Adds the relay's bindings to the test runtime's own type.
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface Env extends RelayEnv {}
  }
}
