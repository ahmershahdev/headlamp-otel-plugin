import './theme.css';
import { registerRoute, registerSidebarEntry } from '@kinvolk/headlamp-plugin/lib';
import { AllocatorDetail, AllocatorList } from './components/Allocators';
import { ClusterHealth } from './components/ClusterHealth';
import { CollectorDetail, CollectorList } from './components/Collectors';
import { InstrumentationDetail, InstrumentationList } from './components/Instrumentations';
import { Workloads } from './components/Workloads';
import { allocatorRoute, collectorRoute, instrumentationRoute, workloadsRoute } from './routes';

const parent = 'otel';
const base = '/opentelemetry';

registerSidebarEntry({
  name: parent,
  label: 'OpenTelemetry',
  icon: 'mdi:transit-connection-variant',
  url: `${base}/collectors`,
  parent: '',
});

const pages = [
  {
    name: 'otelCollectors',
    label: 'Collectors',
    path: 'collectors',
    list: CollectorList,
    details: { name: collectorRoute, component: CollectorDetail },
  },
  {
    name: 'otelInstrumentations',
    label: 'Instrumentation',
    path: 'instrumentation',
    list: InstrumentationList,
    details: { name: instrumentationRoute, component: InstrumentationDetail },
  },
  { name: workloadsRoute, label: 'Workload map', path: 'workloads', list: Workloads },
  { name: 'otelClusterHealth', label: 'Cluster health', path: 'health', list: ClusterHealth },
  {
    name: 'otelTargetAllocators',
    label: 'Target allocators',
    path: 'target-allocators',
    list: AllocatorList,
    details: { name: allocatorRoute, component: AllocatorDetail },
  },
];

for (const page of pages) {
  const path = `${base}/${page.path}`;
  registerSidebarEntry({ name: page.name, label: page.label, url: path, parent });
  registerRoute({ name: page.name, path, exact: true, sidebar: page.name, component: page.list });
  if (page.details) {
    registerRoute({ ...page.details, path: `${path}/:namespace/:name`, sidebar: page.name });
  }
}
