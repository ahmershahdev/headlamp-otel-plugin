import { Link } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import { useTheme } from '@mui/material/styles';
import { ReactNode } from 'react';

export function Page({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <main className="otel" data-theme={theme.palette.mode}>
      <header className="otel-header">
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      {children}
    </main>
  );
}

export function ResourceLink({
  route,
  name,
  namespace,
  cluster,
}: {
  route: string;
  name: string;
  namespace: string;
  cluster: string;
}) {
  return (
    <Link routeName={route} params={{ name, namespace }} activeCluster={cluster}>
      {name}
    </Link>
  );
}

export function DataTable({
  title,
  columns,
  children,
}: {
  title: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <section className="otel-panel otel-scroll" tabIndex={0} aria-label={title}>
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            {columns.map(column => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

export function Facts({ title, values }: { title: string; values: Record<string, ReactNode> }) {
  return (
    <section className="otel-panel">
      <h2>{title}</h2>
      <dl>
        {Object.entries(values).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <p className={`otel-panel${error ? ' otel-warning' : ''}`} role={error ? 'alert' : 'status'}>
      {children}
    </p>
  );
}
