import {
  Container,
  EnvVar,
  InstrumentationLanguage,
  mapInstrumentation,
  Subject,
} from './instrumentation';
import { resolveServiceTarget, ServiceTarget } from './telemetryPath';

type LanguageKey = Exclude<InstrumentationLanguage, 'apache-httpd' | 'sdk'> | 'apacheHttpd';
export type ExporterSpec = {
  exporter?: { endpoint?: string };
  env?: readonly EnvVar[];
} & Partial<Record<LanguageKey, { env?: readonly EnvVar[] }>>;

const signals = ['traces', 'metrics', 'logs'] as const;
type Signal = (typeof signals)[number];
type Source =
  | 'Pod environment'
  | 'Workload template'
  | 'Instrumentation language'
  | 'Instrumentation';
type Layer = { source: Source; env?: readonly EnvVar[] };
type SignalEndpoint = { signal: Signal; source?: Source } & (
  | { state: 'service'; target: ServiceTarget }
  | { state: 'external' | 'unconfigured' | 'unresolved' | 'disabled'; target?: undefined }
);
type Endpoint = SignalEndpoint & { observations: number };

const baseVariable = 'OTEL_EXPORTER_OTLP_ENDPOINT';
const annotationPrefix = 'instrumentation.opentelemetry.io/';

function targetContainers(
  subject: Subject,
  language: InstrumentationLanguage,
  defaults?: Record<string, string>
): readonly Container[] {
  const containers = subject.containers ?? [];
  if (subject.kind === 'Pod' && language === 'go') {
    const sidecar = containers.find(container =>
      /^opentelemetry-auto-instrumentation(?:-go(?:-|$)|$)/.test(container.name)
    );
    if (sidecar) return [sidecar];
  }
  const languageKey =
    language === 'nginx' ? 'inject-nginx-container-names' : `${language}-container-names`;
  const annotation = (key: string) =>
    subject.annotations?.[annotationPrefix + key] || defaults?.[annotationPrefix + key];
  const names = annotation(languageKey) || annotation('container-names');
  if (!names) return containers.slice(0, 1);
  const selected = new Set(names.split(',').map(name => name.trim()));
  return [...containers, ...(subject.initContainers ?? [])].filter(container =>
    selected.has(container.name)
  );
}

function setting(layers: Layer[], name: string) {
  for (const layer of layers) {
    const entries = layer.env?.filter(entry => entry.name === name);
    const entry =
      layer.source === 'Pod environment' || layer.source === 'Workload template'
        ? entries?.[entries.length - 1]
        : entries?.[0];
    if (entry) return { ...entry, source: layer.source };
  }
  return undefined;
}

function endpointForSignal(
  layers: Layer[],
  signal: Signal,
  namespace: string,
  environmentFrom: boolean,
  defaultEndpoint?: string
): SignalEndpoint {
  const label = signal.toUpperCase();
  const exporter = setting(layers, `OTEL_${label}_EXPORTER`);
  if (
    exporter?.value &&
    !exporter.value.includes('$(') &&
    !exporter.value
      .split(',')
      .map(value => value.trim().toLowerCase())
      .includes('otlp')
  ) {
    return { signal, source: exporter.source, state: 'disabled' };
  }
  const override = setting(layers, `OTEL_EXPORTER_OTLP_${label}_ENDPOINT`);
  const perSignal = override?.value?.trim() || override?.valueFrom ? override : undefined;
  if (environmentFrom && !perSignal) return { signal, state: 'unresolved' };

  const entry = perSignal ?? setting(layers, baseVariable);
  const source = entry?.source ?? (defaultEndpoint ? 'Instrumentation' : undefined);
  const value = entry ? entry.value : defaultEndpoint;
  if (entry?.valueFrom || value?.includes('$(')) return { signal, source, state: 'unresolved' };
  if (!value?.trim()) return { signal, source, state: 'unconfigured' };

  const target = resolveServiceTarget(value, namespace);
  return target
    ? { signal, source, state: 'service', target }
    : { signal, source, state: 'external' };
}

export function workloadEndpoints(
  {
    subject,
    language,
    matchingPods,
    namespaceAnnotations,
  }: ReturnType<typeof mapInstrumentation>[number],
  spec?: ExporterSpec
): Endpoint[] {
  const key = language === 'apache-httpd' ? 'apacheHttpd' : language;
  const results = new Map<string, Endpoint>();
  for (const candidate of matchingPods.length ? matchingPods : [subject]) {
    const containers = targetContainers(candidate, language, namespaceAnnotations);
    for (const container of containers.length ? containers : [undefined]) {
      const layers: Layer[] = [
        {
          source: candidate.kind === 'Pod' ? 'Pod environment' : 'Workload template',
          env: container?.env,
        },
        { source: 'Instrumentation language', env: key === 'sdk' ? undefined : spec?.[key]?.env },
        { source: 'Instrumentation', env: spec?.env },
      ];
      for (const signal of signals) {
        const endpoint = endpointForSignal(
          layers,
          signal,
          candidate.metadata.namespace,
          Boolean(container?.envFrom?.length),
          spec?.exporter?.endpoint
        );
        const identity = JSON.stringify(endpoint);
        const previous = results.get(identity);
        results.set(identity, { ...endpoint, observations: (previous?.observations ?? 0) + 1 });
      }
    }
  }
  return [...results.values()];
}
