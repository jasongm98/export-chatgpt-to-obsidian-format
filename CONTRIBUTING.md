# Contributing & Code Quality

This project follows a small set of Node.js best practices to keep the codebase clean, readable, and maintainable. Please align with these guidelines when contributing.

## Code Style
- Use meaningful names; avoid magic numbers/strings (extract to constants).
- Prefer `const` over `let`; avoid `var`.
- Keep functions small and single-responsibility; use early returns instead of deep nesting.
- Use arrow functions for callbacks; named functions for main logic.
- Comment the *why* only when needed, not the *what*.

## Error Handling
- Wrap async work with `try/catch`; don’t ignore errors.
- Propagate errors with context; never expose internal details in production logs.

## Async / Performance
- Use `async/await` consistently.
- Avoid blocking the event loop with heavy sync work; consider workers/queues for long jobs.
- Use `Promise.all` only for independent operations.

## Structure & Separation
- Keep logic modular; avoid long files.
- Separate concerns by feature/domain; keep business logic out of CLI/entry files when possible.

## Dependencies & Security
- Keep dependencies minimal; lock versions (`package-lock.json`).
- No secrets in code; use env vars.
- Validate and sanitize inputs; avoid dynamic `eval`-like patterns.

## Logging
- Prefer structured/log-friendly messages over bare `console.log`.
- Include context (e.g., paths, ids) when reporting failures.

## Tests / Validation
- Run `npm run lint` (or `lint:fix`) before pushing.
- Add tests for new logic when feasible; keep changes small and focused.

## Git
- Use clear commits (Conventional Commits recommended: `feat:`, `fix:`, `chore:`, etc.).
- Avoid committing generated artifacts (respect `.gitignore`).

Thanks for helping keep the codebase tidy!
