import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { useEffect, useMemo, useRef, useState } from 'react';
import { analyzeConfig } from '../model/collector';
import { mapInstrumentation } from '../model/instrumentation';
import { workloadEndpoints } from '../model/otlp';
import { findCollectorOwner, inspectService, ServiceTarget } from '../model/telemetryPath';
import { Collector, Instrumentation } from '../resources';
import { collectorRoute, instrumentationRoute } from '../routes';
import { CollectorDiagnostics } from './CollectorDiagnostics';
import { DataTable, Facts, Notice, ResourceLink } from './Layout';
import { PipelineGraph } from './PipelineGraph';

type Workload = ReturnType<typeof mapInstrumentation>[number] & { cluster: string };
const { Service, EndpointSlice } = K8s.ResourceClasses;

function CollectorPath({
  service,
  target,
  cluster,
}: {
  service: InstanceType<typeof Service>;
  target: ServiceTarget;
  cluster: string;
}) {
  const [collectors, collectorError] = Collector.useList({ cluster, namespace: target.namespace });
  const owner = findCollectorOwner(
    { namespace: target.namespace, ownerReferences: service.metadata.ownerReferences },
    (collectors ?? []).map(resource => ({
      name: resource.metadata.name,
      namespace: resource.metadata.namespace ?? '',
      uid: resource.metadata.uid,
      resource,
    }))
  );
  const collector = owner?.resource;
  const rawConfig = collector?.jsonData.spec.config;
  const config = useMemo(() => analyzeConfig(rawConfig), [rawConfig]);

  if (collectorError)
    return <Notice error>Could not check collectors in {target.namespace}.</Notice>;
  if (!collectors) return <Notice>Resolving the collector…</Notice>;
  if (!collector) {
    return (
      <Notice>
        Service {target.namespace}/{target.name} has no visible Collector owner.
      </Notice>
    );
  }

  return (
    <>
      <Facts
        title="Collector"
        values={{
          Collector: (
            <ResourceLink
              route={collectorRoute}
              name={collector.metadata.name}
              namespace={target.namespace}
              cluster={cluster}
            />
          ),
          'Ready replicas': collector.jsonData.status?.scale?.statusReplicas,
        }}
      />
      {config.error ? (
        <Notice error>{config.error}</Notice>
      ) : (
        <PipelineGraph pipelines={config.pipelines} />
      )}
      <CollectorDiagnostics
        collector={collector}
        warnings={config.error ? undefined : config.warnings}
      />
    </>
  );
}

function ServicePath({ target, cluster }: { target: ServiceTarget; cluster: string }) {
  const [service, serviceError] = Service.useGet(target.name, target.namespace, { cluster });
  const [slices, sliceError] = EndpointSlice.useList({
    cluster,
    namespace: target.namespace,
    labelSelector: `kubernetes.io/service-name=${target.name}`,
  });
  if (serviceError) {
    return (
      <Notice error>
        Service {target.namespace}/{target.name} is missing or inaccessible.
      </Notice>
    );
  }
  if (!service) return <Notice>Resolving the Service…</Notice>;

  const spec = service.jsonData.spec;
  const status = inspectService(
    target,
    spec,
    slices?.map(slice => slice.jsonData)
  );
  return (
    <>
      <Facts
        title="Kubernetes Service"
        values={{
          Service: (
            <ResourceLink
              route="Service"
              name={target.name}
              namespace={target.namespace}
              cluster={cluster}
            />
          ),
          Namespace: target.namespace,
          'Service ports': spec.ports
            ?.map(port => `${port.port}/${port.protocol ?? 'TCP'}`)
            .join(', '),
          'Ready backends': 'ready' in status ? `${status.ready}/${status.total}` : undefined,
        }}
      />
      {status.state === 'port-unavailable' && (
        <Notice error>The Service does not expose configured port {target.port}.</Notice>
      )}
      {status.state === 'no-ready-backends' && (
        <Notice error>No ready backends for this Service.</Notice>
      )}
      {status.state === 'dns-alias' && (
        <Notice>This ExternalName Service resolves through DNS.</Notice>
      )}
      {status.state === 'unknown-backends' &&
        (sliceError ? (
          <Notice error>Could not read EndpointSlices for this Service.</Notice>
        ) : (
          <Notice>Checking Service backends…</Notice>
        ))}
      <CollectorPath service={service} target={target} cluster={cluster} />
    </>
  );
}

function pathKey(target: ServiceTarget) {
  return `${target.namespace}/${target.name}:${target.port ?? ''}`;
}

const endpointLabels = {
  disabled: 'OTLP disabled',
  unconfigured: 'No endpoint declared',
  unresolved: 'Endpoint supplied at runtime',
  external: 'External or unsupported endpoint',
};

export function TelemetryPath({
  workload,
  instrumentation,
  onClose,
}: {
  workload: Workload;
  instrumentation?: Instrumentation;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [selection, setSelection] = useState<string>();
  useEffect(() => heading.current?.focus(), []);

  const { subject, cluster, language, reference, count, total } = workload;
  const endpoints = useMemo(
    () => workloadEndpoints(workload, instrumentation?.jsonData.spec),
    [workload, instrumentation]
  );
  const paths = endpoints.flatMap(endpoint => (endpoint.target ? [endpoint.target] : []));
  const target = paths.find(path => pathKey(path) === selection) ?? paths[0];
  const injection =
    language === 'sdk'
      ? 'SDK environment only'
      : total
      ? `${count}/${total} pods with injection evidence`
      : 'No observed pods';

  return (
    <div>
      <section className="otel-panel" aria-labelledby="otel-troubleshooting">
        <div className="otel-panel-heading">
          <h2 id="otel-troubleshooting" ref={heading} tabIndex={-1}>
            Troubleshooting {subject.metadata.name}
          </h2>
          <button type="button" className="otel-button" onClick={onClose}>
            Close
          </button>
        </div>
        <p>
          Follow the configured path from workload to collector and exporters. Check your telemetry
          backend for delivery.
        </p>
      </section>
      <Facts
        title="Workload and Instrumentation"
        values={{
          Workload: `${subject.kind} / ${subject.metadata.namespace}/${subject.metadata.name}`,
          Language: language,
          Injection: injection,
          Instrumentation:
            instrumentation && reference ? (
              <ResourceLink route={instrumentationRoute} {...reference} cluster={cluster} />
            ) : reference ? (
              `${reference.namespace}/${reference.name} (unavailable)`
            ) : (
              'Unresolved'
            ),
        }}
      />
      <DataTable
        title="OTLP endpoints"
        columns={['Signal', 'Destination', 'Source', 'Observations', 'Service path']}
      >
        {endpoints.map(endpoint => {
          const destination =
            endpoint.state === 'service'
              ? [endpoint.target.host, endpoint.target.port]
                  .filter(part => part !== undefined)
                  .join(':')
              : endpointLabels[endpoint.state];
          const key = endpoint.target && pathKey(endpoint.target);
          return (
            <tr key={JSON.stringify(endpoint)}>
              <td>{endpoint.signal}</td>
              <td>{destination}</td>
              <td>{endpoint.source ?? '—'}</td>
              <td>{endpoint.observations}</td>
              <td>
                {key ? (
                  <button
                    type="button"
                    className="otel-button"
                    aria-label={`Inspect ${endpoint.signal} destination ${destination}`}
                    aria-pressed={target && pathKey(target) === key}
                    onClick={() => setSelection(key)}
                  >
                    Inspect
                  </button>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          );
        })}
      </DataTable>
      {target && <ServicePath key={pathKey(target)} target={target} cluster={cluster} />}
    </div>
  );
}
