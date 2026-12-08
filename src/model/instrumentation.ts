export type Reference = { namespace: string; name: string };
type Owner = { kind: string; name: string; uid: string; controller?: boolean };
export type ObjectMetadata = Reference & {
  uid: string;
  annotations?: Record<string, string>;
  ownerReferences?: Owner[];
};
export type Subject = {
  kind: string;
  metadata: ObjectMetadata;
  annotations?: Record<string, string>;
  initContainers?: readonly Container[];
  containers?: readonly Container[];
};

export type EnvVar = { name: string; value?: string; valueFrom?: unknown };
export type Container = { name: string; env?: readonly EnvVar[]; envFrom?: readonly unknown[] };

const prefix = 'instrumentation.opentelemetry.io/inject-';
const languages = [
  'apache-httpd',
  'dotnet',
  'go',
  'java',
  'nginx',
  'nodejs',
  'php',
  'python',
  'ruby',
  'sdk',
] as const;
export type InstrumentationLanguage = (typeof languages)[number];

export function resolveReference(value: string, namespace: string, resources: Reference[]) {
  const normalized = value.toLowerCase();
  if (normalized === 'true') {
    const candidates = resources.filter(resource => resource.namespace === namespace);
    return candidates.length === 1 ? candidates[0] : undefined;
  }
  if (normalized === 'false') return undefined;
  const parts = value.split('/');
  if (parts.length === 1 && value) return { namespace, name: value };
  if (parts.length === 2 && parts.every(Boolean)) return { namespace: parts[0], name: parts[1] };
  return undefined;
}

type InjectionRequest = { value: string; reference?: Reference };

function effectiveAnnotation(subjectValue?: string, namespaceValue?: string) {
  if (!subjectValue) return namespaceValue;
  // The Operator interprets true as a request to use a named namespace default when available.
  if (subjectValue.toLowerCase() === 'true' && namespaceValue?.toLowerCase() !== 'false') {
    return namespaceValue || subjectValue;
  }
  return subjectValue;
}

function injectionRequests(
  subject: Subject,
  namespaceAnnotations: Record<string, string> | undefined,
  resources: Reference[]
) {
  const requests = new Map<InstrumentationLanguage, InjectionRequest>();
  for (const language of languages) {
    const key = prefix + language;
    const value = effectiveAnnotation(subject.annotations?.[key], namespaceAnnotations?.[key]);
    const normalized = value?.toLowerCase();
    if (value && normalized !== 'false') {
      requests.set(language, {
        value: normalized === 'true' ? normalized : value,
        reference: resolveReference(value, subject.metadata.namespace, resources),
      });
    }
  }
  return requests;
}

function sameRequest(first: InjectionRequest, second: InjectionRequest) {
  if (!first.reference && !second.reference) return first.value === second.value;
  return (
    first.reference?.namespace === second.reference?.namespace &&
    first.reference?.name === second.reference?.name
  );
}

function injected(pod: Subject, language: string, hasSingleLanguage: boolean) {
  if (language === 'sdk') return false;
  const base = 'opentelemetry-auto-instrumentation';
  const containers = language === 'go' ? pod.containers : pod.initContainers;
  return !!containers?.some(({ name }) => {
    const languageName = `${base}-${language}`;
    return (
      name === languageName ||
      name.startsWith(`${languageName}-`) ||
      (name === base && hasSingleLanguage)
    );
  });
}

export function mapInstrumentation(
  subjects: Subject[],
  namespaces: ReadonlyMap<string, Record<string, string>>,
  resources: Reference[]
) {
  const byUid = new Map(subjects.map(subject => [subject.metadata.uid, subject]));
  const requestsBySubject = new Map(
    subjects.map(subject => [
      subject,
      injectionRequests(subject, namespaces.get(subject.metadata.namespace), resources),
    ])
  );
  const podsBySubject = new Map<string, Subject[]>();
  for (const pod of subjects.filter(subject => subject.kind === 'Pod')) {
    const visited = new Set<string>();
    let current: Subject | undefined = pod;
    while (current && !visited.has(current.metadata.uid)) {
      const { uid, ownerReferences } = current.metadata;
      visited.add(uid);
      const observed = podsBySubject.get(uid) ?? [];
      observed.push(pod);
      podsBySubject.set(uid, observed);
      const owner: Owner | undefined = ownerReferences?.find(entry => entry.controller);
      current = owner ? byUid.get(owner.uid) : undefined;
    }
  }
  return [...requestsBySubject].flatMap(([subject, requests]) => {
    const { metadata } = subject;
    const controller = metadata.ownerReferences?.find(owner => owner.controller);
    const parent = controller && byUid.get(controller.uid);
    const pods = podsBySubject.get(metadata.uid) ?? [];

    return [...requests].map(([language, request]) => {
      const { value, reference } = request;
      const exists =
        reference &&
        resources.some(
          resource => resource.namespace === reference.namespace && resource.name === reference.name
        );
      const matchingPods = pods.filter(pod => {
        const podRequest = requestsBySubject.get(pod)?.get(language);
        return podRequest && sameRequest(request, podRequest);
      });
      const count = matchingPods.filter(pod => {
        const podRequests = requestsBySubject.get(pod);
        const languageCount = podRequests.size - (podRequests.has('sdk') ? 1 : 0);
        return injected(pod, language, languageCount === 1);
      }).length;
      return {
        subject,
        parent,
        language,
        value,
        reference,
        exists,
        total: pods.length,
        count,
        matchingPods,
        namespaceAnnotations: namespaces.get(metadata.namespace),
      };
    });
  });
}
