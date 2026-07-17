import { expect, test, type Locator, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

const APP_ORIGIN = 'http://127.0.0.1:4317';

interface IssueBodyItem {
  type?: string;
  id?: string;
  attributes?: {
    label?: string;
    options?: unknown[];
    value?: string;
  };
  validations?: {
    required?: boolean;
  };
}

interface IssueForm {
  name?: string;
  description?: string;
  body?: IssueBodyItem[];
  blank_issues_enabled?: boolean;
}

const importedYaml = `name: Imported regression
description: Imported from Playwright
title: "[Imported]: "
labels:
  - regression
assignees: []
body:
  - type: markdown
    attributes:
      value: |
        Thanks for helping.
  - type: input
    id: reproduction
    attributes:
      label: Reproduction URL
      description: Provide a minimal reproduction.
      placeholder: https://example.test/repro
    validations:
      required: true
`;

async function openFresh(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('app')).toBeVisible();
}

async function locatorValue(locator: Locator): Promise<string> {
  return locator.evaluate((element) => {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      return element.value;
    }

    return element.textContent ?? '';
  });
}

async function yamlText(page: Page): Promise<string> {
  const output = page.getByTestId('yaml-output');
  await expect(output).toBeVisible();
  return locatorValue(output);
}

async function formFromPage(page: Page): Promise<IssueForm> {
  return parse(await yamlText(page)) as IssueForm;
}

async function fieldCardById(page: Page, id: string): Promise<Locator> {
  const cards = page.getByTestId('field-card');
  const count = await cards.count();

  for (let index = 0; index < count; index += 1) {
    const card = cards.nth(index);
    const idInput = card.getByTestId('field-id');
    if ((await idInput.count()) > 0 && (await idInput.inputValue()) === id) {
      return card;
    }
  }

  throw new Error(`Could not find the field card with ID "${id}"`);
}

async function storageSnapshot(page: Page): Promise<string> {
  return page.evaluate(() =>
    Array.from({ length: window.localStorage.length }, (_, index) => {
      const key = window.localStorage.key(index) ?? '';
      return `${key}:${window.localStorage.getItem(key) ?? ''}`;
    })
      .sort()
      .join('\n'),
  );
}

async function addInput(page: Page, label: string, id: string): Promise<Locator> {
  await page.getByTestId('add-input').click();
  const card = page.getByTestId('field-card').last();
  await expect(card).toBeVisible();
  await card.getByTestId('field-label').fill(label);
  await card.getByTestId('field-id').fill(id);

  await expect
    .poll(async () => {
      const form = await formFromPage(page);
      return form.body?.some((field) => field.id === id && field.attributes?.label === label);
    })
    .toBe(true);

  return fieldCardById(page, id);
}

async function expectActiveTab(page: Page, testId: string): Promise<void> {
  const tab = page.getByTestId(testId);
  await expect(tab).toHaveAttribute('role', 'tab');
  await expect(tab).toHaveAttribute('aria-selected', 'true');

  const panelId = await tab.getAttribute('aria-controls');
  expect(panelId, `${testId} must identify its tab panel`).toBeTruthy();
  if (!panelId) {
    throw new Error(`${testId} is missing aria-controls`);
  }

  await expect(page.locator(`#${panelId}`)).toBeVisible();
}

async function themeSignature(page: Page): Promise<string> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const bodyStyle = getComputedStyle(document.body);
    const rootStyle = getComputedStyle(root);
    return JSON.stringify({
      dataTheme: root.dataset.theme ?? '',
      className: root.className,
      colorScheme: rootStyle.colorScheme,
      background: bodyStyle.backgroundColor,
      color: bodyStyle.color,
    });
  });
}

test('1. opens with a complete Bug Report preset', async ({ page }) => {
  await openFresh(page);

  await expect(page.getByTestId('preset-bug')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('validation-status')).toContainText(/ready to export/i);

  const form = await formFromPage(page);
  expect(form.name).toMatch(/bug report/i);
  expect(form.description?.trim().length).toBeGreaterThan(0);
  expect(form.body?.length).toBeGreaterThanOrEqual(3);
  expect(form.body?.map((field) => field.type)).toEqual(
    expect.arrayContaining(['markdown', 'textarea', 'checkboxes']),
  );
});

