import { expect, it } from 'vitest';
import { mapInstrumentation, resolveReference, Subject } from './instrumentation';

it('resolves explicit and unambiguous namespace references', () => {
  const resources = [{ namespace: 'demo', name: 'default' }];
  expect(resolveReference('true', 'demo', resources)).toEqual(resources[0]);
  expect(
    resolveReference('true', 'demo', [...resources, { namespace: 'demo', name: 'other' }])
  ).toBeUndefined();
  expect(resolveReference('shared/java', 'demo', resources)).toEqual({
    namespace: 'shared',
    name: 'java',
  });
  expect(resolveReference('default', 'demo', resources)).toEqual(resources[0]);
  expect(resolveReference('TRUE', 'demo', resources)).toEqual(resources[0]);
  expect(resolveReference('FALSE', 'demo', resources)).toBeUndefined();
  expect(resolveReference('shared/', 'demo', resources)).toBeUndefined();
  expect(resolveReference('', 'demo', resources)).toBeUndefined();
});

it('uses the named namespace default for true and honors explicit pod choices', () => {
  const namespace = 'demo';
  const key = 'instrumentation.opentelemetry.io/inject-python';
  const pods: Subject[] = ['TRUE', '', 'other', 'shared/python', 'FALSE'].map((value, index) => ({
    kind: 'Pod',
    metadata: { namespace, name: `pod-${index}`, uid: `pod-${index}` },
    annotations: { [key]: value },
    initContainers: [{ name: 'opentelemetry-auto-instrumentation-python' }],
  }));
  const resources = [
    { namespace, name: 'default' },
    { namespace, name: 'other' },
    { namespace: 'shared', name: 'python' },
  ];

  const rows = mapInstrumentation(pods, new Map([[namespace, { [key]: 'default' }]]), resources);
  expect(rows.map(row => row.reference)).toEqual([resources[0], ...resources]);
  expect(rows.every(row => row.count === 1 && row.exists)).toBe(true);

  const optedIn = mapInstrumentation(
    [pods[0]],
    new Map([[namespace, { [key]: 'FALSE' }]]),
    [resources[0]]
  );
  expect(optedIn[0]).toMatchObject({ reference: resources[0], count: 1, total: 1 });
});

it('counts pods with equivalent references and excludes pods targeting another Instrumentation', () => {
  const namespace = 'demo';
  const key = 'instrumentation.opentelemetry.io/inject-python';
  const workload: Subject = {
    kind: 'StatefulSet',
    metadata: { namespace, name: 'app', uid: 'app' },
    annotations: { [key]: 'default' },
  };
  const pods: Subject[] = ['demo/default', 'other'].map((value, index) => ({
    kind: 'Pod',
    metadata: {
      namespace,
      name: `app-${index}`,
      uid: `pod-${index}`,
      ownerReferences: [{ kind: 'StatefulSet', name: 'app', uid: 'app', controller: true }],
    },
    annotations: { [key]: value },
    initContainers: [{ name: 'opentelemetry-auto-instrumentation-python' }],
  }));
  const [row] = mapInstrumentation([workload, ...pods], new Map(), [
    { namespace, name: 'default' },
    { namespace, name: 'other' },
  ]);
  expect(row).toMatchObject({ count: 1, total: 2, exists: true });
});

it('honors pod overrides and follows workload ownership to injection evidence', () => {
  const namespace = 'demo';
  const annotations = { 'instrumentation.opentelemetry.io/inject-java': 'true' };
  const subjects: Subject[] = [
    { kind: 'Deployment', metadata: { namespace, name: 'app', uid: 'deploy' }, annotations },
    {
      kind: 'ReplicaSet',
      metadata: {
        namespace,
        name: 'app-rs',
        uid: 'rs',
        ownerReferences: [{ kind: 'Deployment', name: 'app', uid: 'deploy', controller: true }],
      },
    },
    {
      kind: 'Pod',
      metadata: {
        namespace,
        name: 'app-1',
        uid: 'pod',
        ownerReferences: [{ kind: 'ReplicaSet', name: 'app-rs', uid: 'rs', controller: true }],
      },
      initContainers: [{ name: 'opentelemetry-auto-instrumentation-java' }],
    },
    {
      kind: 'Pod',
      metadata: { namespace, name: 'excluded', uid: 'excluded' },
      annotations: { 'instrumentation.opentelemetry.io/inject-java': 'false' },
    },
  ];
  const rows = mapInstrumentation(subjects, new Map([[namespace, annotations]]), [
    { namespace, name: 'default' },
  ]);
  expect(rows.map(row => row.subject.metadata.name)).toEqual(['app', 'app-rs', 'app-1']);
  expect(rows[0]).toMatchObject({ count: 1, total: 1, exists: true });
  expect(rows[2]).toMatchObject({ count: 1, total: 1 });
});

it('uses sidecar evidence for Go and reports SDK-only requests separately', () => {
  const metadata = { namespace: 'demo', name: 'app', uid: 'pod' };
  const [go, sdk] = mapInstrumentation(
    [
      {
        kind: 'Pod',
        metadata,
        annotations: {
          'instrumentation.opentelemetry.io/inject-go': 'default',
          'instrumentation.opentelemetry.io/inject-sdk': 'default',
        },
        containers: [{ name: 'opentelemetry-auto-instrumentation-go-v2' }],
      },
    ],
    new Map(),
    [{ namespace: 'demo', name: 'default' }]
  );

  expect(go).toMatchObject({ language: 'go', count: 1, exists: true, total: 1 });
  expect(sdk).toMatchObject({ language: 'sdk', count: 0, exists: true, total: 1 });
});

it('avoids attributing a generic init container to multiple requested languages', () => {
  const rows = mapInstrumentation(
    [
      {
        kind: 'Pod',
        metadata: { namespace: 'demo', name: 'app', uid: 'pod' },
        annotations: {
          'instrumentation.opentelemetry.io/inject-java': 'missing',
          'instrumentation.opentelemetry.io/inject-python': 'default',
        },
        initContainers: [{ name: 'opentelemetry-auto-instrumentation' }],
      },
    ],
    new Map(),
    [{ namespace: 'demo', name: 'default' }]
  );

  expect(rows.map(({ language, count, exists }) => ({ language, count, exists }))).toEqual([
    { language: 'java', count: 0, exists: false },
    { language: 'python', count: 0, exists: true },
  ]);
});

it('accepts a generic init container for a single language and reports workloads without pods', () => {
  const annotations = { 'instrumentation.opentelemetry.io/inject-java': 'true' };
  const [pod, deployment] = mapInstrumentation(
    [
      {
        kind: 'Pod',
        metadata: { namespace: 'demo', name: 'app', uid: 'pod' },
        annotations,
        initContainers: [{ name: 'opentelemetry-auto-instrumentation' }],
      },
      {
        kind: 'Deployment',
        metadata: { namespace: 'demo', name: 'pending', uid: 'deployment' },
        annotations,
      },
    ],
    new Map(),
    []
  );

  expect(pod).toMatchObject({ count: 1, total: 1, reference: undefined });
  expect(deployment).toMatchObject({ count: 0, total: 0, reference: undefined });
});
