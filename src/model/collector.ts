import { parse } from 'yaml';

export const stages = ['receivers', 'processors', 'exporters'] as const;
export type Stage = (typeof stages)[number];
export type Component = { name: string; defined: boolean };
export type Pipeline = { name: string } & Record<Stage, Component[]>;

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function analyzeConfig(raw: unknown) {
  const pipelines: Pipeline[] = [];
  const warnings: string[] = [];
  try {
    const value: unknown = typeof raw === 'string' ? parse(raw, { maxAliasCount: 50 }) : raw;
    const config = record(value);
    if (value !== null && value !== undefined && config !== value) {
      throw new Error('Expected a configuration mapping');
    }
    const definitions = {
      receivers: new Set(Object.keys(record(config.receivers))),
      processors: new Set(Object.keys(record(config.processors))),
      exporters: new Set(Object.keys(record(config.exporters))),
    };
    const connectors = new Set(Object.keys(record(config.connectors)));
    const used = new Set<string>();
    for (const [name, definition] of Object.entries(record(record(config.service).pipelines))) {
      const pipeline: Pipeline = { name, receivers: [], processors: [], exporters: [] };
      for (const stage of stages) {
        const references = record(definition)[stage];
        if (references !== undefined && !Array.isArray(references)) {
          warnings.push(`${name}: expected a list of ${stage}.`);
        }
        for (const reference of Array.isArray(references) ? references : []) {
          if (typeof reference !== 'string' || reference.length === 0) {
            warnings.push(`${name}: invalid component name in ${stage}.`);
            continue;
          }
          const connector = stage !== 'processors' && connectors.has(reference);
          const defined = connector || definitions[stage].has(reference);
          pipeline[stage].push({ name: reference, defined });
          used.add(`${connector ? 'connectors' : stage}/${reference}`);
          if (!defined) warnings.push(`${name}: undefined ${stage.slice(0, -1)} ${reference}.`);
        }
      }
      if (pipeline.exporters.length === 0) warnings.push(`${name}: no exporter configured.`);
      pipelines.push(pipeline);
    }
    for (const [stage, names] of Object.entries({ ...definitions, connectors })) {
      for (const name of names) {
        if (!used.has(`${stage}/${name}`)) warnings.push(`Unused ${stage.slice(0, -1)} ${name}.`);
      }
    }
    return { pipelines, warnings, error: null };
  } catch {
    return { pipelines, warnings, error: 'The collector configuration could not be parsed.' };
  }
}

export type CollectorScale = { replicas?: number; statusReplicas?: string; selector?: string };

export function collectorReplicas(configured: number | undefined, scale?: CollectorScale) {
  return configured ?? scale?.replicas;
}
