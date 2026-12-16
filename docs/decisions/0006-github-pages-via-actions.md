# 0006. GitHub Actions and GitHub Pages for checks and hosting

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Testing on phones needs an https address. Every change should be checked before it reaches testers.

## Decision

- Code lives in a **GitHub** repository.
- A single workflow (`.github/workflows/deploy.yml`, kept as `ci/deploy.yml` until the publish script installs it) runs on every push and pull request: install, type-check, unit tests, production build.
- On `main`, a successful build is published to **GitHub Pages** at `https://<owner>.github.io/<repo>/`.
- The Vite build uses relative paths (`base: './'`) so it works under that sub-path with no configuration.

## Consequences

- Free https hosting with a stable link; new versions go live about 2 minutes after a push.
- A failing test or type error blocks the release, so a broken build never reaches the phone.
- Free Pages requires a public repository. Move to a private repo with a paid plan, or another host (Netlify, Cloudflare Pages), if the code must be private.
