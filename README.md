<p align="center">
  <img src="assets/logo.png" alt="Headlamp OpenTelemetry plugin logo" width="120">
</p>

<h1 align="center">Headlamp OpenTelemetry Plugin</h1>

<p align="center">Diagnose OpenTelemetry configuration and workload instrumentation in Kubernetes through Headlamp.</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#run-the-demo">Run the demo</a> ·
  <a href="https://github.com/ahmershahdev/headlamp-otel-plugin/wiki">Wiki</a> ·
  <a href="https://artifacthub.io/packages/headlamp/headlamp-otel-plugin/headlamp-otel-plugin">Artifact Hub</a>
</p>

## What you can inspect

Start in **OpenTelemetry → Cluster health** to filter issues by cluster, namespace, and reason. Open a result to follow a workload from its injection annotation to its configured OTLP destinations, collector, and pipelines. The plugin uses your existing Headlamp Kubernetes permissions and reads cluster resources without modifying them.

[![Cluster health filters showing a workload whose collector Service has zero ready backends](assets/screenshots/cluster-health.png)](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Live-demo-screenshots)

| View | What it shows |
| --- | --- |
| **Cluster health** | Injection, Instrumentation, and Service issues across visible workloads, with a link to each workload path |
| **Workload map** | Injection requests, the resolved Instrumentation, and evidence from visible pods |
| **Open path** | OTLP destinations by signal, the configuration source, matched Service ports, ready EndpointSlice backends, and collector ownership |
| **Collectors** | Mode, replicas, readiness, age, pipeline graphs, configuration warnings, and Operator events |
| **Instrumentation** | Exporter endpoint, propagators, and sampler |
| **Target allocators** | Embedded collector settings and standalone TargetAllocator resources where the API is served |

<details>
<summary>More screenshots</summary>

**Per-signal workload path.** Traces and metrics use the demo Service. The workload disables OTLP logs.

![Workload path with three signal rows and their sources](assets/screenshots/troubleshooting.png)

**Collector pipelines.** The traces lane goes through a batch processor. The metrics lane has no configured processor.

![Collector detail showing traces and metrics pipeline lanes](assets/screenshots/pipelines.png)

</details>

The screenshots come from the verified read-only Chrome run against the kind demo. [Screenshot gallery](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Live-demo-screenshots) · [CI run](https://github.com/ahmershahdev/headlamp-otel-plugin/actions/runs/48066201980)

## Install

1. In Headlamp Desktop, open **Plugin Catalog** and clear **Only official plugins**.
2. Search for **OpenTelemetry Operator** and install the plugin.
3. Open **OpenTelemetry** in the cluster sidebar.

The catalog distributes tagged releases. Package the current source from `main` with Node.js 22 to try the latest changes. [Artifact Hub listing](https://artifacthub.io/packages/headlamp/headlamp-otel-plugin/headlamp-otel-plugin)

```sh
npm ci
npm run build
npm run package
```

Extract the archive into the Headlamp plugin directory and restart Headlamp. The install guide also lists the required Kubernetes resource permissions. [Installation and permissions](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Install-and-run) · [Headlamp manual installation](https://headlamp.dev/docs/latest/development/plugins/building/#manual-installation)

## Run the demo

With Node.js 22, PowerShell, Docker, kind, and kubectl available, run these commands from the repository root.

```powershell
npm ci
./demo/kind.ps1
npm run build
$collectors = ./demo/headlamp.ps1 -ReadOnly
$collectors
```

Open the printed localhost URL. Use **Workload map** to follow `otel-demo/instrumented` through a healthy collector Service, then filter **Cluster health** to `otel-demo-incidents` to diagnose these fixtures.

| Workload | Expected finding |
| --- | --- |
| `broken-port` | The Service does not expose configured port `9999`. |
| `missing-injection` | The named Instrumentation is unavailable and the pod has no injection evidence. |
| `no-ready-backends` | The Service has zero ready EndpointSlice backends for the selected port. |

Stop the UI with `docker stop headlamp-otel-demo-ui`. The wiki covers cleanup, reader-token renewal, and fixes for common setup problems. [Demo guide](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Install-and-run)

### Repeat the read-only browser checks

With Chrome installed and the reader demo still running, reuse the collector URL saved in `$collectors`.

```powershell
$browser = Join-Path ([IO.Path]::GetTempPath()) 'headlamp-otel-browser'
npm install --prefix $browser --ignore-scripts --no-save playwright@1.56.1
node demo/verify-headlamp.mjs $collectors demo/.headlamp/journeys $browser 3
```

The runner repeats five journeys in three fresh browser contexts at two viewport sizes. It saves `user-journeys.json`, screenshots, and a Playwright trace for each failed round. CI publishes them as the `headlamp-demo` artifact. [Browser report and screenshots](https://github.com/ahmershahdev/headlamp-otel-plugin/actions/runs/48066201980/artifacts/16169307987)

## Walkthrough and write-ups

The narrated walkthrough follows the verified kind demo from Cluster health through the workload path to the collector pipelines. The article reproduces a Service with no ready backends. The case study explains the implementation, what the read-only tests prove, and where application or backend evidence is still needed.

[Portfolio project](https://ahmershah.dev/projects/headlamp-otel-plugin) · [Watch the walkthrough (1:30)](https://ahmershah.dev/projects/headlamp-otel-plugin/walkthrough-720.mp4) · [Troubleshooting article](https://ahmershah.dev/blogs/otlp-service-with-no-ready-backends) · [Engineering case study](https://ahmershah.dev/blogs/headlamp-otel-plugin-case-study)

Source mirrors on [GitLab](https://gitlab.com/ahmershahdev/headlamp-otel-plugin), [Codeberg](https://codeberg.org/ahmershahdev/headlamp-otel-plugin), and [Bitbucket](https://bitbucket.org/ahmershahdev/headlamp-otel-plugin).

## How it works

```mermaid
flowchart LR
    UI["Headlamp plugin views"] --> SDK["Headlamp Kubernetes client"]
    SDK --> API["Kubernetes API"]
    API --> K8S["Workloads, Pods, Services, EndpointSlices"]
    API --> OTEL["OpenTelemetry Operator resources"]
    K8S --> Model["TypeScript analysis"]
    OTEL --> Model
    Model --> UI
```

The plugin reports visible configuration and pod evidence. Use collector logs and your telemetry backend to confirm signal delivery. [Architecture and resource ERD](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Architecture-and-resource-model) · [Troubleshooting workflow](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Troubleshoot-telemetry)

## Contribute and verify

CI checks lint, types, unit and component tests, packaging, and the live kind demo. Changes to `main` go through a pull request and squash merge. The release workflow packages matching Git tags, and Artifact Hub indexes the versioned metadata under `catalog/`. [Contributing](CONTRIBUTING.md) · [CI runs](https://github.com/ahmershahdev/headlamp-otel-plugin/actions) · [Releases](https://github.com/ahmershahdev/headlamp-otel-plugin/releases)

## Documentation and support

- [GitHub Wiki](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki) · [Documentation index](llms.txt) · [Full project reference](llms-full.txt)
- [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Apache-2.0 license](LICENSE)
- [Owner website](https://ahmershah.dev) · [support@ahmershah.dev](mailto:support@ahmershah.dev)
