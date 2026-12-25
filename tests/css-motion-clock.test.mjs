import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { seekWithCssMotion } from '../scripts/css-motion-clock.mjs';

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const skip = fs.existsSync(CHROME) ? false : 'Chrome is not installed';

const PAGE = `<style>
  #fade { opacity: 0; transition: opacity 1s linear; } #fade.on { opacity: 1; }
  #follow { width: 0; transition: width 0.1s linear; }
  #pulse { animation: pulse 1s linear infinite; } @keyframes pulse { from { opacity: 0; } to { opacity: 1; } }
</style><div id="fade"></div><div id="follow"></div><div id="pulse"></div>
<script>window.__seekToTime = (t) => {
  document.getElementById('fade').classList.toggle('on', t >= 1);
  document.getElementById('follow').style.width = (t * 100) + 'px';
};</script>`;

const read = () => {
  const style = (id) => getComputedStyle(document.getElementById(id));
  return { fade: Number(style('fade').opacity), follow: parseFloat(style('follow').width), pulse: Number(style('pulse').opacity) };
};

test('CSS transitions and animations follow the seeked time, not the wall clock', { skip }, async (t) => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const render = async (pauseMs) => {
    const page = await browser.newPage();
    await page.setContent(PAGE);
    const frames = [];
    for (let frame = 0; frame <= 90; frame++) {
      await page.evaluate(seekWithCssMotion, frame / 60);
      if (frame % 30 === 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
      frames.push(await page.evaluate(read));
    }
    await page.evaluate(seekWithCssMotion, 0);
    frames.push(await page.evaluate(read));
    await page.close();
    return frames;
  };
  const [slow, fast] = [await render(120), await render(0)];
  assert.deepEqual(slow, fast);
  assert.ok(Math.abs(slow[90].fade - 0.5) < 0.01, `half a second into a 1 s fade: ${slow[90].fade}`);
  assert.ok(Math.abs(slow[15].pulse - 0.25) < 0.01, `a quarter through the pulse: ${slow[15].pulse}`);
  assert.ok(slow[90].follow > 100 && slow[90].follow < 150, `a value retargeted every frame keeps moving: ${slow[90].follow}`);
  assert.equal(slow[91].fade, 0, 'seeking back lands on the settled pose');
});
