# Claude

Read [AGENTS.md](AGENTS.md) first.

- `.claude/hooks/session-start.sh` installs dependencies in a fresh checkout.
- Skills in `.claude/skills/`: `plant-import`, `pdf-plant-list`, `integrate`, `ask-me`, `grill-me`, and the build track: `write-spec` (a brief into a tracking issue and ordered sub-issues), `next-subissue` (build the next one), `sentinel` (run a whole track unattended).
- `npm run build && npm run preview` previews the site from `content/` (bannered fixture plants); `npm run build:fixtures` builds from `tests/fixtures/library/`.
