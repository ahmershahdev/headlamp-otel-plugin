# Security policy

Send vulnerability reports through this repository's [private vulnerability reporting form](https://github.com/ahmershahdev/headlamp-otel-plugin/security/advisories/new). Include the plugin and Headlamp versions, the affected behavior, and reproduction details with credentials and sensitive cluster data removed.

If private reporting is unavailable, email [support@ahmershah.dev](mailto:support@ahmershah.dev) and ask for a private reporting path. Keep vulnerability details private while a fix is coordinated.

## Supported releases

Security fixes target the latest [published release](https://github.com/ahmershahdev/headlamp-otel-plugin/releases/latest). The plugin uses Headlamp's authenticated Kubernetes client and respects the current user's cluster permissions.

## Security checks

CI audits production dependencies at all severities and the full development dependency tree for moderate and higher findings. GitHub CodeQL scans JavaScript, TypeScript, and GitHub Actions. Secret scanning and push protection are enabled on the repository.

The Headlamp SDK development dependency tree contains `elliptic` ([GHSA-848j-6mx2-7j84](https://github.com/advisories/GHSA-848j-6mx2-7j84)). The SDK enables only the `process`, `buffer`, and `stream` polyfills for this build. Inspection of the release bundle's module graph and the Node build module cache confirmed that the affected browser cryptography modules were absent. The upstream advisory currently lists no patched version.
