# 0005. Node's built-in test runner for unit tests

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The domain logic needs unit tests that run locally and in CI. The common choices are Vitest or Jest.

## Decision

Use **`node:test`** and **`node:assert`**, which are built into Node.js 22. Node runs the TypeScript test files directly (type stripping), so no test framework or compile step is needed. Domain imports use explicit `.ts` extensions, which TypeScript permits with `allowImportingTsExtensions` and Vite resolves normally.

## Consequences

- No test dependencies, nothing to configure, fast start-up.
- `npm test` runs all `*.test.ts` files.
- Only the pure domain and storage code is unit-tested this way. UI flow tests would use Playwright with the simulated location source (see roadmap); Vitest can be added if component tests are wanted.
