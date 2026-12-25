# Keys / auth check

Verified:
- The push token `github_pat_...` is present in the environment as `GITHUB_TOKEN`.
- The shared repo is a bare repo at `/workspace/repo.git`, writable for this user.
- The remote is `https://github.com/Nabibullo/BAO-CHINESE.git`.
- The current branch `freebuff/df73b20408016b4d9296d433` has a new commit `92263d2` adding the deploy manifest and Cloudflare Sites Worker.
- `git push` fails with `fatal: could not read Username for 'https://github.com': No such device or address` and, with `GIT_TERMINAL_PROMPT=0`, with `Invalid username or token`.
- `git ls-remote` to the same HTTPS URL also fails for unauthenticated checks.

What is missing:
- There is no credential helper wired to use `GITHUB_TOKEN` for HTTPS Git to GitHub.
- The environment does not expose the GitHub token to Git automatically.

Conclusion:
- Reaching GitHub by HTTPS Git is blocked at the VM level for this environment. The token exists, but Git cannot consume it without either a configured credential helper or SSH.
- Pushing to GitHub from here is blocked.
