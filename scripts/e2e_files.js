/* Design files that come from somebody else: an instructor opens what students hand in, and a designer what a client sends. Nothing in such a file may run or reach the page as markup, a word the program
 * doesn't know must not break anything, and nothing may get lost: no design that is kept in this browser when a file is opened, and no part of a big design.
 *   node scripts/e2e_files.js */
const { chromium } = require('./launch');
const path = require('path'), fs = require('fs');
const PAGE = path.resolve(__dirname, '../dist/verdant-studio.html');
const LAB = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/scott-lab.json'), 'utf8')).design;
const ok = (c, m) => { if (!c) process.exitCode = 1; console.log((c ? '[files] ok: ' : '[files] FAIL: ') + m); };
const copy = (d) => JSON.parse(JSON.stringify(d));

/* ---------------------------------------------------------------- a design with markup in every text it holds */
const X = (n, max = 200) => (`"'><x-e n=${n}>`).slice(0, max);
const TYPES = ['dtree', 'etree', 'bshrub', 'dshrub', 'perennial', 'annual', 'groundcover', 'bedShape', 'lawnShape', 'ground', 'patio', 'paveShape', 'deck', 'path', 'fence', 'wall', 'lights', 'gate', 'stairs', 'shed', 'veg', 'wood', 'lawn', 'birdbath',
  'bubble', 'arrow', 'building', 'label', 'trellis', 'pondShape', 'stream', 'poolShape', 'dim', 'callout', 'spray', 'rotor', 'pipe', 'drip', 'valve', 'timer', 'backflow', 'plight', 'spot', 'xfmr', 'wire', 'gpumpkin', 'marker', 'sign'];
const OWN = { dtree: 'uown1', perennial: 'uown2', bedShape: 'uown2', bshrub: 'uown3' };
const WORDS = ['smooth', 'curve', 'label', 'text', 'zone', 'finish', 'style', 'roof', 'rcol', 'edge', 'form', 'hinge', 'leaves', 'sl', 'arc', 'dir', 'cap', 'main', 'floors', 'ex', 'gone', 'flip', 'cover', 'rows'];
function full(site) {
  const items = TYPES.map((type, i) => {
    const x = 6 + (i % 10) * 7, y = 6 + Math.floor(i / 10) * 9;
    return { ...Object.fromEntries(WORDS.map((k) => [k, X(k)])), id: X('id' + i, 40), nm: X('nm', 40), grp: X('grp', 40), type, x, y, r: 2, w: 5, h: 4, rot: 0, pts: [[x, y], [x + 5, y], [x + 5, y + 4], [x, y + 5]], width: 3, height: 5, size: 1.5, op: '0.5', num: '7' + X('num'),
      sp: OWN[type] || X('sp'), mix: type === 'bedShape' ? [{ sp: 'uown2', w: 50 }, { sp: 'ecpu', w: X('w') }] : X('mix'), doors: [{ k: X('k'), e: 0, t: X('t'), w: X('w') }, { k: 'door', e: 0, t: '0.5' + X('t'), w: '3' + X('w') }], plan: { k: X('plan'), w: X('pw') } };
  });
  const plant = (n, t, more) => ({ id: 'uown' + n, t, cn: X('cn' + n, 60), bn: X('bn' + n, 80), w: 4, h: 5, sun: X('sun'), z: X('z' + n, 20), c: X('c'), fl: X('fl'), note: X('note'), host: X('host'), bl: X('bl'), sea: X('sea'), f: X('f'), ...more });
  return { version: 3, pid: X('pid', 40), meta: { name: X('name', 80), section: X('section', 80), date: X('date', 80) }, title: Object.fromEntries(['project', 'client', 'address', 'company', 'contact', 'arrow'].map((k) => [k, X('title-' + k, 80)])),
    wants: [{ t: X('want', 120), d: false }], customPlants: [plant(1, 'dtree'), plant(2, 'perennial', { spc: 1.5 }), plant(3, 'bshrub')], items, before: X('before'), prices: { [X('price', 60)]: 5, 'p:uown1': X('price') }, est: { labor: X('labor'), tax: 9, fee: X('fee'), ba: true },
    ...(site ? { site: { kind: X('kind'), pro: true, name: X('yard', 60), client: X('client', 60), w: 90, h: 110, street: X('street'), north: X('north'), streetName: X('streetName', 40), scale: X('scale'), lotk: { k: 'corner', w: X('lw'), side: X('side') }, cul: { x: X('cx'), y: 1, r: 1 } } } : {}) };
}
/* names that every object in JavaScript has, where the file should name a kind, a style or a color */
const NAMES = { patio: { finish: 1 }, paveShape: { finish: 1 }, path: { finish: 1 }, ground: { finish: 1 }, bubble: { zone: 1 }, fence: { style: 1 }, stairs: { style: 1 }, trellis: { style: 1 }, shed: { style: 1, roof: 1 }, gate: { style: 1 }, wall: { style: 1 }, lights: { style: 1 }, bedShape: { edge: 1, sp: 1 }, dtree: { sp: 1 }, spray: { arc: 1, dir: 1 },
  building: { roof: 1, rcol: 1, plan: { k: 1 }, doors: [{ k: 1, e: 0, t: 0.5, w: 3 }] } };
const named = (o, name) => (o === 1 ? name : Array.isArray(o) ? o.map((v) => named(v, name)) : typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, named(v, name)])) : o);

