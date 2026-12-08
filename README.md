# Headlamp OpenTelemetry plugin

<img src="assets/logo.png" alt="Three telemetry lanes joining at an exporter endpoint" width="104">

Use this read-only [Headlamp](https://headlamp.dev) plugin to find where an application's OpenTelemetry setup needs attention. In **OpenTelemetry / Workload map**, find your workload and select **Open path**. Check whether its pods were instrumented, then inspect the configured collector Service, pipeline exporters, pod readiness, and Operator events. Check your telemetry backend separately to confirm delivery.

- **Collectors** show mode, configured replicas, readiness, and a pipeline graph with one lane per signal pipeline. The plugin reads `v1beta1` and falls back to `v1alpha1` on older Operators.
- **Instrumentation** shows the exporter endpoint, propagation, and sampling configuration. The workload map connects injection annotations to Instrumentation resources and reports observed pod injection evidence.
- **Diagnostics** show unused and undefined components, pipelines without exporters, unready collector pods, and relevant Operator events.
- **Target allocators** show the settings embedded in a collector and standalone `TargetAllocator` resources where the installed Operator serves them.
- **Troubleshooting** follows the selected workload through its Instrumentation endpoint and Kubernetes Service to the owning collector, pipelines, pod readiness, and Operator events.

## Install

In Headlamp Desktop, open **Plugin Catalog**, turn off **Only official plugins**, and search for **OpenTelemetry Operator**. You can also find the package on [Artifact Hub](https://artifacthub.io/packages/headlamp/headlamp-otel-plugin/headlamp-otel-plugin).

For a local build, install Node.js 22 and package the plugin.

```sh
npm ci
npm run build
npm run package
```

Extract the archive into the plugin directory for your Headlamp installation, then restart Headlamp. For development, enable **Load development plugins** in Headlamp Desktop under **Settings → Plugins → Advanced**, then run `npm start`. See the [Headlamp plugin installation guide](https://headlamp.dev/docs/latest/development/plugins/building/#manual-installation) for the plugin directory on your platform.

Cluster permissions must allow `get`, `list`, and `watch` for the OpenTelemetry resources. The workload map uses namespaces, pods, deployments, stateful sets, daemon sets, replica sets, jobs, and cron jobs. The troubleshooting view reads Services to resolve collector endpoints. Collector diagnostics also use events. Headlamp's allowed namespace settings apply.

## Run the demo

Install PowerShell, Docker, kind, and kubectl, then run:

```powershell
./demo/kind.ps1
```

The script creates a `headlamp-otel-demo` kind cluster and writes `demo/kubeconfig`. Add that kubeconfig to Headlamp and open **OpenTelemetry → Collectors**. The `otel-demo` namespace contains a two-pipeline collector, a Prometheus collector with target allocation, and an opted-in Python deployment.

To open the same demo in a browser, build the plugin and launch the local Headlamp container.

```powershell
npm run build
./demo/headlamp.ps1
```

The script prints the collector page URL on `127.0.0.1`. Stop the browser demo with `docker stop headlamp-otel-demo-ui`. The [project wiki](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki) covers setup and troubleshooting.

## Release

CI verifies lint, types, tests, the bundle, and the kind demo. A pushed version tag matching `package.json` creates a GitHub release containing the plugin archive and checksum-backed `artifacthub-pkg.yml`. Artifact Hub indexes the metadata in `catalog/headlamp-otel-plugin/<version>/artifacthub-pkg.yml` on `main`.

## Project policies

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Apache-2.0 license](LICENSE)
