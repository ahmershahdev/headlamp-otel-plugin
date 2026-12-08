import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [collectors, output, playwrightDir, repeat = '3'] = process.argv.slice(2);
const rounds = Number(repeat);
if (!collectors || !output || !playwrightDir || !Number.isInteger(rounds) || rounds < 1) {
  throw new Error(
    'Usage: node demo/verify-headlamp.mjs <collector-url> <output-dir> <playwright-dir> [rounds]'
  );
}

const require = createRequire(join(resolve(playwrightDir), 'package.json'));
const { chromium } = require('playwright');
const cluster = decodeURIComponent(new URL(collectors).pathname.split('/')[2]);
const route = page => collectors.replace(/\/collectors$/, `/${page}`);

const rowLink = (page, name) =>
  page.locator('.otel tbody').getByRole('link', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const pathButton = (page, name) =>
  page.getByRole('button', { name: `Troubleshoot ${name} (python)` });
const workloadRow = (page, name) =>
  page.locator('.otel tbody tr').filter({
    has: page.getByRole('link', { name, exact: true }),
  });
const otlp = page => page.getByRole('region', { name: 'OTLP endpoints' });

async function openPath(page, name) {
  await pathButton(page, name).click();
  await heading(page, `Troubleshooting ${name}`).waitFor();
}

const tasks = [
  [
    'Read the collector list and trace a pipeline',
    async (page, capture) => {
      await page.goto(collectors);
      await rowLink(page, 'demo').waitFor();
      await rowLink(page, 'scrape').waitFor();
      await capture('collectors');
      await rowLink(page, 'demo').click();
      await heading(page, 'Collector status').waitFor();
      await heading(page, 'Pipelines').waitFor();
      await heading(page, 'traces').waitFor();
      await heading(page, 'metrics').waitFor();
      await page.getByText('All 1 matched pods are ready.', { exact: true }).waitFor();
      await capture('pipelines');
    },
  ],
  [
    'Inspect Instrumentation and target allocator settings',
    async page => {
      await page.goto(route('instrumentation'));
      await rowLink(page, 'demo').click();
      await heading(page, 'SDK configuration').waitFor();
      await page.getByText(/^http:\/\/demo-collector:4318$/).waitFor();
      await page.goto(route('target-allocators'));
      await rowLink(page, 'scrape').click();
      await heading(page, 'Target allocator settings').waitFor();
      await page.getByText('Allocation strategy', { exact: true }).waitFor();
    },
  ],
  [
    'Follow a healthy workload to its collector and return to the map',
    async (page, capture) => {
      await page.goto(route('workloads'));
      await workloadRow(page, 'instrumented')
        .getByText('1/1 pods with injection evidence', { exact: true })
        .waitFor();
      await capture('workloads');
      await openPath(page, 'instrumented');
      const traces = otlp(page)
        .getByRole('row')
        .filter({
          has: page.getByRole('cell', { name: 'traces', exact: true }),
        });
      await traces.getByText('Pod environment', { exact: true }).waitFor();
      await traces.getByText('demo-collector:4318', { exact: true }).waitFor();
      await otlp(page)
        .getByRole('row')
        .filter({
          has: page.getByRole('cell', { name: 'logs', exact: true }),
        })
        .getByText('OTLP disabled', { exact: true })
        .waitFor();
      await page
        .locator('section')
        .filter({ has: heading(page, 'Kubernetes Service') })
        .getByText('1/1', { exact: true })
        .waitFor();
      await heading(page, 'Collector').waitFor();
      await page.getByRole('link', { name: 'demo-collector', exact: true }).waitFor();
      await heading(page, 'Diagnostics').waitFor();
      await capture('troubleshooting');
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await heading(page, 'Troubleshooting instrumented').waitFor({ state: 'hidden' });
      await page.waitForFunction(
        () =>
          document.activeElement?.getAttribute('aria-label') ===
          'Troubleshoot instrumented (python)'
      );
    },
  ],
  [
    'Diagnose the wrong port, missing injection, and empty backend',
    async (page, capture) => {
      await openPath(page, 'broken-port');
      await page
        .getByText('The Service does not expose configured port 9999.', { exact: true })
        .waitFor();
      await openPath(page, 'missing-injection');
      await workloadRow(page, 'missing-injection')
        .getByText('0/1 pods with injection evidence', { exact: true })
        .waitFor();
      await workloadRow(page, 'missing-injection')
        .getByText('otel-demo-incidents/absent-instrumentation (unavailable)', { exact: true })
        .waitFor();
      await openPath(page, 'no-ready-backends');
      await page.getByText('No ready backends for this Service.', { exact: true }).waitFor();
      await capture('incident-backends');
    },
  ],
  [
    'Filter cluster health and reload a linked workload path',
    async (page, capture) => {
      await page.goto(route('health'));
      await heading(page, 'Cluster health').waitFor();
      const filters = page.getByRole('region', { name: 'Health filters' });
      await filters.getByRole('combobox', { name: 'Cluster' }).selectOption(cluster);
      await filters
        .getByRole('combobox', { name: 'Namespace' })
        .selectOption('otel-demo-incidents');
      await filters.getByRole('combobox', { name: 'Issue' }).selectOption('backends');
      await page.getByRole('cell', { name: 'No ready backends', exact: true }).waitFor();
      await capture('cluster-health');
      await filters.getByRole('combobox', { name: 'Namespace' }).selectOption('otel-demo');
      await page
        .getByText('No issues match the selected filters for visible workloads.', { exact: true })
        .waitFor();
      await filters
        .getByRole('combobox', { name: 'Namespace' })
        .selectOption('otel-demo-incidents');
      await page
        .getByRole('link', { name: 'Open path for no-ready-backends', exact: true })
        .click();
      await heading(page, 'Troubleshooting no-ready-backends').waitFor();
      await page.reload();
      await heading(page, 'Troubleshooting no-ready-backends').waitFor();
      await page.getByText('No ready backends for this Service.', { exact: true }).waitFor();
    },
  ],
];

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const results = [];

try {
  for (let round = 1; round <= rounds; round++) {
    const viewport = round % 2 ? { width: 1440, height: 1000 } : { width: 1100, height: 800 };
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    const completed = [];
    let current = '';
    page.setDefaultTimeout(30_000);
    page.on('pageerror', error => errors.push(error.message));
    await context.tracing.start({ screenshots: true, snapshots: true });

    const capture = name =>
      round === 1 ? page.screenshot({ path: join(output, `${name}.png`) }) : undefined;
    try {
      for (const [name, task] of tasks) {
        current = name;
        await task(page, capture);
        if (errors.length) throw new Error(errors.join('\n'));
        completed.push(name);
        console.log(`Round ${round}: ${name} passed`);
      }
      await context.tracing.stop();
      results.push({ round, viewport, status: 'passed', completed });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({
        round,
        viewport,
        status: 'failed',
        completed,
        task: current,
        url: page.url(),
        message,
      });
      console.error(`Round ${round} failed during ${current} at ${page.url()}: ${message}`);
      await page.screenshot({ path: join(output, `failure-${round}.png`) }).catch(() => {});
      await context.tracing.stop({ path: join(output, `failure-${round}.zip`) }).catch(() => {});
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

await writeFile(
  join(output, 'user-journeys.json'),
  JSON.stringify({ rounds, tasks: tasks.length, results }, null, 2)
);
const failures = results.filter(result => result.status === 'failed');
if (failures.length) throw new Error(`${failures.length}/${rounds} read-only user journeys failed`);
console.log(`All ${rounds} read-only user journeys passed`);
