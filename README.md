# Headlamp OpenTelemetry plugin

A [Headlamp](https://headlamp.dev) plugin for the
[OpenTelemetry Operator](https://github.com/open-telemetry/opentelemetry-operator). Headlamp shows the
operator's custom resources only as raw YAML. This plugin gives them real pages.

Not affiliated with the Headlamp or OpenTelemetry projects.

## What it will do

- List and detail pages for `OpenTelemetryCollector` and `Instrumentation` resources
- A pipeline graph for each collector: receivers → processors → exporters, per pipeline
- Status and config warnings (components defined but not used in any pipeline, missing exporters, pods not ready)
- A map of which workloads are auto-instrumented, and by which `Instrumentation`
- Target allocator details for collectors that use it

## Status

Not started. Milestones:

| Milestone | Scope | Due |
|---|---|---|
| M1 MVP | Collector list, detail page, pipeline graph | 2027-01-31 |
| M2 | Instrumentation views and the auto-instrumentation map | |
| M3 | Status and config warnings, target allocator | |
| M4 | Tests, a kind demo cluster, release on Artifact Hub | |

## Stack

TypeScript, React, the Headlamp plugin SDK (`@kinvolk/headlamp-plugin`), the Kubernetes API, kind, Vitest,
GitHub Actions.

## License

Apache-2.0, the same as Headlamp.
