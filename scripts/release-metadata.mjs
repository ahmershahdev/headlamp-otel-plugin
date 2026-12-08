import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { stringify } from 'yaml';

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const expected = `v${pkg.version}`;
if (process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_NAME !== expected) {
  throw new Error(`Expected release tag ${expected}`);
}

const archives = (await readdir('.')).filter(name => name.endsWith('.tar.gz'));
if (archives.length !== 1) throw new Error('Expected exactly one plugin archive');

const [archive] = archives;
const checksum = createHash('sha256').update(await readFile(archive)).digest('hex');
const repository = pkg.repository.url.replace(/^git\+|\.git$/g, '');
const metadata = {
  version: pkg.version,
  name: pkg.name,
  displayName: 'OpenTelemetry Operator',
  description: pkg.description,
  license: pkg.license,
  homeURL: repository,
  logoURL: `${repository}/raw/main/assets/logo.png`,
  createdAt: new Date().toISOString(),
  annotations: {
    'headlamp/plugin/archive-url': `${repository}/releases/download/${expected}/${archive}`,
    'headlamp/plugin/archive-checksum': `sha256:${checksum}`,
  },
};

await writeFile('artifacthub-pkg.yml', stringify(metadata));
