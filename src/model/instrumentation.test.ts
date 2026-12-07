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
