import { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { TargetAllocator, TargetAllocatorData } from '../resources';
import { allocatorRoute } from '../routes';
import { DataTable, Facts, Notice, Page, ResourceLink } from './Layout';

export function AllocatorSettings({
  spec,
  embedded,
  image,
  linked,
}: {
  spec?: TargetAllocatorData['spec'];
  embedded?: boolean;
  image?: string;
  linked?: ReactNode;
}) {
  const values = embedded
    ? {
        'Embedded allocator': spec?.enabled ? 'Enabled' : 'Disabled',
        ...(linked ? { 'Linked allocator': linked } : {}),
      }
    : {};
  return (
    <Facts
      title="Target allocator settings"
      values={{
        ...values,
        ...(embedded && !spec?.enabled
          ? {}
          : {
              'Allocation strategy': spec?.allocationStrategy,
              'Filter strategy': spec?.filterStrategy,
              Replicas: spec?.replicas,
              'Service account': spec?.serviceAccount,
              'Prometheus resources': spec?.prometheusCR?.enabled ? 'Enabled' : 'Disabled',
              'Scrape interval': spec?.prometheusCR?.scrapeInterval,
              ...(embedded ? {} : { Management: spec?.managementState, Image: image }),
            }),
      }}
    />
  );
}

export function AllocatorList() {
  const [items, error] = TargetAllocator.useList();
  return (
    <Page title="Target allocators" description="Inspect Prometheus target allocation.">
      {error && (
        <Notice error>
          {error.status === 404
            ? 'This Operator installation does not serve standalone TargetAllocator resources.'
            : 'Could not load some target allocators. Check your access.'}
        </Notice>
      )}
      {!items && !error && <Notice>Loading target allocators…</Notice>}
      {items?.length === 0 && !error && <Notice>No target allocators found.</Notice>}
      {!!items?.length && (
        <DataTable
          title="Standalone target allocators"
          columns={['Name', 'Namespace', 'Strategy', 'Replicas', 'Age']}
        >
          {items.map(item => (
            <tr key={`${item.cluster}/${item.metadata.uid}`}>
              <td>
                <ResourceLink
                  route={allocatorRoute}
                  name={item.metadata.name}
                  namespace={item.metadata.namespace!}
                  cluster={item.cluster}
                />
              </td>
              <td>{item.metadata.namespace}</td>
              <td>{item.jsonData.spec.allocationStrategy ?? '—'}</td>
              <td>{item.jsonData.spec.replicas ?? '—'}</td>
              <td>{item.getAge()}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Page>
  );
}

export function AllocatorDetail() {
  const { name, namespace } = useParams<{ name: string; namespace: string }>();
  const [item, error] = TargetAllocator.useGet(name, namespace);
  return (
    <Page title={name} description={`TargetAllocator · ${namespace}`}>
      {error && <Notice error>Could not load this target allocator.</Notice>}
      {!item && !error && <Notice>Loading target allocator…</Notice>}
      {item && <AllocatorSettings spec={item.jsonData.spec} image={item.jsonData.status?.image} />}
    </Page>
  );
}
