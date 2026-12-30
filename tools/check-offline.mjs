import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { setTimeout as delay } from 'node:timers/promises';
import FitParser from 'fit-file-parser';
import { preview } from 'vite';

const chromePath = process.env.OTRAVELO_CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const screenshotDir = process.env.OTRAVELO_OFFLINE_SCREENSHOTS;

function startChrome(profile) {
  const chrome = spawn(chromePath, [
    '--headless', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const exited = new Promise(resolve => chrome.once('close', resolve));
  let sequence = 0;
  let buffer = '';
  let stopped;
  const pending = new Map();
  const stop = error => {
    stopped = error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  chrome.once('error', stop);
  chrome.once('exit', () => stop(new Error('Chrome exited')));
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    const messages = buffer.split('\0');
    buffer = messages.pop();
    for (const message of messages) {
      const { id, result, error } = JSON.parse(message);
      const request = pending.get(id);
      if (!request) continue;
      pending.delete(id);
      if (error) request.reject(new Error(request.method + ': ' + error.message));
      else request.resolve(result);
    }
  });

  function send(method, params = {}, sessionId) {
    if (stopped) return Promise.reject(stopped);
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject, method });
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0', error => {
        if (error) { pending.delete(id); reject(error); }
      });
    });
  }

  return {
    send,
    async page(targetId) {
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const call = (method, params) => send(method, params, sessionId);
      await call('Page.enable');
      await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      async function evaluate(expression) {
        const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
        return result.result.value;
      }
      async function waitFor(expression) {
        for (let attempt = 0; attempt < 120; attempt++) {
          try { if (await evaluate(expression)) return; }
          catch (error) { if (!error.message.includes('context')) throw error; }
          await delay(50);
        }
        throw new Error('Timed out waiting for ' + expression);
      }
      return {
        call, evaluate, waitFor,
        async click(selector, text) {
          const element = `Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(node =>
            node.textContent.trim() === ${JSON.stringify(text)} && node.getClientRects().length && !node.disabled)`;
          await waitFor('!!(' + element + ')');
          await evaluate(element + '.click()');
        },
        async screenshot(name) {
          if (!screenshotDir) return;
          const { data } = await call('Page.captureScreenshot', { format: 'png' });
          await writeFile(join(screenshotDir, name + '.png'), Buffer.from(data, 'base64'));
        },
      };
    },
    async close() {
      const timeout = setTimeout(() => chrome.kill(), 2_000);
      try { await send('Browser.close').catch(() => undefined); await exited; }
      finally { clearTimeout(timeout); }
    },
  };
}

const fakeClock = `(() => {
  let nowMs = 0;
  let rideTick;
  const set = window.setInterval;
  const clear = window.clearInterval;
  Object.defineProperty(performance, 'now', { value: () => nowMs });
  window.setInterval = (fn, ms, ...args) => ms === 500 ? (rideTick = fn, -15) : set(fn, ms, ...args);
  window.clearInterval = id => id === -15 ? rideTick = undefined : clear(id);
  window.advanceRide = ms => { nowMs += ms; rideTick?.(); };
})();`;

async function withChrome(profile, use) {
  const chrome = startChrome(profile);
  try { return await use(chrome); }
  finally { await chrome.close(); }
}

async function openDevices(page) {
  await page.evaluate('document.querySelector(".device-toggle").click()');
  await page.waitFor('!!document.querySelector(".device-panel[open] .devices")');
}

async function closeDevices(page) {
  await page.click('button', 'Close devices');
  await page.waitFor('!document.querySelector(".devices")');
}

async function pairTrainerPower(page) {
  await openDevices(page);
  await page.waitFor('!!document.querySelector(".devices")');
  await page.evaluate('document.querySelector(\'[aria-label="Pair Smart trainer"]\').click()');
  await page.waitFor('document.querySelector(".devices select")?.value === "trainer"');
  await closeDevices(page);
}

const folder = await mkdtemp(join(tmpdir(), 'otravelo-offline-'));
const installed = new Set();
const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port + '/';
const appReady = 'document.querySelector("h1")?.textContent === "Route library" && !!navigator.serviceWorker.controller';
const manifestId = origin;
let portOpen = true;

async function launchInstalled(chrome) {
  const { targetId } = await chrome.send('PWA.launch', { manifestId });
  const { targetInfo } = await chrome.send('Target.getTargetInfo', { targetId });
  if (targetInfo.type === 'page') return chrome.page(targetId);
  // Recent Chrome versions return the containing tab, not the page target.
  for (let attempt = 0; attempt < 120; attempt++) {
    const { targetInfos } = await chrome.send('Target.getTargets');
    const page = targetInfos.find(info => info.type === 'page' && info.url.startsWith(origin));
    if (page) return chrome.page(page.targetId);
    await delay(50);
  }
  throw new Error('The installed app did not open a page at the offline origin');
}

