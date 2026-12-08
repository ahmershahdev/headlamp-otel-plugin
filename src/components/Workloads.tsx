import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { Link } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import { KubeObject } from '@kinvolk/headlamp-plugin/lib/k8s/cluster';
import { useMemo, useRef } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { mapInstrumentation, Subject } from '../model/instrumentation';
import { Instrumentation } from '../resources';
import { instrumentationRoute } from '../routes';
import { DataTable, Notice, Page, ResourceLink } from './Layout';
import { TelemetryPath } from './TelemetryPath';

const { Pod, Deployment, DaemonSet, StatefulSet, ReplicaSet, Job, CronJob, Namespace } =
  K8s.ResourceClasses;

function toSubject(item: KubeObject): Subject {
  const { metadata, spec } = item.jsonData;
  const pod = item.kind === 'Pod';
  const template = item.kind === 'CronJob' ? spec?.jobTemplate?.spec?.template : spec?.template;
  return {
    kind: item.kind,
    metadata: { ...metadata, namespace: metadata.namespace ?? '', uid: metadata.uid ?? '' },
    annotations: pod ? metadata.annotations : template?.metadata?.annotations,
    initContainers: pod ? spec?.initContainers : template?.spec?.initContainers,
    containers: pod ? spec?.containers : template?.spec?.containers,
  };
}

export function useWorkloadMap() {
  const [pods, podError] = Pod.useList();
  const [deployments, deploymentError] = Deployment.useList();
  const [daemonSets, daemonSetError] = DaemonSet.useList();
  const [statefulSets, statefulSetError] = StatefulSet.useList();
  const [replicaSets, replicaSetError] = ReplicaSet.useList();
  const [jobs, jobError] = Job.useList();
  const [cronJobs, cronJobError] = CronJob.useList();
  const [namespaces, namespaceError] = Namespace.useList();
  const [configs, configError] = Instrumentation.useList();
  const requests = [
    [pods, podError],
    [deployments, deploymentError],
    [daemonSets, daemonSetError],
    [statefulSets, statefulSetError],
    [replicaSets, replicaSetError],
    [jobs, jobError],
    [cronJobs, cronJobError],
    [namespaces, namespaceError],
    [configs, configError],
  ];
  const partial = requests.some(([, error]) => !!error);
  const loading = requests.some(([items, error]) => !items && !error);
  const rows = useMemo(() => {
    const subjects = [
      ...(pods ?? []),
      ...(deployments ?? []),
      ...(daemonSets ?? []),
      ...(statefulSets ?? []),
      ...(replicaSets ?? []),
      ...(jobs ?? []),
      ...(cronJobs ?? []),
    ];
    const clusters = new Set(subjects.map(subject => subject.cluster));
    return [...clusters].flatMap(cluster => {
      const namespaceAnnotations = new Map(
        (namespaces ?? [])
          .filter(item => item.cluster === cluster)
          .map(item => [item.metadata.name, item.metadata.annotations ?? {}])
      );
      const references = (configs ?? [])
        .filter(item => item.cluster === cluster)
        .map(item => ({ name: item.metadata.name, namespace: item.metadata.namespace ?? '' }));
      return mapInstrumentation(
        subjects.filter(item => item.cluster === cluster).map(toSubject),
        namespaceAnnotations,
        references
      ).map(row => ({
        ...row,
        cluster,
        key: [cluster, row.subject.metadata.uid, row.language].join('/'),
      }));
    });
  }, [
    pods,
    deployments,
    daemonSets,
    statefulSets,
    replicaSets,
    jobs,
    cronJobs,
    namespaces,
    configs,
  ]);
  return {
    rows,
    configs,
    partial,
    loading,
    canCheckPods: !!pods && !podError,
    canCheckInstrumentation: !!configs && !configError,
  };
}

export function Workloads() {
  const { rows, configs, partial, loading } = useWorkloadMap();
  const location = useLocation();
  const history = useHistory();
  const trigger = useRef<HTMLButtonElement>();
  const query = new URLSearchParams(location.search);
  const selection = query.get('workload');
  const selected = rows.find(row => row.key === selection);
  const instrumentation =
    selected?.reference &&
    configs?.find(
      item =>
        item.cluster === selected.cluster &&
        item.metadata.namespace === selected.reference?.namespace &&
        item.metadata.name === selected.reference?.name
    );
  return (
    <Page
      title="Auto-instrumented workloads"
      description="Map injection requests to Instrumentation resources and observed pods."
    >
      {partial && (
        <Notice error>Some resources could not be loaded. The map may be incomplete.</Notice>
      )}
      {loading && <Notice>Loading the workload map…</Notice>}
      {!loading && !rows.length && (
        <Notice>No injection requests found in visible workloads.</Notice>
      )}
      {selection && !selected && !loading && <Notice>The selected workload is unavailable.</Notice>}
      {selected && (
        <TelemetryPath
          key={selected.key}
          workload={selected}
          instrumentation={instrumentation || undefined}
          onClose={() => {
            query.delete('workload');
            history.replace({ ...location, search: query.toString() });
            trigger.current?.focus();
          }}
        />
      )}
      {!!rows.length && (
        <DataTable
          title="Injection map"
          columns={[
            'Workload',
            'Namespace',
            'Owner',
            'Language',
            'Instrumentation',
            'Injection',
            'Troubleshoot',
          ]}
        >
          {rows.map(
            ({ subject, parent, cluster, language, reference, exists, count, total, key }) => {
              const { metadata } = subject;
              return (
                <tr key={key}>
                  <td>
                    <Link
                      routeName={subject.kind}
                      params={{ name: metadata.name, namespace: metadata.namespace }}
                      activeCluster={cluster}
                    >
                      {metadata.name}
                    </Link>
                    <div className="otel-muted">
                      {subject.kind} · {cluster}
                    </div>
                  </td>
                  <td>{metadata.namespace}</td>
                  <td>{parent ? `${parent.kind} / ${parent.metadata.name}` : '—'}</td>
                  <td>{language}</td>
                  <td>
                    {exists && reference ? (
                      <>
                        <ResourceLink
                          route={instrumentationRoute}
                          {...reference}
                          cluster={cluster}
                        />
                        <div className="otel-muted">{reference.namespace}</div>
                      </>
                    ) : reference ? (
                      `${reference.namespace}/${reference.name} (unavailable)`
                    ) : (
                      'Unresolved'
                    )}
                  </td>
                  <td>
                    {language === 'sdk'
                      ? 'SDK environment only'
                      : total
                      ? `${count}/${total} pods with injection evidence`
                      : 'No observed pods'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="otel-button"
                      aria-label={`Troubleshoot ${metadata.name} (${language})`}
                      onClick={event => {
                        trigger.current = event.currentTarget;
                        query.set('workload', key);
                        history.push({ ...location, search: query.toString() });
                      }}
                    >
                      Open path
                    </button>
                  </td>
                </tr>
              );
            }
          )}
        </DataTable>
      )}
    </Page>
  );
}
