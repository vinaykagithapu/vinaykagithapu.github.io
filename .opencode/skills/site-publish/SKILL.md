---
name: Site Publish
description: Git workflow for this site — feature branches, GitHub PR creation/merge via REST API (no gh CLI here), GitHub Actions build/Lighthouse/Pages deploy, and post-deploy verification
---

# Site Publish

How to take changes from a feature branch to the live site
(https://vinaykagithapu.github.io). Use when asked to open a PR, merge,
deploy, or publish.

## Workflow overview

```
feature branch → push → PR (GitHub API) → CI build + Lighthouse gate
  → merge → push to main triggers CI build + deploy-pages → verify live
```

## 1. Push & PR (no gh CLI in this environment)

`gh` is not installed and no `GH_TOKEN` exists, but **git push works** —
credentials come from git's configured helper. Reuse them for the REST API
without ever printing the token:

```sh
token=$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill 2>/dev/null | sed -n 's/^password=//p')

# Create PR (then /pulls/7/merge with merge_method + delete_branch: true)
curl -s -H "Authorization: Bearer $token" \
  -d '{"title":"...","head":"<branch>","base":"main","body":"..."}' \
  https://api.github.com/repos/vinaykagithapu/vinaykagithapu.github.io/pulls
```

- Encode request bodies with python3 (heredoc) — never interpolate secrets
  into the command text; keep them in shell variables.
- Try `merge_method: "merge"`, fall back to `squash` → `rebase`.
- Keep the token out of output/transcripts: capture into a var, only echo API
  responses.

## 2. Deploy to GitHub Pages

Deployment is automatic through GitHub Actions:
[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pushes to
`main`/`develop` and on pull requests.

- **PRs / feature branches:** `build` job only — `npm ci`, `npm run build`
  (`onBrokenLinks: 'throw'`), and `npm run audit:lighthouse` (Lighthouse
  thresholds on key templates). Never publishes.
- **Push to `main`/`develop`:** `build` job uploads `build/` as the Pages
  artifact, then the `deploy` job publishes it with `actions/deploy-pages` using
  OIDC (`pages: write`, `id-token: write`). No long-lived deploy secret is used.
- The repository's Pages source must be `GitHub Actions` (`build_type:
  workflow`). The old `gh-pages` branch / `npm run deploy` path is retired; do
  not push `gh-pages`.

Check the workflow run for a merge commit:

```sh
sha=$(git rev-parse HEAD)
curl -s -H "Authorization: Bearer $token" \
  "https://api.github.com/repos/vinaykagithapu/vinaykagithapu.github.io/actions/runs?head_sha=$sha"
```

Wait for the run's `build` and `deploy` jobs to succeed before verifying live.
If the Lighthouse gate fails, open a follow-up PR with the fix; do not bypass
the gate.

## 3. Post-deploy verification

```sh
curl -s https://vinaykagithapu.github.io/ -o live.html -w "HTTP %{http_code}\n"
grep -o 'og:image[^>]*' live.html                 # must be social-card.png
css=$(grep -o '/assets/css/styles\.[a-z0-9]*\.css' live.html | head -1)
curl -s "https://vinaykagithapu.github.io$css" | grep -o '0a0f1a\|22d3ee' | sort -u
# assets: /img/{logo.svg,favicon.svg,favicon.ico,social-card.png} all 200
```

A new hashed `styles.*.css` filename = the fresh build is live. A successful
`deploy` job for the merge commit is the deployment source of truth.

## Repo facts

- Remote: `origin` = github.com/vinaykagithapu/vinaykagithapu.github.io (HTTPS, credentialed push works)
- Default branch `main`; deploy runs on `main`/`develop` via GitHub Actions Pages (OIDC)
- **`.env.example`** at repo root samples env vars used here (GITHUB_TOKEN*,
  NO_UPDATE_NOTIFIER, optional legacy manual-deploy GIT_USER*) — copy to `.env`
  (gitignored) and fill in. Never commit real values; keys only in commits/docs.
- Git identity is configured **repo-locally** (Vinay Kagithapu) — global config absent
- Open PRs: `https://github.com/<owner>/<repo>/compare/<branch>...main`
