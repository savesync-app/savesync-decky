# CLAUDE.md

## Style

- Keep everything short: replies, explanations, comments, docs.
- Use simple English: short sentences, common words.
- Avoid em dashes (—). Do not just swap them for "-" either. Rewrite the sentence instead, for
  example with a comma, a colon, brackets or two sentences.

## Commits

- English only.
- Conventional Commits prefix: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `ci:`, `build:`.
- Subject as short as possible. Imperative, lowercase, no trailing period.
- Body only when something genuinely cannot be inferred from the diff.
- Never add `Co-Authored-By`, "Generated with" or any other AI attribution to commits or PR descriptions.
- Do not commit or push before I have checked the changes locally and said they are fine. Then
  commit and push. Several attempts at the same thing make one commit, and attempts that did not
  work make none. Different things done in one session get a commit each. This also goes for
  releases and tags.

## Layout

The SaveSync plugin for [Decky Loader](https://decky.xyz).

- `src/index.tsx`: the panel in the Quick Access menu, and the sync when a game starts or closes.
- `src/i18n.ts`, `src/locales`: the translations, with the English text as the key. The language
  of Steam unless one is picked. `messages.json` is what the agent writes; `scripts/build.sh`
  copies it from the agent it builds.
- `main.py`: the backend. It runs the `savesync` agent and talks to its local API on port 7284.
- `scripts/build.sh`: builds the agent from `savesync-app/savesync` in Docker (a static binary for
  SteamOS) and packs `build/SaveSync-decky.zip`.
- `res`: the logo.
- `tests/`: the update check against a fake GitHub release (`python3 -m unittest discover -s tests`).

## Releases

Releases look like the ones of big projects such as Immich. `.github/release-notes.sh <tag>` builds
the notes: the entry from `CHANGELOG.md` (welcome and highlights), a support section, every commit
since the last release sorted by its prefix (`feat`, `fix`, `docs`, ...) with author and link, and
the full changelog link. So commit subjects end up in public: keep them clear.

1. Tag `savesync-app/savesync` first: the plugin takes the agent from the same tag.
2. Read `git log <last tag>..HEAD` and pick the version: only fixes → patch, something new → minor,
   something that breaks or needs the user to act → major.
3. Bump the version in `package.json` and add the entry at the top of `CHANGELOG.md`, in one commit
   (`chore: 1.4.0`).
4. Push, then push the tag: `git tag v1.4.0 && git push origin main v1.4.0`. The `build` workflow
   builds the zip and creates the release. It stops before building when the entry is missing.

A minor or major release has `### Highlights` and gets a heading and the support section; a patch
is a sentence or two. The format is the same as in `savesync-app/savesync`. Write for users: what
they notice, not how the code does it.

## README

- New UI gets a screenshot in the README, next to the text about it. A real screenshot of it
  running on a Steam Deck (Steam + R1), in English.
- When a screen changes, take its screenshot again. The README never shows an old one.

## Testing

Never test against the real setup: the Deck's saves and `~/.config/savesync` belong to the user.

- `npm run check` (types, and a translation for every text), `npm run build` and the tests in
  `tests/`.
- The backend without a Deck: put a stub `decky.py` (`DECKY_PLUGIN_DIR`, `DECKY_USER_HOME` set to a
  fake home, `DECKY_PLUGIN_LOG_DIR`, `logger`) first on `PYTHONPATH`, link a built `savesync` into
  `bin/`, and call the `Plugin` methods against a test server.
