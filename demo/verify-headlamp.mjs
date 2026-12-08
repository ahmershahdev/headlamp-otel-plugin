import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [collectors, output, playwrightDir] = process.argv.slice(2);
const require = createRequire(join(resolve(playwrightDir), 'package.json'));
const { chromium } = require('playwright');

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(30_000);
page.on('pageerror', error => console.error(error.stack ?? error.message));

try {
  await page.goto(collectors);
  const demo = page.locator('.otel tbody').getByRole('link', { name: 'demo', exact: true });
  await demo.waitFor({ state: 'visible' });
  await page.screenshot({ path: join(output, 'collectors.png') });

  await demo.click();
  await page.getByRole('heading', { name: 'Pipelines', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'traces', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'metrics', exact: true }).waitFor();
  await page.screenshot({ path: join(output, 'pipelines.png') });

  await page.goto(collectors.replace(/\/collectors$/, '/workloads'));
  await page
    .locator('.otel tbody tr')
    .filter({ has: page.getByRole('link', { name: 'instrumented', exact: true }) })
    .getByText('1/1 pods with injection evidence', { exact: true })
    .waitFor();
  await page.screenshot({ path: join(output, 'workloads.png') });

  await page.getByRole('button', { name: 'Troubleshoot instrumented (python)' }).click();
  await page.getByRole('heading', { name: 'Troubleshooting instrumented' }).waitFor();
  const otlp = page.getByRole('region', { name: 'OTLP endpoints' });
  const traces = otlp.getByRole('row').filter({
    has: page.getByRole('cell', { name: 'traces', exact: true }),
  });
  await traces.getByText('Pod environment', { exact: true }).waitFor();
  await traces.getByText('demo-collector:4318', { exact: true }).waitFor();
  await otlp
    .getByRole('row')
    .filter({
      has: page.getByRole('cell', { name: 'logs', exact: true }),
    })
    .getByText('OTLP disabled', { exact: true })
    .waitFor();
  await page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Kubernetes Service', exact: true }) })
    .getByText('1/1', { exact: true })
    .waitFor();
  await page.getByRole('heading', { name: 'Collector', exact: true }).waitFor();
  await page.getByRole('link', { name: 'demo-collector', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'traces', exact: true }).waitFor();
  await page.getByText('debug', { exact: true }).first().waitFor();
  await page.getByRole('heading', { name: 'Diagnostics', exact: true }).waitFor();
  await page.getByText('All 1 matched pods are ready.', { exact: true }).waitFor();
  await page.screenshot({ path: join(output, 'troubleshooting.png') });

  await page.getByRole('button', { name: 'Troubleshoot broken-port (python)' }).click();
  await page.getByText('The Service does not expose configured port 9999.').waitFor();
  await page.getByRole('button', { name: 'Troubleshoot missing-injection (python)' }).click();
  await page.getByRole('heading', { name: 'Troubleshooting missing-injection' }).waitFor();
  await page.getByText('0/1 pods with injection evidence', { exact: true }).first().waitFor();

  await page.goto(collectors.replace(/\/collectors$/, '/instrumentation'));
  await page.locator('.otel tbody').getByRole('link', { name: 'demo', exact: true }).click();
  await page.getByRole('heading', { name: 'SDK configuration', exact: true }).waitFor();
  await page.getByText(/^http:\/\/demo-collector:4318$/).waitFor();

  await page.goto(collectors.replace(/\/collectors$/, '/target-allocators'));
  await page.locator('.otel tbody').getByRole('link', { name: 'scrape', exact: true }).click();
  await page.getByRole('heading', { name: 'Target allocator settings', exact: true }).waitFor();
  await page.getByText('Allocation strategy', { exact: true }).waitFor();

  await page.goto(collectors.replace(/\/collectors$/, '/health'));
  await page.getByRole('heading', { name: 'Cluster health', exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Namespace' }).selectOption('otel-demo-incidents');
  await page.getByRole('combobox', { name: 'Issue' }).selectOption('backends');
  await page.getByRole('cell', { name: 'No ready backends', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Open path for no-ready-backends' }).click();
  await page
    .getByRole('heading', { name: 'Troubleshooting no-ready-backends', exact: true })
    .waitFor();
  await page.getByText('No ready backends for this Service.', { exact: true }).waitFor();
} catch (error) {
  console.error(`Page URL: ${page.url()}`);
  console.error((await page.locator('body').innerText({ timeout: 5_000 })).slice(0, 1_500));
  await page.screenshot({ path: join(output, 'browser-failure.png') });
  throw error;
} finally {
  await browser.close();
}
