import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

it('generates catalog metadata for the archive matching the release', { timeout: 15_000 }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'headlamp-release-'));
  const manifest = join(directory, 'package.json');
  const archive = join(directory, 'example-plugin-1.2.3.tar.gz');
  const previousArchive = join(directory, 'example-plugin-1.2.2.tar.gz');
  const metadata = join(directory, 'artifacthub-pkg.yml');

  try {
    writeFileSync(
      manifest,
      JSON.stringify({
        name: 'example-plugin',
        version: '1.2.3',
        description: 'Example plugin',
        license: 'Apache-2.0',
        author: { name: 'Example', email: 'support@example.com', url: 'https://example.com' },
        repository: { url: 'git+https://github.com/example/example-plugin.git' },
      })
    );
    writeFileSync(archive, 'archive fixture');
    writeFileSync(previousArchive, 'previous archive fixture');

    const script = fileURLToPath(new URL('./release-metadata.mjs', import.meta.url));
    execFileSync(process.execPath, [script], {
      cwd: directory,
      env: { ...process.env, GITHUB_REF_NAME: 'v1.2.3' },
    });

    expect(parse(readFileSync(metadata, 'utf8'))).toMatchObject({
      version: '1.2.3',
      category: 'monitoring-logging',
      logoURL: 'https://raw.githubusercontent.com/example/example-plugin/v1.2.3/assets/logo.png',
      maintainers: [{ name: 'Example', email: 'support@example.com' }],
      install: expect.stringContaining('Plugin Catalog'),
      links: expect.arrayContaining([
        { name: 'Documentation', url: 'https://github.com/example/example-plugin/wiki' },
      ]),
      screenshots: expect.arrayContaining([
        {
          title: 'Cluster health',
          url: 'https://raw.githubusercontent.com/example/example-plugin/v1.2.3/assets/screenshots/cluster-health.png',
        },
      ]),
      annotations: {
        'headlamp/plugin/archive-url': 'https://github.com/example/example-plugin/releases/download/v1.2.3/example-plugin-1.2.3.tar.gz',
        'headlamp/plugin/archive-checksum': `sha256:${createHash('sha256').update('archive fixture').digest('hex')}`,
      },
    });
  } finally {
    for (const file of [manifest, archive, previousArchive, metadata]) rmSync(file, { force: true });
    rmdirSync(directory);
  }
});
