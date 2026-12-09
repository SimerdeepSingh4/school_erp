# School ERP project instructions

Apply these instructions throughout the repository.

- Read the requested phase and the relevant requirements before changing code. Use the architecture for file ownership, the design guide for UI behaviour and the contributor rules for implementation and verification. [Phases.md](Phases.md) · [PRD.md](PRD.md) · [Architect.md](Architect.md) · [Design.md](Design.md) · [Rules.md](Rules.md)
- Keep API work in `Backend/` and web or Capacitor work in `Frontend/`. Use JavaScript and JSX with npm workspaces as described in the architecture. Add domain folders and dependencies when a workflow requires them.
- Identify the actor, the records they can access and the observable outcome. Validate data and enforce record scope on the server. Preserve existing data and supported clients. Use migrations and transactions where the workflow needs them.
- Keep changes scoped to the request. Use synthetic records and keep secrets out of source control and logs. Verify through the normal entry point and run the relevant project checks. Report what ran and what remains unverified.
