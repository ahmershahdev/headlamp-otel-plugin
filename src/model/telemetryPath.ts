import { Reference } from './instrumentation';

type ServiceTarget = Reference & { host: string; port?: number };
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
    if (!labels.every(label => dnsLabel.test(label)) || /^\d+(\.\d+){3}$/.test(host))
      return undefined;
    if (
      labels.length > 2 &&
      host !== `${labels[0]}.${labels[1]}.svc` &&
      host !== `${labels[0]}.${labels[1]}.svc.cluster.local`
    )
      return undefined;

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
