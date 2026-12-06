import { expect, test } from '@playwright/test';
import * as OTPAuth from 'otpauth';

const PASSWORD = 'correct horse battery staple';
const totp = (secret: string) => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret.replace(/\s+/g, '')) }).generate();

test('set up, add a cart, work offline', async ({ page, context }) => {
  const btn = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

  // Setup with the one-time token (FR-SEC-4), then the authenticator (FR-SEC-1).
  await page.goto('/setup');
  await page.fill('#su-token', process.env.E2E_SETUP_TOKEN ?? 'e2e-token');
  await page.fill('#su-household', 'Test home');
  await page.fill('#su-name', 'Owner');
  await page.fill('#su-email', 'owner@example.com');
  await page.fill('#su-pw', PASSWORD);
  await page.fill('#su-pw2', PASSWORD);
  await btn('Create household').click();
  await page.waitForURL('**/enroll');
  await expect(page.locator('.wl-qr')).toBeVisible();
  const secret = /([A-Z2-7]{4}(?:\s[A-Z2-7]{4}){5,})/.exec(await page.locator('body').innerText())?.[1];
  expect(secret).toBeTruthy();
  await page.locator('.wl-otp-input').first().fill(totp(secret!));
  await expect(page.getByRole('heading', { name: 'Save your backup codes' })).toBeVisible();
  await page.check('#en-saved');
  await btn('Continue').click();

  // Welcome wizard.
  await page.waitForURL('**/welcome');
  await page.fill('#wc-name', 'Test home');
  await btn('Next').click();
  await page.fill('#wc-acct-name', 'Cash in hand');
  await page.fill('#wc-acct-bal', '2500');
  await btn('Add account').click();
  await expect(page.getByText('Cash in hand').first()).toBeVisible();
  await btn('Next').click();
  await btn('Start using Wallet').click();
  await page.waitForURL((u) => u.pathname === '/');

  // A cart: groceries by weight and a shared rickshaw (FR-TXN-1, FR-ITM).
  await page.goto('/add?type=expense');
  await btn('Food').click();
  await btn('Groceries').click();
  await page.fill('#f-quantity', '1.5');
  await btn('kg').click();
  await page.fill('#f-unit_price', '80');
  await expect(page.locator('#amount')).toHaveValue('120');
  await btn('Add to cart').click();
  await btn('Transport').click();
  await page.fill('#f-fare', '30');
  await btn('More').click();
  await expect(page.locator('#amount')).toHaveValue('60');
  await btn(/^Save/).click();
  await page.waitForURL((u) => u.pathname === '/');
  await expect(page.getByText('৳ 2,320').first()).toBeVisible();

  // Offline: the entry is queued and the balance moves at once (NFR-OFL-1).
  await page.goto('/add');
  await expect(btn('Food')).toBeVisible();
  await context.setOffline(true);
  await btn('Food').click();
  await btn('Eating out').click();
  await page.fill('#amount', '250');
  await btn(/^Save/).click();
  await expect(page.locator('.wl-sync-strip')).toContainText('waiting to sync');
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  // Everything reaches the server exactly once (idempotent replays).
  const server = async () => (await (await page.request.get('/api/sync/changes?since=0')).json()) as { transactions: unknown[]; balances: Record<string, number> };
  await expect.poll(async () => (await server()).transactions.length, { timeout: 30_000 }).toBe(3);
  expect(Object.values((await server()).balances)).toContain(207_000);

  // Loans and dues (FR-ACC-5): lend, get some back, buy on credit at a shop.
  await page.goto('/more');
  await btn(/^Loans and dues/).click();
  await page.waitForURL('**/loans');
  await btn('Add a loan or due').click();
  await page.fill('#l-name', 'Friend');
  await btn('Save').click();
  await page.waitForURL(/\/loans\/[0-9a-f-]{36}$/);
  await btn(/^I gave money/).click();
  await page.fill('#amount', '500');
  await btn(/^Save/).click();
  await expect(page.getByText('Friend owes you')).toBeVisible();
  await btn(/^I got money/).click();
  await page.fill('#amount', '200');
  await btn(/^Save/).click();
  await expect(page.locator('.wl-card .wl-amount-lg')).toHaveText('৳ 300');
  await page.goto('/loans');
  await page.getByRole('button', { name: 'New loan or due' }).click();
  await page.fill('#l-name', 'Corner shop');
  await btn('I owe them').click();
  await page.fill('#l-open', '100');
  await btn('Save').click();
  await page.waitForURL(/\/loans\/[0-9a-f-]{36}$/);
  await btn(/^On credit/).click();
  await btn('Food').click();
  await btn('Eating out').click();
  await page.fill('#amount', '50');
  await btn(/^Save/).click();
  await expect(page.getByText('You owe Corner shop')).toBeVisible();
  await expect(page.locator('.wl-card .wl-amount-lg')).toHaveText('৳ 150');
  await expect.poll(async () => Object.values((await server()).balances).sort((a, b) => a - b), { timeout: 30_000 }).toEqual([-15_000, 30_000, 177_000]);
  // Loans stay out of the everyday account picker but count in net worth.
  await page.goto('/add');
  await expect(page.getByRole('group', { name: 'Account' })).not.toContainText('Friend');
  await page.goto('/');
  await expect(page.getByText('৳ 1,920').first()).toBeVisible();

  // The version is visible (FR-VER-1).
  await page.goto('/about');
  await expect(page.getByText(/^v\d+\.\d+\.\d+/).first()).toBeVisible();
});
