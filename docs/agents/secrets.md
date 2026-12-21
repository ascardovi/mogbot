# Secrets (`src-tauri/src/agents/secrets.rs`)

`request_secret {name, purpose, kind, fields?}` puts a secure input card in
the agent's chat: what it wants, why, a masked field per part, Save / Deny.
It's an approval card (`Approval.secret`), so it counts as "Needs your OK",
notifies, and shows in What's in flight; nothing waits on it, so it survives
restarts and can be answered whenever. Save (`agents_save_secret`) sends the
value from the webview to the macOS Keychain, service
`ship-studio-agent-<agent id>`, one item per variable, and wakes the agent
with the variable's name and the reference (`secret:finance/stripe_key`).
Deny wakes it with a plain refusal (or the user's note). The registry keeps
names, purpose, reference, created and last-used only.

Off the Mac the same items go to Windows Credential Manager, or on Linux to
the Secret Service (`keychain/linux_store.rs`). A Linux box with no session
bus at all gets an encrypted file instead (`keychain/file_store.rs`):
`secrets.enc` (ChaCha20-Poly1305, 0600) in the app's folder, its key derived
with HKDF from `secrets.key` beside it (0600) or the file named by
`<SLUG>_SECRET_KEY_FILE`. The choice is written down once (`secret-store`),
so secrets never split across two stores; a desktop whose keyring doesn't
answer gets the error, never a new empty file. `<SLUG>_SECRET_STORE=file` or
`=secret-service` chooses outright. A lost or wrong key, or a tampered file,
is an error and the file is never overwritten.

**Use: environment variables.** Each turn is a fresh `claude` process, so
that agent's turns (and no other's) start with its secrets as variables
(`$STRIPE_KEY`; a login's fields as `$BANK_USERNAME`, `$BANK_PASSWORD`), and
the turn's prompt lists which it has. Chosen over a `use_secret`
substitution tool because it needs no command runner of our own, works for
scripts and SDKs that read the environment, and an approval card shows the
command with `$STRIPE_KEY` unexpanded. Variables that change the shell,
Claude Code, the linker or git (`PATH`, `CLAUDE*`, `DYLD_*`, `GIT_*`…) are
refused as names. "Last used" is the last turn started with it; whether the
agent read it isn't known.

**Redaction** (defence in depth): every known value (loaded at launch, and on
save or injection; the connection, Slack and Claude account tokens; each
turn's bridge secret while the turn lives, `broker::grant`) becomes
`[secret:…]` in every line the
store appends (chat log, card answers), the queue, recorded and emitted
messages (a session's question card included: its question, options and
the answer picked, in every chat that holds it), drafts, the activity line,
the prompt piped to the next turn, and the remote/agents audit log. Not covered: a turn that prints the variable
sends it to Claude as tool output and into Claude Code's own transcript; the
prompt forbids printing one. A value of 6+ characters is replaced wherever it
appears. A shorter known value (a PIN; 4 or 5 characters) is exact-matched
from the same set, never guessed, but replaced only where it stands on its
own, with no letter or digit touching it (`1739150` keeps the `73915` inside
it); `egress` never looks for one in an address. Under 4, nothing is.

Every agent is told to ask for an account with `request_login` (below,
"Logins"), to use `request_secret` only for an API key made for programs,
and never to ask for a password or a credential in chat. If the composer holds something key-shaped (Stripe,
GitHub, OpenAI, Anthropic, AWS, Slack, Google, JWT, `password=…`), a quiet
line offers "Store it securely" (`agents_add_secret`), which replaces it in
the draft with its variable; it never blocks sending. Edit agent → Secrets
lists them with Revoke, which deletes the Keychain items; deleting an agent
deletes its items too. macOS only, like workspace credentials.
