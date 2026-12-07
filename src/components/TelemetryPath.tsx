import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { useEffect, useMemo, useRef } from 'react';
import { analyzeConfig } from '../model/collector';
import { mapInstrumentation } from '../model/instrumentation';
import { findCollectorOwner, resolveServiceTarget } from '../model/telemetryPath';
import { Collector, Instrumentation } from '../resources';
import { collectorRoute, instrumentationRoute } from '../routes';
import { CollectorDiagnostics } from './CollectorDiagnostics';
import { Facts, Notice, ResourceLink } from './Layout';
import { PipelineGraph } from './PipelineGraph';

type Workload = ReturnType<typeof mapInstrumentation>[number] & { cluster: string };
type Target = NonNullable<ReturnType<typeof resolveServiceTarget>>;

function CollectorPath({ target, cluster }: { target: Target; cluster: string }) {
  const [service, serviceError] = K8s.ResourceClasses.Service.useGet(
    target.name,
    target.namespace,
    { cluster }
  );
  const [collectors, collectorError] = Collector.useList({ cluster, namespace: target.namespace });
  const owner =
    service &&
    findCollectorOwner(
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

  if (serviceError) {
    return (
      <Notice error>
        Service {target.namespace}/{target.name} is missing or inaccessible.
      </Notice>
    );
  }
  if (collectorError)
    return <Notice error>Could not check collectors in {target.namespace}.</Notice>;
  if (!service || !collectors) return <Notice>Resolving the collector…</Notice>;
  if (!collector) {
    return (
      <Notice>
        Service {target.namespace}/{target.name} has no visible Collector owner.
      </Notice>
    );
  }

  const scale = collector.jsonData.status?.scale;
  const ports = service.jsonData.spec?.ports ?? [];
  const portMissing = target.port !== undefined && !ports.some(port => port.port === target.port);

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
          Service: (
            <ResourceLink
              route="Service"
              name={target.name}
              namespace={target.namespace}
              cluster={cluster}
            />
          ),
          'Ready replicas': scale?.statusReplicas,
          'Service ports': ports.map(port => port.port).join(', ') || undefined,
        }}
      />
      {portMissing && (
        <Notice error>The Service does not expose configured port {target.port}.</Notice>
      )}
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
  useEffect(() => heading.current?.focus(), []);

  const { subject, cluster, language, reference, count, total } = workload;
  const endpoint = instrumentation?.jsonData.spec.exporter?.endpoint;
  const target = resolveServiceTarget(endpoint, subject.metadata.namespace);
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
          'Configured endpoint': target
            ? [target.host, target.port].filter(part => part !== undefined).join(':')
            : endpoint
            ? 'External or unsupported endpoint'
            : 'No endpoint declared',
        }}
      />
      {target && <CollectorPath target={target} cluster={cluster} />}
    </div>
  );
}
