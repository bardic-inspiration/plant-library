# Claude

Read [AGENTS.md](AGENTS.md) first.

- `.claude/hooks/session-start.sh` installs dependencies in a fresh checkout.
- Skills in `.claude/skills/`: `plant-import`, `pdf-plant-list`, `integrate`, `ask-me`, `grill-me`.
- `npm run build && npm run preview` previews the site from `content/` (bannered fixture plants); `npm run build:fixtures` builds from `tests/fixtures/library/`.
