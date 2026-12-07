import { registerRoute, registerSidebarEntry } from '@kinvolk/headlamp-plugin/lib';
import { CollectorDetail, CollectorList } from './components/Collectors';
import { InstrumentationDetail, InstrumentationList } from './components/Instrumentations';
import { Workloads } from './components/Workloads';
import { collectorRoute, instrumentationRoute } from './routes';
import './theme.css';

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
  { name: 'otelWorkloads', label: 'Workload map', path: 'workloads', list: Workloads },
];

for (const page of pages) {
  const path = `${base}/${page.path}`;
  registerSidebarEntry({ name: page.name, label: page.label, url: path, parent });
  registerRoute({ name: page.name, path, sidebar: page.name, component: page.list });
  if (page.details) {
    registerRoute({ ...page.details, path: `${path}/:namespace/:name`, sidebar: page.name });
  }
}
