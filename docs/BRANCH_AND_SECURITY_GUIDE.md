# Branch Management, Release & Security Policy

## 1. Branch Strategy
- **`main`** — Production-ready, tagged stable code (`v1.0.0`, `v1.1.0`, `v2.0.0`). Protected: PRs required, CI checks must pass, force-push disabled, history deletion blocked.
- **`develop`** — Active integration branch for upcoming releases.
- **`feature/<name>`** — New engineering features or tool enhancements (branched from `develop`).
- **`bugfix/<name>`** — Targeted bug fixes (branched from `develop` or hotfix from `main`).
- **`release/<version>`** — Release preparation, version bumps, and `CHANGELOG.md` updates before merging into `main` & tagging.

## 2. Recommended GitHub Branch Protection Rules (`main`)
- Require a pull request before merging (at least 1 approval).
- Require status checks to pass before merging:
  - `Windows CI / build-and-test`
  - `Security Audit / dependency-and-secret-scan`
- Require branches to be up to date before merging.
- Do not allow force pushes (`allow_force_pushes: false`).
- Do not allow deletions (`allow_deletions: false`).

## 3. Security & Secret Hygiene
- Minimum `GITHUB_TOKEN` permissions per workflow (`contents: read` on CI/audit; `contents: write` only on release job).
- Never commit API keys, tokens, passwords, `.env` secrets, or private Autodesk license files.
- Use GitHub Actions Secrets (`SIGNING_CERT_PFX`, `SIGNING_CERT_PASSWORD`, etc.) if code signing is enabled later.
- `security-audit.yml` runs `npm audit` and regex secret pattern scanning on every push/PR and weekly schedule.
