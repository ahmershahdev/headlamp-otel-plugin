import { K8s } from '@kinvolk/headlamp-plugin/lib';
import { operatorEvents, unreadyPods } from '../model/diagnostics';
import { Collector, CollectorEvent } from '../resources';
import { DataTable, Notice } from './Layout';

const { Pod } = K8s.ResourceClasses;

function CollectorPods({ collector, selector }: { collector: Collector; selector: string }) {
  const [pods, error] = Pod.useList({
    cluster: collector.cluster,
    namespace: collector.metadata.namespace,
    labelSelector: selector,
  });
  if (error) return <Notice error>Could not check collector pods.</Notice>;
  if (!pods) return <Notice>Checking collector pods…</Notice>;
  const unready = unreadyPods(pods.map(pod => pod.jsonData));
  if (!pods.length) return <Notice>No pods match the collector’s status selector.</Notice>;
  if (!unready.length) return <p>All {pods.length} matched pods are ready.</p>;
  return (
    <ul className="otel-warning">
      {unready.map(pod => (
        <li key={pod.metadata.uid}>{pod.metadata.name} is not ready.</li>
      ))}
    </ul>
  );
}

export function CollectorDiagnostics({
  collector,
  warnings,
}: {
  collector: Collector;
  warnings?: string[];
}) {
  const { metadata, spec, status } = collector.jsonData;
  const [events, error] = CollectorEvent.useList({
    cluster: collector.cluster,
    namespace: metadata.namespace,
    fieldSelector: `involvedObject.uid=${metadata.uid}`,
  });
  const relevant = operatorEvents(events?.map(event => event.jsonData) ?? [], metadata.uid ?? '');
  const selector = status?.scale?.selector;
  return (
    <>
      <section className="otel-panel">
        <h2>Diagnostics</h2>
        {warnings &&
          (warnings.length > 0 ? (
            <ul className="otel-warning">
              {warnings.map((warning, index) => (
                <li key={`${index}-${warning}`}>{warning}</li>
              ))}
            </ul>
          ) : (
            <p>No pipeline warnings.</p>
          ))}
        {selector && <CollectorPods collector={collector} selector={selector} />}
        {!selector && spec.mode !== 'sidecar' && (
          <p>Waiting for the Operator to report a pod selector.</p>
        )}
      </section>
      {error ? (
        <Notice error>Could not load Operator events.</Notice>
      ) : (
        <DataTable title="Operator events" columns={['Type', 'Reason', 'Message']}>
          {relevant.map(event => (
            <tr key={event.metadata.uid}>
              <td>{event.type}</td>
              <td>{event.reason}</td>
              <td>{event.message}</td>
            </tr>
          ))}
          {!relevant.length && (
            <tr>
              <td colSpan={3}>{events ? 'No Operator events found.' : 'Loading events…'}</td>
            </tr>
          )}
        </DataTable>
      )}
    </>
  );
}
