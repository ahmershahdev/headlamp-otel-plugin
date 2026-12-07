import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PipelineGraph } from './PipelineGraph';

it('renders a lane with ordered stages and visible undefined references', () => {
  const markup = renderToStaticMarkup(
    <PipelineGraph
      pipelines={[
        {
          name: 'traces/main',
          receivers: [{ name: 'otlp', defined: true }],
          processors: [{ name: 'batch', defined: true }],
          exporters: [{ name: 'debug', defined: false }],
        },
      ]}
    />
  );
  expect(markup).toMatch(/traces\/main.*otlp.*batch.*debug.*Undefined/);
});

it('renders an empty state', () => {
  expect(renderToStaticMarkup(<PipelineGraph pipelines={[]} />)).toContain(
    'No pipelines configured'
  );
});
