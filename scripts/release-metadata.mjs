import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { stringify } from 'yaml';

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const expected = `v${pkg.version}`;
if (process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_NAME !== expected) {
  throw new Error(`Expected release tag ${expected}`);
}

const archive = `${pkg.name}-${pkg.version}.tar.gz`;
const checksum = createHash('sha256').update(await readFile(archive)).digest('hex');
const repository = pkg.repository.url.replace(/^git\+|\.git$/g, '');
const assets = `https://raw.githubusercontent.com${new URL(repository).pathname}/${expected}/assets`;
const { name, email, url } = pkg.author;
const metadata = {
  version: pkg.version,
  name: pkg.name,
  displayName: 'OpenTelemetry Operator',
  category: 'monitoring-logging',
  description: pkg.description,
  license: pkg.license,
  homeURL: repository,
  logoURL: `${assets}/logo.png`,
  createdAt: new Date().toISOString(),
  keywords: ['headlamp', 'kubernetes', 'opentelemetry', 'otlp', 'monitoring-logging'],
  maintainers: [{ name, email }],
  links: [
    { name: 'Documentation', url: `${repository}/wiki` },
    { name: 'Troubleshooting guide', url: `${repository}/wiki/Troubleshoot-telemetry` },
    { name: 'Release notes', url: `${repository}/releases/tag/${expected}` },
    { name: 'Report an issue', url: `${repository}/issues` },
    { name: 'Security policy', url: `${repository}/security/policy` },
    { name: 'Maintainer website', url },
  ],
  screenshots: [
    { title: 'Cluster health', url: `${assets}/screenshots/cluster-health.png` },
    { title: 'Per-signal OTLP destinations', url: `${assets}/screenshots/troubleshooting.png` },
    { title: 'Collector pipelines', url: `${assets}/screenshots/pipelines.png` },
  ],
  install: `In Headlamp Desktop, open **Plugin Catalog**, clear **Only official plugins**, and install **OpenTelemetry Operator**. Select your cluster and open **OpenTelemetry** in the sidebar.\n\n[Manual installation and permissions](${repository}/wiki/Install-and-run)`,
  annotations: {
    'headlamp/plugin/archive-url': `${repository}/releases/download/${expected}/${archive}`,
    'headlamp/plugin/archive-checksum': `sha256:${checksum}`,
  },
};

await writeFile('artifacthub-pkg.yml', stringify(metadata));
