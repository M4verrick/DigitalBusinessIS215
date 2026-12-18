// End-to-end journey through the real web app, API and database, in headless Chrome.
//
// Needs: `docker compose up -d` and `npm run web` already running (ports 8092 and 8093).
// For repeatable results this test swaps the API for a copy that uses the TEST
// database and a clock pinned to Tuesday 2030-01-08 09:00, then puts the normal API back.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { drawPortrait } from './portrait.mjs';

const WEB = 'http://localhost:8093';
const API = 'http://localhost:8092';
const CLOCK = '2030-01-08T09:00:00+08:00';
const DEMO_PASSWORD = 'salon-demo-1';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite';
const compose = (...args) => execFileSync('docker', ['compose', ...args], { stdio: 'pipe' });

let browser;

before(async () => {
  await fetch(WEB).catch(() => assert.fail('Start the web app first: npm run web'));
  compose('stop', 'api');
  compose('run', '-d', '--rm', '--service-ports', '--name', 'salonapp-e2e-api', '-e', `SALON_CLOCK=${CLOCK}`, 'api',
    'sh', '-c', 'export DATABASE_URL=$TEST_DATABASE_URL && node src/seed.ts salon_test && node src/index.ts');
  for (let i = 0; ; i++) {
    const health = await fetch(`${API}/api/health`).then((r) => r.json()).catch(() => null);
    if (health?.now === new Date(CLOCK).toISOString()) break;
    if (i > 60) assert.fail('Test API did not start');
    await new Promise((r) => setTimeout(r, 500));
  }
  browser = await chromium.launch({ channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  execFileSync('docker', ['rm', '-f', 'salonapp-e2e-api'], { stdio: 'pipe' });
  compose('start', 'api');
});

async function phone() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('dialog', (d) => d.accept()); // the browser confirm() used for cancel and leave
  await page.goto(WEB);
  return page;
}
const visible = (locator) => locator.filter({ visible: true }).first();
// Tab names start with an icon glyph, so match the label at the end.
const tab = (page, name) => visible(page.getByRole('tab', { name: new RegExp(`(^|\\s)${name}$`) })).click();
const button = (page, name) => visible(page.getByRole('button', { name, exact: true }));
const radio = (page, name) => visible(page.getByRole('radio', { name }));
// Waits for text to appear; on failure saves a screenshot to the system temp folder.
async function see(page, text) {
  try {
    await visible(page.getByText(text)).waitFor();
  } catch (err) {
    const file = join(tmpdir(), `salon-e2e-failure-${Date.now()}.png`);
    await page.screenshot({ path: file });
    throw new Error(`${err.message}\nScreenshot: ${file}`);
  }
}

async function signIn(page, email, password = DEMO_PASSWORD) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await button(page, 'Sign in').click();
}

