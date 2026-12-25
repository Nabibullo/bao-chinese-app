# Recovery facts

- Local branches now visible:
  - `main` → `c4a647e` (Add BAO CHINESE...)
  - `freebuff/df73b20408016b4d9296d433` → `3de2052`
  - `bao-deploy` → `3de2052`
  - `freebuff-base` → `7a33aaa`
- Local reflog shows `c4a647e` existed in this workspace, plus commit `92263d2` and `3b7dd42` that were added for the Cloudflare deploy attempt.
- `main` still contains the full app tree at `c4a647e` locally.

What we still need:
- GitHub connection: currently `git ls-remote/push/fetch` all fail with `Invalid username or token`. This blocks reading `origin/main` state from GitHub and blocks pushing.
- Once GitHub is reachable, we can diff `origin/main` vs local `main` to see exactly what was on GitHub before the failed push.

Plan:
- Do not touch the commmits again unless needed.
- First priority: understand why the GitHub token is not being used by Git.
- Next: if possible, restore the full working tree from `main` for the app or deploy files, as needed.
