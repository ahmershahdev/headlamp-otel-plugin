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
  initContainers?: readonly { name: string }[];
  containers?: readonly { name: string }[];
};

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
];

export function resolveReference(value: string, namespace: string, resources: Reference[]) {
  if (value === 'true') {
    const candidates = resources.filter(resource => resource.namespace === namespace);
    return candidates.length === 1 ? candidates[0] : undefined;
  }
  const parts = value.split('/');
  if (parts.length === 1 && value) return { namespace, name: value };
  if (parts.length === 2 && parts.every(Boolean)) return { namespace: parts[0], name: parts[1] };
  return undefined;
}

function injected(pod: Subject, language: string, requestedLanguages: string[]) {
  if (language === 'sdk') return false;
  const base = 'opentelemetry-auto-instrumentation';
  const containers = language === 'go' ? pod.containers : pod.initContainers;
  return !!containers?.some(({ name }) => {
    const languageName = `${base}-${language}`;
    return (
      name === languageName ||
      name.startsWith(`${languageName}-`) ||
      (name === base && requestedLanguages.length === 1)
    );
  });
}

export function mapInstrumentation(
  subjects: Subject[],
  namespaces: ReadonlyMap<string, Record<string, string>>,
  resources: Reference[]
) {
  const byUid = new Map(subjects.map(subject => [subject.metadata.uid, subject]));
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
  return subjects.flatMap(subject => {
    const { metadata } = subject;
    const annotations = { ...namespaces.get(metadata.namespace), ...subject.annotations };
    const requested = languages.filter(language => {
      const value = annotations[prefix + language];
      return value && value !== 'false';
    });

    return requested.map(language => {
      const value = annotations[prefix + language];
      const reference = resolveReference(value, metadata.namespace, resources);
      const exists =
        reference &&
        resources.some(
          resource => resource.namespace === reference.namespace && resource.name === reference.name
        );
      const controller = metadata.ownerReferences?.find(owner => owner.controller);
      const parent = controller && byUid.get(controller.uid);
      const pods = podsBySubject.get(metadata.uid) ?? [];
      const count = pods.filter(pod => {
        const podAnnotations = { ...namespaces.get(pod.metadata.namespace), ...pod.annotations };
        const matches = languages.filter(entry => {
          const marker = podAnnotations[prefix + entry];
          return entry !== 'sdk' && marker && marker !== 'false';
        });
        return podAnnotations[prefix + language] === value && injected(pod, language, matches);
      }).length;
      return { subject, parent, language, value, reference, exists, total: pods.length, count };
    });
  });
}
