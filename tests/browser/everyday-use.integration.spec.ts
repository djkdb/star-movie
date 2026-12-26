// Whole errands, done the way a person does them: with a finger, on a small
// phone, using the back gesture. Each of these stopped somebody once — a form
// buried under the welcome guide, a list whose rows did nothing you could see,
// a back gesture that threw the app away with the draft in it.

import { expect, test, type Page } from '@playwright/test';

import { bootArchive } from './fixtures/archiveFixture';

const panel = (page: Page, id: string) => page.locator(`#shell-panel-${id}`);

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

  test('a first film is recorded in five taps, and its star is left in view', async ({ page }) => {
    await bootArchive(page, { starCount: 0 });
    // The guide is up on a first visit, so this also proves it steps aside.
    await page.getByRole('button', { name: '첫 작품 기록하기' }).tap();
    await expect(page.locator('.gesture-guide')).toBeHidden();

    await page.getByLabel('제목', { exact: true }).tap();
    await page.keyboard.insertText('헤어질');
    await page.getByRole('option', { name: /헤어질 결심/ }).tap();
    await expect(page.getByRole('radio', { name: '로맨스' })).toBeChecked();
    await page.locator('.rating-star').nth(3).tap();
    await page.getByRole('button', { name: '별로 등록하기' }).tap();

    await expect(panel(page, 'add')).toHaveAttribute('data-open', 'false');
    await expect(page.getByText('첫 별이 떠올랐어요')).toBeVisible();
    await expect(page.getByText('첫 별이 떠올랐어요')).toBeHidden({ timeout: 15_000 });
  });

  test('a row in the archive opens its card, and back retraces each step', async ({ page }) => {
    await bootArchive(page, { starCount: 2 });
    const home = page.url();
    await page.getByRole('button', { name: '아카이브', exact: true }).tap();
    await panel(page, 'list').locator('.work-row button').first().tap();
    await expect(page.locator('.work-card')).toBeVisible();

    await page.goBack();
    await expect(page.locator('.work-card')).toHaveCount(0);
    await expect(panel(page, 'list')).toHaveAttribute('data-open', 'true');
    await page.goBack();
    await expect(panel(page, 'list')).toHaveAttribute('data-open', 'false');
    expect(page.url()).toBe(home);
  });

  test('a list pasted from a notes app becomes stars', async ({ page }) => {
    await bootArchive(page, { starCount: 1 });
    await page.getByRole('button', { name: '기록하기', exact: true }).tap();
    await page.getByRole('button', { name: /한꺼번에 담기/ }).tap();
    await page.getByLabel('작품 목록', { exact: true }).fill('기생충 5점 2024-03-11\n라라랜드 ★★★★\n폭싹 속았수다');
    await page.getByRole('button', { name: '3편 별로 띄우기' }).tap();
    await expect(page.getByText('별 3개가 떠올랐어요')).toBeVisible();
  });
});

test('at 200% zoom an open panel can still be closed with the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await bootArchive(page, { starCount: 1 });
  await page.getByRole('button', { name: '돌아보기', exact: true }).click();
  await page.getByRole('button', { name: '패널 닫기' }).click({ timeout: 5_000 });
  await expect(panel(page, 'overview')).toHaveAttribute('data-open', 'false');
});

test('without WebGL the archive opens instead of loading forever', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : Reflect.apply(original, this, [kind, ...rest]);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.locator('#boot-loader')).toHaveCount(0, { timeout: 20_000 });
  await page.getByRole('button', { name: '먼저 둘러볼게요' }).click();
  await expect(page.getByText('이 기기에서는 하늘을 그릴 수 없어요')).toBeVisible();
  await page.getByRole('button', { name: '아카이브', exact: true }).click();
  await panel(page, 'list').locator('.work-row button').first().click();
  await expect(page.locator('.work-card')).toBeVisible();
});

test.describe('the sky tells its own story', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('stars say which film they are, and a name can be touched', async ({ page }) => {
    await bootArchive(page, { starCount: 2, firstStarAt: { x: 0, y: 2, z: -6 } });
    const name = page.locator('.sky-labels span').filter({ hasText: 'Seed Voyage' });
    await expect(name).toHaveCSS('opacity', '1', { timeout: 30_000 });
    const box = (await name.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.work-card')).toContainText('Seed Voyage');
  });

  test('the chronicle plays over a cleared sky, and back ends it', async ({ page }) => {
    await bootArchive(page, { starCount: 2 });
    await page.getByRole('button', { name: '돌아보기', exact: true }).tap();
    await page.getByRole('button', { name: '처음 본 밤부터 다시 보기' }).tap();
    await expect(page.getByRole('button', { name: '연대기 그만 보기' })).toBeVisible();
    await expect(page.locator('.shell-dock')).toBeHidden();
    await expect(page.locator('.chronicle-title')).toHaveText('Second Signal', { timeout: 20_000 });
    await page.goBack();
    await expect(page.locator('.chronicle')).toHaveCount(0);
    await expect(page.locator('.shell-dock')).toBeVisible();
  });
});