(async () => {
  const b = await chromium.launch();
  const open = async (more) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), log = { net: [], errs: [], dialogs: [] };
    await ctx.route(/^https?:/, (r) => r.abort());
    await ctx.addInitScript(() => { window.__in = []; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((e) => { if (e.nodeType === 1) for (const q of [e, ...e.querySelectorAll('x-e, [xe], img')]) if (q.localName === 'x-e' || q.localName === 'img' && q.hasAttribute('onerror')) window.__in.push(q.outerHTML.slice(0, 80)); }))).observe(document, { childList: true, subtree: true }); });
    if (more) await ctx.addInitScript(more);
    const p = await ctx.newPage();
    p.on('request', (r) => { if (/^https?:/.test(r.url())) log.net.push(r.url()); }); p.on('pageerror', (e) => log.errs.push(String(e))); p.on('dialog', (d) => { log.dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    await p.goto('file://' + PAGE); await p.waitForTimeout(400);
    p.file = async (d) => { await p.setInputFiles('#fileIn', { name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await p.waitForTimeout(350); };
    p.saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('scottDesign.v1')));
    p.count = async () => parseInt(await p.textContent('#sbCount'), 10);
    p.draw = async () => { await p.evaluate(() => { document.querySelector('[data-pane="pObjects"]').click(); document.querySelector('#objList [data-obj]').click(); }); await p.keyboard.press('Control+d'); await p.waitForTimeout(900); };
    p.fill1 = () => p.evaluate(() => { let k = localStorage.length; for (let n = 2 ** 20; n >= 1; n = Math.floor(n / 2)) for (;;) { try { localStorage.setItem('fill' + k, 'x'.repeat(n)); k++; } catch (e) { break; } } });   // no room is left in the browser
    p.menu = (name) => p.evaluate((name) => { document.querySelectorAll('#menubar [data-menu]')[0].click(); [...document.querySelectorAll('.menu button')].find((q) => q.textContent.startsWith(name)).click(); }, name);
    /* every panel once, and Properties of every item */
    p.look = async () => {
      for (const q of ['pSched', 'pCost', 'pCheck', 'pLayers', 'pObjects', 'pHist', 'pWants', 'pProps']) { await p.evaluate((q) => { document.querySelector(`[data-pane="${q}"]`).click(); if (q === 'pCheck') document.getElementById('bCheck').click(); }, q); await p.waitForTimeout(40); }
      const n = await p.evaluate(() => document.querySelectorAll('#objList [data-obj]').length);
      for (let i = 0; i < n; i++) await p.evaluate((i) => { const r = document.querySelectorAll('#objList [data-obj]')[i]; if (r) r.click(); }, i);
    };
    return { p, log, ctx };
  };
  const quiet = async (s) => (await s.p.evaluate(() => window.__in)).length === 0 && !s.log.dialogs.length && !s.log.net.length;

  /* 1. markup in every text: shown as text, in the lab and in a client's project */
  await Promise.all([false, true].map(async (site) => {
    const s = await open(), { p, log } = s, what = site ? 'a client project' : 'the lab';
    await p.file(full(site)); ok(await p.count() === TYPES.length, `${what}: a file with markup in every text opens (${await p.count()} items)`);
    await p.look();
    await p.evaluate(() => { for (const id of ['tTypes', 'tSite']) { const c = document.getElementById(id); if (c && !c.checked) c.click(); } });
    await p.click('#bExport'); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    ok(await quiet(s) && !log.errs.length, `${what}: none of it becomes part of the page, in any panel or window ${(await p.evaluate(() => window.__in)).slice(0, 2).join(' ')}${log.errs.slice(0, 2).join(' ')}`);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bSave')]); ok(/^[a-z0-9-]+\.json$/.test(dl.suggestedFilename()), `${what}: the name of a saved file has letters and digits only: ${dl.suggestedFilename()}`);
    if (site) { await p.file({ design: {} }); const said = (await p.textContent('#dlgBody')).replace(/\s+/g, ' '), plan = await p.getAttribute('#plan', 'aria-label'); ok(/isn't a Verdant Studio design file/.test(said) && !/Scott/i.test(said + plan), `${what}: a file that is no design is refused, and nothing there or in the name of the plan speaks of the lab: ${said.slice(18, 122)}`); await p.keyboard.press('Escape'); }
    await s.ctx.close();
  }));

  const parts = [];

  /* 2. own plants: the two texts of a plant that once ran as code (hardiness zone, key code made from the name) */
  parts.push(async () => {
    const s = await open(), { p, log } = s, d = copy(LAB);
    d.customPlants = [{ id: 'umaple', t: 'dtree', cn: 'Red maple', bn: 'Acer rubrum', w: 30, h: 45, sun: 'F', c: '#5E8C3E', z: '<img src onerror="/*', note: "*/window.__ran=1//" }]; d.items = [{ id: 'a1', type: 'dtree', x: 20, y: 20, r: 12, sp: 'umaple' }];
    await p.file(d); const q = await p.locator('#gDesign [data-id="a1"]').boundingBox(); await p.mouse.click(q.x + q.width / 2, q.y + q.height / 2); await p.waitForTimeout(250);
    ok(/Red maple/.test(await p.textContent('#props')) && !(await p.evaluate(() => window.__ran)) && await quiet(s), 'the hardiness zone of an own plant is text and nothing else');
    const tail = 'img/src/onerror=&#97&#108&#101&#114&#116(1)>';
    d.pid = 'pcodes'; d.customPlants = Array.from({ length: tail.length + 1 }, (_, i) => ({ id: 'up' + i, t: 'dshrub', cn: 'Rose ' + (i + 1), bn: '< ' + tail, w: 4, h: 4, sun: 'F', z: '7', c: '#5E8C3E' })); d.items = [{ id: 'a1', type: 'dshrub', x: 20, y: 20, r: 3, sp: 'up' + tail.length }];
    await p.file(d); await p.click('[data-pane="pSched"]'); await p.waitForTimeout(200);
    ok(/^</.test(await p.textContent('#sched .code')) && await quiet(s), 'the key code made from the name of an own plant is text and nothing else');
    d.pid = 'pzones'; d.customPlants = [{ id: 'uone', t: 'dtree', cn: "Montmorency 'Early' cherry", bn: '', w: 15, h: 18, sun: 'F/P', z: '4b–7a (8 if wet)', c: '#5E8C3E', note: 'Rot & scab: <none> so far' }]; d.items = [{ id: 'a1', type: 'dtree', x: 20, y: 20, r: 7, sp: 'uone' }];
    await p.file(d); await p.evaluate(() => { document.querySelector('[data-pane="pObjects"]').click(); document.querySelector('#objList [data-obj]').click(); }); const t = (await p.textContent('#props')).replace(/\s+/g, ' ');
    ok(/Montmorency 'Early' cherry/.test(t) && /Zones 4b–7a \(8 if wet\)/.test(t) && /Rot & scab: <none> so far/.test(t), 'an ordinary own plant keeps its zone, its quotes and its note word for word');
    ok(!log.errs.length, 'no errors ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  });

  /* 3. words the program doesn't know */
  parts.push(async () => {
    const s = await open(), { p, log } = s;
    for (const name of ['constructor', '__proto__']) {
      const d = { version: 3, meta: {}, title: { arrow: name }, before: name, items: Object.entries(NAMES).map(([type, o], i) => ({ id: 'n' + i, type, x: 20, y: 20 + i, r: 3, w: 8, h: 8, rot: 0, pts: [[20, 20], [40, 20], [40, 40], [20, 40]], ...named(o, name) })) };
      await p.file(d); await p.look();
      const n = Object.keys(NAMES).length, there = await p.count(), red = await p.evaluate(() => document.querySelectorAll('#gDesign rect[fill="#F6C2B9"]').length);
      await p.reload(); await p.waitForTimeout(450);
      ok(there === n && !red && await p.count() === n && !log.errs.length, `${name} as a surface, style, color or plant: the usual one is taken (${there} items) ${log.errs.slice(0, 2).join(' ')}`);
      await p.file({ version: 3, meta: {}, items: [], site: { w: 90, h: 110, street: name, street2: name, north: name, lotk: { k: name } } }); await p.look(); await p.reload(); await p.waitForTimeout(450);
      ok(((await p.saved()).site || {}).street === 'bottom' && !log.errs.length && await p.evaluate(() => document.querySelectorAll('#gBase *').length > 3), `${name} as a street side: the plan is drawn, now and at the next start ${log.errs.slice(0, 2).join(' ')}`);
      await p.file({ version: 3, meta: {}, items: [{ type: name, x: 1, y: 1 }] }); ok(/doesn't know/.test(await p.textContent('#dlgBody')) && !log.errs.length, `${name} as a kind of item: a plain message`);
      await p.keyboard.press('Escape');
    }
    await s.ctx.close();
  });

  /* 4. a file of a design that this browser holds in another version */
  parts.push(async () => {
    const s = await open(), { p, log } = s, old = copy(LAB); old.pid = 'pmine1'; old.items = old.items.slice(0, 5);
    const kept = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).map((k) => JSON.parse(localStorage.getItem('ldProject.' + k)).items.length).filter(Boolean).sort((a, b) => a - b).join());
    const says = async () => { await p.click('#bOpen'); const t = await p.textContent('#dlgBody'); await p.keyboard.press('Escape'); return t; }, t0 = await says(); await p.file(old); const t1 = await says(); await p.draw(); const t2 = await says();
    ok(/kept in this browser/.test(t0) && /just as in the file/.test(t1) && !/kept in this browser/.test(t1) && /kept in this browser/.test(t2) && !/undo/.test(t0 + t1 + t2), 'the Open window says where the plan on the screen stays: in My designs, or in its file when nothing was changed since');
    ok(await p.count() === 6 && await kept() === '6', 'something more is drawn: six items');
    await p.file(old); await p.waitForTimeout(500);
    ok(await p.count() === 5 && await kept() === '5,6', `the older file opens, and the newer plan stays in My designs (${await kept()} items)`); ok(/My designs/.test(await p.textContent('#toast')), 'the message says so: ' + await p.textContent('#toast'));
    await p.file(old); await p.waitForTimeout(500); ok(await kept() === '5,6', 'opened again without a change it makes no second copy');
    await p.menu('My designs');
    await p.click('#dlgBody tr:has-text("6 items") [data-open]'); await p.waitForTimeout(500); ok(await p.count() === 6, 'the newer plan opens from My designs');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bSave')]), mine = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); await p.file(mine); await p.waitForTimeout(500);
    ok(await kept() === '5,6', 'a file just saved and opened makes no copy');
    const all = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).length), n = await all(); mine.wants[0].d = true; await p.file(mine); await p.waitForTimeout(300);
    await p.click('#bClear'); await p.click('#bClearYes'); await p.waitForTimeout(900); await p.file(mine); await p.waitForTimeout(500); ok(await kept() === '5,6' && await p.count() === 6 && await all() === n, 'an emptied plan is not kept beside it');
    ok(!log.errs.length, 'no errors ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  });

  parts.push(async () => {
    const s = await open(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } })), { p, log } = s;   // in the words of Firefox and Safari
    ok(await p.waitForFunction(() => /keeps nothing for this page/.test(document.getElementById('toast').textContent), null, { timeout: 8000 }).then(() => true, () => false), 'where the browser may not store anything, a message says so');
    await p.file(LAB); await p.click('#bOpen'); ok(await p.count() === LAB.items.length && /Press Save first/.test(await p.textContent('#dlgBody')) && !log.errs.length, 'and the Open window says to save first ' + log.errs.slice(0, 2).join(' ')); await p.keyboard.press('Escape');
    const help = async (name) => p.evaluate((name) => { const m = [...document.querySelectorAll('#menubar [data-menu]')]; m[m.length - 1].click(); [...document.querySelectorAll('.menu button')].find((q) => q.textContent.startsWith(name)).click(); }, name), says = [];
    await help('About'); says.push(await p.textContent('#dlgBody')); await p.keyboard.press('Escape'); await help('Tutorial'); for (let i = 0; i < 8; i++) { await p.waitForTimeout(60); await p.evaluate(() => document.querySelector('[data-tour="next"]').click()); } says.push(await p.textContent('#tour'));
    ok(says.every((t) => /could not keep your design/.test(t) && !/saves (itself )?in this browser/.test(t)), 'so do Help → About and the tutorial'); await s.ctx.close();
  });

  parts.push(async () => {
    /* no room left in the browser: the newer version, which is only here, must not make way for the one in the file */
    const s = await open(), { p, log } = s; await p.file(LAB); await p.draw(); const pid = await p.evaluate(() => JSON.parse(localStorage.getItem('scottDesign.v1')).pid);
    await p.fill1();
    await p.file({ ...LAB, pid, items: LAB.items.slice(0, 4) }); const left = await p.evaluate((pid) => JSON.parse(localStorage.getItem('ldProject.' + pid)).items.length, pid);
    ok(await p.count() === 4 && left === LAB.items.length + 1 && !log.errs.length, `with the browser's storage full, the older file opens and the newer plan stays (${left} items) ` + log.errs.slice(0, 2).join(' '));
    await p.fill1(); await p.file({ ...LAB, pid: 'pnoroom' }); ok(/^Opened/.test(await p.textContent('#toast')), 'the message about the file comes first'); await p.waitForFunction(() => /storage is full.*Press Save/.test(document.getElementById('toast').textContent), null, { timeout: 9000 }); ok(true, 'and then the one about the full storage, for every design again');
    const says = {}; await p.click('#bOpen'); says.open = await p.textContent('#dlgBody'); await p.keyboard.press('Escape'); for (const [k, name] of [['new', 'New design'], ['mine', 'My designs']]) { await p.menu(name); says[k] = await p.textContent('#dlgBody'); await p.keyboard.press('Escape'); }
    ok(await p.count() === LAB.items.length && /Press Save first/.test(says.open) && /Press Save first/.test(says.new) && !/kept in this browser/.test(says.new) && /could not keep it/.test(says.mine), 'a plan that could not be kept: the windows Open, New design and My designs say to save it first'); await s.ctx.close();
  });

  parts.push(async () => {
    /* a yard with a photo is carried between two computers, and two saved versions are looked at in turn: what is in a file anyway must not fill up the browser */
    const s = await open(), { p, log } = s, yard = (n, more) => ({ version: 3, meta: { date: '01/02' }, pid: 'pcarry', site: { kind: 'custom', name: 'Miller', client: '', w: 90, h: 110, street: 'bottom', north: 0, img: { src: 'data:image/jpeg;base64,' + 'A'.repeat(8e5), x: 0, y: 0, w: 90, h: 67, op: 0.6 } }, wants: [], items: Array.from({ length: n }, (_, i) => ({ id: 't' + i, type: 'dshrub', x: 10 + i * 4, y: 20, r: 2 })), ...more });
    const list = () => p.evaluate(() => Object.entries(JSON.parse(localStorage.getItem('ldProjects'))).filter(([k, r]) => r.kind !== 'scott').map(([k, r]) => r.n + (JSON.parse(localStorage.getItem('ldProject.' + k)).site.img ? 'p' : '')).sort().join());
    for (let i = 0; i < 6; i++) await p.file(yard(2 + i % 2)); const a = await list(); await p.reload(); await p.waitForTimeout(450); await p.file(yard(2)); ok(a === '3p' && await list() === '2p', `two files of one yard opened in turn, also after a new start: one design is kept (${a}; ${await list()})`);
    for (let i = 0; i < 3; i++) { await p.draw(); await Promise.all([p.waitForEvent('download'), p.click('#bSave')]); await p.waitForTimeout(150); await p.file(yard(5 + i)); } ok(await list() === '3p,6p,7p,7p' && /My designs/.test(await p.textContent('#toast')), `drawn here, saved, and opened again as it comes back from the other computer, three times: each version saved here is kept beside it (${await list()})`);
    await p.draw(); await p.file(yard(3)); ok(/(^|,)8p/.test(await list()) && /My designs/.test(await p.textContent('#toast')), `drawn here and not saved: that version is kept, too (${await list()})`);
    for (let i = 0; i < 5; i++) { await p.draw(); await Promise.all([p.waitForEvent('download'), p.click('#bSave')]); await p.waitForTimeout(150); await p.file(yard(10 + i)); } const l = await list(), warned = /storage is full/.test(await p.textContent('#toast'));
    ok(/(^|,)8p/.test(l) && /13p.*14p|14p.*14p/.test(l) && !warned && (await p.saved()).items.length === 14 && (await p.saved()).site.img, `and so on, five times more: with a full browser the oldest of the saved versions give way, and nothing else (${l})`);
    await p.file({ ...yard(2), pid: 'psecond' }); await p.draw(); await p.waitForTimeout(700); const two = await p.evaluate(() => [JSON.parse(localStorage.getItem('ldProject.psecond')).items.length, JSON.parse(localStorage.getItem('scottDesign.v1')).items.length, document.getElementById('toast').textContent]); ok(two[0] === 3 && two[1] === 3 && !/storage/.test(two[2]), `a second yard with a photo finds its place, too (${two.slice(0, 2)}; ${await list()})`);
    const bare = yard(0, { pid: 'pbare' }); delete bare.site.img; await p.file(bare); await p.evaluate(() => { document.querySelector('[data-pane="pWants"]').click(); }); await p.fill('#wantNew', 'A bench in the shade'); await p.press('#wantNew', 'Enter'); await p.waitForTimeout(200); await p.file(bare);
    ok(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ldProject.') && /A bench in the shade/.test(localStorage.getItem(k))).length) === 1 && !(await p.saved()).wants.length, 'a yard with nothing but a new wish is kept as well'); ok(!log.errs.length, 'no errors ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  });

  parts.push(async () => {
    /* the download of a saved file can be canceled in the browser, and no page is told: every version saved here has to stay for a while */
    const s = await open(), { p, log } = s, old = { ...copy(LAB), pid: 'pweek', items: LAB.items.slice(0, 2) }, more = async (n) => { for (let i = 0; i < n; i++) await p.draw(); await Promise.all([p.waitForEvent('download'), p.click('#bSave')]); await p.waitForTimeout(100); await p.file(old); };
    await p.file(old); await more(3); await more(1); const l = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).map((k) => JSON.parse(localStorage.getItem('ldProject.' + k)).items.length).filter(Boolean).sort().join());
    ok(l === '2,3,5' && !log.errs.length, `saved twice, and each time the old file opened again: both versions are under My designs (${l})`);
    /* a file without a date, which every start puts in */
    const n = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).length), bare = { ...copy(LAB), pid: 'pnodate' }; bare.meta.date = ''; await p.file(bare); const a = await n(); for (let i = 0; i < 2; i++) { await p.reload(); await p.waitForTimeout(450); await p.file(bare); } ok(await n() === a, 'a file without a date makes no copies when it is opened again after a new start'); await s.ctx.close();
  });

  parts.push(async () => {
    /* a design that this browser can't draw: opened, the plan comes back; found at the start, it is moved to My designs after the second failure */
    const s = await open(), { p, log } = s, wild = { ...copy(LAB), pid: 'pwild', items: [{ id: 'unpaintable', type: 'label', x: 20, y: 20, text: 'a', size: 2 }] }, fails = () => { const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'); Object.defineProperty(Element.prototype, 'innerHTML', { ...d, set(v) { if (this.id === 'objList' && /unpaintable/.test(v)) throw new RangeError('Invalid string length'); d.set.call(this, v); } }); };
    await p.file({ ...copy(LAB), pid: 'pfine' }); await p.draw(); const n = await p.count(); await p.evaluate(fails); await p.file(wild); const t = await p.textContent('#dlgBody'), m = await p.count(), st = (await p.saved()).pid; await p.keyboard.press('Escape'); await p.keyboard.press('Control+z'); await p.waitForTimeout(150);
    ok(/could not draw that design/.test(t) && m === n && await p.count() === n - 1 && st === 'pfine' && !(await p.evaluate(() => localStorage.getItem('ldProject.pwild'))), 'a file that the browser fails to draw: a plain message, and the plan is there again with its undo steps');
    await p.goto('about:blank'); const r = await s.ctx.newPage(); await r.goto('file://' + PAGE); await r.waitForTimeout(400); await r.setInputFiles('#fileIn', { name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(wild)) }); await r.waitForFunction(() => JSON.parse(localStorage.getItem('scottDesign.v1') || '{}').pid === 'pwild'); await r.waitForTimeout(1600); await r.close();
    const start = async () => { const q = await s.ctx.newPage(); await q.addInitScript(fails); await q.goto('file://' + PAGE); await q.waitForFunction(() => document.getElementById('toast').textContent, null, { timeout: 5000 }).catch(() => {}); const v = await q.evaluate(() => [localStorage.getItem('scottDesign.drawing'), document.getElementById('toast').textContent, JSON.parse(localStorage.getItem('scottDesign.v1')).pid]); await q.evaluate(() => { const [t, ...more] = (localStorage.getItem('scottDesign.drawing') || '').split(' '); if (more.length) localStorage.setItem('scottDesign.drawing', [t - 60000, ...more].join(' ')); }); await q.close({ runBeforeUnload: true }); await p.waitForTimeout(300); return v; };
    const v = [await start(), await start(), await start()]; ok(/ 1 pwild$/.test(v[0][0]) && / 2 pwild$/.test(v[1][0]) && v[2][2] !== 'pwild' && /My designs/.test(v[2][1]), `at two starts it fails to be drawn, and the third begins with a new plan: ${v[2][1]}`); ok(!log.errs.length, 'no errors ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  });

  parts.push(async () => {
    /* the same design in two tabs: the one that was only looked at must not write its older state over what was drawn in the other */
    const s = await open(), { p, log } = s, yard = (n) => ({ ...copy(LAB), pid: 'ptabs', items: LAB.items.slice(0, n) }), n = () => p.evaluate(() => JSON.parse(localStorage.getItem('ldProject.ptabs')).items.length), all = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).map((k) => JSON.parse(localStorage.getItem('ldProject.' + k)).items.length).filter(Boolean).sort().join());
    await p.file(yard(4)); const q = await s.ctx.newPage(); q.on('pageerror', (e) => log.errs.push(String(e))); await q.goto('file://' + PAGE); await q.waitForTimeout(500); await p.bringToFront(); await p.draw(); await p.draw(); const a = await n(); await q.bringToFront();
    const file = async (d) => { await q.evaluate(() => { document.getElementById('toast').textContent = ''; }); await q.setInputFiles('#fileIn', { name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await q.waitForFunction(() => /^Opened/.test(document.getElementById('toast').textContent), null, { timeout: 20000 }).catch(() => 0); await p.waitForTimeout(150); };   // the message comes when everything is written
    for (const name of ['New design', 'My designs']) { await q.evaluate((name) => { document.querySelectorAll('#menubar [data-menu]')[0].click(); [...document.querySelectorAll('.menu button')].find((b) => b.textContent.startsWith(name)).click(); }, name); await q.waitForTimeout(100); await q.keyboard.press('Escape'); } await q.click('#bOpen'); await q.keyboard.press('Escape'); const b = await n();
    await file({ ...yard(2), pid: 'ptabs2' }); const c = await n(); await file(yard(3)); const d = await all();
    ok(a === 6 && b === 6 && c === 6 && d === '2,3,6' && /My designs/.test(await q.textContent('#toast')) && !log.errs.length, `a second tab with an older state of a design leaves the newer one alone (${a}, ${b}, ${c}; ${d}) ` + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
    /* something is drawn in both: the version of the one that goes on to another design is not in My designs any more, and gets a place of its own there; once, and only when it has something of its own */
    const s2 = await open(), t1 = s2.p, all2 = () => t1.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).map((k) => JSON.parse(localStorage.getItem('ldProject.' + k)).items.length).filter(Boolean).sort().join());
    await t1.file(yard(4)); const t2 = await s2.ctx.newPage(), t3 = await s2.ctx.newPage(); for (const t of [t2, t3]) { t.on('pageerror', (e) => s2.log.errs.push(String(e))); await t.goto('file://' + PAGE); await t.waitForTimeout(500); }
    const draw = async (t, n) => { await t.bringToFront(); await t.evaluate(() => { document.querySelector('[data-pane="pObjects"]').click(); document.querySelector('#objList [data-obj]').click(); }); for (let i = 0; i < n; i++) await t.keyboard.press('Control+d'); await t.waitForTimeout(900); };
    const other = async (t, d) => { await t.bringToFront(); await t.evaluate(() => { document.getElementById('toast').textContent = ''; }); await t.setInputFiles('#fileIn', { name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await t.waitForFunction(() => /^Opened/.test(document.getElementById('toast').textContent), null, { timeout: 20000 }).catch(() => 0); await t.waitForTimeout(150); };
    await draw(t2, 1); await draw(t1, 3); const before = await all2(); await other(t2, { ...yard(1), pid: 'pelse' }); const both = await all2(); await other(t3, { ...yard(1), pid: 'pelse' }); const still = await all2();
    ok(before === '7' && both === '1,5,7' && still === '1,5,7' && !s2.log.errs.length, `drawn in two tabs: both versions are in My designs (${before}; ${both}; ${still}) ` + s2.log.errs.slice(0, 2).join(' ')); await s2.ctx.close();
    /* the second tab only opened it (and saved it again, with the fields of what was placed in another order): no second copy */
    const s3 = await open(), v1 = s3.p; await v1.file(yard(4)); await v1.keyboard.press('Escape'); await v1.keyboard.press('k'); await v1.mouse.move(700, 460); await v1.mouse.click(700, 460); await v1.waitForTimeout(900); const v2 = await s3.ctx.newPage(); await v2.goto('file://' + PAGE); await v2.waitForTimeout(600);
    await other(v1, { ...yard(2), pid: 'pelse' }); const calm = await v1.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).map((k) => JSON.parse(localStorage.getItem('ldProject.' + k)).items.length).filter(Boolean).sort().join()); ok(calm === '2,5' && !s3.log.errs.length, `a design that is only open in a second tab is not kept twice (${calm})`); await s3.ctx.close();
  });

  parts.push(async () => {
    /* a browser that is nearly full: room for one copy of the plan on the screen, but not for two */
    const s = await open(), { p, log } = s, room = async (n) => { await p.evaluate((n) => { for (const k of Object.keys(localStorage)) if (k.startsWith('fill')) localStorage.removeItem(k); localStorage.setItem('room', 'x'.repeat(n)); }, n); await p.fill1(); await p.evaluate(() => localStorage.removeItem('room')); }, yard = (n, more) => ({ version: 3, meta: { date: '01/02' }, pid: 'ptight', site: { kind: 'custom', name: 'Miller', client: '', w: 90, h: 110, street: 'bottom', north: 0 }, wants: [], items: Array.from({ length: n }, (_, i) => ({ id: 't' + i, type: 'dshrub', x: 10 + i * 4, y: 20, r: 2 })), ...more });
    const list = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))).map((k) => [k, JSON.parse(localStorage.getItem('ldProject.' + k))]).filter(([k, d]) => d.site).map(([k, d]) => d.items.length + (d.site.img ? 'p' : '')).sort().join());
    await p.file(yard(3)); await p.draw(); await room(6e5); const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.menu('Import trace image')]); const png = await p.evaluate(() => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 900; const d = g.createImageData(900, 900); let v = 7; for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (v = (v * 16807) % 2147483647) % 256; g.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.5).split(',')[1]; });
    await ch.setFiles({ name: 'plat.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png, 'base64') }); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.draw();
    const warned = await p.waitForFunction(() => /storage is full/.test(document.getElementById('toast').textContent), null, { timeout: 9000 }).then(() => true, () => false), size = await p.evaluate(() => localStorage.getItem('scottDesign.v1').length), was = await list();
    await p.file(yard(3)); const now = await list(); ok(warned && size > 3e5 && was === '4' && now === '3,5p' && /My designs/.test(await p.textContent('#toast')), `the newest version, with a photo of ${size} letters, was only on the screen (${was}): it goes to My designs whole when its old file is opened (${now})`);
    /* the message about it: long enough to be read, also for somebody who goes on planting, and again after another message or another time */
    const says = () => p.evaluate(() => document.getElementById('toast').classList.contains('show') && /storage is full/.test(document.getElementById('toast').textContent)), until = (yes, ms) => p.waitForFunction((yes) => { const t = document.getElementById('toast'); return yes === (t.classList.contains('show') && /storage is full/.test(t.textContent)); }, yes, { timeout: ms }).then(() => true, () => false);
    await room(60); await p.draw(); await p.click('[data-libtab="living"]'); let up = 0, most = 0; for (let i = 0; i < 16 && most < 28; i++) { await p.evaluate((i) => document.querySelectorAll('#libList button')[i % 4].click(), i); for (let k = 0; k < 4; k++) { await p.waitForTimeout(250); up = await says() ? up + 1 : 0; most = Math.max(most, up); } }
    ok(most >= 28, `the message about the full storage stands while one thing after the other is picked in the library (${most / 4} s)`); await p.keyboard.press('Escape');
    await until(false, 12000); await room(3e6); await p.draw(); await p.waitForTimeout(700); const done = !(await says()); await room(60); await p.draw(); ok(done && await until(true, 9000), 'it stops once everything is kept again, and the next time is said, too');
    await p.keyboard.press('Control+y'); await p.waitForTimeout(150); ok(!(await says()) && await until(true, 14000), 'and it comes back when another message took its place');
    ok(!log.errs.length, 'no errors ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  });

  parts.push(async () => {
    /* two starts that never got the design on the screen, while the storage is full and its copy in My designs is an old one: it has to be moved there whole */
    const s = await open(), { p, log } = s; await p.file(LAB); await p.draw(); const pid = (await p.saved()).pid, stop = () => p.evaluate(() => { const pid = JSON.parse(localStorage.getItem('scottDesign.v1')).pid; localStorage.setItem('scottDesign.drawing', `${Date.now() - 60000} 2 ${pid}`); });
    await stop(); await p.evaluate((pid) => { const k = 'ldProject.' + pid, d = JSON.parse(localStorage.getItem(k)); d.items = d.items.slice(0, 1); localStorage.setItem(k, JSON.stringify(d)); }, pid); await p.fill1();
    const q = await s.ctx.newPage(); q.on('pageerror', (e) => log.errs.push(String(e))); await q.goto('file://' + PAGE); await q.waitForTimeout(500);
    const r = await q.evaluate((pid) => [JSON.parse(localStorage.getItem('ldProject.' + pid)).items.length, JSON.parse(localStorage.getItem('ldProjects'))[pid].n, document.getElementById('toast').textContent, JSON.parse(localStorage.getItem('scottDesign.v1')).items.length], pid);
    ok(r[0] === LAB.items.length + 1 && r[1] === r[0] && r[3] === 0 && /My designs/.test(r[2]) && !log.errs.length, `with a full storage the design of the stopped starts goes to My designs whole (${r[0]} items): ${r[2]}`); await s.ctx.close();
  });

  parts.push(async () => {
    /* there is no room for what was drawn last, and another design is deleted, a small one: that is not enough. What the next start opens is all there is of it, so it stays */
    const s = await open(), { p, log } = s, yard = (pid, n) => ({ version: 3, meta: { date: '01/02' }, pid, site: { kind: 'custom', name: pid, client: '', w: 90, h: 110, street: 'bottom', north: 0 }, wants: [], items: Array.from({ length: n }, (_, i) => ({ id: pid + i, type: 'dshrub', x: 10 + (i % 8) * 9, y: 20 + i, r: 2 })) });
    await p.file(yard('psmall', 2)); await p.file(yard('pyard', 30)); await p.waitForTimeout(900); await p.fill1(); await p.keyboard.press('Escape'); await p.keyboard.press('Control+a'); await p.keyboard.press('Control+d'); await p.waitForTimeout(900); const drawn = await p.count();
    await p.menu('My designs'); for (let i = 0; i < 2; i++) await p.click('#dlg [data-del="psmall"]'); await p.waitForTimeout(300); await p.reload(); await p.waitForTimeout(600); const now = await p.saved(), l = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects'))));
    ok(drawn === 60 && now.pid === 'pyard' && now.items.length === 30 && !l.includes('psmall') && !log.errs.length, `another design is deleted, and that does not make enough room: the next start still has the plan as it could be kept last (${now.items.length} of ${drawn}) ${log.errs.slice(0, 2).join(' ')}`); await s.ctx.close();
  });

  parts.push(async () => {
    /* a design is opened that needs more room than the one before it, and there is none: a start would open the one before it. That one is deleted to make room */
    for (const [much, more] of [[30, 40], [2, 60]]) {
      const s = await open(), { p, log } = s, yard = (pid, n) => ({ version: 3, meta: { date: '01/02' }, pid, site: { kind: 'custom', name: pid, client: '', w: 90, h: 110, street: 'bottom', north: 0 }, wants: [], items: Array.from({ length: n }, (_, i) => ({ id: pid + i, type: 'dshrub', x: 10 + (i % 8) * 9, y: 20 + i, r: 2 })) });
      await p.file(yard('plarge', more)); await p.file(yard('pfirst', much)); await p.fill1(); await p.menu('My designs'); await p.click('#dlg [data-open="plarge"]'); await p.waitForTimeout(300); const next = (await p.saved()).pid;
      await p.menu('My designs'); for (let i = 0; i < 2; i++) await p.click('#dlg [data-del="pfirst"]'); await p.waitForTimeout(200); await p.reload(); await p.waitForTimeout(600);
      const l = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ldProjects')))), now = (await p.saved()).pid; ok(next === 'pfirst' && !l.includes('pfirst') && l.includes('plarge') && now !== 'pfirst' && (much < 10 || now === 'plarge') && !log.errs.length, `a design that was deleted to make room does not come back with the next start (it opens ${now === 'plarge' ? 'the one that was on the screen' : now === 'pfirst' ? 'the deleted one' : 'a new plan'}) ${log.errs.slice(0, 2).join(' ')}`); await s.ctx.close();
    }
    /* there is just room for a design, but not for its line in the list: then nobody would ever find it, and it would take the room for good */
    const s = await open(), { p, log } = s, yard = (i) => ({ version: 3, meta: { date: '01/02' }, pid: 'pyard' + i, site: { kind: 'custom', name: 'Yard ' + i, client: '', w: 90, h: 110, street: 'bottom', north: 0 }, wants: [], items: [] }), lost = [];
    await p.file(yard(10)); await p.waitForTimeout(200); const size = await p.evaluate(() => localStorage.getItem('ldProject.pyard10').length); let i = 11, met = 0;
    for (let room = size + 30; room < size + 230; room += 20, i++) {
      await p.evaluate((n) => localStorage.setItem('room', 'x'.repeat(n)), room); await p.fill1(); await p.evaluate(() => localStorage.removeItem('room')); await p.file(yard(i)); await p.waitForTimeout(150);
      const r = await p.evaluate((id) => [localStorage.getItem('ldProject.' + id) !== null, id in JSON.parse(localStorage.getItem('ldProjects'))], 'pyard' + i); if (r[0] !== r[1]) lost.push(room - size); if (!r[1]) met++; await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('fill')) localStorage.removeItem(k); }); await p.menu('My designs'); await p.click('#dlg [data-close]');   // now there is room for it
    }
    ok(met > 1 && i - met > 12 && !lost.length && !log.errs.length, `when there is no room for a design in the list of My designs, its text does not stay behind (${met} of ${i - 11} had none${lost.length ? `, left behind with ${lost.join(', ')} letters of room` : ''}) ${log.errs.slice(0, 2).join(' ')}`); await s.ctx.close();
  });

  parts.push(async () => {
    const s = await open(), { p } = s; await p.file({ version: 3, meta: {}, pid: 'pbare', site: { kind: 'custom', name: 'Bare Yard', client: '', w: 90, h: 110, street: 'bottom', north: 0 }, wants: [], items: [] }); await p.waitForFunction(() => JSON.parse(localStorage.getItem('scottDesign.v1')).pid === 'pbare', null, { timeout: 15000 }); await p.close();   // or it takes the note away, for it has drawn the design
    const q = await s.ctx.newPage(); await q.goto('file://' + path.join(__dirname, 'fixtures/scott-lab.json')); await q.evaluate(() => localStorage.setItem('scottDesign.drawing', `${Date.now() - 60000} 2 pbare`)); await q.goto('file://' + PAGE); ok(await q.waitForFunction(() => /Bare Yard.*My designs/.test(document.getElementById('toast').textContent), null, { timeout: 15000 }).then(() => true, () => false), 'the same message comes for a yard with nothing drawn in it yet'); await s.ctx.close();
  });

  parts.push(async () => {
    /* a big design keeps everything, when its file is opened and at the next start */
    const s = await open(), { p, log } = s, lib = await p.evaluate(() => { document.querySelector('[data-libtab="plants"]').click(); const c = document.getElementById('libCat'); c.value = 'perennial'; c.dispatchEvent(new Event('change', { bubbles: true })); return [...document.querySelectorAll('[data-sp]')].map((e) => e.dataset.sp).slice(0, 18); });
    const ring = (n, r, cx, cy) => Array.from({ length: n }, (_, i) => [Math.round((cx + r * Math.cos(i / n * 2 * Math.PI)) * 10) / 10, Math.round((cy + r * Math.sin(i / n * 2 * Math.PI)) * 10) / 10]);
    const big = { version: 3, meta: {}, pid: 'pbig', site: { kind: 'custom', name: 'Big', client: '', w: 600, h: 600, street: 'none', north: 0, lotPts: ring(80, 300, 300, 300) }, wants: Array.from({ length: 45 }, (_, i) => ({ t: 'Wish ' + i, d: false })), est: { labor: 650, tax: 35, fee: 2000000 }, prices: { 'p:uown1': 20000000 },
      customPlants: Array.from({ length: 75 }, (_, i) => ({ id: 'uown' + i, t: 'dshrub', cn: 'Own plant ' + i, bn: '', w: 4, h: 4, sun: 'F', z: '7', c: '#5E8C3E', note: '' })),
      items: [{ id: 'house', type: 'building', pts: [[250, 250], [350, 250], [350, 330], [250, 330]], doors: Array.from({ length: 26 }, (_, i) => ({ k: 'door', e: i % 4, t: (Math.floor(i / 4) + 0.5) / 7, w: 3 })) }, { id: 'brook', type: 'stream', width: 28, smooth: true, pts: [[120, 480], [300, 500], [480, 480]] }, { id: 'bed', type: 'perennial', x: 300, y: 380, w: 60, h: 30, rot: 0, form: 'rect', sp: lib[0], mix: lib.map((sp) => ({ sp, w: 5 })) },
        ...Array.from({ length: 74 }, (_, i) => ({ id: 'own' + i, type: 'dshrub', x: 120 + i * 5, y: 200, r: 2, sp: 'uown' + (i + 1) })), ...Array.from({ length: 3000 }, (_, i) => ({ id: 'b' + i, type: 'label', x: 100 + (i % 75) * 5, y: 410 + Math.floor(i / 75) * 2, text: 'a', size: 1 }))] };
    const has = (q) => q.evaluate(() => { const d = JSON.parse(localStorage.getItem('scottDesign.v1')), of = (id) => d.items.find((i) => i.id === id); return [d.items.length, d.customPlants.length, (of('bed').mix || []).length, d.wants.length, (d.site.lotPts || []).length, (of('house').doors || []).length, of('own73').sp, of('brook').width, d.est.labor, d.est.tax, d.est.fee, d.prices['p:uown1']].join(); }), all = [3077, 75, 18, 45, 80, 26, 'uown74', 28, 650, 35, 2000000, 20000000].join();
    await p.file(big); const a = await has(p), q = await s.ctx.newPage(); await q.goto('file://' + PAGE); await q.waitForTimeout(600); const c = await has(q);
    await q.click('[data-pane="pObjects"]'); const list = await q.evaluate(() => [document.querySelectorAll('#objList [data-obj]').length, document.getElementById('objList').textContent.replace(/\s+/g, ' ')]); ok(list[0] === 1000 && /and 2,077 more under these/.test(list[1]), `its list of layers shows the top 1,000 (${list[0]})`);
    ok(lib.length === 18 && a === all && c === all && !log.errs.length, `a big design keeps all its items, own plants, plants in a bed, wishes, corners, doors, widths and prices, also at the next start (${a}; ${c}) ` + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  });

  await Promise.all([false, true].map(async (own) => {
    /* things placed with the tools: the schedule and the cost are the same at the next start. (A lawn was once missing in both, and on the sheet, until then.) */
    const same = (L) => JSON.stringify(L.map((x) => Object.entries(x).sort()));   // whatever the order of the fields
    const s = await open(), { p, log } = s, where = own ? 'an own yard' : 'the lab', read = (q) => q.evaluate(() => { const t = {}; for (const [k, id] of [['pSched', 'sched'], ['pCost', 'cost']]) { document.querySelector(`[data-pane="${k}"]`).click(); t[k] = document.getElementById(id).innerText.replace(/\s+/g, ' ') + [...document.querySelectorAll(`#${id} input`)].map((e) => e.value).join(); } return t; });
    if (own) await p.file({ version: 3, meta: {}, wants: [], site: { kind: 'custom', name: 'Yard', client: '', w: 120, h: 110, street: 'bottom', north: 0 }, items: [{ id: 'sofa', type: 'sofa', x: 60, y: 55, w: 7, h: 3, rot: 270 }] });
    const box = await p.locator('#plan').boundingBox(), mid = [720, 470]; await p.keyboard.press('Escape'); await p.keyboard.press('l'); await p.mouse.move(mid[0] - 60, mid[1] - 160); await p.mouse.click(mid[0] - 60, mid[1] - 160); await p.waitForTimeout(150); await p.keyboard.press('Escape'); const lawn = await read(p);
    let i = 0; for (const k of ['p', 'k', '1', '2', '3', '4', '5', '6', '7', 'g', 's', 'y']) { await p.keyboard.press('Escape'); await p.keyboard.press(k); await p.mouse.click(mid[0] - 150 + (i % 4) * 80, mid[1] - 60 + Math.floor(i / 4) * 80); i++; await p.waitForTimeout(60); } await p.keyboard.press('Escape');
    if (own) { await p.evaluate(() => { document.querySelector('[data-pane="pObjects"]').click(); document.querySelector('#objList [data-obj="sofa"]').click(); }); const flip = (name) => p.evaluate((name) => { const m = [...document.querySelectorAll('#menubar [data-menu]')].find((q) => q.textContent.trim() === 'Arrange'); m.click(); [...document.querySelectorAll('.menu button')].find((q) => q.textContent.startsWith(name)).click(); }, name); await flip('Flip left'); await flip('Flip top'); }
    await p.waitForTimeout(900); const was = await p.saved(), now = await read(p), q = await s.ctx.newPage(); await q.goto('file://' + PAGE); await q.waitForTimeout(600); const then = await read(q), is = await q.evaluate(() => JSON.parse(localStorage.getItem('scottDesign.v1')));
    ok(/Bermudagrass/.test(lawn.pSched) && /Bermudagrass/.test(lawn.pCost) && box.width > 0, `${where}: a lawn is in the schedule and in the cost as soon as it is placed`);
    ok(was.items.length === (own ? 14 : 13) && now.pSched === then.pSched && now.pCost === then.pCost && same(was.items) === same(is.items) && (!own || was.items.find((q) => q.id === 'sofa').rot === 90) && !log.errs.length, `${where}: thirteen things placed with the tools are the same at the next start, in the plan, the schedule and the cost (${was.items.length}) ` + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  }));

  parts.push(async () => {
    /* sizes at the end of what can be typed: what Properties accepts is there again at the next start. A photo on a big lot and long names as well */
    const kinds = ['gate', 'path', 'stream', 'dim', 'callout', 'label', 'patio', 'dtree', 'spray', 'spot', 'valve', 'xfmr', 'marker'], line = ['path', 'stream', 'dim', 'callout'], name = 'Arkansas River Valley Community College Demonstration Garden, Phase 2, east side', ring = Array.from({ length: 700 }, (_, i) => [Math.round((1500 + 300 * Math.cos(i / 700 * 2 * Math.PI)) * 10) / 10, Math.round((1500 + 300 * Math.sin(i / 700 * 2 * Math.PI)) * 10) / 10]);
    const s = await open(), { p, log } = s; await p.file({ version: 3, meta: {}, pid: 'psizes', wants: [], prices: Object.fromEntries(Array.from({ length: 900 }, (_, i) => ['p:u' + i, i])), site: { kind: 'custom', name, client: name, w: 2000, h: 2000, street: 'bottom', north: 0, img: { src: 'data:image/jpeg;base64,' + 'A'.repeat(400), x: -2690.8, y: -350, w: 6701.5, h: 5026.2, op: 0.6 } },
      items: [...kinds.map((type, i) => Object.assign({ id: type, type }, line.includes(type) ? { pts: [[100 + i * 40, 100], [120 + i * 40, 110]] } : { x: 100 + i * 40, y: 200 })), { id: 'ring', type: 'lawnShape', pts: ring }] });
    const typed = await p.evaluate(async (kinds) => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let n = 0; for (const id of kinds) { document.querySelector('[data-pane="pObjects"]').click(); await wait(30); document.querySelector(`#objList [data-obj="${id}"]`).click(); document.querySelector('[data-pane="pProps"]').click(); await wait(30);
      for (const f of [...document.querySelectorAll('#props input[type="number"][data-f]')].map((e) => e.dataset.f).filter((f) => f !== 'x' && f !== 'y')) { const e = document.querySelector(`#props input[data-f="${f}"]`); e.focus(); e.value = '99999'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); n++; await wait(20); } } return n; }, kinds);
    await p.waitForTimeout(900); const was = await p.saved(), q = await s.ctx.newPage(); await q.goto('file://' + PAGE); await q.waitForTimeout(900); const now = await q.evaluate(() => JSON.parse(localStorage.getItem('scottDesign.v1'))), diff = was.items.filter((i) => JSON.stringify(i) !== JSON.stringify(now.items.find((j) => j.id === i.id))).map((i) => i.id);
    ok(typed > 20 && !diff.length && was.items.find((i) => i.id === 'gate').w === 40, `the largest sizes that Properties takes are there again at the next start (${typed} fields) ${diff.join(' ')}`);
    ok(now.items.find((i) => i.id === 'ring').pts.length === 700 && now.site.name === name && now.site.client === name && now.site.img.x === -2690.8 && now.site.img.w === 6701.5 && Object.keys(now.prices).length === 900 && !log.errs.length, 'and so are names of 80 letters, a photo that reaches far over a big lot, a lawn with 700 corners and 900 prices ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  });

  await Promise.all([0, 1, 2].map(async () => { while (parts.length) await parts.shift()(); }));   // three at a time

  /* 5. a design that is too much for the browser: it is opened only after a question, and one that stopped the program does not come back at every start */
  {
    const s = await open(), { p, log } = s, wild = { version: 3, meta: {}, items: Array.from({ length: 6 }, (_, k) => ({ id: 'w' + k, type: 'wall', style: 'stone', pts: Array.from({ length: 100 }, (_, i) => [i % 2 ? 4000 : -2000, -2000 + i * 60 + k]) })) };
    await p.file(LAB); await p.file(wild); ok(/miles of walls.*stop the browser/.test(await p.textContent('#dlgBody')) && await p.count() === LAB.items.length, 'a file with hundreds of miles of walls is not drawn without a question, and the plan stays');
    await p.keyboard.press('Escape'); await p.file({ version: 3, meta: {}, items: Array.from({ length: 5200 }, (_, i) => ({ id: 'l' + i, type: 'label', x: 5 + i % 70, y: 5 + Math.floor(i / 70), text: 'a', size: 1 })) }); ok(/5,200 things in it.*stop the browser/.test(await p.textContent('#dlgBody')) && await p.count() === LAB.items.length, 'nor one with thousands of things'); await p.keyboard.press('Escape');
    const rows = { version: 3, meta: {}, pid: 'prows', site: { kind: 'custom', name: 'Field', client: '', w: 2000, h: 2000, street: 'none', north: 0 }, wants: [], items: Array.from({ length: 120 }, (_, i) => ({ id: 'f' + i, type: 'fence', style: 'chain', pts: [[50, 20 + i * 16], [1950, 20 + i * 16]] })) };
    await p.file(rows); await p.evaluate(() => { const t = document.getElementById('toast'); window.__toasts = []; new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); }); await p.click('#bAnyway'); await p.waitForFunction(() => /^Opened/.test(document.getElementById('toast').textContent), null, { timeout: 40000 }); ok(/Drawing the design/.test(await p.evaluate(() => window.__toasts.join())), 'after the question it says that it is drawing'); await p.waitForFunction(() => /^Opened/.test(document.getElementById('toast').textContent), null, { timeout: 40000 }); ok(await p.count() === 120, 'a field with 43 miles of rows, which can be drawn here, opens after that question'); await p.waitForTimeout(1500); await p.file(LAB); await p.waitForTimeout(1300);
    const mark = (ago, k, pid) => p.evaluate(([ago, k, pid]) => { if (ago) localStorage.setItem('scottDesign.drawing', `${Date.now() - ago} ${k} ${pid || JSON.parse(localStorage.getItem('scottDesign.v1')).pid}`); return localStorage.getItem('scottDesign.drawing'); }, [ago, k, pid]), again = async (ago, k, pid) => { const q = await s.ctx.newPage(); q.on('pageerror', (e) => log.errs.push(String(e))); await mark(ago, k, pid); await q.goto('file://' + PAGE); await q.waitForTimeout(500); const r = [parseInt(await q.textContent('#sbCount'), 10), await q.textContent('#toast')]; await q.waitForTimeout(1500); r.push(await mark()); return [q, r]; };
    await p.waitForTimeout(1500); ok(await mark() === null, 'once a design is on the screen, nothing is noted');
    const [a, r1] = await again(3000, 2); ok(r1[0] === LAB.items.length && r1[2] === null, `tabs opened while the first still draws show the design as usual (${r1[0]} items)`); await a.close();
    const [d, r4] = await again(60000, 1); ok(r4[0] === LAB.items.length && r4[2] === null, `after a tab that was closed in its first second the design comes back as usual (${r4[0]} items)`); await d.close();
    const h = await s.ctx.newPage(); await h.addInitScript(() => { Object.defineProperty(document, 'hidden', { get: () => true }); window.requestAnimationFrame = () => 0; }); await h.goto('file://' + PAGE); await h.waitForTimeout(1800); ok(await mark() === null, 'a tab opened in the background leaves no note behind'); await h.close();
    const [e, r3] = await again(60000, 2, 'pother'); ok(r3[0] === LAB.items.length && r3[2] === null, 'a note about another design changes nothing'); await e.close();
    const [c, r2] = await again(60000, 2); ok(r2[0] === 0 && /Scott Residence.*My designs/.test(r2[1]) && r2[2] === null, `after two starts that never finished comes a new plan: ${r2[1]}`);
    await c.evaluate(() => { document.querySelectorAll('#menubar [data-menu]')[0].click(); [...document.querySelectorAll('.menu button')].find((q) => q.textContent.startsWith('My designs')).click(); }); await c.click(`#dlgBody tr:has-text("${LAB.items.length} items") [data-open]`); await c.waitForTimeout(400);
    ok(parseInt(await c.textContent('#sbCount'), 10) === LAB.items.length && !log.errs.length, 'and the design opens from My designs ' + log.errs.slice(0, 2).join(' ')); await c.waitForTimeout(1300);
    const [g, r5] = await again(3000, 3); ok(r5[0] === 0 && /My designs/.test(r5[1]) && r5[2] === null, 'somebody who starts again at once each time has the new plan after the third'); await g.close(); await s.ctx.close();
  }

  /* 6. a spreadsheet takes a text that begins with = + - or @ for a formula */
  {
    const s = await open(), { p, log } = s, d = copy(LAB), csv = async () => { await p.click('[data-pane="pCost"]'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-cost="csv"]')]); return fs.readFileSync(await dl.path(), 'utf8').replace(/^\uFEFF/, '').split('\r\n').map((l) => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1])); };
    await p.file(d); const plain = (await csv()).flat(); ok(plain.length > 60 && !plain.some((c) => /^'/.test(c)), `the spreadsheet of an ordinary design is as it was (${plain.length} cells)`);
    d.pid = 'pformula'; d.site = { kind: 'custom', name: '=HYPERLINK("https://example.org/","Miller")', client: '=1+41', w: 82, h: 111, street: 'bottom', north: 0, streetName: '' }; d.meta = { name: '+2*21', section: '', date: '@SUM(20,22)' };
    d.customPlants = [{ id: 'uone', t: 'dtree', cn: '-1+43', bn: 'x', w: 20, h: 20, sun: 'F', z: '7', c: '#5E8C3E' }]; d.items = [{ id: 'a', type: 'dtree', x: 20, y: 20, r: 10, sp: 'uone' }];
    await p.file(d); const cells = (await csv()).flat(), odd = cells.filter((c) => /^\s*[=+@-]/.test(c));
    ok(!odd.length && ["'=1+41", "'+2*21", "'@SUM(20,22)", "'-1+43"].every((c) => cells.includes(c)), 'names that begin like a formula stay text in the spreadsheet ' + odd.join(' '));
    ok(!log.errs.length, 'no errors ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  }

  /* 7. the file with all designs of the Windows program (designs.json), which it puts into Downloads when it can only open in the browser */
  {
    const s = await open(), { p, log } = s, own = { version: 3, meta: { name: '' }, pid: 'pmiller', wants: [], site: { kind: 'custom', name: 'Miller yard' + X('miller', 30), client: '', w: 120, h: 110, street: 'bottom', north: 0 }, items: [{ id: 'sofa', type: 'sofa', x: 60, y: 55, w: 7, h: 3, rot: 0 }] };
    const mine = () => p.evaluate(() => Object.entries(JSON.parse(localStorage.ldProjects)).map(([k, v]) => [k, v.n, JSON.parse(localStorage['ldProject.' + k]).items.length])), toast = () => p.textContent('#toast');
    await p.file(LAB); await p.draw(); const drawn = await p.count(), before = (await mine()).length, blank = { version: 3, pid: 'pblank', meta: { name: '', section: '', date: '1/2' }, items: [], wants: await p.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k, v]) => /^ldProject\./.test(k) && !JSON.parse(v).items.length)[1]).wants) };
    const all = { changes: 40, kept: { 'verdantStudio.changes': '40', 'scottDesign.v1': JSON.stringify(own), 'ldProject.pmiller': JSON.stringify(own), ['ldProject.' + LAB.pid]: JSON.stringify({ ...LAB, items: LAB.items.slice(1) }), 'ldProject.pblank': JSON.stringify(blank), 'ldProject.pbad': '{"items', ldProjects: JSON.stringify({ pmiller: { name: 'Miller yard', kind: 'custom', t: 1700000000000, n: 1, by: '' } }) } };
    await p.file(all); let list = await mine(); ok(/2 designs added to My designs, 1 could not be/.test(await toast()) && await p.isVisible('#dlg[open] [data-open="pmiller"]') && list.length === before + 2, `the file with all designs of the Windows program: they come into My designs (${await toast()})`);
    ok(await p.count() === drawn && (await p.saved()).pid === LAB.pid && list.filter((x) => x[2] === LAB.items.length - 1).length === 1 && list.filter((x) => x[2] === drawn).length === 1 && !list.some((x) => x[0] === 'pblank'), 'the plan on the screen stays, the other version of it has a place of its own, and an untouched plan is left out');
    ok((await p.textContent('#dlgBody')).includes('Nov 14') || (await p.textContent('#dlgBody')).includes('Nov 15'), 'with the day it was drawn'); await p.file(all); ok(/^1 design could not be added$/.test(await toast()) && (await mine()).length === before + 2, 'the same file again adds nothing');
    await p.click('#dlg [data-open="pmiller"]'); await p.waitForTimeout(300); await p.draw(); delete all.kept['ldProject.pbad']; await p.file(all); ok(/all here already/.test(await toast()) && (await mine()).length === before + 2 && (await mine()).find((x) => x[0] === 'pmiller')[2] === 2, 'nor when one of them was drawn on here meanwhile');
    const there = JSON.parse(all.kept['ldProject.pmiller']); there.items.push({ ...there.items[0], id: 'sofa2', x: 40 }); all.kept['scottDesign.v1'] = all.kept['ldProject.pmiller'] = JSON.stringify(there); await p.file(all); list = await mine(); const his = (await p.evaluate(() => Object.keys(localStorage).find((k) => /^ldProject\./.test(k) && JSON.parse(localStorage[k]).items.some((i) => i.id === 'sofa2')))).slice(10); ok(/^1 design added/.test(await toast()) && list.length === before + 3, 'drawn on in both places: the version of the program gets a place of its own');
    await p.click(`#dlg [data-open="${his}"]`); await p.waitForTimeout(300); await p.draw(); await p.file(all); ok(/all here already/.test(await toast()) && (await mine()).length === before + 3, `and when that one was drawn on, too, the same file still adds nothing (${await toast()})`);
    const late = { ...there, pid: 'plate', site: { ...there.site, name: 'Late' } }; await p.file({ changes: 1, kept: { 'ldProject.plate': JSON.stringify(late), 'scottDesign.v1': JSON.stringify({ ...late, items: [...late.items, { ...late.items[0], id: 'sofa3', x: 20 }] }) } }); list = await mine();
    ok(/^1 design added/.test(await toast()) && list.length === before + 4 && list.find((x) => x[0] === 'plate')[2] === late.items.length + 1, `the plan that was on the screen comes once, as it was there, and not as it was in My designs a moment before (${await toast()})`);
    await p.fill1(); await p.file({ changes: 1, kept: { ...all.kept, 'ldProject.plast': JSON.stringify({ ...there, pid: 'plast', site: { ...there.site, name: 'Last' } }), 'scottDesign.v1': JSON.stringify({ ...there, pid: 'plast', site: { ...there.site, name: 'Last' } }) } }); ok(/^1 design could not be added$/.test(await toast()), `no room for one of them, which was on the screen of the program: it counts once (${await toast()})`); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('fill')) localStorage.removeItem(k); });
    await p.file({ changes: 41, kept: { ldProjects: '{}', 'scottDesign.v1': JSON.stringify({ ...own, pid: 'pscreen', site: { ...own.site, name: 'Only on the screen' } }) } }); ok(/^1 design added/.test(await toast()) && (await mine()).some((x) => x[0] === 'pscreen'), 'the plan that was on the screen comes too, when a full storage kept it nowhere else');
    await p.file({ kept: { ldProjects: '[' } }); ok(await p.isVisible('#dlgBody .err') && !log.errs.length && await quiet(s), 'a broken one gets the message of the Open window, and nothing in it runs ' + log.errs.slice(0, 2).join(' ')); await s.ctx.close();
  }

  /* 8. the file is passed on by itself, so it has the licenses of the parts by others in it */
  const html = fs.readFileSync(PAGE, 'utf8'), head = html.slice(0, html.indexOf('</style>')).replace(/base64,[A-Za-z0-9+/=]+/g, ''), folder = path.resolve(__dirname, '../src/vendor');
  for (const f of fs.readdirSync(folder).filter((f) => /^LICENSE/.test(f))) { const lines = fs.readFileSync(path.join(folder, f), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean), part = f === 'LICENSE-jspdf.txt' ? html : head; const gone = lines.filter((l) => !part.includes(l) && !/^(Copyright|\(c\))/.test(l)); ok(!gone.length, `the program file holds ${f} ${gone.slice(0, 2).join(' | ')}`); }
  await b.close();
})();
