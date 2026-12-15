import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';

const expect = playwrightExpect.configure({ timeout: 15_000 });
const output = resolve(process.env.POORUP_SHELL_OUT || 'qa-artifacts/desktop-shell');
const modeUrls = ['legacy', 'react'].map(mode => {
  const raw = process.env[`POORUP_SHELL_${mode.toUpperCase()}_URL`];
  assert(raw, 'Pass the URLs of two empty dedicated local test rooms/servers (one per build).');
  const url = new URL(raw);
  assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Use isolated loopback servers only.');
  return url.origin;
});
assert.notEqual(...modeUrls, 'Use distinct servers to compare the same exact room code independently.');
await mkdir(output, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.POORUP_QA_BROWSER || undefined,
  // Raster every tile freshly so Chromium cannot reuse rounded-border edge
  // samples from an earlier frame. Keep the comparison thresholds unchanged.
  args: ['--disable-partial-raster'],
});
const errors = [];


async function capture(page, element, state, mode, width) {
  await element.waitFor({state:'visible'});
  await page.mouse.move(1, page.viewportSize().height - 1);
  // Remove transient pointer/keyboard highlight consistently, not application content.
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.activeElement?.blur?.();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const image = await element.screenshot({path:join(output, `${width}-${mode}-${state}.png`), animations:'disabled', caret:'hide'});
  const structure = await element.evaluate(root => {
    const clean = s => s.replace(/\s+/g, ' ').trim();
    return [root, ...root.querySelectorAll('button,a,nav,svg,img,[role=status],[data-global-you-name],#topnav-room,#topnav-online,#topnav-turn-label,#topnav-lobby')].map(e => {
      const r=e.getBoundingClientRect(), c=getComputedStyle(e);
      return {
        tag:e.localName,id:e.id,role:e.getAttribute('role'),
        current:e.getAttribute('aria-current'),disabled:e.disabled ?? false,
        label:e.getAttribute('aria-label'),pressed:e.getAttribute('aria-pressed'),expanded:e.getAttribute('aria-expanded'),title:e.getAttribute('title'),
        text:(e.matches('button,a,[data-global-you-name],#topnav-room,#topnav-online,#topnav-turn-label,#topnav-lobby') ? clean(e.innerText || '') : '') || null,
        box:[r.x,r.y,r.width,r.height],surface:[c.color,c.backgroundColor,c.borderColor,c.borderRadius,c.fontSize],
      };
    });
  });
  return {image,structure};
}