test('2. adds an input and edits its public properties', async ({ page }) => {
  await openFresh(page);
  await addInput(page, 'Affected component', 'affected_component');

  const generated = await formFromPage(page);
  expect(generated.body).toContainEqual(
    expect.objectContaining({
      type: 'input',
      id: 'affected_component',
      attributes: expect.objectContaining({ label: 'Affected component' }),
    }),
  );
  await expect(page.getByText('Affected component', { exact: true }).first()).toBeVisible();
});

test('3. moves fields with the accessible ordering controls', async ({ page }) => {
  await openFresh(page);
  await addInput(page, 'Order alpha', 'order_alpha');
  const beta = await addInput(page, 'Order beta', 'order_beta');

  await beta.getByTestId('move-up').click();

  await expect
    .poll(async () => {
      const ids = (await formFromPage(page)).body?.map((field) => field.id) ?? [];
      return ids.indexOf('order_beta') < ids.indexOf('order_alpha');
    })
    .toBe(true);

  await (await fieldCardById(page, 'order_beta')).getByTestId('move-down').click();
  await expect
    .poll(async () => {
      const ids = (await formFromPage(page)).body?.map((field) => field.id) ?? [];
      return ids.indexOf('order_alpha') < ids.indexOf('order_beta');
    })
    .toBe(true);
});

test('4. reports an invalid ID and locates the responsible field', async ({ page }) => {
  await openFresh(page);
  const card = await addInput(page, 'Broken identifier', 'valid_first');
  const idInput = card.getByTestId('field-id');
  await idInput.fill('spaces are invalid');

  await expect(page.getByTestId('validation-status')).toContainText(/1 error|errors/i);
  const error = page
    .getByTestId('validation-item')
    .filter({ hasText: /ID|identifier/i })
    .first();
  await expect(error).toBeVisible();
  await error.click();
  await expect(idInput).toBeFocused();
});

test('5. imports valid YAML and exposes it for further editing', async ({ page }) => {
  await openFresh(page);
  await page.getByTestId('import-open').click();
  await page.getByTestId('import-text').fill(importedYaml);
  await page.getByTestId('import-submit').click();

  await expect.poll(async () => (await formFromPage(page)).name).toBe('Imported regression');
  const imported = await formFromPage(page);
  expect(imported.body).toContainEqual(
    expect.objectContaining({
      type: 'input',
      id: 'reproduction',
      validations: { required: true },
    }),
  );
  await expect(page.getByText('Reproduction URL', { exact: true }).first()).toBeVisible();
});

test('6. rejects invalid YAML without replacing the current form', async ({ page }) => {
  await openFresh(page);
  const original = await yamlText(page);

  await page.getByTestId('import-open').click();
  await page.getByTestId('import-text').fill('name: [unterminated\ndescription: broken');
  await page.getByTestId('import-submit').click();

  await expect(page.getByTestId('import-error')).toBeVisible();
  await expect(page.getByTestId('import-error')).toContainText(
    /YAML|parse|invalid|line|unexpected/i,
  );
  expect(await yamlText(page)).toBe(original);
});

test('7. copies parseable YAML and downloads the same form', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: APP_ORIGIN,
  });
  await openFresh(page);

  const expected = await formFromPage(page);
  await page.getByTestId('copy-yaml').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(parse(copied)).toEqual(expected);

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('download-yaml').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.ya?ml$/i);

  const downloadedPath = await download.path();
  expect(downloadedPath).not.toBeNull();
  if (!downloadedPath) {
    throw new Error('Playwright did not expose the downloaded YAML path');
  }

  const downloaded = await readFile(downloadedPath, 'utf8');
  expect(parse(downloaded)).toEqual(expected);
});

