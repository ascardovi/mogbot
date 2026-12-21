# Releasing New Versions

Releases are made by hand on the owner's Mac and published to the public releases repo
(`links.releases` in `brand.json`). Full process, the update key and troubleshooting: `RELEASING.md`.

```bash
./scripts/release.sh patch -n "**Fixed bug X** - Description"   # bump, notes, commit, tag (local)
./scripts/release-mac.sh                                         # build, notarize, staple, sign the update, latest.json, DMG
./scripts/release-mac.sh --skip-build --publish                  # owner's go-ahead: GitHub release + README link
```

Notes live in `docs/release-notes-<version>.md` (`-n` writes it); they are what the update banner,
`latest.json` and the release page show. Auto-update is on: the app checks `links.updates` at launch
and every four hours, downloads in the background, verifies the signature against
`plugins.updater.pubkey`, and offers "Restart to update" once per version (`src/lib/updateStore.ts`).
The updater bundle is made by `release-mac.sh` from the **stapled** app, so
`bundle.createUpdaterArtifacts` stays false (it would also break every build from source without
the private key). Losing `~/.tauri/mogbot-updater.key` means installed copies can never update again.

The dashboard's "What's new" (`src/components/dashboard/Changelog.tsx`) is empty by design and hidden
while it is; once it has entries, `release.sh` requires one per release. The Windows and
Linux installers are built by the `Build installers` workflow and published in the same release.
