import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const executable = path.resolve(
  process.argv[2] ?? process.env.CORPORATE_EMPIRE_EXE ?? path.join('release', 'win-unpacked', 'CORPORATE EMPIRE.exe'),
);
if (!fs.existsSync(executable)) {
  console.error(`Packaged app not found: ${executable}`);
  process.exit(1);
}

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'corporate-empire-ui-'));
const companyName = `UI Smoke ${Date.now().toString(36)}`;
const dbFile = path.join(userData, 'db', 'corporate-empire.sqlite');
let app;
let page;
let exitCode = 0;

try {
  app = await electron.launch({
    executablePath: executable,
    env: { ...process.env, CORPORATE_EMPIRE_USER_DATA: userData },
    timeout: 60000,
  });
  page = await app.firstWindow();
  await page.getByPlaceholder('예: 노바테크').waitFor({ timeout: 30000 });

  const bridge = await page.evaluate(() => (window.corporateEmpire ? 'sqlite' : 'browser'));
  if (bridge !== 'sqlite') throw new Error('The Electron preload bridge is not available.');

  await page.getByPlaceholder('예: 노바테크').fill(companyName);
  await page.getByRole('button', { name: '창업하기 →' }).click();
  await page.getByText('경영 대시보드').first().waitFor({ timeout: 20000 });

  await page.getByRole('button', { name: '저장', exact: true }).first().click();
  await page.getByText('세이브를 저장했습니다.').waitFor({ timeout: 20000 });

  const listed = await page.evaluate(() => window.corporateEmpire.saves.list());
  if (!listed.ok || !Array.isArray(listed.data)) throw new Error('saves.list did not return save metadata.');
  const manual = listed.data.find((save) => save.slot === 'slot1');
  if (!manual) throw new Error('The manual slot was not listed after saving.');
  if (manual.companyName !== companyName) throw new Error(`Unexpected company in slot1: ${manual.companyName}`);

  const read = await page.evaluate(() => window.corporateEmpire.saves.read('slot1'));
  if (!read.ok || !read.data) throw new Error(`saves.read failed: ${read.error ?? 'no data'}`);
  if (read.data.meta?.companyName !== companyName) throw new Error('The save read through IPC has the wrong company.');

  if (!fs.existsSync(dbFile)) throw new Error(`SQLite file was not created: ${dbFile}`);
  const dbBytes = fs.statSync(dbFile).size;
  if (dbBytes <= 0) throw new Error('SQLite file is empty.');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('이어서 플레이').first().waitFor({ timeout: 20000 });
  await page.getByText(manual.label, { exact: true }).first().waitFor({ timeout: 20000 });

  const manualCard = page
    .locator('div.rounded-lg')
    .filter({ hasText: manual.label })
    .filter({ has: page.getByRole('button', { name: '불러오기' }) })
    .first();
  await manualCard.getByRole('button', { name: '불러오기' }).click();
  await page.getByText('세이브를 불러왔습니다.').waitFor({ timeout: 20000 });
  await page.getByText('경영 대시보드').first().waitFor({ timeout: 20000 });
  await page.getByText(`${companyName}, 창업`).first().waitFor({ timeout: 20000 });

  const result = {
    ok: true,
    companyName,
    saveLabel: manual.label,
    dbFile,
    dbBytes,
    listedSaves: listed.data.length,
  };
  fs.writeFileSync('ui-smoke-result.json', JSON.stringify(result, null, 2), 'utf8');
  console.log('UI smoke passed:', JSON.stringify(result));
} catch (error) {
  exitCode = 1;
  console.error('UI smoke failed:', error instanceof Error ? error.stack : String(error));
  if (page) {
    try {
      const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1000);
      console.error('Page text:', body);
      await page.screenshot({ path: 'ui-smoke-failure.png', fullPage: true });
    } catch {
      // The page may be gone.
    }
  }
} finally {
  if (app) {
    try {
      await app.close();
    } catch {
      // The process may already be closed.
    }
  }
  try {
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // A locked temporary folder does not change the test result.
  }
}

process.exit(exitCode);
