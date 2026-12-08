# Headlamp OpenTelemetry plugin

<img src="assets/logo.png" alt="Three telemetry lanes joining at an exporter endpoint" width="104">

Use this read-only plugin to find where an application's OpenTelemetry setup needs attention. In Headlamp, start in **OpenTelemetry → Cluster health** to find issues by cluster, namespace, and reason. Open a workload path or find one directly in **Workload map**. Check injection evidence, OTLP destinations, Service backends, collector pipelines, pod readiness, and Operator events. Use your telemetry backend to confirm delivery. [Headlamp](https://headlamp.dev)

- **Collectors** show mode, configured replicas, readiness, and a pipeline graph with one lane per signal pipeline. The plugin reads `v1beta1` and falls back to `v1alpha1` on older Operators.
- **Instrumentation** shows the exporter endpoint, propagation, and sampling configuration. The workload map connects injection annotations to Instrumentation resources and reports observed pod injection evidence.
- **Diagnostics** show unused and undefined components, pipelines without exporters, unready collector pods, and relevant Operator events.
- **Target allocators** show the settings embedded in a collector and standalone `TargetAllocator` resources where the installed Operator serves them.
- **OTLP endpoints** show separate destinations for traces, metrics, and logs. The view uses visible pod settings, workload templates, and Instrumentation defaults, and marks values supplied at runtime as unresolved. For Kubernetes Services, it checks the exposed port and ready EndpointSlice backends.
- **Cluster health** groups affected workloads by cluster and namespace. Filter by issue and open a direct link to the workload path.

## Install

In Headlamp Desktop, open **Plugin Catalog**, turn off **Only official plugins**, and search for **OpenTelemetry Operator**. You can also find the package on [Artifact Hub](https://artifacthub.io/packages/headlamp/headlamp-otel-plugin/headlamp-otel-plugin).

Artifact Hub serves tagged releases. To try the current source on `main`, run the kind demo below or build and package the plugin with Node.js 22.

```sh
npm ci
npm run build
npm run package
```

Extract the archive into the plugin directory for your Headlamp installation, then restart Headlamp. For development, enable **Load development plugins** in Headlamp Desktop under **Settings → Plugins → Advanced**, then run `npm start`. See the [Headlamp plugin installation guide](https://headlamp.dev/docs/latest/development/plugins/building/#manual-installation) for the plugin directory on your platform.

Cluster permissions must allow `get`, `list`, and `watch` for the OpenTelemetry resources. The workload map uses namespaces, pods, deployments, stateful sets, daemon sets, replica sets, jobs, and cron jobs. The path and health views read Services and EndpointSlices. Collector diagnostics also use events. Headlamp's selected clusters and allowed namespace settings apply. When reads fail, the health view marks its results incomplete.

## Run the demo

Install Node.js 22, PowerShell, Docker, kind, and kubectl, then run from the repository root.

```powershell
npm ci
./demo/kind.ps1
npm run build
$collectors = ./demo/headlamp.ps1 -ReadOnly
$collectors
```

Open the printed collector URL on `127.0.0.1`. The scripts create the `headlamp-otel-demo` cluster, write `demo/kubeconfig`, and launch Headlamp with a short-lived reader token. You can also add the kubeconfig to Headlamp Desktop for manual exploration.

In `otel-demo`, open **Workload map** and follow `instrumented` to its collector and ready backend. In **Cluster health**, select the `otel-demo-incidents` namespace to explore these fixtures.

| Workload | What to look for |
| --- | --- |
| `broken-port` | The destination specifies port `9999`, which the collector Service does not expose. |
| `missing-injection` | The named Instrumentation is unavailable and the pod has no injection evidence. |
| `no-ready-backends` | The Service exposes the OTLP port and has zero ready EndpointSlice backends. |

### Repeat the read-only browser checks

With Chrome installed and the reader demo running, use the collector URL saved in `$collectors`.

```powershell
$browser = Join-Path ([IO.Path]::GetTempPath()) 'headlamp-otel-browser'
npm install --prefix $browser --ignore-scripts --no-save playwright@1.56.1
node demo/verify-headlamp.mjs $collectors demo/.headlamp/journeys $browser 3
```

The runner repeats five user journeys in three fresh browser contexts across two viewport sizes. It saves `user-journeys.json`, screenshots, and a Playwright trace for any failed round. CI runs the same test and uploads the report in the `headlamp-demo` artifact. [Verified example run](https://github.com/ahmershahdev/headlamp-otel-plugin/actions/runs/48064120019)

Stop Headlamp with `docker stop headlamp-otel-demo-ui`. Start it again with `-ReadOnly` when the reader token expires. The [project wiki](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki) covers setup and troubleshooting.

## Release

CI verifies lint, types, tests, the bundle, and the kind demo. A pushed version tag matching `package.json` creates a GitHub release containing the plugin archive and checksum-backed `artifacthub-pkg.yml`. Artifact Hub indexes the metadata in `catalog/headlamp-otel-plugin/<version>/artifacthub-pkg.yml` on `main`.

## Project policies

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Apache-2.0 license](LICENSE)

[Documentation index](llms.txt) · [Full project reference](llms-full.txt)

## Owner and support

[Owner website](https://ahmershah.dev) · [support@ahmershah.dev](mailto:support@ahmershah.dev)