test('8. exports the repository ZIP with a form and config.yml', async ({ page }) => {
  await openFresh(page);
  const expected = await formFromPage(page);

  await page.getByTestId('export-open').click();
  await expect(page.getByTestId('export-zip')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-zip').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('issue-mint-template.zip');

  const downloadedPath = await download.path();
  expect(downloadedPath).not.toBeNull();
  if (!downloadedPath) {
    throw new Error('Playwright did not expose the downloaded ZIP path');
  }

  const archive = await JSZip.loadAsync(await readFile(downloadedPath));
  const files = Object.values(archive.files)
    .filter((entry) => !entry.dir)
    .map((entry) => entry.name);
  expect(files.every((file) => file.startsWith('.github/ISSUE_TEMPLATE/'))).toBe(true);
  expect(files).toContain('.github/ISSUE_TEMPLATE/config.yml');

  const formPath = files.find(
    (file) => /\.ya?ml$/i.test(file) && file !== '.github/ISSUE_TEMPLATE/config.yml',
  );
  expect(formPath).toBeTruthy();
  if (!formPath) {
    throw new Error('ZIP did not contain the generated Issue Form');
  }

  const zippedForm = archive.file(formPath);
  const zippedConfig = archive.file('.github/ISSUE_TEMPLATE/config.yml');
  expect(zippedForm).not.toBeNull();
  expect(zippedConfig).not.toBeNull();
  if (!zippedForm || !zippedConfig) {
    throw new Error('ZIP is missing an expected IssueMint export file');
  }

  expect(parse(await zippedForm.async('string'))).toEqual(expected);
  const config = parse(await zippedConfig.async('string')) as IssueForm;
  expect(config.blank_issues_enabled).toEqual(expect.any(Boolean));
});

test('9. restores edited content after a full page reload', async ({ page }) => {
  await openFresh(page);
  await addInput(page, 'Persisted by Playwright', 'persisted_by_playwright');
  await expect.poll(() => storageSnapshot(page)).toContain('persisted_by_playwright');

  await page.reload();
  await expect(page.getByTestId('yaml-output')).toBeVisible();
  const restored = await formFromPage(page);
  expect(restored.body).toContainEqual(
    expect.objectContaining({
      id: 'persisted_by_playwright',
      attributes: expect.objectContaining({ label: 'Persisted by Playwright' }),
    }),
  );
});

test('10. switches and persists language and theme', async ({ page }) => {
  await openFresh(page);
  const root = page.locator('html');
  await expect(root).toHaveAttribute('lang', /^en/i);
  const initialTheme = await themeSignature(page);
  const initialStorage = await storageSnapshot(page);

  await page.getByTestId('lang-toggle').click();
  await expect(root).toHaveAttribute('lang', /^zh/i);
  await expect.poll(() => storageSnapshot(page)).not.toBe(initialStorage);
  const languageStorage = await storageSnapshot(page);
  await page.getByTestId('theme-toggle').click();
  await expect.poll(() => themeSignature(page)).not.toBe(initialTheme);
  const switchedTheme = await themeSignature(page);
  await expect.poll(() => storageSnapshot(page)).not.toBe(languageStorage);

  await page.reload();
  await expect(root).toHaveAttribute('lang', /^zh/i);
  await expect.poll(() => themeSignature(page)).toBe(switchedTheme);
});

test('11. exposes working Builder, Preview, and YAML tabs at 390x844', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFresh(page);

  await page.getByTestId('mobile-builder').click();
  await expectActiveTab(page, 'mobile-builder');
  await expect(page.getByTestId('add-input')).toBeVisible();

  await page.getByTestId('mobile-preview').click();
  await expectActiveTab(page, 'mobile-preview');

  await page.getByTestId('mobile-yaml').click();
  await expectActiveTab(page, 'mobile-yaml');
  await expect(page.getByTestId('yaml-output')).toBeVisible();
});

test('12. performs normal editing without any cross-origin request', async ({ page }) => {
  const unexpectedRequests = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== APP_ORIGIN) {
      unexpectedRequests.add(request.url());
    }
  });

  await openFresh(page);
  await addInput(page, 'Offline field', 'offline_field');
  await page.getByTestId('theme-toggle').click();
  await page.waitForTimeout(250);

  expect([...unexpectedRequests]).toEqual([]);
});
