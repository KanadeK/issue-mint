import { expect, test, type Page } from '@playwright/test';
import { copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const docsDirectory = resolve(process.cwd(), 'docs');
const publicDocsDirectory = resolve(process.cwd(), 'public', 'docs');

async function openForCapture(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('app')).toBeVisible();
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation: none !important;
        caret-color: transparent !important;
        transition: none !important;
      }
    `,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolveFrame) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolveFrame())),
    );
  });
}

async function usesDarkPalette(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const candidates = [
      getComputedStyle(document.body).backgroundColor,
      getComputedStyle(document.documentElement).backgroundColor,
    ];

    for (const color of candidates) {
      if (color === 'transparent') {
        continue;
      }

      const values = color.match(/[\d.]+/g)?.map(Number);
      if (values?.length === 4 && values[3] === 0) {
        continue;
      }

      const channels = values?.slice(0, 3);
      if (channels?.length === 3 && channels.every(Number.isFinite)) {
        const [red = 255, green = 255, blue = 255] = channels;
        return red * 0.2126 + green * 0.7152 + blue * 0.0722 < 128;
      }
    }

    return document.documentElement.dataset.theme === 'dark';
  });
}

async function selectTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  const shouldBeDark = theme === 'dark';
  if ((await usesDarkPalette(page)) !== shouldBeDark) {
    await page.getByTestId('theme-toggle').click();
  }
  await expect.poll(() => usesDarkPalette(page)).toBe(shouldBeDark);
}

async function capture(
  page: Page,
  filename: string,
  viewport: { width: number; height: number },
  theme: 'light' | 'dark',
  prepare?: (capturePage: Page) => Promise<void>,
): Promise<void> {
  await page.setViewportSize(viewport);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await openForCapture(page);
  await selectTheme(page, theme);
  await prepare?.(page);
  await mkdir(docsDirectory, { recursive: true });
  await page.screenshot({
    path: resolve(docsDirectory, filename),
    animations: 'disabled',
  });
}

test.describe.configure({ mode: 'serial' });

test('captures the 1440x900 light hero from the running app', async ({ page }) => {
  await capture(page, 'hero-light.png', { width: 1440, height: 900 }, 'light');
});

test('captures the 1440x900 dark hero from the running app', async ({ page }) => {
  await capture(page, 'hero-dark.png', { width: 1440, height: 900 }, 'dark');
});

test('captures the 390x844 mobile interface from the running app', async ({ page }) => {
  await capture(page, 'mobile.png', { width: 390, height: 844 }, 'light', async (capturePage) => {
    await capturePage.getByTestId('mobile-builder').click();
    await expect(capturePage.getByTestId('mobile-builder')).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
  await expect(page.getByTestId('mobile-builder')).toBeVisible();
});

test('captures the 1280x640 Open Graph image from the running app', async ({ page }) => {
  await capture(page, 'og-image.png', { width: 1280, height: 640 }, 'light');
  await mkdir(publicDocsDirectory, { recursive: true });
  await copyFile(
    resolve(docsDirectory, 'og-image.png'),
    resolve(publicDocsDirectory, 'og-image.png'),
  );
});
