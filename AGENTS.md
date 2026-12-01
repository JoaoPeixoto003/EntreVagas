# EntreVagas

- Keep the architecture simple and modular. Separate UI, business logic and data access.
- Use strict TypeScript. Avoid `any` unless technically justified.
- Keep components focused. Reuse business logic and avoid overengineering.
- Validate external and imported data with Zod. Use migrations for databases and preserve stable job identifiers.
- Keep the public backend API read-only and personal data on the user's device.
- Never expose API secrets, commit secrets or implement authentication.
- Never invent external endpoints or source permissions. Respect source terms and rate limits.
- Keep test listings isolated from production.
- Respect the approved identity and document limitations and failed checks.
- Prefer working features over feature count. Never silently ignore failed tests.
- Stay inside EntreVagas. Never modify Cuppio files or infrastructure.
- Never create paid cloud resources, deploy without explicit approval or push to a remote.

## CodeGraph

When `.codegraph/` exists, use `codegraph_explore` (or `codegraph explore`) before searching or reading code. Without an index, skip CodeGraph unless the user requests indexing.
