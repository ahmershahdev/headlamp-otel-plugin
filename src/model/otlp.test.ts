import { describe, expect, it } from 'vitest';
import { Container, mapInstrumentation, Subject } from './instrumentation';
import { workloadEndpoints } from './otlp';

const metadata = { namespace: 'apps', name: 'demo', uid: 'demo' };
const annotations = { 'instrumentation.opentelemetry.io/inject-python': 'demo' };

function row(subject: Partial<Subject>) {
  return mapInstrumentation([{ kind: 'Pod', metadata, annotations, ...subject }], new Map(), [
    metadata,
  ])[0];
}

describe('workloadEndpoints', () => {
  it('reads the Go agent container and honors the workload template before admission', () => {
    const go = row({
      annotations: { 'instrumentation.opentelemetry.io/inject-go': 'agent' },
      containers: [
        { name: 'app', env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'app:4318' }] },
        {
          name: 'opentelemetry-auto-instrumentation',
          env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'go-agent:4318' }],
        },
      ],
    });
    const template = row({
      kind: 'Deployment',
      containers: [
        { name: 'app', env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'template:4318' }] },
      ],
    });
    expect(workloadEndpoints(go)[0]).toMatchObject({
      source: 'Pod environment',
      target: { name: 'go-agent' },
    });
    expect(workloadEndpoints(template)[0]).toMatchObject({
      source: 'Workload template',
      target: { name: 'template' },
    });
  });

  it('supports namespace container defaults, init containers, and non-Kubernetes endpoints', () => {
    const sdk = row({
      annotations: { 'instrumentation.opentelemetry.io/inject-sdk': 'demo' },
      initContainers: [
        {
          name: 'setup',
          env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'https://collector.example.org' }],
        },
      ],
    });
    expect(
      workloadEndpoints({
        ...sdk,
        namespaceAnnotations: { 'instrumentation.opentelemetry.io/container-names': 'setup' },
      })[0]
    ).toMatchObject({ source: 'Pod environment', state: 'external' });
    expect(workloadEndpoints(row({}))[0]).toMatchObject({ state: 'unconfigured' });
  });

  it('uses the Apache HTTPD settings and treats variable substitution as runtime configuration', () => {
    const apache = row({
      annotations: { 'instrumentation.opentelemetry.io/inject-apache-httpd': 'demo' },
    });
    const nginx = row({
      annotations: {
        'instrumentation.opentelemetry.io/inject-nginx': 'demo',
        'instrumentation.opentelemetry.io/inject-nginx-container-names': 'nginx',
      },
      containers: [
        {
          name: 'nginx',
          env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'otlp-$(NODE):4318' }],
        },
      ],
    });
    expect(
      workloadEndpoints(apache, {
        apacheHttpd: { env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'apache:4318' }] },
      })[0].target?.name
    ).toBe('apache');
    expect(workloadEndpoints(nginx)[0]).toMatchObject({
      state: 'unresolved',
      source: 'Pod environment',
    });
  });
  it('prefers signal overrides, then the workload, language, and Instrumentation defaults', () => {
    const app: Container = {
      name: 'app',
      env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'main-collector:4317' }],
    };
    const spec = {
      exporter: { endpoint: 'base:4318' },
      env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'shared:4318' }],
      python: {
        env: [
          { name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'python:4318' },
          { name: 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT', value: 'tracing:4318' },
        ],
      },
    };

    expect(workloadEndpoints(row({ containers: [app] }), spec)).toMatchObject([
      {
        signal: 'traces',
        source: 'Instrumentation language',
        target: { name: 'tracing', port: 4318 },
      },
      {
        signal: 'metrics',
        source: 'Pod environment',
        target: { name: 'main-collector', port: 4317 },
      },
      { signal: 'logs', source: 'Pod environment', target: { name: 'main-collector', port: 4317 } },
    ]);
    expect(workloadEndpoints(row({}), spec)[1]).toMatchObject({
      source: 'Instrumentation language',
      target: { name: 'python' },
    });
    expect(workloadEndpoints(row({}), { ...spec, python: undefined })[1]).toMatchObject({
      source: 'Instrumentation',
      target: { name: 'shared' },
    });
    expect(workloadEndpoints(row({}), { exporter: spec.exporter })[1].target?.name).toBe('base');
  });

  it('uses the annotated container and withholds dynamic and non-OTLP destinations', () => {
    const selected = row({
      annotations: {
        ...annotations,
        'instrumentation.opentelemetry.io/python-container-names': 'backend',
      },
      containers: [
        { name: 'sidecar', env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'wrong:4317' }] },
        {
          name: 'backend',
          env: [
            {
              name: 'OTEL_EXPORTER_OTLP_ENDPOINT',
              value: 'https://token:password@otel.apps.svc:4318/v1/logs?key=private',
            },
            { name: 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT', valueFrom: {} },
            { name: 'OTEL_METRICS_EXPORTER', value: 'none' },
          ],
        },
      ],
    });
    const result = workloadEndpoints(selected);
    expect(result).toMatchObject([
      { signal: 'traces', state: 'unresolved' },
      { signal: 'metrics', state: 'disabled' },
      {
        signal: 'logs',
        state: 'service',
        target: { name: 'otel', host: 'otel.apps.svc', port: 4318 },
      },
    ]);
    expect(JSON.stringify(result)).not.toMatch(/password|private|wrong/);
  });

  it('keeps differing pod destinations during a rollout and ignores unrelated pods', () => {
    const workload: Subject = { kind: 'Deployment', metadata, annotations };
    const pods: Subject[] = ['otel-a', 'otel-b', 'wrong'].map((name, index) => ({
      kind: 'Pod',
      metadata: {
        ...metadata,
        name,
        uid: name,
        ownerReferences: [{ kind: 'Deployment', name: 'demo', uid: 'demo', controller: true }],
      },
      annotations: index === 2 ? {} : annotations,
      containers: [
        { name: 'app', env: [{ name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: `${name}:4318` }] },
      ],
    }));
    const [mapped] = mapInstrumentation([workload, ...pods], new Map(), [metadata]);
    expect(
      workloadEndpoints(mapped)
        .filter(endpoint => endpoint.signal === 'traces')
        .map(endpoint => endpoint.target?.name)
    ).toEqual(['otel-a', 'otel-b']);
  });

  it('leaves inherited environment unresolved when the per-signal value is unavailable', () => {
    const selected = row({
      containers: [
        {
          name: 'app',
          envFrom: [{}],
          env: [
            { name: 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT', value: 'known:4318' },
            { name: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: 'fallback:4318' },
          ],
        },
      ],
    });
    expect(workloadEndpoints(selected)).toMatchObject([
      { signal: 'traces', state: 'service', target: { name: 'known' } },
      { signal: 'metrics', state: 'unresolved' },
      { signal: 'logs', state: 'unresolved' },
    ]);
  });
});
