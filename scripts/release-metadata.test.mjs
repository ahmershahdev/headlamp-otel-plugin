import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

it('links the catalog logo in generated release metadata', () => {
  const directory = mkdtempSync(join(tmpdir(), 'headlamp-release-'));
  const manifest = join(directory, 'package.json');
  const archive = join(directory, 'example-plugin-1.2.3.tar.gz');
  const metadata = join(directory, 'artifacthub-pkg.yml');

  try {
    writeFileSync(
      manifest,
      JSON.stringify({
        name: 'example-plugin',
        version: '1.2.3',
        description: 'Example plugin',
        license: 'Apache-2.0',
        repository: { url: 'git+https://github.com/example/example-plugin.git' },
      })
    );
    writeFileSync(archive, 'archive fixture');

    const script = fileURLToPath(new URL('./release-metadata.mjs', import.meta.url));
    execFileSync(process.execPath, [script], {
      cwd: directory,
      env: { ...process.env, GITHUB_REF_NAME: 'v1.2.3' },
    });

    expect(parse(readFileSync(metadata, 'utf8'))).toMatchObject({
      version: '1.2.3',
      logoURL: 'https://github.com/example/example-plugin/raw/main/assets/logo.png',
    });
  } finally {
    for (const file of [manifest, archive, metadata]) rmSync(file, { force: true });
    rmdirSync(directory);
  }
});
