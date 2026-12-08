import { KubeObject, KubeObjectInterface } from '@kinvolk/headlamp-plugin/lib/k8s/cluster';
import { CollectorScale } from './model/collector';
import { OperatorEvent } from './model/diagnostics';
import { ExporterSpec } from './model/otlp';

type AllocatorSpec = {
  enabled?: boolean;
  allocationStrategy?: string;
  filterStrategy?: string;
  replicas?: number;
  serviceAccount?: string;
  prometheusCR?: { enabled?: boolean; scrapeInterval?: string };
};

export interface CollectorData extends KubeObjectInterface {
  spec: {
    mode?: string;
    replicas?: number;
    config?: unknown;
    targetAllocator?: AllocatorSpec;
  };
  status?: { scale?: CollectorScale; version?: string; image?: string };
}

export class Collector extends KubeObject<CollectorData> {
  static kind = 'OpenTelemetryCollector';
  static apiName = 'opentelemetrycollectors';
  static apiVersion = ['opentelemetry.io/v1beta1', 'opentelemetry.io/v1alpha1'];
  static isNamespaced = true;
}

export interface InstrumentationData extends KubeObjectInterface {
  spec: ExporterSpec & {
    propagators?: string[];
    sampler?: { type?: string; argument?: string };
  };
}

export class Instrumentation extends KubeObject<InstrumentationData> {
  static kind = 'Instrumentation';
  static apiName = 'instrumentations';
  static apiVersion = 'opentelemetry.io/v1alpha1';
  static isNamespaced = true;
}

export interface TargetAllocatorData extends KubeObjectInterface {
  spec: AllocatorSpec & { managementState?: string };
  status?: { image?: string };
}

export class TargetAllocator extends KubeObject<TargetAllocatorData> {
  static kind = 'TargetAllocator';
  static apiName = 'targetallocators';
  static apiVersion = 'opentelemetry.io/v1alpha1';
  static isNamespaced = true;
}

interface CollectorEventData extends KubeObjectInterface, OperatorEvent {
  type?: string;
  reason?: string;
  message?: string;
}

export class CollectorEvent extends KubeObject<CollectorEventData> {
  static kind = 'Event';
  static apiName = 'events';
  static apiVersion = 'v1';
  static isNamespaced = true;
}
