# Contributing

Use Node.js 22 and run `npm ci` from the repository root. Run `npm start` with a local Headlamp instance for development.

1. Create a branch from `main` for one milestone item or fix.
2. Add tests for the changed behavior. Run `npm run lint`, `npm run tsc`, `npm run test:coverage`, and `npm run build` before pushing. The coverage report is available at `coverage/index.html` and as the `unit-test-coverage` CI artifact.
3. Keep commits small to medium and centered on one coherent change. Use short, imperative subjects.
4. Open a focused pull request and describe the behavior and verification. Check `checks`, `kind`, and `SonarCloud Code Analysis` on the latest revision. Resolve review threads before squash merge.

Prefer readable names and straightforward control flow. Add a comment only when it explains an important constraint, trade-off, or decision that the code cannot communicate on its own. Remove redundant comments that restate behavior.

Keep the plugin read-only and use the Headlamp SDK for all cluster access. Keep parsing and analysis independent of React.

For changes to cluster reads, routes, filters, or diagnostics, run the [read-only browser checks](README.md#repeat-the-read-only-browser-checks). CI exercises the healthy workload and all three incident fixtures in fresh Chrome sessions. Start debugging with `user-journeys.json` in the `headlamp-demo` artifact. Failed sessions include screenshots and Playwright traces.

For project questions, email [support@ahmershah.dev](mailto:support@ahmershah.dev). The owner's website is [ahmershah.dev](https://ahmershah.dev).
