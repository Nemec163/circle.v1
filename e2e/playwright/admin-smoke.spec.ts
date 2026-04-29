import { expect, test } from '@playwright/test';

test.describe('admin smoke', () => {
  test('renders the local moderator sign-in surface', async ({ page }) => {
    await page.goto('/sign-in');

    await expect(page.getByTestId('admin.sign-in.page')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Protected moderator access' }),
    ).toBeVisible();
    await expect(page.getByTestId('admin.sign-in.email')).toHaveValue(
      'moderator@circle.test',
    );
    await expect(page.getByTestId('admin.sign-in.submit')).toBeEnabled();
  });

  test('redirects protected routes without a moderator session', async ({
    page,
  }) => {
    await page.goto('/moderation');

    await expect(page).toHaveURL(/\/sign-in/);
    await expect(page.getByTestId('admin.sign-in.page')).toBeVisible();
  });
});