async function stopServer() {
  if (!portOpen) return;
  const closed = once(server.httpServer, 'close');
  server.httpServer.close();
  server.httpServer.closeAllConnections();
  await closed;
  portOpen = false;
}

try {
  const first = join(folder, 'first');
  const second = join(folder, 'second');
  for (const profile of [first, second]) {
    await withChrome(profile, async chrome => {
      const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
      const page = await chrome.page(targetId);
      await page.call('Page.navigate', { url: origin });
      await page.waitFor(appReady);
      await page.waitFor('document.querySelector(".offline-status")?.textContent === "Available offline"');
      await page.click('nav a', 'History');
      await page.waitFor('document.querySelector(".ride-history")?.textContent.includes("No recorded rides yet.")');
      await chrome.send('PWA.install', { manifestId, installUrlOrBundleUrl: origin });
      installed.add(profile);
    });
  }

  await stopServer();
  assert.equal(await globalThis.fetch(origin).then(() => true, () => false), false, 'The origin server must be offline');

  const exported = await withChrome(first, async chrome => {
    const page = await launchInstalled(chrome);
    await page.waitFor(appReady);
    await page.waitFor('document.querySelector(".offline-status")?.textContent === "Available offline"');
    await page.screenshot('offline-library');
    await page.call('Page.addScriptToEvaluateOnNewDocument', { source: fakeClock });
    await page.call('Page.reload');
    await page.waitFor(appReady + ' && typeof window.advanceRide === "function"');

    await pairTrainerPower(page);
    await page.call('Page.reload');
    await page.waitFor(appReady + ' && typeof window.advanceRide === "function"');
    await openDevices(page);
    await page.waitFor(`document.querySelector(".devices select")?.value === "trainer" && !!document.querySelector('[aria-label="Disconnect Smart trainer"]')`);
    await closeDevices(page);
    await page.click('nav a', 'Routes');
    await page.click('a', 'Choose ride type');
    await page.click('button', 'Free ride');
    await page.click('button', 'Start free ride');
    await page.waitFor('document.querySelector(".dashboard-metrics")?.textContent.includes("Measured power185 W")');
    await page.screenshot('ride-devices-collapsed');
    await openDevices(page);
    await page.screenshot('ride-devices-expanded');
    await closeDevices(page);
    const markerTop = 'document.querySelector(".route-trace-rider")?.style.top';
    await page.waitFor(markerTop);
    const startTop = Number.parseFloat(await page.evaluate(markerTop));
    await page.waitFor('!!document.querySelector(".dashboard-charts svg")');
    await page.evaluate('window.advanceRide(1000)');
    await page.waitFor('document.querySelector(".dashboard-elapsed")?.textContent.includes("Ride time0:01")');
    assert(Number.parseFloat(await page.evaluate(markerTop)) < startTop, 'Juniper Loop starts northbound');
    await page.screenshot('offline-ride');

    await page.click('button', 'End ride');
    await page.waitFor('document.querySelector("main [role=status]")?.textContent === "Ride saved."');
    await page.click('a', 'View in History');
    await page.click('a', 'Back to History');
    await page.waitFor('location.hash === "#history" && document.querySelectorAll(".ride-history li").length === 1');

    await page.click('nav a', 'Workouts');
    await page.waitFor('document.querySelector("h1")?.textContent === "Workouts"');
    await openDevices(page);
    await page.waitFor('document.querySelector(".devices select")?.value === "trainer"');
    await closeDevices(page);
    await page.click('nav a', 'History');
    await page.click('.brand', 'OtraVelo');
    await page.click('a', 'Choose ride type');
    await page.click('button', 'Free ride');
    await page.click('button', 'Start free ride');
    await page.waitFor('document.querySelector(".dashboard-metrics")?.textContent.includes("Measured power185 W")'
      + ' || !!document.querySelector(".ride-start-message")');
    assert.equal(await page.evaluate('!!document.querySelector(".ride-start-message")'), false,
      'Returning from History must allow another ride without pairing');
    const preparationHash = await page.evaluate('location.hash');
    await page.screenshot('offline-second-ride');
    await page.evaluate('window.advanceRide(1000)');
    await page.click('button', 'End ride');
    await page.waitFor('document.querySelector("main [role=status]")?.textContent === "Ride saved."');
    await page.click('nav a', 'Routes');
    await page.waitFor('location.hash === "#routes"');
    await page.evaluate('location.hash = ' + JSON.stringify(preparationHash));
    await openDevices(page);
    await page.waitFor('document.querySelector(".devices select")?.value === "trainer"');
    await page.evaluate('document.querySelector(\'[aria-label="Disconnect Smart trainer"]\').click()');
    await page.waitFor('!!document.querySelector(\'[aria-label="Reconnect Smart trainer"]\')');
    await closeDevices(page);
    await page.evaluate(`(() => {
      const input = document.querySelector('.free-ride-fields input[type=range]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '73');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await page.waitFor('document.querySelector(".free-ride-fields input[type=range]").closest("label").textContent.includes("73%")');
    await page.click('button', 'Start free ride');
    await page.click('.ride-start-message button', 'Devices');
    await page.waitFor('!!document.querySelector(".device-panel[open]")');
    await closeDevices(page);
    assert(await page.evaluate('document.querySelector(".free-ride-fields input[type=range]")?.value === "73"'), 'Preserve the preparation form');
    await page.click('nav a', 'History');
    await page.waitFor('document.querySelectorAll(".ride-history li").length === 2');

    await page.call('Page.reload');
    await page.waitFor('document.querySelectorAll(".ride-history li").length === 2');
    await openDevices(page);
    await page.waitFor(`document.querySelector(".devices select")?.value === "trainer" && !!document.querySelector('[aria-label="Reconnect Smart trainer"]')`);
    await closeDevices(page);
    await page.click('.ride-history li:first-child a', 'View summary');
    await page.waitFor('document.querySelector(".dashboard-metrics")?.textContent.includes("Average measured power185 W")');
    await page.screenshot('offline-summary');

    await chrome.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await page.click('button', 'Download FIT');
    let file;
    for (let attempt = 0; attempt < 120 && !file; attempt++) {
      file = (await readdir(folder)).find(name => name.endsWith('.fit'));
      if (!file) await delay(50);
    }
    assert(file, 'The FIT download did not finish');
    const bytes = await readFile(join(folder, file));
    const parsed = await new FitParser({ force: false, strict: true }).parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    );
    assert(parsed.records.some(record => record.power === 185));
    return join(folder, file);
  });

  await withChrome(second, async chrome => {
    const page = await launchInstalled(chrome);
    await page.waitFor(appReady);
    await page.click('nav a', 'History');
    await page.waitFor('document.querySelector(".ride-history")?.textContent.includes("No recorded rides yet.")');
    await page.click('nav a', 'Routes');
    await page.waitFor('!!document.querySelector("input[type=file]")');
    const { root } = await page.call('DOM.getDocument');
    const { nodeId } = await page.call('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
    await page.call('DOM.setFileInputFiles', { nodeId, files: [exported] });
    const importedCourse = 'document.querySelector("[aria-label=\\"Route preview\\"] h2")?.textContent.startsWith("otravelo-")';
    await page.waitFor(importedCourse);
    const importedRoute = await page.evaluate('location.hash');
    await page.call('Page.addScriptToEvaluateOnNewDocument', { source: fakeClock });
    await page.call('Page.reload');
    await page.waitFor(importedCourse + ' && typeof window.advanceRide === "function"');
    await pairTrainerPower(page);
    await page.evaluate('location.hash = ' + JSON.stringify(importedRoute));
    await page.click('a', 'Choose ride type');
    await page.click('button', 'Free ride');
    await page.click('button', 'Start free ride');
    await page.waitFor('!!document.querySelector(".ride-dashboard .route-trace-rider")');
    await page.screenshot('offline-imported-course');
    await page.evaluate('window.advanceRide(1000)');
    await page.click('button', 'End ride');
    await page.waitFor('document.querySelector("main [role=status]")?.textContent === "Ride saved."');
    await page.click('nav a', 'Bluetooth diagnostics');
    await page.waitFor('Array.from(document.querySelectorAll("h2")).some(node => node.textContent === "Bluetooth diagnostics")');
  });
  globalThis.console.log('Chrome 1280 × 720: two clean installs, offline launch, two rides with one pairing, setup restoration and explicit disconnect after reload, History, FIT export and reimport passed.');
} finally {
  await stopServer();
  for (const profile of installed) {
    await withChrome(profile, chrome => chrome.send('PWA.uninstall', { manifestId }));
  }
  await rm(folder, { recursive: true, force: true });
}