test('a new customer books, reschedules, cancels, queues and gets a stamp', async () => {
  const page = await phone();

  // Register.
  await page.getByText('New here? Create an account').click();
  await page.getByLabel('Your name').fill('Casey Example');
  await page.getByLabel('Email').fill('casey@example.test');
  await page.getByLabel('Password').fill('casey-password');
  await button(page, 'Create account').click();
  await see(page, 'Hello, Casey');
  await see(page, '1 h 15 min'); // Lantern Walk: one stylist on shift, a 30 and a 45 min walk-in ahead

  // Book Ren for a cut tomorrow at 10:00.
  await tab(page, 'Book');
  await radio(page, /Lantern Walk/).click();
  await radio(page, /^Cut and style/).click();

  // Switching days quickly: a slow answer for the first day must not replace the second day's times.
  await page.route('**/api/availability?*date=2030-01-09*', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await radio(page, 'Tomorrow').click();
  await radio(page, 'Thu 10 Jan').click();
  await see(page, 'Free times · Thu 10 Jan');
  await page.waitForTimeout(2500);
  assert.equal(await page.getByText('Free times · Tomorrow').count(), 0, 'stale availability replaced the current day');
  await page.unrouteAll();

  await radio(page, 'Tomorrow').click();
  await radio(page, '10:00').click();
  await see(page, 'Cut and style with Ren Okafor · $48');
  await button(page, 'Confirm booking').click();
  await see(page, 'See you soon');
  await see(page, 'Wed 9 Jan · 10:00');

  // "Book another" shows fresh times: the slot just taken is gone.
  await button(page, 'Book another').click();
  await see(page, 'Free times · Tomorrow');
  await visible(page.getByRole('radio', { name: '11:00' })).waitFor();
  assert.equal(await page.getByRole('radio', { name: '10:00', exact: true }).filter({ visible: true }).count(), 0, 'the booked slot is still offered');

  // Reschedule to 10:30 from the account screen.
  await tab(page, 'Me');
  await see(page, 'Wed 9 Jan · 10:00');
  await button(page, 'Reschedule').click();
  await see(page, 'Pick a new time');
  await radio(page, '10:30').click();
  await button(page, 'Move booking').click();
  await see(page, 'Wed 9 Jan · 10:30');

  // Cancel it.
  await button(page, 'My bookings').click();
  await button(page, 'Cancel').click();
  await see(page, 'No upcoming bookings.');
  await see(page, 'cancelled');
  // Back on Book, the old confirmation is gone.
  await tab(page, 'Book');
  await see(page, 'Book a visit');
  assert.equal(await page.getByText('See you soon').filter({ visible: true }).count(), 0);

  // Join the walk-in queue.
  await tab(page, 'Walk-in');
  await radio(page, /Lantern Walk/).click();
  await radio(page, /^Express trim/).click();
  await button(page, 'Join the queue').click();
  await see(page, 'Estimated wait 1 h 15 min');
  assert.equal(await visible(page.getByLabel('Number 3 in line')).textContent(), '3');

  // Style finder explains its picks.
  await tab(page, 'Style');
  for (const answer of ['Round', 'Straight', 'Medium', 'Up to $40']) await radio(page, answer).click();
  await see(page, /Suits a round face/);
  // The chosen style and budget go with the booking.
  await button(page, 'Book · $36').first().click();
  await see(page, 'Style: Long layers · budget up to $40');
  await page.close();

  // The front desk sees Casey, seats and finishes the visit.
  const desk = await phone();
  await signIn(desk, 'staff.lantern@example.test');
  await see(desk, /Lantern Walk · front desk/);
  assert.equal(await desk.getByRole('tab', { name: 'Book' }).count(), 0, 'staff do not get customer tabs');
  // The smallest block holding both Casey's name and the button is Casey's row.
  const caseyRow = (action) => desk.locator('div')
    .filter({ has: desk.getByText('Casey Example', { exact: true }) })
    .filter({ has: desk.getByRole('button', { name: action }) }).last();
  await caseyRow('Seat with Jules').getByRole('button', { name: 'Seat with Jules' }).click();
  await see(desk, 'With Casey Example until 09:30');
  await caseyRow('Finish').getByRole('button', { name: 'Finish' }).click();
  await desk.getByText('Casey Example', { exact: true }).waitFor({ state: 'detached' });
  await desk.close();

  // Casey now has one stamp and is out of the queue.
  const back = await phone();
  await signIn(back, 'casey@example.test', 'casey-password');
  await see(back, 'Hello, Casey');
  await tab(back, 'Me');
  await see(back, '1 of 8 stamps. One stamp per finished visit; a full card earns a free express trim.');
  assert.equal(await back.getByRole('tab', { name: 'Today' }).count(), 0, 'customers do not get the staff view');
  await back.close();
});

test('a colour tried on a photo is booked and shown to the desk; the photo never leaves the browser', async () => {
  const page = await phone();
  const offSite = [];
  const uploads = [];
  const bookingBodies = [];
  const longUrls = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['localhost:8092', 'localhost:8093'].includes(url.host)) offSite.push(r.url());
    else if (url.search.length > 200) longUrls.push(r.url().slice(0, 120));
    if (r.method() === 'POST' && url.pathname === '/api/bookings') bookingBodies.push(r.postData());
    else if (r.method() !== 'GET' && url.pathname !== '/api/auth/login') uploads.push(`${r.method()} ${r.url()}`);
  });
  await signIn(page, 'ava@example.test');
  await tab(page, 'Style');
  await button(page, 'Try a colour').click();
  await page.locator('[data-testid="photo-input"]').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: await drawPortrait(page) });
  const coverage = visible(page.getByTestId('coverage'));
  await coverage.waitFor({ timeout: 60_000 });
  const percent = Number((await coverage.textContent()).match(/([\d.]+)%/)[1]);
  assert.ok(percent > 5, `expected the model to find hair, got ${percent}%`);
  await radio(page, 'Plum').click();

  // A shade only goes with a colour service: switching to a trim drops it.
  await button(page, 'Book this colour · from $110').click();
  await see(page, 'Plum at 60%, from your colour preview');
  await radio(page, /^Express trim/).click();
  assert.equal(await page.getByText('Plum at 60%, from your colour preview').filter({ visible: true }).count(), 0);

  // Back to the preview, and book the shade for today with Jules.
  await tab(page, 'Style');
  await button(page, 'Book this colour · from $110').click();
  await see(page, 'Plum at 60%, from your colour preview');
  await radio(page, /Lantern Walk/).click();
  await radio(page, 'Today').click();
  await visible(page.getByRole('radiogroup', { name: 'Times with Jules Varga' }).getByRole('radio', { name: '10:45' })).click();
  await button(page, 'Confirm booking').click();
  await see(page, 'See you soon');
  await see(page, 'Plum at 60%');

  assert.deepEqual(uploads, [], 'no request other than sign-in and the booking sends data');
  assert.equal(bookingBodies.length, 1);
  const sent = JSON.parse(bookingBodies[0]);
  assert.deepEqual(Object.keys(sent).sort(), ['date', 'serviceId', 'shade', 'stylistId', 'time']);
  assert.deepEqual(sent.shade, { name: 'Plum', hex: '#5e2a4a', strength: 60 });
  // The only outside request is the model file itself, and no request to the app carries more than a short query.
  assert.deepEqual([...new Set(offSite)], [MODEL_URL], `unexpected outside requests: ${offSite}`);
  assert.deepEqual(longUrls, [], 'a request carried a long query string');
  await page.close();

  // The front desk sees the shade on Jules's 10:45 appointment.
  const desk = await phone();
  await signIn(desk, 'staff.lantern@example.test');
  await see(desk, 'Plum at 60%');
  await desk.close();
});
