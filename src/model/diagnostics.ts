type PodCondition = { type: string; status: string };

export function unreadyPods<T extends { status?: { conditions?: PodCondition[] } }>(pods: T[]) {
  return pods.filter(
    pod =>
      !pod.status?.conditions?.some(
        condition => condition.type === 'Ready' && condition.status === 'True'
      )
  );
}

export type OperatorEvent = {
  involvedObject: { uid?: string };
  reportingComponent?: string;
  source?: { component?: string };
};

export function operatorEvents<T extends OperatorEvent>(events: T[], uid: string) {
  return events.filter(
    event =>
      event.involvedObject.uid === uid &&
      /opentelemetry|otelcol/i.test(event.reportingComponent || event.source?.component || '')
  );
}
