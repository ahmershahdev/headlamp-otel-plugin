# OpenTelemetry Operator for Headlamp

Inspect OpenTelemetry configuration in Kubernetes using the permissions you already have in Headlamp. Start in **OpenTelemetry → Cluster health** to find affected workloads and follow each signal to its configured destination.

## What you can inspect

| View | What it shows |
| --- | --- |
| Cluster health | Filter by cluster, namespace, and issue. Open a workload path directly from a result. |
| Workload map | Instrumentation requests and injection evidence from visible pods. |
| OTLP path | Destinations for traces, metrics, and logs, plus the selected Service port and ready EndpointSlice backends. |
| Collectors | Pipeline graphs, pod readiness, configuration warnings, and Operator events. |
| Target allocators | Collector-level settings and standalone resources where the API is served. |

![Cluster health showing a workload with no ready collector backends](https://raw.githubusercontent.com/ahmershahdev/headlamp-otel-plugin/v0.3.0/assets/screenshots/cluster-health.png)

## Install or upgrade

1. In Headlamp Desktop, open **Plugin Catalog** and clear **Only official plugins**.
2. Find **OpenTelemetry Operator** and install or update the plugin.
3. Select a cluster and open **OpenTelemetry** in the sidebar.

For a manual installation, download the release archive, extract it into the Headlamp plugins directory, and restart Headlamp. [Release archives](https://github.com/ahmershahdev/headlamp-otel-plugin/releases/tag/v0.3.0) · [Manual setup](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Install-and-run)

### Verify the archive

Download the matching Sigstore bundle from the same release and verify the publisher's GitHub Actions identity.

```sh
archive=headlamp-otel-plugin-0.3.0.tar.gz
workflow=https://github.com/ahmershahdev/headlamp-otel-plugin/.github/workflows/sign-catalog-archive.yml
cosign verify-blob --bundle "$archive.sigstore.json" \
  --certificate-identity "$workflow@refs/heads/main" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com "$archive"
```

## Release notes

Version 0.3.0 adds the grouped cluster health view, tracks per-signal OTLP destinations and Service backends,
and includes three reproducible incidents in the kind demo.
[Release notes](https://github.com/ahmershahdev/headlamp-otel-plugin/releases/tag/v0.3.0)

## Stack

The plugin uses TypeScript, React and the Headlamp plugin SDK. It reads OpenTelemetry Operator
resources and Kubernetes Pods, Services and EndpointSlices through the Headlamp Kubernetes client.

## Compatibility and permissions

This release is verified with Headlamp **v0.46.0** and OpenTelemetry Operator **v0.164.0** on kind. It reads `OpenTelemetryCollector` in `opentelemetry.io/v1beta1` with a fallback to `v1alpha1`, plus `Instrumentation` and standalone `TargetAllocator` where served.

The plugin is read-only. Give your Headlamp identity `get`, `list`, and `watch` permissions for the Operator resources and the Kubernetes objects used by the views. A partial-read warning indicates results may omit resources outside your access. [Permission reference](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Install-and-run#kubernetes-permissions)

## Diagnose a workload

Open **Cluster health**, choose an issue, and follow **Open path**. Check injection evidence and the source of the destination for the affected signal. For in-cluster destinations, inspect the Service port and the ready EndpointSlice backends. Use collector logs and your backend to confirm delivery. [Troubleshooting guide](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki/Troubleshoot-telemetry) · [Reproducible kind demo](https://github.com/ahmershahdev/headlamp-otel-plugin#run-the-demo)

## Support

[Documentation](https://github.com/ahmershahdev/headlamp-otel-plugin/wiki) · [Issues](https://github.com/ahmershahdev/headlamp-otel-plugin/issues) · [Private security reporting](https://github.com/ahmershahdev/headlamp-otel-plugin/security/policy) · [Owner website](https://ahmershah.dev) · [Support email](mailto:support@ahmershah.dev)

Licensed under [Apache-2.0](https://github.com/ahmershahdev/headlamp-otel-plugin/blob/v0.3.0/LICENSE).
