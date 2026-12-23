# inventory-api

## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Ticket workflow

- After implementing a ticket (`/implement`), it waits for the user's review. Do not mark it done yourself.
- Mark a ticket done only when the user says "Рев'ю пройдено" ("review passed").
- Then, in this order:
  1. Commit all of the ticket's uncommitted changes.
  2. Set `Status: done` in the ticket's markdown file and commit that change separately.
  3. Push the commits.
- Write commit messages in English, using Conventional Commits.
- Every commit for a ticket names its number and slug, e.g. `feat(01-register): add user registration endpoint` or `chore(01-register): mark ticket as done`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
