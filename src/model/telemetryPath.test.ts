import { describe, expect, it } from 'vitest';
import { findCollectorOwner, inspectService, resolveServiceTarget } from './telemetryPath';

describe('resolveServiceTarget', () => {
  it('uses the workload namespace for a short Service name and preserves an explicit port', () => {
    expect(resolveServiceTarget('otel:4317', 'apps')).toEqual({
      name: 'otel',
      namespace: 'apps',
      host: 'otel',
      port: 4317,
    });
    expect(resolveServiceTarget('http://otel:80', 'apps')?.port).toBe(80);
    expect(resolveServiceTarget('http://otel', 'apps')?.port).toBe(80);
    expect(resolveServiceTarget('otel', 'apps')?.port).toBeUndefined();
  });

  it('resolves qualified Services without including URL credentials, paths, or queries', () => {
    expect(
      resolveServiceTarget(
        'https://user:secret@otel.observability.svc.cluster.local/otlp?token=secret',
        'apps'
      )
    ).toEqual({
      name: 'otel',
      namespace: 'observability',
      host: 'otel.observability.svc.cluster.local',
      port: 443,
    });
    expect(resolveServiceTarget('http://otel.observability.svc:4318', 'apps')?.namespace).toBe(
      'observability'
    );
  });

  it.each([
    'https://collector.example.com',
    'http://10.0.0.1:4318',
    'http://localhost:4318',
    'unix:///tmp/socket',
    'http://otel:70000',
    '',
  ])('leaves %s outside Kubernetes Service resolution', endpoint =>
    expect(resolveServiceTarget(endpoint, 'apps')).toBeUndefined()
  );
});

describe('inspectService', () => {
  const target = { namespace: 'apps', name: 'otel', host: 'otel', port: 4318 };
  const service = { ports: [{ name: 'otlp-http', port: 4318, targetPort: 'http' }] };

  it('distinguishes a missing Service, unsupported port, DNS alias, and unloaded slices', () => {
    expect(inspectService(target)).toEqual({ state: 'missing-service' });
    expect(inspectService({ ...target, port: 9999 }, service, [])).toEqual({
      state: 'port-unavailable',
    });
    expect(inspectService(target, { type: 'ExternalName' })).toEqual({ state: 'dns-alias' });
    expect(inspectService(target, service)).toEqual({ state: 'unknown-backends' });
    expect(inspectService(target, service, [])).toEqual({
      state: 'no-ready-backends',
      ready: 0,
      total: 0,
    });
  });

  it('uses the selected TCP port and deduplicates active backends across slices', () => {
    const slices = [
      { ports: [{ name: 'other', port: 4318 }], endpoints: [{ addresses: ['10.0.0.9'] }] },
      {
        ports: [{ name: 'otlp-http', port: 4318, protocol: 'UDP' }],
        endpoints: [{ addresses: ['10.0.0.8'] }],
      },
      {
        ports: [{ name: 'otlp-http', port: 8181 }],
        endpoints: [
          { addresses: ['10.0.0.1'], targetRef: { uid: 'one' } },
          { addresses: ['10.0.0.2'], conditions: { ready: false } },
          { addresses: ['10.0.0.3'], conditions: { ready: true, terminating: true } },
        ],
      },
      {
        ports: [{ name: 'otlp-http', port: 8181 }],
        endpoints: [{ addresses: ['fc00::1'], targetRef: { uid: 'one' } }],
      },
    ];
    expect(inspectService(target, service, slices)).toEqual({ state: 'ready', ready: 1, total: 3 });
  });

  it('checks the numeric target port and serving state when unready addresses are published', () => {
    const addresses = ['10.0.0.1'];
    const spec = { publishNotReadyAddresses: true, ports: [{ port: 4318, targetPort: 8181 }] };
    const slices = [
      { ports: [{ port: 4318 }], endpoints: [{ addresses }] },
      {
        ports: [{ port: 8181 }],
        endpoints: [{ addresses, conditions: { ready: true, serving: false } }],
      },
    ];
    expect(inspectService(target, spec, slices)).toEqual({
      state: 'no-ready-backends',
      ready: 0,
      total: 1,
    });
  });

  it('supports a host-only destination and an EndpointSlice port with no explicit number', () => {
    const hostOnly = { ...target, port: undefined };
    expect(
      inspectService(hostOnly, { ports: [{ port: 4318 }] }, [
        { ports: [{ port: null }], endpoints: [{ addresses: ['10.0.0.1'] }] },
      ])
    ).toEqual({ state: 'ready', ready: 1, total: 1 });
  });
});

describe('findCollectorOwner', () => {
  const owner = {
    apiVersion: 'opentelemetry.io/v1beta1',
    kind: 'OpenTelemetryCollector',
    name: 'demo',
    uid: 'actual',
  };
  const collector = { name: 'demo', namespace: 'observability', uid: 'actual' };

  it('links the live Collector owned by the Service', () => {
    expect(
      findCollectorOwner({ namespace: 'observability', ownerReferences: [owner] }, [
        { ...collector, namespace: 'apps' },
        collector,
      ])
    ).toBe(collector);
  });

  it('does not match a recreated or unrelated Collector', () => {
    expect(
      findCollectorOwner({ namespace: 'observability', ownerReferences: [owner] }, [
        { ...collector, uid: 'recreated' },
      ])
    ).toBeUndefined();
    expect(
      findCollectorOwner(
        { namespace: 'observability', ownerReferences: [{ ...owner, kind: 'Deployment' }] },
        [collector]
      )
    ).toBeUndefined();
  });

  it('requires one matching owner reference', () => {
    const second = { ...collector, name: 'other', uid: 'other' };
    expect(findCollectorOwner({ namespace: 'observability' }, [collector])).toBeUndefined();
    expect(
      findCollectorOwner(
        {
          namespace: 'observability',
          ownerReferences: [owner, { ...owner, name: second.name, uid: second.uid }],
        },
        [collector, second]
      )
    ).toBeUndefined();
  });
});
