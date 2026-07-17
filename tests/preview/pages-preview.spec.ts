import { expect, test } from '@playwright/test';

test('production dist works from a GitHub Pages-style subpath', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedResponses: string[] = [];
  const externalRequests: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4318') externalRequests.push(request.url());
  });

  await page.goto('./');
  await expect(page.getByTestId('app')).toBeVisible();
  await expect(page).toHaveTitle('IssueMint — Visual GitHub Issue Form Builder');
  await expect(page.getByTestId('validation-status')).toContainText('Ready to export');

  const resourcePaths = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => new URL(entry.name).pathname)
      .filter((path) => path.includes('/assets/')),
  );
  expect(resourcePaths.length).toBeGreaterThan(0);
  expect(resourcePaths.every((path) => path.startsWith('/issue-mint/assets/'))).toBe(true);

  const openGraphImage = await page.request.get('./docs/og-image.png');
  expect(openGraphImage.status()).toBe(200);
  expect(openGraphImage.headers()['content-type']).toBe('image/png');

  await page.getByTestId('add-input').click();
  await expect(page.getByTestId('field-card').last()).toBeVisible();

  await page.getByTestId('export-open').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-zip').click();
  await expect((await downloadPromise).suggestedFilename()).toBe('issue-mint-template.zip');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedResponses).toEqual([]);
  expect(externalRequests).toEqual([]);
});
