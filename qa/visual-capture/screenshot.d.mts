import type { Page, TestInfo } from '@playwright/test';

export declare function captureScreenshot(page: Page, testInfo: TestInfo, options?: {
  group?: string;
  surfaceId?: string;
  label?: string;
  fixtureId?: string | null;
  fallbackPath?: string | null;
  outputDir?: string;
  fullPage?: boolean;
}): Promise<{ status: string; relativePath?: string; group?: string }>;
