import { Reference } from './instrumentation';

export type ServiceTarget = Reference & { host: string; port?: number };
type ResourceIdentity = Reference & { uid?: string };
type ServiceOwner = { apiVersion: string; kind: string; name: string; uid: string };

const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function resolveServiceTarget(
  endpoint: string | undefined,
  workloadNamespace: string
): ServiceTarget | undefined {
  if (!endpoint?.trim()) return undefined;

  try {
    const input = endpoint.trim();
    const withScheme = input.includes('://');
    const url = new URL(withScheme ? input : `http://${input}`);
    if (!['http:', 'https:'].includes(url.protocol)) return undefined;

    const host = url.hostname.replace(/\.$/, '');
    const labels = host.split('.');
    if (
      host === 'localhost' ||
      !labels.every(label => dnsLabel.test(label)) ||
      /^\d+(\.\d+){3}$/.test(host)
    )
      return undefined;
    if (labels.length > 2 && labels[2] !== 'svc') return undefined;

    const explicitPort = input.match(/^(?:https?:\/\/)?[^/?#]*:(\d+)(?:[/?#]|$)/i)?.[1];
    const port = explicitPort
      ? Number(explicitPort)
      : withScheme
      ? url.protocol === 'https:'
        ? 443
        : 80
      : undefined;
    return { name: labels[0], namespace: labels[1] ?? workloadNamespace, host, port };
  } catch {
    return undefined;
  }
}

type ServicePort = { name?: string; port: number; protocol?: string; targetPort?: number | string };
export type ServiceSpec = {
  type?: string;
  ports?: readonly ServicePort[];
  publishNotReadyAddresses?: boolean;
};
export type EndpointSliceData = {
  ports?: readonly { name?: string; port?: number | null; protocol?: string }[];
  endpoints?: readonly {
    addresses: readonly string[];
    conditions?: { ready?: boolean; serving?: boolean; terminating?: boolean };
    targetRef?: { uid?: string };
  }[];
};

export function inspectService(
  target: ServiceTarget,
  service?: ServiceSpec,
  slices?: readonly EndpointSliceData[]
) {
  if (!service) return { state: 'missing-service' } as const;
  const ports = (service.ports ?? []).filter(
    port =>
      (port.protocol ?? 'TCP') === 'TCP' && (target.port === undefined || port.port === target.port)
  );
  if (!ports.length && target.port !== undefined && service.type !== 'ExternalName') {
    return { state: 'port-unavailable' } as const;
  }
  if (service.type === 'ExternalName') return { state: 'dns-alias' } as const;
  if (!slices) return { state: 'unknown-backends' } as const;

  const endpoints = new Map<string, boolean>();
  for (const slice of slices) {
    const hasPort = slice.ports?.some(
      slicePort =>
        (slicePort.protocol ?? 'TCP') === 'TCP' &&
        ports.some(
          port =>
            (slicePort.name ?? '') === (port.name ?? '') &&
            (port.name ||
              slicePort.port === null ||
              slicePort.port === undefined ||
              slicePort.port === (port.targetPort ?? port.port))
        )
    );
    if (!hasPort) continue;
    for (const endpoint of slice.endpoints ?? []) {
      const conditions = endpoint.conditions;
      const ready = service.publishNotReadyAddresses
        ? conditions?.serving ?? conditions?.ready
        : conditions?.ready;
      const key = endpoint.targetRef?.uid ?? endpoint.addresses.join(',');
      endpoints.set(key, endpoints.get(key) || (!conditions?.terminating && ready !== false));
    }
  }
  const ready = [...endpoints.values()].filter(Boolean).length;
  return { state: ready ? 'ready' : 'no-ready-backends', ready, total: endpoints.size } as const;
}

export function findCollectorOwner<T extends ResourceIdentity>(
  service: { namespace: string; ownerReferences?: readonly ServiceOwner[] },
  collectors: readonly T[]
) {
  const matches = collectors.filter(
    collector =>
      collector.namespace === service.namespace &&
      service.ownerReferences?.some(
        owner =>
          owner.kind === 'OpenTelemetryCollector' &&
          owner.apiVersion.startsWith('opentelemetry.io/') &&
          owner.name === collector.name &&
          owner.uid === collector.uid
      )
  );
  return matches.length === 1 ? matches[0] : undefined;
}
