const { test, expect } = require('@playwright/test');
const { gotoApp, makeState, openTab } = require('./helpers/app');

async function geometry(page) {
  return page.evaluate(() => {
    const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height}; };
    return {
      w: innerWidth, h: innerHeight, scrollW: document.documentElement.scrollWidth,
      modes: r('.scan-mode-actions'), hero: r('#heroScanLabel'), next: r('#thriftNext'),
      upload: r('#heroUploadLabel'), barcode: r('#barcodeQuickBtn'), tabs: r('.tabbar'),
      nextHidden: document.querySelector('#thriftNext').hidden,
      theme: document.documentElement.dataset.theme,
    };
  });
}

function expectLayout(geo, hasNext = true) {
  expect(geo.scrollW).toBeLessThanOrEqual(geo.w + 1);
  expect(Math.abs(geo.hero.left - geo.modes.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(geo.hero.right - geo.modes.right)).toBeLessThanOrEqual(1);
  expect(geo.hero.top - geo.modes.bottom).toBeGreaterThanOrEqual(0);
  expect(geo.hero.top - geo.modes.bottom).toBeLessThanOrEqual(16);
  expect(geo.hero.height).toBeGreaterThan(geo.h * 0.35);
  const bottomTop = Math.min(geo.upload.top, geo.barcode.top);
  if (hasNext) {
    expect(geo.nextHidden).toBe(false);
    expect(geo.next.top).toBeGreaterThanOrEqual(geo.hero.bottom);
    expect(geo.next.height).toBeLessThanOrEqual(64);
    expect(bottomTop).toBeGreaterThanOrEqual(geo.next.bottom);
  } else {
    expect(geo.nextHidden).toBe(true);
    expect(bottomTop).toBeGreaterThanOrEqual(geo.hero.bottom);
  }
  expect(Math.abs(geo.upload.top - geo.barcode.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(geo.upload.height - geo.barcode.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(geo.upload.width - geo.barcode.width)).toBeLessThanOrEqual(1);
  expect(geo.upload.right).toBeLessThan(geo.barcode.left);
  expect(Math.abs(geo.upload.left - geo.hero.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(geo.barcode.right - geo.hero.right)).toBeLessThanOrEqual(1);
  expect(geo.tabs.top - geo.upload.bottom).toBeGreaterThanOrEqual(0);
  expect(geo.tabs.top - geo.upload.bottom).toBeLessThanOrEqual(24);
  expect(geo.upload.bottom).toBeLessThanOrEqual(geo.tabs.top + 1);
}

test.describe('v41 Thrift layout', () => {
  test('Take photo fills space, Next slim, Upload and Barcode side by side', async ({ page }) => {
    await gotoApp(page);
    await expect(page.locator('[data-app-version]')).toHaveText('v43');
    await expect(page.locator('#heroScanLabel')).toContainText('Take photo');
    await expect(page.locator('#thriftNext')).toContainText('Next in Queue');
    expectLayout(await geometry(page), true);
  });

  test('without Queue item Take photo stretches farther', async ({ page }) => {
    const state = makeState(); state.queue = [];
    await gotoApp(page, { state });
    const geo = await geometry(page);
    expectLayout(geo, false);
    expect(geo.hero.height).toBeGreaterThan(geo.h * 0.55);
  });

  for (const theme of ['light', 'dark']) {
    test(`iPhone layout holds in ${theme} mode`, async ({ page }) => {
      test.skip(page.viewportSize().width > 500, 'phone geometry');
      await gotoApp(page, { initialStorage: { flipscout_theme_v1: theme } });
      const geo = await geometry(page);
      expect(geo.theme).toBe(theme);
      expectLayout(geo, true);
      await expect(page.locator('#heroUploadLabel')).toContainText('Upload');
      await expect(page.locator('#barcodeQuickBtn')).toContainText('Barcode');
    });
  }

  test('Shelf Haul Closet use same capture layout system', async ({ page }) => {
    await gotoApp(page);
    await page.locator('#modeClosetBtn').click();
    expectLayout(await geometry(page), true);
    await page.locator('#modeShelfBtn').click();
    let g = await page.evaluate(() => { const r=s=>{const b=document.querySelector(s).getBoundingClientRect();return{top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height}}; return {modes:r('.scan-mode-actions'),take:r('.shelf-take'),upload:r('.shelf-upload'),tabs:r('.tabbar'),h:innerHeight}; });
    expect(Math.abs(g.take.left-g.modes.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.take.right-g.modes.right)).toBeLessThanOrEqual(1);
    expect(g.take.top-g.modes.bottom).toBeLessThanOrEqual(16);
    expect(g.take.height).toBeGreaterThan(g.h*0.35);
    expect(g.upload.top).toBeGreaterThanOrEqual(g.take.bottom);
    expect(g.upload.height).toBeLessThanOrEqual(72);
    expect(Math.abs(g.upload.width-(g.take.width-10)/2)).toBeLessThanOrEqual(1);
    expect(g.tabs.top-g.upload.bottom).toBeLessThanOrEqual(24);
    await page.locator('#modeHaulBtn').click();
    g = await page.evaluate(() => { const r=s=>{const b=document.querySelector(s).getBoundingClientRect();return{top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height}}; return {modes:r('.scan-mode-actions'),take:r('#haulPanel .shelf-take'),upload:r('#haulPanel .shelf-upload'),tabs:r('.tabbar'),h:innerHeight}; });
    expect(Math.abs(g.take.left-g.modes.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.take.right-g.modes.right)).toBeLessThanOrEqual(1);
    expect(g.take.top-g.modes.bottom).toBeLessThanOrEqual(16);
    expect(g.take.height).toBeGreaterThan(g.h*0.25);
    expect(g.upload.top).toBeGreaterThanOrEqual(g.take.bottom);
    expect(g.upload.height).toBeLessThanOrEqual(72);
    expect(Math.abs(g.upload.width-(g.take.width-10)/2)).toBeLessThanOrEqual(1);
  });

  test('all pages share heading spacing and control sizing', async ({ page }) => {
    await gotoApp(page);
    const seen=[];
    for (const tab of ['scan','queue','active','sold','templates']) {
      if(tab!=='scan') await openTab(page,tab);
      const g=await page.evaluate((tab)=>{
        const view=document.querySelector('#view-'+tab), top=view.querySelector('.app-top'), h=top.querySelector('h2');
        const b=top.getBoundingClientRect(), hb=h.getBoundingClientRect(), cs=getComputedStyle(h);
        const controls=[...view.querySelectorAll('button,input:not([type=file]),select,textarea,label.hero-scan-btn,label.upload-scan-btn')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'});
        return {tab,left:b.left,right:b.right,top:b.top,height:b.height,hLeft:hb.left,font:cs.fontSize,weight:cs.fontWeight,scrollW:document.documentElement.scrollWidth,w:innerWidth,
          small:controls.filter(e=>e.getBoundingClientRect().height<36).map(e=>e.id||e.className||e.tagName)};
      },tab);
      expect(g.scrollW).toBeLessThanOrEqual(g.w+1);
      expect(g.small).toEqual([]);
      seen.push(g);
    }
    for(const g of seen.slice(1)){
      expect(Math.abs(g.left-seen[0].left)).toBeLessThanOrEqual(1);
      expect(Math.abs(g.right-seen[0].right)).toBeLessThanOrEqual(1);
      expect(Math.abs(g.top-seen[0].top)).toBeLessThanOrEqual(1);
      expect(Math.abs(g.height-seen[0].height)).toBeLessThanOrEqual(1);
      expect(g.font).toBe(seen[0].font);
    }
    await page.locator('#moreTabBtn').click();
    await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
    const modal=await page.evaluate(()=>{const s=document.querySelector('.modal-sheet').getBoundingClientRect();return{left:s.left,right:s.right,w:innerWidth,scrollW:document.documentElement.scrollWidth}});
    expect(modal.scrollW).toBeLessThanOrEqual(modal.w+1);
    expect(modal.left).toBeGreaterThanOrEqual(0); expect(modal.right).toBeLessThanOrEqual(modal.w+1);
  });
});
