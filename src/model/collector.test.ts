import { describe, expect, it } from 'vitest';
import { analyzeConfig, collectorReplicas } from './collector';

describe('analyzeConfig', () => {
  it('preserves named pipelines and the order of their stages', () => {
    const result = analyzeConfig({
      receivers: { otlp: null },
      processors: { memory_limiter: {}, batch: {} },
      exporters: { debug: {} },
      service: {
        pipelines: {
          'traces/internal': {
            receivers: ['otlp'],
            processors: ['memory_limiter', 'batch'],
            exporters: ['debug'],
          },
          metrics: { receivers: ['otlp'], exporters: ['debug'] },
        },
      },
    });
    expect(result.pipelines.map(pipeline => pipeline.name)).toEqual(['traces/internal', 'metrics']);
    expect(result.pipelines[0].processors.map(component => component.name)).toEqual([
      'memory_limiter',
      'batch',
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('reads legacy YAML and distinguishes connectors, missing references, and unused definitions', () => {
    const result = analyzeConfig(`
receivers: {otlp: {}, unused: {}}
connectors: {spanmetrics: {}}
service:
  pipelines:
    traces: {receivers: [otlp], exporters: [spanmetrics]}
    metrics: {receivers: [spanmetrics], processors: [missing]}
`);
    expect(result.pipelines[1].receivers).toEqual([{ name: 'spanmetrics', defined: true }]);
    expect(result.warnings).toEqual([
      'metrics: undefined processor missing.',
      'metrics: no exporter configured.',
      'Unused receiver unused.',
    ]);
  });

  it('reports invalid input without exposing configuration strings', () => {
    expect(analyzeConfig('private-value: [').error).toBe(
      'The collector configuration could not be parsed.'
    );
    expect(analyzeConfig(undefined).pipelines).toEqual([]);
    expect(analyzeConfig(['unrecognized']).error).toBe(
      'The collector configuration could not be parsed.'
    );
  });

  it('reports malformed stages while preserving valid components', () => {
    const result = analyzeConfig({
      exporters: { debug: {} },
      service: {
        pipelines: { logs: { receivers: 'otlp', exporters: [null, '', 'debug'] } },
      },
    });

    expect(result.pipelines[0].exporters).toEqual([{ name: 'debug', defined: true }]);
    expect(result.warnings).toEqual([
      'logs: expected a list of receivers.',
      'logs: invalid component name in exporters.',
      'logs: invalid component name in exporters.',
    ]);
  });

  it('preserves an explicitly configured zero replica count', () => {
    expect(collectorReplicas(0, { replicas: 3 })).toBe(0);
    expect(collectorReplicas(undefined, { replicas: 3 })).toBe(3);
    expect(collectorReplicas(undefined)).toBeUndefined();
  });
});
