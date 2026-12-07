import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { analyzeConfig, collectorReplicas } from '../model/collector';
import { Collector } from '../resources';
import { allocatorRoute, collectorRoute } from '../routes';
import { AllocatorSettings } from './Allocators';
import { CollectorDiagnostics } from './CollectorDiagnostics';
import { DataTable, Facts, Notice, Page, ResourceLink } from './Layout';
import { PipelineGraph } from './PipelineGraph';

export function CollectorList() {
  const [items, error] = Collector.useList();
  return (
    <Page title="Collectors" description="Inspect OpenTelemetry Collector readiness and pipelines.">
      {error && (
        <Notice error>
          Could not load some collectors. Check the Operator installation and your access.
        </Notice>
      )}
      {!items && !error && <Notice>Loading collectors…</Notice>}
      {items?.length === 0 && !error && <Notice>No collectors found.</Notice>}
      {!!items?.length && (
        <DataTable
          title="OpenTelemetry collectors"
          columns={['Name', 'Namespace', 'Mode', 'Replicas', 'Ready', 'Age']}
        >
          {items.map(item => {
            const { metadata, spec, status } = item.jsonData;
            return (
              <tr key={`${item.cluster}/${metadata.uid}`}>
                <td>
                  <ResourceLink
                    route={collectorRoute}
                    name={metadata.name}
                    namespace={metadata.namespace!}
                    cluster={item.cluster}
                  />
                </td>
                <td>{metadata.namespace}</td>
                <td>{spec.mode ?? 'deployment'}</td>
                <td>{collectorReplicas(spec.replicas, status?.scale) ?? '—'}</td>
                <td>{status?.scale?.statusReplicas ?? '—'}</td>
                <td>{item.getAge()}</td>
              </tr>
            );
          })}
        </DataTable>
      )}
    </Page>
  );
}

export function CollectorDetail() {
  const { name, namespace } = useParams<{ name: string; namespace: string }>();
  const [item, error] = Collector.useGet(name, namespace);
  const standaloneAllocator = item?.metadata.labels?.['opentelemetry.io/target-allocator'];
  const rawConfig = item?.jsonData.spec.config;
  const config = useMemo(() => analyzeConfig(rawConfig), [rawConfig]);
  return (
    <Page title={name} description={`OpenTelemetryCollector · ${namespace}`}>
      {error && (
        <Notice error>
          Could not load this collector. Check that it exists and you have access.
        </Notice>
      )}
      {!item && !error && <Notice>Loading collector…</Notice>}
      {item && (
        <>
          <Facts
            title="Collector status"
            values={{
              Mode: item.jsonData.spec.mode ?? 'deployment',
              Replicas: collectorReplicas(item.jsonData.spec.replicas, item.jsonData.status?.scale),
              Ready: item.jsonData.status?.scale?.statusReplicas,
              Version: item.jsonData.status?.version,
              Image: item.jsonData.status?.image,
              Age: item.getAge(),
            }}
          />
          {config.error ? (
            <Notice error>{config.error}</Notice>
          ) : (
            <PipelineGraph pipelines={config.pipelines} />
          )}
          <CollectorDiagnostics
            collector={item}
            warnings={config.error ? undefined : config.warnings}
          />
          <AllocatorSettings
            spec={item.jsonData.spec.targetAllocator}
            embedded
            linked={
              standaloneAllocator && (
                <ResourceLink
                  route={allocatorRoute}
                  name={standaloneAllocator}
                  namespace={namespace}
                  cluster={item.cluster}
                />
              )
            }
          />
        </>
      )}
    </Page>
  );
}