async function verifyCurrentHeader(header, page) {
  await expect(header.locator('[data-settings-toggle],[data-settings-menu],[data-shortcut-toggle]')).toHaveCount(0);
  const sound = header.getByRole('button', {name:'Sound effects'});
  const canonical = page.locator('#sound-toggle-btn');
  const original = await canonical.getAttribute('aria-pressed');
  await sound.focus();
  await sound.press('Enter');
  await expect(canonical).toHaveAttribute('aria-pressed', original === 'true' ? 'false' : 'true');
  await expect(sound).toBeFocused();
  await sound.press('Enter');
  await expect(canonical).toHaveAttribute('aria-pressed', original);
}
async function visitHeader(page, name, home, header, shot) {
  await home.locator(`[data-home-tab="${name}"],[data-top-surface="${name}"]`).click();
  const h = header(name);
  await expect(h).toBeVisible();
  await expect(h.locator('[data-global-nav] [aria-current="page"]')).toHaveText(name.toUpperCase());
  await expect(h.locator('[data-global-connection-label]')).toHaveText('ONLINE');
  await verifyCurrentHeader(h, page);
  await shot(name,h);
  await h.locator('[data-page-back]').click();
  await expect(home).toBeVisible();
}
async function verifyFooterAbout(page, home, header, shot) {
  const link = page.locator('#view-home .ticker a[href="/about"]');
  await link.click();
  await expect(page).toHaveURL(/\/about$/);
  const about = header('about');
  await expect(about).toBeVisible();
  await expect(about.locator('[data-global-nav] [aria-current="page"]')).toHaveCount(0);
  await shot('about',about);
  await about.locator('[data-page-back]').click();
  await expect(home).toBeVisible();
  await expect(link).toBeFocused();
}
async function visitRooms(page, viewport, { header, home, events, shot }) {
  for (const vis of ['private','public']) {
    await page.locator('#open-create-btn').click();
    await page.locator(`[data-vis="${vis}"]`).click();
    const code = viewport.width === 1920 ? 'SHELLA' : 'SHELLB';
    if (vis === 'private') await page.locator('#room-create-code').fill(code);
    await page.locator('#room-create-btn').click();
    // Confirming appearance once saves the design, so the second real room skips setup.
    if (vis === 'private') await page.locator('#setup-start-btn').click();
    const game = header('game');
    await expect(game).toBeVisible();
    await expect(page.locator('#setup-start-btn')).toBeHidden();
    await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    await expect(page.locator('#topnav-online')).toHaveText('1 ONLINE');
    await expect(page.locator('#topnav-room')).toHaveText(vis === 'public' ? 'PUBLIC' : code);
    if (vis === 'public') await expect(page.locator('#topnav-room-copy')).toBeDisabled();
    else await expect(page.locator('#topnav-room-copy')).toHaveAccessibleName('Copy room code ' + code);

    if (vis === 'private') {
      // Observe what the real click would write, without touching the host clipboard.
      await page.evaluate(() => {
        window.__shellCopied = [];
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text => {window.__shellCopied.push(text);}}});
      });
      await page.locator('#topnav-room-copy').click();
      await expect.poll(() => page.evaluate(() => window.__shellCopied)).toEqual([code]);
      await expect(page.locator('#topnav-room-copy')).not.toHaveClass(/is-copied/);
    }
    const n = events.filter(e => e === 'leave-room').length;
    await page.locator('#brand-home').click();
    const confirm = page.locator('#confirm-modal');
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole('heading', {name:'Leave this room?'})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(confirm).toBeHidden();
    assert.equal(events.filter(e => e === 'leave-room').length,n);
    await shot('game-' + vis, game);
    await page.locator('#brand-home').click();
    await confirm.getByRole('button',{name:'LEAVE ROOM',exact:true}).click();
    await expect(home).toBeVisible();
    await expect.poll(() => events.filter(e => e === 'leave-room').length).toBe(n + 1);
  }
}

