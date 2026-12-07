import { useParams } from 'react-router-dom';
import { Instrumentation } from '../resources';
import { instrumentationRoute } from '../routes';
import { DataTable, Facts, Notice, Page, ResourceLink } from './Layout';

export function InstrumentationList() {
  const [items, error] = Instrumentation.useList();
  return (
    <Page title="Instrumentation" description="Inspect auto-instrumentation configuration.">
      {error && <Notice error>Could not load some Instrumentation resources.</Notice>}
      {!items && !error && <Notice>Loading Instrumentation resources…</Notice>}
      {items?.length === 0 && !error && <Notice>No Instrumentation resources found.</Notice>}
      {!!items?.length && (
        <DataTable
          title="Instrumentation resources"
          columns={['Name', 'Namespace', 'Endpoint', 'Sampler', 'Age']}
        >
          {items.map(item => (
            <tr key={`${item.cluster}/${item.metadata.uid}`}>
              <td>
                <ResourceLink
                  route={instrumentationRoute}
                  name={item.metadata.name}
                  namespace={item.metadata.namespace!}
                  cluster={item.cluster}
                />
              </td>
              <td>{item.metadata.namespace}</td>
              <td>{item.jsonData.spec.exporter?.endpoint ?? '—'}</td>
              <td>{item.jsonData.spec.sampler?.type ?? '—'}</td>
              <td>{item.getAge()}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Page>
  );
}

export function InstrumentationDetail() {
  const { name, namespace } = useParams<{ name: string; namespace: string }>();
  const [item, error] = Instrumentation.useGet(name, namespace);
  return (
    <Page title={name} description={`Instrumentation · ${namespace}`}>
      {error && <Notice error>Could not load this Instrumentation resource.</Notice>}
      {!item && !error && <Notice>Loading Instrumentation resource…</Notice>}
      {item && (
        <Facts
          title="SDK configuration"
          values={{
            'Exporter endpoint': item.jsonData.spec.exporter?.endpoint,
            Propagators: item.jsonData.spec.propagators?.join(', ') || undefined,
            Sampler: item.jsonData.spec.sampler?.type,
            'Sampler argument': item.jsonData.spec.sampler?.argument,
            Age: item.getAge(),
          }}
        />
      )}
    </Page>
  );
}
