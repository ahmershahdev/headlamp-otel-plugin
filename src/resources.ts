import { KubeObject, KubeObjectInterface } from '@kinvolk/headlamp-plugin/lib/k8s/cluster';
import { CollectorScale } from './model/collector';

export interface CollectorData extends KubeObjectInterface {
  spec: {
    mode?: string;
    replicas?: number;
    config?: unknown;
  };
  status?: { scale?: CollectorScale; version?: string; image?: string };
}

export class Collector extends KubeObject<CollectorData> {
  static kind = 'OpenTelemetryCollector';
  static apiName = 'opentelemetrycollectors';
  static apiVersion = ['opentelemetry.io/v1beta1', 'opentelemetry.io/v1alpha1'];
  static isNamespaced = true;
}
