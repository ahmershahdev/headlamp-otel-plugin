import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { Link } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import { useMemo, useState } from 'react';
import { buildHealthIssues, HealthIssue, issueLabels } from '../model/health';
import { workloadsRoute } from '../routes';
import { DataTable, Notice, Page } from './Layout';
import { useWorkloadMap } from './Workloads';

const { Service, EndpointSlice } = K8s.ResourceClasses;
const compareNames = (first: string, second: string) => first.localeCompare(second);

function NamespaceIssues({ name, issues }: { name: string; issues: HealthIssue[] }) {
  return (
    <DataTable title={name} columns={['Issue', 'Workload', 'Language', 'Evidence', 'Details']}>
      {issues.map(({ workload, reason, evidence }) => (
        <tr key={`${workload.key}/${reason}`}>
          <td>{issueLabels[reason]}</td>
          <td>
            {workload.subject.metadata.name}
            <div className="otel-muted">{workload.subject.kind}</div>
          </td>
          <td>{workload.language}</td>
          <td>{evidence.join(', ')}</td>
          <td>
            <Link
              routeName={workloadsRoute}
              activeCluster={workload.cluster}
              search={{ workload: workload.key }}
            >
              Open path for {workload.subject.metadata.name}
            </Link>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

export function ClusterHealth() {
  const { rows, configs, partial, loading, canCheckPods, canCheckInstrumentation } =
    useWorkloadMap();
  const [services, serviceError] = Service.useList();
  const [slices, sliceError] = EndpointSlice.useList();
  const [cluster, setCluster] = useState('');
  const [namespace, setNamespace] = useState('');
  const [reason, setReason] = useState('');

  const issues = useMemo(
    () =>
      buildHealthIssues({
        workloads: rows,
        instrumentations: (configs ?? []).map(({ cluster, metadata, jsonData }) => ({
          cluster,
          namespace: metadata.namespace,
          name: metadata.name,
          data: jsonData.spec,
        })),
        services: !serviceError
          ? services?.map(({ cluster, metadata, jsonData }) => ({
              cluster,
              namespace: metadata.namespace,
              name: metadata.name,
              data: jsonData.spec,
            }))
          : undefined,
        slices: !sliceError
          ? slices?.flatMap(({ cluster, metadata, jsonData }) => {
              const name = metadata.labels?.['kubernetes.io/service-name'];
              return name ? [{ cluster, namespace: metadata.namespace, name, data: jsonData }] : [];
            })
          : undefined,
        canCheckPods,
        canCheckInstrumentation,
      }),
    [
      rows,
      configs,
      services,
      serviceError,
      slices,
      sliceError,
      canCheckPods,
      canCheckInstrumentation,
    ]
  );

  const clusters = [...new Set(rows.map(row => row.cluster))].sort(compareNames);
  const namespaces = [
    ...new Set(
      rows
        .filter(row => !cluster || row.cluster === cluster)
        .map(row => row.subject.metadata.namespace)
    ),
  ].sort(compareNames);
  const groups = new Map<string, HealthIssue[]>();
  for (const issue of issues) {
    const { workload } = issue;
    const ns = workload.subject.metadata.namespace;
    if (cluster && workload.cluster !== cluster) continue;
    if (namespace && ns !== namespace) continue;
    if (reason && issue.reason !== reason) continue;
    const group = `${workload.cluster} / ${ns}`;
    const entries = groups.get(group) ?? [];
    entries.push(issue);
    groups.set(group, entries);
  }
  const waiting = loading || (!services && !serviceError) || (!slices && !sliceError);
  const incomplete = partial || serviceError || sliceError;

  return (
    <Page
      title="Cluster health"
      description="Review telemetry issues across visible workloads and namespaces."
    >
      {incomplete && (
        <Notice error>Some resources are inaccessible. Health results may be incomplete.</Notice>
      )}
      {waiting && <Notice>Checking workload health and Service backends…</Notice>}
      <section className="otel-panel otel-filters" aria-label="Health filters">
        <label>
          Cluster
          <select
            value={cluster}
            onChange={event => {
              setCluster(event.target.value);
              setNamespace('');
            }}
          >
            <option value="">All clusters</option>
            {clusters.map(name => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Namespace
          <select value={namespace} onChange={event => setNamespace(event.target.value)}>
            <option value="">All namespaces</option>
            {namespaces.map(name => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Issue
          <select value={reason} onChange={event => setReason(event.target.value)}>
            <option value="">All issues</option>
            {Object.entries(issueLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </section>
      {!waiting && !groups.size && (
        <Notice>No issues match the selected filters for visible workloads.</Notice>
      )}
      {[...groups.keys()].sort(compareNames).map(name => (
        <NamespaceIssues key={name} name={name} issues={groups.get(name)} />
      ))}
    </Page>
  );
}