async function journey(url, mode, viewport) {
  const ctx = await browser.newContext({viewport, deviceScaleFactor:1, locale:'en-US', timezoneId:'UTC', reducedMotion:'reduce'});
  const shots = new Map(), events = [];
  try {
    await ctx.route('**/*', route => new URL(route.request().url()).origin === url ? route.continue() : route.abort());
    await ctx.addInitScript(origin => { if (location.origin === origin && self === top) localStorage.setItem('poorup.guest.alias.v1', 'ALEX'); }, url);
    const page = await ctx.newPage();
    await page.bringToFront();
    page.on('pageerror', e => errors.push(`${mode} ${viewport.width}: ${e.message}`));
    page.on('websocket', ws => ws.on('framesent', ({payload}) => {
      if (typeof payload !== 'string' || !/^42\d*\[/.test(payload)) return;
      const [event] = JSON.parse(payload.slice(payload.indexOf('['))); events.push(event);
    }));
    await page.goto(url + '/?client=' + mode, {waitUntil:'domcontentloaded'});
    if (mode === 'react') await expect(page.locator('html')).toHaveAttribute('data-poorup-client','react');
    await expect(page.locator('[data-global-connection-label]').first()).toHaveText('ONLINE');
    async function shot(key, el) { shots.set(key, await capture(page, el, key, mode, viewport.width)); }
    const header = name => page.locator('#view-' + name + ' > header'), home = header('home');
    await expect(home.locator('[data-global-you-name]')).toHaveText(/ALEX/i);
    await verifyCurrentHeader(home, page);
    await shot('home', home);
    await visitHeader(page, 'profile', home, header, shot);
    await verifyFooterAbout(page, home, header, shot);
    for (const name of ['rankings','social','rules']) {
      await visitHeader(page, name, home, header, shot);
    }
    await home.locator('[data-home-tab=rooms]').click();
    await expect(page.locator('#rooms-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#rooms-modal')).toBeHidden();

    await visitRooms(page, viewport, { header, home, events, shot });
    await page.goto(url + '/admin/analytics?client=' + mode,{waitUntil:'domcontentloaded'});
    await expect(page.locator('#view-admin-analytics')).toBeVisible();
    await expect(page.locator('.view:not(.is-hidden)')).toHaveCount(1);
    return shots;
  } finally { await ctx.close(); }
}

try {
  const summary = [];
  for (const [width, height] of [[1920,1080],[2560,1440]]) {
    const before = await journey(modeUrls[0], 'legacy', {width,height});
    const after = await journey(modeUrls[1], 'react', {width,height});
    const decodePage = await browser.newPage();
    try {
      for (const [key, a] of before) {
        const other = after.get(key);
        assert(other);
        // Independently compare every control's geometry, text, visual styles, state and ARIA.
        assert.deepEqual(other.structure, a.structure, width + ' ' + key + ' controls differ');
        const b = other.image;
        const diff = a.image.equals(b) ? { pixels:0, maxChannelDelta:0, outsideEdges:0 } : await decodePage.evaluate(async ([one,two,edges]) => {
          async function read(base64) {
            const blob = new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], {type:'image/png'});
            const image = await createImageBitmap(blob), canvas = new OffscreenCanvas(image.width,image.height);
            const c = canvas.getContext('2d'); c.drawImage(image,0,0);
            return c.getImageData(0,0,canvas.width,canvas.height);
          }
          const [a,b] = await Promise.all([one,two].map(read));
          if (a.width !== b.width || a.height !== b.height) throw new Error('Screenshot dimensions differ');
          const aa = new Uint32Array(a.data.buffer), bb = new Uint32Array(b.data.buffer);
          let pixels=0, maxChannelDelta=0, outsideEdges=0;
          for (let i=0;i<aa.length;++i) {
            if(aa[i]===bb[i]) continue;
            pixels++;
            const x=i % a.width, y=Math.floor(i/a.width);
            const corner=edges.some(([left,top,w,h]) =>
              x>=Math.floor(left) && x<Math.ceil(left+w) && y>=Math.floor(top) && y<Math.ceil(top+h) &&
              (x<left+3 || x>=left+w-3) && (y<top+3 || y>=top+h-3));
            if(!corner) outsideEdges++;
            for(let c=0;c<4;c++) maxChannelDelta=Math.max(maxChannelDelta,Math.abs(a.data[4*i+c]-b.data[4*i+c]));
          }
          return {pixels, maxChannelDelta, outsideEdges};
        },[a.image.toString('base64'),b.toString('base64'),a.structure.filter(e => ['button','a'].includes(e.tag) && e.box[2] && e.box[3] && parseFloat(e.surface[3])>0).map(e => {
          const [x,y,w,h]=e.box;return [x-a.structure[0].box[0],y-a.structure[0].box[1],w,h];
        })]);
        summary.push({width,height,header:key,differingPixels:diff.pixels,maxChannelDelta:diff.maxChannelDelta,outsideControlCorners:diff.outsideEdges});
      }
    } finally { await decodePage.close(); }
  }
  await writeFile(join(output,'comparison.json'),JSON.stringify({results:summary,pageErrors:errors},null,2)+'\n');
  console.table(summary);
  assert.deepEqual(errors,[]);
  assert.equal(summary.length,16);
  // The frozen Chromium build's rounded-border anti-aliasing varies by up to
  // two 8-bit levels even across independent captures of the original app.
  // Never mask interiors or waive any difference in structure/size/style.
  assert(summary.every(row => row.differingPixels<=12 && row.maxChannelDelta<=2 && row.outsideControlCorners===0),
    'Meaningful pixel differences; inspect the images and per-state JSON report.');
} finally { await browser.close(); }
