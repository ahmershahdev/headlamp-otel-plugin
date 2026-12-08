import { mapInstrumentation, Subject } from './instrumentation';
import { ExporterSpec, workloadEndpoints } from './otlp';
import { EndpointSliceData, inspectService, ServiceSpec } from './telemetryPath';

type Workload = ReturnType<typeof mapInstrumentation>[number] & { cluster: string; key: string };
export type Located<T> = { cluster: string; namespace: string; name: string; data: T };

export const issueLabels = {
  instrumentation: 'Instrumentation unavailable',
  injection: 'Injection missing',
  'no-pods': 'No observed pods',
  endpoint: 'Runtime endpoint unresolved',
  service: 'Service missing',
  port: 'Service port unavailable',
  backends: 'No ready backends',
} as const;
export type IssueReason = keyof typeof issueLabels;
export type HealthIssue = { workload: Workload; reason: IssueReason; evidence: string[] };

function resourceKey(cluster: string, namespace: string, name: string) {
  return `${cluster}/${namespace}/${name}`;
}

function indexResources<T>(resources: readonly Located<T>[]) {
  return new Map(
    resources.map(({ cluster, namespace, name, data }) => [
      resourceKey(cluster, namespace, name),
      data,
    ])
  );
}

function keyForSubject(cluster: string, subject: Subject) {
  return `${cluster}/${subject.metadata.uid}`;
}

function sameReference(first: Workload, second: Workload) {
  const a = first.reference;
  const b = second.reference;
  return a && b
    ? a.namespace === b.namespace && a.name === b.name
    : !a && !b && first.value === second.value;
}

function primaryWorkloads(rows: readonly Workload[]) {
  const subjects = new Map<string, Subject>();
  const requests = new Map<string, Workload>();
  for (const row of rows) {
    const subjectKey = keyForSubject(row.cluster, row.subject);
    subjects.set(subjectKey, row.subject);
    if (row.parent) subjects.set(keyForSubject(row.cluster, row.parent), row.parent);
    requests.set(`${subjectKey}/${row.language}`, row);
  }
  return rows.filter(row => {
    const visited = new Set([row.subject.metadata.uid]);
    let owner = row.parent;
    while (owner && !visited.has(owner.metadata.uid)) {
      visited.add(owner.metadata.uid);
      const request = requests.get(`${keyForSubject(row.cluster, owner)}/${row.language}`);
      if (request && sameReference(row, request)) return false;
      const next = owner.metadata.ownerReferences?.find(ref => ref.controller)?.uid;
      owner = next ? subjects.get(`${row.cluster}/${next}`) : undefined;
    }
    return true;
  });
}

function backendIssue(state: ReturnType<typeof inspectService>['state']): IssueReason | undefined {
  switch (state) {
    case 'missing-service':
      return 'service';
    case 'port-unavailable':
      return 'port';
    case 'no-ready-backends':
      return 'backends';
    default:
      return undefined;
  }
}

export function buildHealthIssues({
  workloads,
  instrumentations,
  services,
  slices,
  canCheckPods,
  canCheckInstrumentation,
}: {
  workloads: readonly Workload[];
  instrumentations: readonly Located<ExporterSpec>[];
  services?: readonly Located<ServiceSpec>[];
  slices?: readonly Located<EndpointSliceData>[];
  canCheckPods: boolean;
  canCheckInstrumentation: boolean;
}) {
  const configs = indexResources(instrumentations);
  const serviceIndex = indexResources(services ?? []);
  const sliceIndex = new Map<string, EndpointSliceData[]>();
  for (const slice of slices ?? []) {
    const key = resourceKey(slice.cluster, slice.namespace, slice.name);
    const entries = sliceIndex.get(key) ?? [];
    entries.push(slice.data);
    sliceIndex.set(key, entries);
  }

  return primaryWorkloads(workloads).flatMap(workload => {
    const { reference, cluster, language, total, count } = workload;
    const details = new Map<IssueReason, Set<string>>();
    const add = (reason: IssueReason, detail: string) => {
      const entries = details.get(reason) ?? new Set<string>();
      entries.add(detail);
      details.set(reason, entries);
    };
    const spec = reference
      ? configs.get(resourceKey(cluster, reference.namespace, reference.name))
      : undefined;
    if (canCheckInstrumentation && !spec) {
      add(
        'instrumentation',
        reference ? `${reference.namespace}/${reference.name}` : 'No unique reference resolved'
      );
    }
    if (canCheckPods && total === 0) add('no-pods', 'No pods were visible for this workload');
    if (canCheckPods && language !== 'sdk' && total > 0 && count < total) {
      add('injection', `${count}/${total} pods with injection evidence`);
    }

    for (const endpoint of workloadEndpoints(workload, spec)) {
      if (endpoint.state === 'unresolved') add('endpoint', endpoint.signal);
      if (endpoint.state !== 'service') continue;
      const { target, signal } = endpoint;
      const key = resourceKey(cluster, target.namespace, target.name);
      const service = serviceIndex.get(key);
      if (!service && !services) continue;
      const status = inspectService(target, service, slices && (sliceIndex.get(key) ?? []));
      const reason = backendIssue(status.state);
      if (reason)
        add(
          reason,
          `${signal} · ${target.namespace}/${target.name}${
            target.port === undefined ? '' : `:${target.port}`
          }`
        );
    }

    return [...details].map(
      ([reason, evidence]): HealthIssue => ({ workload, reason, evidence: [...evidence] })
    );
  });
}
