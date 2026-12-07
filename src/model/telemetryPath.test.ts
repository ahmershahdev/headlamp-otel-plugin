import { describe, expect, it } from 'vitest';
import { findCollectorOwner, resolveServiceTarget } from './telemetryPath';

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
    'unix:///tmp/socket',
    'http://otel:70000',
    '',
  ])('leaves %s outside Kubernetes Service resolution', endpoint =>
    expect(resolveServiceTarget(endpoint, 'apps')).toBeUndefined()
  );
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
