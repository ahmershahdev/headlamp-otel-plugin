import { describe, expect, it } from 'vitest';
import { buildHealthIssues } from './health';
import { mapInstrumentation, Subject } from './instrumentation';

const namespace = 'apps';
const annotation = 'instrumentation.opentelemetry.io/inject-python';
const reference = { namespace, name: 'agent' };
const spec = { exporter: { endpoint: 'otel:4318' } };
const service = { ports: [{ name: 'http', port: 4318 }] };
const cluster = 'west';
const workload: Subject = {
  kind: 'Deployment',
  metadata: { namespace, name: 'checkout', uid: 'checkout' },
  annotations: { [annotation]: 'agent' },
};

function situated<T>(name: string, data: T, location = cluster) {
  return { cluster: location, namespace, name, data };
}

function workloads(subjects: Subject[], location = cluster) {
  return mapInstrumentation(subjects, new Map(), [reference]).map(row => ({
    ...row,
    cluster: location,
    key: `${location}/${row.subject.metadata.uid}/${row.language}`,
  }));
}

describe('buildHealthIssues', () => {
  it('follows owners through a ReplicaSet and reports unavailable runtime destinations', () => {
    const replicaSet: Subject = {
      kind: 'ReplicaSet',
      metadata: {
        namespace,
        name: 'checkout-rs',
        uid: 'rs',
        ownerReferences: [
          { kind: 'Deployment', name: 'checkout', uid: 'checkout', controller: true },
        ],
      },
    };
    const pod: Subject = {
      kind: 'Pod',
      annotations: { [annotation]: 'agent' },
      metadata: {
        namespace,
        name: 'checkout-pod',
        uid: 'pod',
        ownerReferences: [{ kind: 'ReplicaSet', name: 'checkout-rs', uid: 'rs', controller: true }],
      },
      initContainers: [{ name: 'opentelemetry-auto-instrumentation-python' }],
      containers: [{ name: 'app', env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', valueFrom: {} }] }],
    };
    expect(
      buildHealthIssues({
        workloads: workloads([workload, replicaSet, pod]),
        instrumentations: [situated(reference.name, spec)],
        canCheckPods: true,
        canCheckInstrumentation: true,
      })
    ).toEqual([
      expect.objectContaining({
        workload: expect.objectContaining({ subject: workload }),
        reason: 'endpoint',
        evidence: ['traces', 'metrics', 'logs'],
      }),
    ]);
  });

  it('signals missing evidence for an unresolved request and no observed pods', () => {
    const unresolved = { ...workload, annotations: { [annotation]: 'true' } };
    const [row] = mapInstrumentation([unresolved], new Map(), []);
    expect(
      buildHealthIssues({
        workloads: [{ ...row, key: 'test', cluster }],
        instrumentations: [],
        canCheckPods: true,
        canCheckInstrumentation: true,
      })
    ).toMatchObject([
      { reason: 'instrumentation', evidence: ['No unique reference resolved'] },
      { reason: 'no-pods' },
    ]);
  });
  it('groups failures at the owning workload and honors Service and slice cluster boundaries', () => {
    const pod: Subject = {
      kind: 'Pod',
      metadata: {
        namespace,
        name: 'checkout-123',
        uid: 'pod',
        ownerReferences: [
          { kind: 'Deployment', name: 'checkout', uid: 'checkout', controller: true },
        ],
      },
      annotations: { [annotation]: 'apps/agent' },
    };
    const rows = [...workloads([workload, pod]), ...workloads([workload, pod], 'east')];
    const issues = buildHealthIssues({
      workloads: rows,
      instrumentations: [situated(reference.name, spec), situated(reference.name, spec, 'east')],
      services: [situated('otel', service)],
      slices: [
        situated(
          'otel',
          { ports: [{ name: 'http', port: 4318 }], endpoints: [{ addresses: ['10.0.0.1'] }] },
          'east'
        ),
      ],
      canCheckPods: true,
      canCheckInstrumentation: true,
    });

    expect(
      issues.map(({ workload, reason }) => [
        workload.cluster,
        workload.subject.metadata.name,
        reason,
      ])
    ).toEqual([
      ['west', 'checkout', 'injection'],
      ['west', 'checkout', 'backends'],
      ['east', 'checkout', 'injection'],
      ['east', 'checkout', 'service'],
    ]);
    expect(issues[1].evidence).toEqual([
      'traces · apps/otel:4318',
      'metrics · apps/otel:4318',
      'logs · apps/otel:4318',
    ]);
  });

  it('preserves a pod request that uses a different Instrumentation', () => {
    const pod: Subject = {
      kind: 'Pod',
      metadata: {
        namespace,
        name: 'checkout-123',
        uid: 'pod',
        ownerReferences: [
          { kind: 'Deployment', name: 'checkout', uid: 'checkout', controller: true },
        ],
      },
      annotations: { [annotation]: 'different' },
    };
    const issues = buildHealthIssues({
      workloads: workloads([workload, pod]),
      instrumentations: [situated(reference.name, spec)],
      canCheckPods: true,
      canCheckInstrumentation: true,
    });
    expect(issues).toContainEqual(
      expect.objectContaining({
        workload: expect.objectContaining({ subject: pod }),
        reason: 'instrumentation',
        evidence: ['apps/different'],
      })
    );
  });

  it('separates a wrong port from missing data and avoids claiming readiness failures without slices', () => {
    const base = {
      workloads: workloads([workload]),
      instrumentations: [situated(reference.name, spec)],
      canCheckPods: false,
      canCheckInstrumentation: false,
    };
    expect(buildHealthIssues(base)).toEqual([]);
    expect(buildHealthIssues({ ...base, services: [situated('otel', service)] })).toEqual([]);
    expect(
      buildHealthIssues({ ...base, services: [situated('otel', { ports: [{ port: 4317 }] })] }).map(
        issue => issue.reason
      )
    ).toEqual(['port']);
  });
});
