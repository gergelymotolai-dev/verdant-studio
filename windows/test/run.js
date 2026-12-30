/* Tests dist/VerdantStudio.exe without a Windows computer: the real .exe runs under Wine, and a stand-in for Microsoft Edge WebView2 (engine.cpp) hands everything it asks for to this script, which plays
 * the browser with a real Chromium. So the window, the dialogs, the files, the start and the end are those of the .exe, and the page is the page. What it cannot show is where the real engine or a real
 * Windows does something else than Microsoft describes.
 *
 *     node windows/test/run.js [FOLDER]       needs Linux with wine64, Xvfb, ImageMagick, mingw-w64 and strace, root (for the small drives), and Playwright like the other tests. FOLDER (default test-output/windows) takes the pictures and Wine's files
 *     ONLY=save,close node windows/test/run.js [FOLDER]       only these parts. Several can run side by side, each with a FOLDER of its own */
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), net = require('net'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'), OUT = path.resolve(process.argv[2] || path.join(ROOT, 'test-output/windows')), RUN = path.join(OUT, `run-${Date.now()}`);
const VERSION = /^VERSION = "(.+)"/m.exec(fs.readFileSync(path.join(ROOT, 'scripts/build_exe.py'), 'utf8'))[1];
const PAGE = path.join(ROOT, 'dist/verdant-studio.html'), HOME = 'https://verdant-studio.localhost/';
const PREFIX = process.env.PREFIX || path.join(OUT, 'wine'), C = path.join(PREFIX, 'drive_c'), WINE = fs.existsSync('/usr/lib/wine/wine64') ? '/usr/lib/wine/wine64' : 'wine64';
const ok = (c, m) => { if (!c) process.exitCode = 1; console.log((c ? '[windows] ok: ' : '[windows] FAIL: ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), b64 = (s) => Buffer.from(s, 'utf8').toString('base64'), un64 = (s) => Buffer.from(s || '', 'base64');
const until = async (f, ms = 15000, step = 60) => { for (const end = Date.now() + ms; ;) { let v; try { v = await f(); } catch (e) { if (e.code !== 'ENOENT' || Date.now() > end) throw e; } if (v || Date.now() > end) return v; await sleep(step); } };   // a file that is just being exchanged for its new version is not there for a moment
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
const ENV = { HOME: process.env.HOME, PATH: process.env.PATH, LANG: 'C.UTF-8', WINEPREFIX: PREFIX, WINEDEBUG: '-all', WINEDLLOVERRIDES: 'mscoree,mshtml=' };   // nothing else: Wine stumbles over some variables
let SCREEN = '';
const wine = (args, more) => execFileSync(WINE, args, { env: { ...ENV, DISPLAY: SCREEN, ...more }, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] });
const hand = (...a) => { try { return wine(['C:\\hand.exe', ...a.map(String)]); } catch (e) { if (/^(press|name)$/.test(a[0])) ok(false, `the hand could not ${a.join(' ')} (${e.status})`); return ''; } };
const handLater = (...a) => new Promise((r) => { const q = spawn(WINE, ['C:\\hand.exe', ...a.map(String)], { env: { ...ENV, DISPLAY: SCREEN }, stdio: ['ignore', 'pipe', 'ignore'] }); let t = ''; q.stdout.on('data', (d) => { t += d; }); q.on('close', () => r(t.trim())); });   // while the page has to answer
const post = (message, wp = 0, lp = 0) => hand('post', message, wp, lp), send = (message, wp = 0, lp = 0) => handLater('send', message, wp, lp);
const CLOSE = 0x10, SHUTDOWN = 0x11, OFF = 0x16, COMMAND = 0x112, TIMER = 0x113, SLOW = 1;   // window messages, and a timer of main.cpp
const look = () => hand('look').split(/\r?\n/).filter(Boolean).map((l) => { const [cls, on, rect, state, title, ...texts] = l.split(' | '); return { cls, on: on === 'on', rect: rect.split(' ').map(Number), state, title, texts: texts.join(' | ') }; });
const mainWindow = () => look().find((w) => w.cls === 'VerdantStudioWindow'), dialog = () => look().find((w) => w.cls === '#32770');
const question = async (re, ms = 10000) => {
  const d = await until(() => { const q = dialog(); return q && re.test(q.texts) && q; }, ms, 150);
  if (!d) console.log(`[windows]   no question like ${re}, but ${look().map((w) => `${w.cls} “${w.title}” ${w.texts}`).join(' / ') || 'nothing'}`);
  return d;
};
const saveWindow = () => until(() => { const d = dialog(); return d && /File name|Save/i.test(d.title + d.texts) && d; }, 10000, 150);
const USER = () => fs.readdirSync(path.join(C, 'users')).find((u) => fs.existsSync(path.join(C, 'users', u, 'AppData')));
const DATA = () => path.join(C, 'users', USER(), 'AppData/Local/Verdant Studio');   // where the program keeps its things
let moved = 0;
const asNew = () => { if (fs.existsSync(DATA())) fs.renameSync(DATA(), `${DATA()} before ${path.basename(RUN)}-${++moved}`); };   // as on a computer that has never seen it
const KEY = 'Software\\Microsoft\\EdgeUpdate\\ClientState\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
const engineAt = (dir, root = 'HKLM') => { for (const r of ['HKLM', 'HKCU']) wine(['reg', 'add', `${r}\\${KEY}`, '/v', 'EBWebView', '/t', 'REG_SZ', '/d', r === root ? dir : 'C:\\none here', '/f', '/reg:32']); };   // HKLM, the 32-bit part: for the whole computer, as Windows has it. HKCU: somebody without administrator rights has installed it
const homeAt = (dir = '%USERPROFILE%\\AppData\\Local') => wine(['reg', 'add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', 'Local AppData', '/t', 'REG_EXPAND_SZ', '/d', dir, '/f']);   // %LOCALAPPDATA%
const processes = (re, also = '') => fs.readdirSync('/proc').filter((n) => { try { const c = /^\d+$/.test(n) && fs.readFileSync(`/proc/${n}/cmdline`, 'latin1'); return c && re.test(c) && fs.readFileSync(`/proc/${n}/environ`, 'latin1').includes(also); } catch (e) { return false; } }).map(Number);

/* the browser's side of chrome.webview, put in before the script of the .exe */
const SHIM = `(() => { const heard = []; window.chrome = window.chrome || {};
  window.chrome.webview = { postMessage: (s) => window.__say(String(s)), postMessageWithAdditionalObjects: (s, files) => window.__say(String(s), [...files].map((f) => f.name)), addEventListener: (t, f) => { if (t === 'message') heard.push(f); } };
  window.__hear = (s) => heard.forEach((f) => f({ data: s }));
  addEventListener('DOMContentLoaded', () => { const t = document.querySelector('title'), tell = () => window.__title(document.title); tell(); if (t) new MutationObserver(tell).observe(t, { childList: true, characterData: true, subtree: true }); }); })();`;

/* One run of the program: everything the .exe says to its engine is in .log, with “said …” for the messages of the page; .page is the page it shows. Options: store (the folder of Chromium of an earlier run),
 * beside (while another one is still there), ends (with its last window the processes of the engine end, and what was only in their memory), tour (the tutorial stays), dead (the page cannot be loaded), late (it does not come until go()), hold (this address does not come before the program has ended), deaf (it does not hear that the program or Windows ends), stays
 * (the processes of the engine do not end), admin. Without a store it is the first start on this computer */
class Program {
  constructor(name, options = {}) { Object.assign(this, { name, log: [], net: [], posts: [], errors: [], todo: [], fallen: [], loads: 0, asked: new Map(), n: 0, bounds: null, exit: null, options, store: options.store || path.join(RUN, `web-${name}`) }); }
  async start(args = [], env = {}) {
    if (!this.options.store && !this.options.beside) asNew();
    this.server = net.createServer((s) => this.connect(s)); await new Promise((r) => this.server.listen(0, '127.0.0.1', r));
    this.env = { ENGINE_PORT: String(this.server.address().port), ...env }; this.t0 = Date.now();
    this.proc = this.launch(args); this.proc.on('exit', (code) => { this.exit = { code, ms: Date.now() - (this.closedAt || this.t0) }; });
    return this;
  }
  launch(args = []) { return spawn(WINE, [...(this.options.admin ? [] : ['C:\\hand.exe', 'plain']), this.exe || 'C:\\VerdantStudio.exe', ...args], { env: { ...ENV, DISPLAY: SCREEN, ...this.env }, stdio: 'ignore' }); }
  twice(args) { return new Promise((r) => this.launch(args).on('exit', r)); }   // started once more
  connect(s) {
    this.socket = s; let rest = '';
    s.setEncoding('latin1'); s.on('error', () => {});
    s.on('data', (d) => { rest += d; for (let i; (i = rest.indexOf('\n')) >= 0;) { const l = rest.slice(0, i); rest = rest.slice(i + 1); this.line(l); } });
  }
  put(s) { if (this.socket && !this.socket.destroyed) this.socket.write(s + '\n'); }
  ask(kind, ...v) { const id = ++this.n; return new Promise((r) => { this.asked.set(`${kind} ${id}`, r); this.put([kind === 'response' ? 'request' : 'starting', id, ...v].join(' ')); }); }
  count(word) { return this.log.filter((l) => l.split(' ')[0] === word).length; }
  line(l) {
    const [k, ...v] = l.split(' '); this.log.push(k === 'response' || k === 'script' ? `${k} ${v[0]} …` : l);
    if (k === 'todo') this.todo.push(v.join(' '));
    if (k === 'script') this.script = un64(v[0]).toString();
    if (k === 'bounds') { this.bounds = v.map(Number); this.fit(); }
    if (k === 'goto') this.go(v[0]);
    if (k === 'post') { const t = un64(v[0]).toString(); this.posts.push(t); if (this.page && !(this.options.deaf && /^(leave|keep)$/.test(t))) this.page.evaluate((s) => window.__hear(s), t).catch(() => {}); }
    if (k === 'response' || k === 'started') { const r = this.asked.get(`${k} ${v[0]}`); this.asked.delete(`${k} ${v[0]}`); if (r) r(v.slice(1)); }
    if (k === 'close') {
      this.closedAt = Date.now(); this.atClose = this.page ? this.page.evaluate(() => JSON.stringify({ ...localStorage })).catch(() => null) : null;
      if (this.options.ends && this.ctx) { const c = this.ctx; this.ctx = this.page = null; this.over = Promise.resolve(this.atClose).then(() => c.close()).catch(() => {}); }
      const mine = this.count('environment'); if (!this.options.stays) setTimeout(() => setImmediate(() => { if (this.count('environment') === mine) this.put('exited'); }), 150);   // not to an engine that has come after it. When something has held node up, this timer goes off before the lines that wait are read: setImmediate lets them come first
    }
  }
  fit() {   // the page gets the size that the .exe gives it; one after the other, or the first of two can win
    this.fitting = (this.fitting || Promise.resolve()).then(() => { const b = this.bounds; if (this.page && b && b[2] > b[0] && b[3] > b[1]) return this.page.setViewportSize({ width: b[2] - b[0], height: b[3] - b[1] }).catch(() => {}); });
    return this.fitting;
  }
  arguments() { return un64(this.log.find((l) => l.startsWith('environment')).split(' ')[5]).toString(); }   // what the .exe wants the engine to be started with
  async go(url) {
    if (this.options.dead) { this.put('completed 0'); return; }
    if (this.options.late) return;
    if (!this.ctx) {
      await this.over;
      this.ctx = await chromium.launchPersistentContext(this.store, { viewport: { width: 1200, height: 800 }, args: ['--host-resolver-rules=MAP * ~NOTFOUND', ...this.arguments().split(' ')] });
      await this.ctx.exposeBinding('__say', (src, s, files) => { const x = s.startsWith('save ') && this.x; if (x) this.x = ''; if (x === 'before') this.put('key 115 2'); this.log.push('said ' + s.slice(0, 40)); this.put(['message', b64(s), ...(files ? [b64(HOME), ...files.map((f) => b64((this.paths || {})[f] || ''))] : [])].join(' ')); if (x === 'after') this.put('key 115 2'); });   // .paths: where the files lie that the test chooses in the page; only the engine knows it
      await this.ctx.exposeBinding('__title', (src, s) => { this.put('title ' + b64(s)); });
      await this.ctx.addInitScript(SHIM + '\n' + this.script);   // one after the other, so in one piece
      if (!this.options.tour) await this.ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => { const b = document.querySelector('[data-tour="skip"]'); if (b) b.click(); }));
      await this.ctx.route('**/*', async (route) => {
        const q = route.request(), u = q.url(); if (this.options.hold === u) return;   // it stays unanswered
        if (q.isNavigationRequest() && !(await this.ask('started', b64(u)))[0].startsWith('1')) { this.net.push('refused ' + u); return route.fulfill({ status: 204 }); }   // the page that is there stays
        const [code, head, body] = await this.ask('response', b64(u));
        if (code === '0') { this.net.push('unanswered ' + u); return route.abort(); }
        this.net.push(`${code} ${u}`);
        return route.fulfill({ status: Number(code), headers: Object.fromEntries(un64(head).toString().split('\r\n').map((h) => h.split(/: (.*)/).slice(0, 2))), body: un64(body) });
      });
      this.page = null;
    }
    const life = this.count('environment'); if (this.page && this.life !== life) { const old = this.page; this.fallen.push(old); this.page = null; old.close().catch(() => {}); }   // every engine has a page of its own, and the news of the old one are not for the new one
    if (!this.page) {
      this.life = life; const p = this.ctx.pages().find((q) => !this.fallen.includes(q)) || await this.ctx.newPage();
      p.setDefaultTimeout(60000);
      p.on('pageerror', (e) => this.errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/copy/.test(m.location().url)) this.errors.push(m.text()); });   // that there is no copy yet is no error
      p.on('load', () => { if (p !== this.page) return; this.put('completed 1'); if (p.url() === HOME) this.loads++; });
      this.page = p; await this.fit();
    }
    const p = this.page; await p.goto(url, { waitUntil: 'commit' }).catch((e) => { if (p === this.page) { this.errors.push(e.message); this.put('completed 0'); } });
  }
  /* the process that draws the page crashes, without a last word to the page (1), or the whole engine (0) */
  async fall(kind, exitedFirst = false) {
    const p = this.page, cdp = await this.ctx.newCDPSession(p), down = new Promise((r) => p.once('crash', r));
    this.fallen.push(p); this.page = null; cdp.send('Page.crash').catch(() => {}); await down; const both = kind === 0 ? ['exited', 'failed 0'] : [`failed ${kind}`]; for (const l of exitedFirst ? both : both.reverse()) this.put(l);   // the real one raises both events, in no fixed order
  }
  /* until the page is there (the second time after a crash) and the window has its title */
  async up(times = 1) { if (!await until(() => this.loads >= times, 90000) || !this.page) throw new Error(`the page did not come. On the screen: ${(dialog() || {}).texts}`); await this.page.waitForSelector('#plan svg, svg#plan'); await until(() => /· Verdant Studio/.test((mainWindow() || {}).title)); return this; }
  async frame(file) {   // the page goes into the window of the .exe
    const png = path.join(RUN, file + '-page.png'), raw = path.join(RUN, file + '.bgra'), n = this.count('framed');
    await this.page.screenshot({ path: png }); execFileSync('convert', [png, '-depth', '8', `BGRA:${raw}`]);
    const [w, h] = execFileSync('identify', ['-format', '%w %h', png], { encoding: 'utf8' }).split(' ');
    this.put(`frame ${b64('Z:' + raw.replace(/\//g, '\\'))} ${w} ${h}`); await until(() => this.count('framed') > n, 5000); await sleep(300);
  }
  async picture(file) { await this.frame(file); photo(file); }
  gone(ms = 15000) { return until(() => this.exit, ms); }
  fine() { ok(!this.todo.length && !this.errors.length, `no call to the engine goes wrong, and the page has no errors ${[...this.todo, ...this.errors].slice(0, 3)}`); }
  async end() {
    if (!this.exit) { post(CLOSE); await this.gone(); }
    if (!this.exit) { ok(false, `${this.name}: it did not end by itself`); hand('kill'); await this.gone(); }
    await sleep(60); if (this.todo.length || this.errors.length) ok(false, `${this.name}: wrong calls to the engine or errors in the page: ${[...this.todo, ...this.errors]}`);   // closing is part of it
    if (this.ctx || this.over) await Promise.race([this.ctx ? this.ctx.close().catch(() => {}) : this.over, sleep(8000)]);
    if (this.socket) this.socket.destroy();
    this.server.close();
  }
}
const photo = (file) => execFileSync('import', ['-window', 'root', '-display', SCREEN, path.join(OUT, file + '.png')]);   // the whole screen
const opened = () => { const f = path.join(C, 'opened.txt'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean) : []; };   // what the web browser was asked to open
const winPath = (f) => 'Z:' + f.replace(/\//g, '\\');
const lock = async (file, ...alone) => { const q = spawn(WINE, ['C:\\hand.exe', 'lock', winPath(file), '60000', ...alone], { env: { ...ENV, DISPLAY: SCREEN }, stdio: ['ignore', 'pipe', 'ignore'] }); await new Promise((r) => q.stdout.once('data', r)); return q; };   // another program has it open
const windows = () => look().filter((w) => w.cls === 'VerdantStudioWindow').length;
const pidOf = () => processes(/VerdantStudio\.exe/, `WINEPREFIX=${PREFIX}\0`).find((n) => !/hand\.exe/.test(fs.readFileSync(`/proc/${n}/cmdline`, 'latin1')));   // the program itself, not the hand that started it
/* Wine does not know guests. While guest.dll stands in for its userenv.dll, Wine's own services do not start, and then everything hangs: so Wine is kept awake meanwhile, and its own file comes back also when a run was stopped (anew: a Wine that hangs for that reason ends then). The small drive of copy() has to go as well */
const OWN = path.join(C, 'windows/system32/userenv.dll'), putBack = (anew) => { if (fs.existsSync(OWN + '.own')) { fs.renameSync(OWN, OWN + '.guest'); fs.renameSync(OWN + '.own', OWN); if (anew) try { execFileSync(WINE.replace(/wine64$/, WINE === 'wine64' ? 'wineserver' : 'wineserver64'), ['-k'], { env: ENV, stdio: 'ignore', timeout: 20000 }); } catch (e) { /* none was running */ } } try { execFileSync('umount', [DATA()], { stdio: 'ignore' }); } catch (e) { /* no small drive was left there */ } };
const guest = (kind = 1) => ({ WINEDLLOVERRIDES: ENV.WINEDLLOVERRIDES + ';userenv=n', GUEST_KIND: String(kind) });   // for start(): the kind of the profile, see guest.cpp
const guests = async () => { const f = path.join(RUN, 'awake'); fs.writeFileSync(f, ''); const awake = await lock(f); fs.renameSync(OWN, OWN + '.own'); fs.copyFileSync(path.join(C, 'engine/117.0.2045.28/guest.dll'), OWN); return () => { putBack(); awake.kill('SIGKILL'); }; };
const slowly = async (calls, ms, file) => {   // the drive is slow: every such call of the program takes this long. Nothing, when there is no strace
  const q = spawn('strace', ['-f', '-qq', '-p', String(pidOf()), ...(file ? ['-P', file] : []), '-e', `trace=${calls}`, '-e', `inject=${calls}:delay_enter=${ms * 1000}`, '-o', '/dev/null'], { stdio: 'ignore' });
  let on = true; q.on('error', () => { on = false; }); q.on('exit', () => { on = false; }); await sleep(900); if (!on) ok(false, 'left out: a slow drive needs strace'); return on && q;
};
const lab = (pid, n) => { const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/fixtures/scott-lab.json'), 'utf8')).design; return { ...d, pid: pid || d.pid, items: d.items.slice(0, n) }; };
const small = (at, how) => { fs.mkdirSync(at, { recursive: true }); try { execFileSync('mount', ['-t', 'tmpfs', '-o', how, 'tmpfs', at], { stdio: 'ignore' }); return at; } catch (e) { ok(false, `left out: ${path.basename(at)}, no small drive can be made here (that needs root)`); return ''; } };
const shut = (dir) => { try { execFileSync('chattr', ['+i', dir], { stdio: 'ignore' }); return true; } catch (e) { ok(false, `left out: ${path.basename(dir)}, no folder on a small drive can be closed here (that needs root, and Linux 6.0 or newer)`); execFileSync('umount', [dir]); return false; } };
const filled = (file) => { try { for (;;) fs.appendFileSync(file, Buffer.alloc(4096, 120)); } catch (e) { /* that is what it is for */ } };
const design = (p) => p.page.evaluate(() => JSON.parse(localStorage.getItem('scottDesign.v1')));
const plants = (p, n) => until(async () => (await design(p)).items.length === n);
const toast = (p, re, ms = 8000) => until(() => p.page.evaluate(() => document.querySelector('#toast').textContent).then((t) => re.test(t) && t), ms);
const says = (p, text, ms = 4000) => until(() => p.page.isVisible(`div[role=status]:has-text("${text}")`), ms);   // a line of shell.js
const tree = async (p, x, y) => {   // plants a tree with a click of the mouse
  await p.page.keyboard.press('Escape'); await p.page.keyboard.press('1'); await sleep(50);
  const b = await p.page.locator('#plan').boundingBox(); await p.page.mouse.click(b.x + b.width * x, b.y + b.height * y);
};
/* other projects take the room in the storage of the page, all but this many characters; in another frame, so that the program does not count it */
const crowd = (p, room = 0) => p.page.evaluate((room) => { const f = document.body.appendChild(document.createElement('iframe')), L = f.contentWindow.localStorage, k = 'ldProject.photos'; let s = ''; for (let n = 2 ** 22; n >= 1; n = Math.floor(n / 2)) { try { L.setItem(k, s + 'x'.repeat(n)); s += 'x'.repeat(n); } catch (e) { /* too much */ } } localStorage.setItem(k, s.slice(room)); f.remove(); }, room);
const strip = (p) => p.page.evaluate(() => [...document.querySelectorAll('.doctab')].map((e) => (e.classList.contains('on') ? '*' : '') + e.dataset.doc + (e.classList.contains('loose') ? '!' : '')).join(' '));   // the tabs above the plan: * is the open one, ! one that is kept nowhere
const logFile = () => fs.readFileSync(path.join(DATA(), 'log.txt'), 'utf8');
const readCopy = () => { try { return JSON.parse(fs.readFileSync(path.join(DATA(), 'designs.json'), 'utf8')); } catch (e) { return null; } };
const inCopy = () => { const c = readCopy(); return c && c.kept['scottDesign.v1'] ? JSON.parse(c.kept['scottDesign.v1']).items.length : -1; };

const parts = {
  /* 1. the first start */
  async start() {
    const p = await (await new Program('start', { tour: true }).start()).up(), html = fs.readFileSync(PAGE), env = p.log.find((l) => l.startsWith('environment')).split(' ');
    ok(env[1] === '1' && env[2] === '0' && un64(env[3]).toString() === `C:\\users\\${USER()}\\AppData\\Local\\Verdant Studio` && env[4] === 'none', `the engine is started the way Microsoft's loader starts it, and keeps its data in ${un64(env[3])}`);
    ok(p.arguments() === '--enable-aggressive-domstorage-flushing --no-proxy-server', `with ${p.arguments()}`);
    ok(p.net.join() === `200 ${HOME}start,404 ${HOME}copy,200 ${HOME}`, `the page comes out of the .exe, and nothing is asked of the network (${p.net.join(', ')})`);
    const seen = await p.page.evaluate(async () => ({ sum: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch('/')).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16), secure: isSecureContext, shell: typeof verdantWindow.save, origin: location.origin }));
    ok(seen.sum === sha(html) && fs.readFileSync(path.join(ROOT, 'dist/VerdantStudio.exe')).includes(html), 'it is dist/verdant-studio.html, byte for byte');
    const exe = fs.readFileSync(path.join(ROOT, 'dist/VerdantStudio.exe')).toString('latin1');
    ok(/name="Microsoft\.Windows\.Common-Controls" version="6\.0\.0\.0"/.test(exe) && /level="asInvoker"/.test(exe), 'the .exe has its manifest: without the common controls 6 a real Windows does not start it (Wine does)');
    ok(['SetDefaultDllDirectories', 'SetErrorMode', 'OleInitialize', 'RegisterSuspendResumeNotification'].every((f) => exe.includes(f + '\0')), 'it asks Windows for four things that make no difference in Wine: its libraries only from Windows, no messages about empty drives, dropping files, and to be told when the computer goes to sleep');
    ok(sha(fs.readFileSync(path.join(OUT, 'engine/VerdantStudio.exe'))) === sha(Buffer.from(exe, 'latin1')), 'dist/VerdantStudio.exe is made from the sources beside it (otherwise: python3 scripts/build_exe.py; another version of the compiler gives another file, too)');
    ok(p.log.includes('order 641 0'), 'when Windows shuts down it asks the program before the engine');
    ok(await p.page.evaluate(async () => (await fetch('/')).headers.get('cache-control')) === 'no-store', 'the engine does not keep the page for the next version of the program');
    ok(seen.secure && seen.shell === 'function' && seen.origin === HOME.slice(0, -1), 'it has an address of its own that counts as secure (for the clipboard)');
    const set = Object.fromEntries(p.log.filter((l) => l.startsWith('set ')).map((l) => l.split(' ').slice(1)));
    ok(['AreDevToolsEnabled', 'IsStatusBarEnabled', 'AreHostObjectsAllowed', 'IsZoomControlEnabled', 'IsBuiltInErrorPageEnabled', 'AreBrowserAcceleratorKeysEnabled', 'IsGeneralAutofillEnabled', 'IsPasswordAutosaveEnabled', 'IsSwipeNavigationEnabled', 'IsReputationCheckingRequired'].every((k) => set[k] === '0'), 'the things of a browser are switched off: ' + Object.keys(set).join(', '));
    ok(!('IsPinchZoomEnabled' in set), 'but not the pinch on a touchpad, which zooms the plan');
    ok(p.log.includes('background 255 28 29 27') && p.log.indexOf('background 255 28 29 27') < p.log.findIndex((l) => l.startsWith('goto')), 'the ground is dark before the page comes');
    const w = mainWindow(), v = await p.page.evaluate(() => [innerWidth, innerHeight]);
    ok(w.state === 'max' && w.rect[0] <= 0 && w.rect[1] <= 0 && w.rect[2] >= 1440 && w.rect[3] >= 900, `the window fills the screen the first time (${w.rect})`);
    ok(p.bounds[0] === 0 && p.bounds[1] === 0 && v[0] === p.bounds[2] && v[1] === p.bounds[3] && v[1] > 840, `and the page fills the window (${v})`);
    ok(w.title === await p.page.title() && /· Verdant Studio$/.test(w.title), `the title bar says “${w.title}”`);
    ok(await p.page.isVisible('.tourcard'), 'the tutorial opens at the first start');
    ok(p.log.includes('focused'), 'the keyboard goes to the page');
    await p.picture('first-start');
    await p.page.click('[data-tour="skip"]'); await p.page.click('#menubar button:has-text("Help")'); await p.page.click('.menu.open [data-m="about"]');
    const about = await until(() => p.page.evaluate(() => (document.querySelector('#aboutWin') || {}).textContent), 5000);
    ok(about.includes(`version ${VERSION}\n`) && /WebView2 117\.0\.2045\.28/.test(about) && /Copyright \(C\) Microsoft Corporation/.test(about) && /MinGW-w64 runtime/.test(about), 'About this tool has the version of the program and of the engine, and the licenses of the parts');
    await p.page.click('#aboutWin summary'); await sleep(200); await p.picture('about'); await p.page.keyboard.press('Escape');
    await p.page.click('#menubar button:has-text("File")'); await p.page.click('.menu.open [data-m]:has-text("My designs")');
    ok(/Designs you made in a web browser are still in that browser/.test(await p.page.textContent('dialog[open]')), 'My designs says where the ones of the web browser are'); await p.page.keyboard.press('Escape');
    p.fine(); await p.end(); ok(p.exit && p.exit.code === 0, 'and it ends without an error');
    const log = logFile(); ok(log.includes(`Verdant Studio ${VERSION}\r\n`) && /the page is there/.test(log) && !log.includes(USER()) && log.split('\r\n').length === 3, 'log.txt has the start and nothing about the person: ' + log.trim().replace(/\r\n/g, ' | '));

    /* double-click twice, as many do */
    const q = await new Program('twice', { store: p.store }).start(), both = [q.proc, q.launch()].map((x) => new Promise((r) => x.on('exit', r))), code = await Promise.race(both); await q.up();   // either of the two can be the one that stays
    ok(code === 0 && look().filter((x) => x.cls === 'VerdantStudioWindow').length === 1 && !dialog(), 'started twice in the same moment, one window comes'); ok(mainWindow().state === 'max', 'and fills the screen as the last time'); post(CLOSE); ok((await Promise.all(both)).join() === '0,0', 'and both end as they should'); await q.end();
  },

  /* 2. files */
  async save() {
    const p = await (await new Program('save').start()).up(), dir = path.join(RUN, 'saved'); fs.mkdirSync(dir, { recursive: true });
    const give = (name, text = 'new') => p.page.evaluate(([name, text]) => verdantWindow.save(name, new Blob([text])), [name, text]);
    await tree(p, 0.45, 0.3); await plants(p, 1);
    ok((await design(p)).items.length === 1, 'a tree is planted with the mouse');
    await p.frame('save'); await p.page.click('#bSave'); let d = await saveWindow();
    ok(d && hand('field').trim() === 'scott-design.json' && /Verdant Studio design \(\*\.json\)/.test(d.texts), `Save opens the Save window with the name “${hand('field').trim()}”`);
    ok(!mainWindow().on && !/saved/i.test(await p.page.textContent('#toast')), 'until it is answered the program waits, and does not say that anything is saved');
    photo('save-window');
    const f = path.join(dir, 'Größe & Form №1.json'), focus = p.count('focused'); hand('name', winPath(f));
    ok(await toast(p, /^Design file saved$/), 'then it says that the file is saved');
    const { saves, ...rest } = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}, { saves: marks, ...plan } = await design(p); ok(/^\w+$/.test(saves) && saves === marks && JSON.stringify(rest) === JSON.stringify(plan), 'the file holds the design, under a name with foreign letters');
    ok(fs.readdirSync(dir).length === 1, 'and nothing else is left beside it');
    ok(await until(() => p.count('focused') > focus, 3000), 'the keyboard is back in the page after the Save window');

    await p.page.keyboard.press('Control+s'); d = await saveWindow(); ok(hand('field').trim() === 'Größe & Form №1.json', 'the next time the name it was saved under is there'); hand('cancel');
    ok(await toast(p, /^Save canceled$/), 'Ctrl+S and Cancel: “Save canceled”');
    ok(await until(() => mainWindow().on), 'and the program goes on');

    /* over a file that is there */
    await tree(p, 0.6, 0.4); await plants(p, 2);
    await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(f)); d = await question(/replace|exist/i);
    ok(d, `a file that is there is replaced only after a question: ${d && d.texts.slice(0, 120)}`);
    hand('press', '&Yes'); await toast(p, /^Design file saved$/);
    ok(await until(() => JSON.parse(fs.readFileSync(f, 'utf8')).items.length === 2) && fs.readdirSync(dir).length === 1, 'then it holds the new design, and nothing else is left');

    /* pictures and PDFs through the Export window, as people do it */
    for (const [button, ending, magic, words] of [['PNG', 'png', '89504e47', /PNG saved/], ['PDF', 'pdf', '25504446', /PDF saved/]]) {
      await p.page.click('#bExport'); await p.page.click(`dialog[open] button:has-text("${button}")`);
      d = await until(saveWindow, 30000); const name = hand('field').trim(), to = path.join(dir, `sheet.${ending}`);
      hand('name', winPath(to)); const said = await toast(p, words, 20000), bytes = fs.existsSync(to) ? fs.readFileSync(to) : Buffer.alloc(0);
      ok(d && name === `scott-design.${ending}` && said && bytes.subarray(0, 4).toString('hex') === magic && bytes.length > 50000, `Export ${button}: ${name}, ${bytes.length.toLocaleString()} bytes, “${said}”`);
      if (await p.page.isVisible('dialog[open]')) await p.page.keyboard.press('Escape');
    }

    /* 40 MB, and two at the same moment */
    const sums = await p.page.evaluate(async () => {
      const big = new Uint8Array(40 * 2 ** 20 + 1); for (let i = 0, v = 7; i < big.length; i++) { v = (v * 1103515245 + 12345) & 0x7fffffff; big[i] = v >> 16; }
      window.__two = Promise.all([verdantWindow.save('big one.pdf', new Blob([big])), verdantWindow.save('empty.json', new Blob([]))]);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', big))).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    });
    const t0 = Date.now(); await until(saveWindow, 150000); const took = Date.now() - t0; let name = hand('field').trim(); hand('name', winPath(path.join(dir, 'big.pdf')));
    await until(() => hand('field').trim() === 'empty.json', 20000, 200); hand('name', winPath(path.join(dir, 'empty.json')));
    const both = await p.page.evaluate(() => window.__two);
    ok(name === 'big one.pdf' && both.join() === 'saved,saved' && sha(fs.readFileSync(path.join(dir, 'big.pdf'))) === sums, `40 MB arrive as they are (${took} ms until the Save window opens)`);
    ok(fs.statSync(path.join(dir, 'empty.json')).size === 0, 'two files at the same moment: one Save window after the other');

    /* a name with another ending: a design called plan.png would not be found again */
    fs.writeFileSync(path.join(dir, 'plan.png.json'), 'the old one');
    let r = give('plan.json'); await saveWindow(); hand('name', winPath(path.join(dir, 'plan.png'))); d = await question(/already exists/);
    ok(d && fs.readFileSync(path.join(dir, 'plan.png.json'), 'utf8') === 'the old one', `a design named plan.png becomes plan.png.json, and it asks before it replaces one: “${d && d.texts}”`);
    hand('press', '&No'); await until(() => /plan/.test(hand('field')), 8000, 150); hand('name', winPath(path.join(dir, 'plan 2.json'))); ok(await r === 'saved' && fs.readFileSync(path.join(dir, 'plan 2.json'), 'utf8') === 'new', 'another name can be chosen');

    /* Wine's window adds the ending itself, except to one like this. So here the program has to do it, and to ask */
    fs.writeFileSync(path.join(dir, 'x.a.a;json'), 'the old one'); r = give('x.a;json'); await saveWindow(); hand('name', winPath(path.join(dir, 'x.a'))); d = await question(/Replace the file that is there/);
    ok(d && fs.readFileSync(path.join(dir, 'x.a.a;json'), 'utf8') === 'the old one', 'when the program adds the ending, it asks before it replaces a file'); ok(/Choose another name \| Replace it/.test(d.texts), 'the first button, the one for Enter, is not the one that replaces it'); hand('press', 'Replace it'); ok(await r === 'saved' && fs.readFileSync(path.join(dir, 'x.a.a;json'), 'utf8') === 'new', 'and does it then');

    /* a virus scanner or OneDrive has the old file for a moment */
    const brief = path.join(dir, 'brief.pdf'); fs.writeFileSync(brief, 'the old one'); r = give('brief.pdf'); await saveWindow(); hand('name', winPath(brief)); await question(/replace|exist/i);
    const guard = await lock(brief); setTimeout(() => guard.kill('SIGKILL'), 400); hand('press', '&Yes');
    ok(await Promise.race([r, until(() => /not saved/.test((dialog() || {}).texts), 8000, 200)]) === 'saved' && fs.readFileSync(brief, 'utf8') === 'new', 'a file that a virus scanner has for a moment is saved without a word');

    /* a file that another program has open */
    const held = path.join(dir, 'held.pdf'); fs.writeFileSync(held, 'open in Acrobat');
    const acrobat = await lock(held);
    r = give('held.pdf'); await saveWindow(); hand('name', winPath(held)); await question(/replace|exist/i); hand('press', '&Yes'); d = await question(/not saved/);
    ok(d && /Another program has “held\.pdf” open, for example Acrobat/.test(d.texts) && fs.readFileSync(held, 'utf8') === 'open in Acrobat' && !fs.readdirSync(dir).some((n) => /tmp$/.test(n)), `a file that is open in another program: “${d && d.texts}”`);
    acrobat.kill('SIGKILL'); hand('press', 'Save again'); await until(() => /held/.test(hand('field')), 8000, 150); hand('name', winPath(held)); await question(/replace|exist/i); hand('press', '&Yes');
    ok(await r === 'saved' && fs.readFileSync(held, 'utf8') === 'new', 'when it is closed there, the same name works');

    /* small drives for what can go wrong with them */
    const drive = (name, how) => small(path.join(RUN, name), how);

    const barred = drive('barred', 'size=64k');   // a folder that Windows keeps the program out of. The next Save window begins in Downloads
    if (barred && shut(barred)) {
      r = give('barred.pdf'); await saveWindow(); hand('name', winPath(path.join(barred, 'barred.pdf'))); d = await question(/not saved/);
      ok(d && /did not let the program write into this folder/.test(d.texts) && /Windows error 5\)/.test(d.texts), `a folder that is barred: “${d && d.texts}”`); photo('barred');
      hand('press', 'Choose another place'); await until(() => /barred/.test(hand('field')), 8000, 150); hand('name', `free ${process.pid}.pdf`); const free = path.join(C, 'users', USER(), 'Downloads', `free ${process.pid}.pdf`);
      ok(await r === 'saved' && fs.existsSync(free), 'the next Save window begins in Downloads'); try { fs.renameSync(free, path.join(dir, 'free.pdf')); } catch (e) { /* it did not come, or the output is on another drive: then it stays there */ } execFileSync('chattr', ['-i', barred]); execFileSync('umount', [barred]);
    }

    const usb = drive('usb', 'size=64k');   // a USB drive that is full: the old file stays, and there is a way out. And one that is write-protected (Windows has error 19 for that, Wine only 5)
    if (usb) {
      const old = path.join(usb, 'yard.pdf'); fs.writeFileSync(old, 'the old one'); const untouched = fs.statSync(old).mtimeMs;
      r = give('yard.pdf', 'x'.repeat(200000)); await saveWindow(); hand('name', winPath(old)); await question(/replace|exist/i); hand('press', '&Yes'); d = await question(/not saved/);
      ok(d && /There is not enough room for it\. \(Windows error 112\).* Make room, or choose another drive/.test(d.texts) && fs.readFileSync(old, 'utf8') === 'the old one' && fs.statSync(old).mtimeMs === untouched && fs.readdirSync(usb).length === 1, `a full drive: “${d && d.texts}”, and the old file is still there`);
      photo('drive-full');
      hand('press', 'Choose another place'); const again = await until(() => hand('field').trim(), 8000, 150); hand('name', winPath(path.join(dir, 'second try.pdf')));
      ok(await r === 'saved' && again === 'yard.pdf' && fs.statSync(path.join(dir, 'second try.pdf')).size === 200000, 'another place can be chosen, and the name is still in the field');
      execFileSync('mount', ['-o', 'remount,ro', usb]);
      r = give('table.csv'); await saveWindow(); hand('name', winPath(path.join(usb, 'table.csv'))); d = await question(/not saved/);
      ok(d && /write-protected|did not let the program write/.test(d.texts), `a write-protected drive: “${d && d.texts}”`); hand('press', 'Cancel'); ok(await r === 'declined', 'and Cancel ends it');
      execFileSync('umount', [usb]);
    }

    const odd = drive('odd', 'size=8k,nr_inodes=2');   // one that takes no second file: into the one that is there, and what was in it goes back if that fails
    if (odd) {
      const old = path.join(odd, 'yard.pdf'); fs.writeFileSync(old, 'the old one');
      r = give('yard.pdf'); await saveWindow(); hand('name', winPath(old)); await question(/replace|exist/i); hand('press', '&Yes'); ok(await r === 'saved' && fs.readFileSync(old, 'utf8') === 'new', 'a drive that takes no second file: it is written in its place'); fs.writeFileSync(old, 'the old one');
      r = give('yard.pdf', 'x'.repeat(200000)); await saveWindow(); hand('name', winPath(old)); await question(/replace|exist/i); hand('press', '&Yes'); d = await question(/not saved/); hand('press', 'Cancel');
      ok(await r === 'declined' && d && /not enough room/.test(d.texts) && fs.readFileSync(old, 'utf8') === 'the old one', 'and if that fails, the old one is put back'); execFileSync('umount', [odd]);
    }

    /* the Open window of the page is there when a file is ready to be saved: two windows at once would get in each other's way */
    hand('enable', '0'); r = give('later.json'); await sleep(900); ok(!dialog(), 'while the Open window is open, the Save window waits'); hand('enable', '1'); ok(await saveWindow(), 'and comes after it'); hand('cancel'); ok(await r === 'declined', 'it can be canceled');
    hand('enable', '0'); await sleep(300); let had = p.count('keyboard'); hand('enable', '1'); ok(await until(() => p.count('keyboard') > had, 3000), 'the keyboard is back in the page after the Open window');
    had = p.count('keyboard'); post(0x6, 1); ok(await until(() => p.count('keyboard') > had, 3000), 'and after Alt+Tab');
    const known = readCopy() && JSON.stringify(readCopy()), said = p.posts.length; for (const m of ['copy 100', 'data eHg=', 'done', 'save 100 cut.json', 'data eHg=', 'done']) p.put('message ' + b64(m)); await sleep(700);
    ok(p.posts.slice(said).sort().join() === 'failed,failed,next,next,next,next' && !dialog() && (readCopy() && JSON.stringify(readCopy())) === known, `what has not come whole is not written (${p.posts.slice(said)})`);
    p.fine();

    /* a slow drive, and closed in the middle of it */
    const slow = await slowly('fsync', 7500); if (!slow) { await p.end(); return; }
    r = give('slow.pdf', 'x'.repeat(1000)); await saveWindow(); const t1 = Date.now(); hand('name', winPath(path.join(dir, 'slow.pdf')));
    ok(await says(p, 'Saving…'), 'on a slow drive it says “Saving…”'); await sleep(2700); ok(await says(p, 'Saving…', 300), 'as long as it takes'); ok(await Promise.race([send(0), sleep(1500)]) === '0', 'and the window goes on working');
    post(CLOSE); ok(await says(p, 'It closes as soon as this is done') && !p.log.includes('close'), 'closed in the middle, it says that it waits for the file');
    const lines = await p.page.evaluate(async () => { const all = []; for (const t0 = Date.now(); Date.now() - t0 < 2400;) { all.push([...document.querySelectorAll('div[role=status]')].filter((d) => d.style.position === 'fixed').map((d) => d.textContent).join(' + ')); await new Promise((r) => setTimeout(r, 50)); } return [...new Set(all)]; });
    ok(lines.join() === 'It closes as soon as this is done', `and says so until it is there, with nothing over it (“${lines.join('”, “')}”)`);
    ok(await r === 'saved' && await p.gone() && fs.statSync(path.join(dir, 'slow.pdf')).size === 1000 && Date.now() - t1 > 6500, `the file is written whole, and then it closes (${Date.now() - t1} ms)`);
    slow.kill(); await p.end();

    /* two designs with the same project name have the same file name. A newer version takes the place of the older one, another design does not */
    const q = await (await new Program('two').start()).up(), mine = path.join(dir, 'scott-design.json'), inside = () => JSON.parse(fs.readFileSync(mine, 'utf8')), put = async () => { await q.page.click('#bSave'); await saveWindow(); hand('name', winPath(mine)); };
    await tree(q, 0.45, 0.3); await plants(q, 1); await put(); await until(() => fs.existsSync(mine), 8000); await sleep(300); const first = inside().pid;
    await tree(q, 0.6, 0.3); await plants(q, 2); await put(); await question(/already exists/i); hand('press', '&Yes'); await until(() => inside().items.length === 2, 5000); await sleep(300); ok(!dialog() && inside().pid === first && inside().items.length === 2, 'a newer version of a design takes the place of the older one');
    await q.page.click('#bNew'); await q.page.click('dialog[open] :text("Scott Residence lab")'); await sleep(500); await tree(q, 0.3, 0.6); await plants(q, 1); await put(); await question(/already exists/i); hand('press', '&Yes');
    const other = await question(/another design/i); ok(other && inside().pid === first, `another design under the same name: “${other && other.texts}”`); hand('press', 'Choose another name'); await saveWindow();
    const free = hand('field').trim(); hand('name', free); await until(() => fs.existsSync(path.join(dir, free)), 5000); await sleep(300); ok(free === 'scott-design (2).json' && inside().pid === first && JSON.parse(fs.readFileSync(path.join(dir, free), 'utf8')).items.length === 1, 'then a free name is offered, and both designs have their file');
    await tree(q, 0.5, 0.6); await plants(q, 2); await put(); await question(/already exists/i); hand('press', '&Yes'); await question(/another design/i); hand('press', 'Replace it'); ok(await until(() => inside().pid !== first && inside().items.length === 2, 5000), 'and it can be replaced all the same'); await sleep(300);

    /* pressed twice */
    await q.page.dblclick('#bSave'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); await sleep(600); ok(!dialog(), 'a double-click on Save opens one Save window');
    r = q.page.evaluate(() => Promise.all([verdantWindow.save('same.json', new Blob(['x'])), verdantWindow.save('same.json', new Blob(['x']))])); await saveWindow(); hand('name', winPath(path.join(dir, 'same.json'))); ok((await r).join() === 'saved,saved' && !dialog(), 'and the same file asked for twice is saved once'); await q.end();

    /* two clients, a folder each. Back at the first design, Save offers its name in its folder, and Enter puts it there */
    const c = await (await new Program('clients').start()).up(), [one, two] = ['client a', 'client b'].map((d) => { fs.mkdirSync(path.join(dir, d)); return path.join(dir, d, `${d.replace('client', 'plan')}.json`); }), trees = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).items.length : 0);
    await tree(c, 0.45, 0.3); await plants(c, 1); await c.page.click('#bSave'); await saveWindow(); hand('name', winPath(one)); await until(() => trees(one) === 1, 5000);
    await c.page.click('#bNew'); await c.page.click('[data-new="scott"]'); await plants(c, 0); await tree(c, 0.4, 0.4); await tree(c, 0.6, 0.5); await plants(c, 2); await sleep(900); await c.page.click('#bSave'); await saveWindow(); hand('name', winPath(two)); await until(() => trees(two) === 2, 5000); await sleep(900);
    await c.page.click('#menubar button:has-text("File")'); await c.page.click('.menu.open [data-m="mine"]'); await c.page.click('dialog [data-open]'); await plants(c, 1); await tree(c, 0.3, 0.3); await tree(c, 0.35, 0.5); await plants(c, 3); await sleep(900);
    await c.page.click('#bSave'); await saveWindow(); const offered = hand('field').trim(); hand('name', offered); const sure = await question(/replace|exist/i); if (sure) hand('press', '&Yes');
    ok(await until(() => trees(one) === 3, 5000) && offered === 'plan a.json' && trees(two) === 2 && fs.readdirSync(path.dirname(two)).length === 1, `two designs in two folders: Save takes each back to its own (“${offered}”)`);
    /* the folder from last time is on a drive that does not answer */
    const far = await slowly('newfstatat', 2000, `${PREFIX}/dosdevices/z:${path.dirname(one)}/`); if (far) { const n = c.posts.length; c.page.click('#bSave'); ok(await until(() => c.posts.slice(n).some((t) => /^hint Looking for the folder/.test(t)), 5000), 'the folder from last time does not answer: it says what it is waiting for'); far.kill(); await saveWindow(); hand('cancel'); await sleep(300); }
    await c.end();
    const day2 = await (await new Program('the next day', { store: c.store }).start()).up(); await tree(day2, 0.5, 0.6); await plants(day2, 4); await sleep(900); await day2.page.click('#bSave'); await saveWindow(); const then = hand('field').trim(); hand('name', then); if (await question(/replace|exist/i)) hand('press', '&Yes');
    ok(await until(() => trees(one) === 4, 5000) && then === 'plan a.json', `the next day, too (“${then}”)`); await day2.end();

    /* the folder: after “Save again” and after “Choose another name” the window stands where it was */
    {
      const dir = path.join(RUN, 'a folder of its own'); fs.mkdirSync(dir, { recursive: true }); const p = await (await new Program('folder').start()).up(), give = (name, text = 'new') => p.page.evaluate(([name, text]) => verdantWindow.save(name, new Blob([text])), [name, text]);
      const held = path.join(dir, 'held.pdf'); fs.writeFileSync(held, 'open in Acrobat'); const acrobat = await lock(held); let r = give('held.pdf'); await saveWindow(); hand('name', winPath(held)); await question(/replace|exist/i); hand('press', '&Yes'); await question(/not saved/); acrobat.kill('SIGKILL'); hand('press', 'Save again'); await until(() => /held/.test(hand('field')), 8000, 150); hand('name', 'held.pdf'); const sure = await question(/replace|exist/i, 3000); if (sure) hand('press', '&Yes');
      ok(await r === 'saved' && fs.readFileSync(held, 'utf8') === 'new', '“Save again” stands in the folder where the file is');
      fs.writeFileSync(path.join(dir, 'y.a.a;json'), 'the old one'); r = give('y.a;json'); await saveWindow(); hand('name', winPath(path.join(dir, 'y.a'))); await question(/Replace the file that is there/); hand('press', 'Choose another name'); await until(() => /y\.a/.test(hand('field')), 8000, 150); hand('name', 'z.a'); ok(await r === 'saved' && fs.existsSync(path.join(dir, 'z.a.a;json')) && fs.readFileSync(path.join(dir, 'y.a.a;json'), 'utf8') === 'the old one', 'and so does “Choose another name”'); await p.end();
    }

    /* Save again after a change, while the first file is not through yet: the drive is slow, or its Save window is still to come */
    {
      const [one, two] = ['before', 'after'].map((n) => path.join(RUN, `twice ${n}.txt`)), p = await (await new Program('twice2').start()).up();
      const r = p.page.evaluate(async () => { const a = verdantWindow.save('twice.txt', new Blob(['before'])); localStorage.setItem('scottDesign.tour', '2'); return (await Promise.all([a, verdantWindow.save('twice.txt', new Blob(['after']))])).join(); });
      await saveWindow(); hand('name', winPath(one)); await until(() => fs.existsSync(one), 5000); const next = await until(() => { const d = dialog(); return d && /twice/.test(hand('field')) && d; }, 5000, 150); if (next) hand('name', winPath(two)); ok(await r === 'saved,saved' && fs.readFileSync(one, 'utf8') === 'before' && fs.existsSync(two) && fs.readFileSync(two, 'utf8') === 'after', 'Save again after a change: the second file is not lost'); await p.end();
    }
  },

  /* 3. opening: a file on the .exe, a second start, a drop on the window */
  async open() {
    const dir = path.join(RUN, 'open me'); fs.mkdirSync(dir, { recursive: true });
    const all = lab(), one = path.join(dir, "Tom's Garten – 庭.json"), two = path.join(dir, 'two.json'), wrong = path.join(dir, 'letter.json');
    fs.writeFileSync(one, JSON.stringify(all)); fs.writeFileSync(two, JSON.stringify(lab('pother', 5))); fs.writeFileSync(wrong, 'Dear Sir or Madam');
    const p = await (await new Program('open').start([winPath(one)])).up();
    ok(await toast(p, /^Opened Tom's Garten – 庭\.json$/) && (await design(p)).items.length === all.items.length, 'a design file dropped on the .exe is open when it starts');
    await plants(p, all.items.length);

    const code = await p.twice([winPath(two)]);
    ok(code === 0 && await toast(p, /^Opened two\.json/) && look().filter((w) => w.cls === 'VerdantStudioWindow').length === 1, 'a second start with another file opens it in the window that is there, and ends');
    ok(await plants(p, 5), 'the other design is on the screen');

    post(COMMAND, 0xF020); await until(() => (mainWindow() || {}).state === 'min', 5000);   // minimized
    const seen = (v) => until(() => p.log.filter((l) => l.startsWith('visible')).at(-1) === `visible ${v}`, 3000);
    ok(await seen(0), 'minimized, the page rests');
    await p.twice(); ok(await until(() => (mainWindow() || {}).state !== 'min', 5000) && await seen(1), 'a second start without a file brings the window back');

    const drop = (text, name) => p.page.evaluate(([text, name]) => {
      const t = new DataTransfer(); t.items.add(new File([text], name, { type: 'application/json' }));
      const o = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: t }), d = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: t });
      document.querySelector('#plan').dispatchEvent(o); document.querySelector('#plan').dispatchEvent(d); return [o.defaultPrevented, d.defaultPrevented];
    }, [text, name]);
    ok((await drop(JSON.stringify(all), 'dropped.json')).join() === 'true,true' && await toast(p, /^Opened dropped\.json/), 'a design file dropped on the window opens');
    await drop('no design', 'photo.jpg'); ok(/doesn't look like a design file/.test(await p.page.textContent('dialog[open]')), 'another file gets the message of the Open window');
    await p.page.keyboard.press('Escape');
    const other = await p.page.evaluate(() => {
      const at = (el, fill) => { const t = new DataTransfer(); fill(t); const e = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: t }); el.dispatchEvent(e); return e.defaultPrevented; };
      const field = document.body.appendChild(Object.assign(document.createElement('input'), { type: 'file' })), plan = document.querySelector('#plan');
      const r = [at(plan, (t) => t.setData('text/uri-list', 'https://example.org/')), at(field, (t) => t.items.add(new File(['x'], 'photo.png'))), at(plan, (t) => t.setData('text/plain', 'x'))]; field.remove(); return r.join();
    });
    ok(other === 'true,false,false', 'a link is refused, a field for files takes its photo itself, and dragging inside the page is left alone');
    await p.page.click('#bNew'); await p.page.click('[data-new="custom"]');
    const beside = await p.page.evaluate(() => { const t = new DataTransfer(); t.items.add(new File(['x'], 'yard.png', { type: 'image/png' })); const e = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: t }); document.querySelector('dialog[open] h3').dispatchEvent(e); return `${e.defaultPrevented} ${(document.querySelector('#nfImg').files[0] || {}).name}`; });
    ok(beside === 'true yard.png' && await p.page.isVisible('#newForm'), 'a photo for a new design that is dropped beside its field goes into the field'); const shut = async () => { await p.page.keyboard.press('Escape'); await sleep(300); await p.page.keyboard.press('Escape'); await until(async () => !await p.page.isVisible('dialog[open]')); }; await shut();   // with a photo in it, the first Escape only asks

    await p.twice([winPath(wrong)]); ok(await until(async () => /doesn't look like a design file/.test(await p.page.textContent('dialog[open]')), 8000), 'a wrong file that is dropped on the .exe gets the same message');
    await p.page.keyboard.press('Escape');
    await p.twice([winPath(path.join(dir, 'gone.json'))]); const d = await question(/could not be opened/);
    ok(d && /gone\.json/.test(d.texts), `a file that is not there: “${d && d.texts}”`); hand('press', 'Close'); await until(() => !dialog());

    /* a form is half filled, and a design file comes from outside: what was typed stays */
    await p.page.click('#bNew'); await p.page.click('[data-new="pro"]'); await p.page.fill('[data-pj="name"]', 'Garcia Residence'); const had = (await design(p)).items.length; await sleep(300); await p.twice([winPath(two)]);
    ok(await toast(p, /^Close this window first, then open the file again/) && await p.page.inputValue('[data-pj="name"]') === 'Garcia Residence' && (await design(p)).items.length === had, 'a file from outside does not take away a form in which something was entered'); await shut();

    /* things that come while a Save window is open wait for it */
    await p.page.click('#bSave'); await saveWindow(); const before = (await design(p)).items.length;
    const too = path.join(dir, 'first of two.json'); fs.writeFileSync(too, JSON.stringify(lab('pfirst', 3))); await p.twice([winPath(too)]);
    await p.twice([winPath(two)]); await sleep(700);
    ok(dialog() && (await design(p)).items.length === before, 'a file that comes while a Save window is open waits'); const kept = path.join(dir, 'kept.json'); hand('name', winPath(kept));
    ok(await toast(p, /^Opened two\.json/) && await plants(p, 5) && JSON.parse(fs.readFileSync(kept, 'utf8')).items.length === before, 'and opens after it; what was saved is the design from before');
    const mine = (...ids) => until(() => p.page.evaluate((ids) => { const l = JSON.parse(localStorage.ldProjects); return ids.every((id) => id in l); }, ids), 5000); ok(await mine('pfirst'), 'and so does the one that came before it');
    const more = ['a', 'b', 'c', 'd'].map((n, i) => { const f = path.join(dir, `student ${n}.json`); fs.writeFileSync(f, JSON.stringify(lab(`pstudent${n}`, 6 + i))); return f; }); await p.twice(more.slice(0, 2).map(winPath)); ok(await mine('pstudenta', 'pstudentb') && await plants(p, 7) && await says(p, '2 files were opened. Each has a tab of its own above the plan.'), 'two designs dropped on the .exe together: both are opened, the second one is on the screen, and it says where the first one is');
    const same = [8, 9].map((n) => { const f = path.join(dir, `from the start file ${n}.json`); fs.writeFileSync(f, JSON.stringify(lab('pstartfile', n))); return winPath(f); }); await p.twice(same); ok(await plants(p, 9) && await until(async () => /(^| )pstartfile \*pstartfile_$/.test(await strip(p)), 5000) && await says(p, 'Each has a tab of its own'), `two versions of one design together: each stays in a tab of its own (${await strip(p)})`);
    const again = [1, 2].map((n) => { const f = path.join(dir, `the same twice ${n}.json`); fs.writeFileSync(f, JSON.stringify(lab('ptwice', 10))); return winPath(f); }); await p.twice(again); ok(await plants(p, 10) && await says(p, 'Where two of them are the same design, they share a tab.') && (await strip(p)).endsWith(' *ptwice'), 'the same design in two files: one tab, and it says so'); await until(async () => !await says(p, 'they share a tab', 100), 15000);
    const no = path.join(dir, 'no design.json'); fs.writeFileSync(no, 'x');
    await p.page.evaluate((all) => { const t = new DataTransfer(); for (const [n, s] of all) t.items.add(new File([s], n, { type: 'application/json' })); document.querySelector('#plan').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: t })); }, [more[2], no, more[3]].map((f) => [path.basename(f), fs.readFileSync(f, 'utf8')]));
    ok(await mine('pstudentc', 'pstudentd') && await plants(p, 9) && await says(p, 'Only 2 of 3 files could be opened.'), 'three dropped on the window, one of them no design: the other two are opened, and it says so'); await p.twice([winPath(two)]); await plants(p, 5);
    const safe = p.page.evaluate(() => verdantWindow.save('while it falls.json', new Blob(['x'.repeat(3000000)]))).catch(() => 'gone'), last = path.join(dir, 'while it falls.json');
    await saveWindow(); await p.fall(1); await sleep(900); ok(dialog() && !p.log.includes('close'), 'when the page crashes while a Save window is open, the window stays'); hand('name', winPath(last));
    ok(await until(() => p.log.includes('close'), 8000) && fs.statSync(last).size === 3000000, 'the file is written whole, and then the page comes back'); await safe; await p.up(2);
    ok((await design(p)).items.length === 5, 'with its design');
    await drop(JSON.stringify({ ...lab('pown', 4), site: { kind: 'custom', name: 'My yard', client: '', w: 100, h: 80, street: 'bottom', north: 0 } }), 'yard.json'); await plants(p, 4); await p.page.click('#menubar button:has-text("View")'); await p.page.click('.menu.open [data-m="vba"]'); await p.page.waitForSelector('#ba[open]');
    await p.twice([winPath(two)]); ok(await plants(p, 5) && !await p.page.isVisible('#ba'), 'a file that comes while the before and after view is open closes that view, and is seen');
    p.fine(); await p.end();

    const h = await new Program('handed').start([], { ENGINE_WAIT: '3000' }); await until(() => h.count('environment'), 10000); await until(() => mainWindow()); const early = await h.twice([winPath(two)]), before2 = h.count('goto'); await h.up();
    ok(early === 0 && !before2 && await toast(h, /^Opened two\.json/) && await plants(h, 5), 'a file that comes while the program is still starting opens as soon as the page is there'); await h.end();

    /* Save goes on in the file that was opened, wherever it lies and whatever it is called: Enter, and the USB drive has what was drawn */
    const stick = path.join(RUN, 'stick'), at = (n) => path.join(stick, n), has = (n) => JSON.parse(fs.readFileSync(at(n), 'utf8')).items.length, put = (n, id, k) => fs.writeFileSync(at(n), JSON.stringify(lab(id, k))); fs.mkdirSync(stick);
    const u = await (await new Program('goes-on').start()).up(), choose = async (n) => { u.paths = { [n]: winPath(at(n)) }; await u.page.click('#bOpen'); const [c] = await Promise.all([u.page.waitForEvent('filechooser'), u.page.click('#bPick')]); await c.setFiles(at(n)); await toast(u, /^Opened/); };
    const enter = async () => { await sleep(900); await u.page.click('#bSave'); await saveWindow(); const n = hand('field').trim(); hand('name', n); if (await question(/replace|exist/i, 1500)) hand('press', '&Yes'); await toast(u, /^Design file saved$/); return n; };
    put('lab 3 Anna.json', 'panna', 6); await choose('lab 3 Anna.json'); await plants(u, 6); await tree(u, 0.5, 0.5); await plants(u, 7); let n = await enter(); ok(has('lab 3 Anna.json') === 7, `opened in the page: Save goes on in that file (“${n}”)`);
    put('lab 3 Ben.json', 'pben', 5); await u.twice([winPath(at('lab 3 Ben.json'))]); await plants(u, 5); await tree(u, 0.5, 0.5); await plants(u, 6); n = await enter(); ok(has('lab 3 Ben.json') === 6, `dropped on the .exe: the same (“${n}”)`);
    put('Plan 1.json', 'pplan', 3); await choose('Plan 1.json'); await plants(u, 3); await tree(u, 0.5, 0.5); await plants(u, 4); await sleep(900); await u.page.click('#bSave'); await saveWindow(); hand('name', winPath(at('Plan 2.json'))); await until(() => fs.existsSync(at('Plan 2.json')), 5000); await sleep(400);
    await choose('Plan 1.json'); await plants(u, 3); await tree(u, 0.6, 0.6); await tree(u, 0.65, 0.65); await plants(u, 5); n = await enter(); ok(has('Plan 1.json') === 5 && has('Plan 2.json') === 4, `back to the first of two versions: Save does not write over the second (“${n}”)`);
    const ben = `ben ${Date.now()}.json`, zip = `AppData/Local/Temp/Temp1_hand in ${process.pid}.zip/${ben}`, hidden = path.join(C, 'users', USER(), zip); fs.mkdirSync(path.dirname(hidden), { recursive: true }); fs.writeFileSync(hidden, JSON.stringify(lab('pzip', 2)));
    await u.twice([`C:\\users\\${USER()}\\${zip.replace(/\//g, '\\')}`]); await plants(u, 2); await tree(u, 0.5, 0.5); await plants(u, 3); n = await enter(); ok(n === ben && JSON.parse(fs.readFileSync(hidden, 'utf8')).items.length === 2, 'out of a zip file it keeps the name, but does not go into the hidden folder'); u.fine(); await u.end();
  },

  /* 4. closing: nothing that was drawn is lost, and it stays where it was */
  async close() {
    const p = await (await new Program('close').start()).up();
    post(COMMAND, 0xF120); await until(() => (mainWindow() || {}).state === 'normal', 5000); hand('move', 120, 70, 1220, 770); await until(() => p.bounds[2] > 1000 && p.bounds[2] < 1110, 3000); const stood = mainWindow().rect.join(' ');
    await tree(p, 0.45, 0.3); await plants(p, 1);
    await p.page.keyboard.press('Control+d');   // and closed in the same moment: the page writes 0.4 s after a change
    post(CLOSE); await p.gone();
    const kept = JSON.parse(await p.atClose), at = (s) => p.log.lastIndexOf(s);
    ok(JSON.parse(kept['scottDesign.v1']).items.length === 2, 'closed right after a change: the change is kept');
    ok(at('said done') < at('said left') && at('said left') < at('close') && at('close') < at('heard-the-end') && !mainWindow() && p.exit && p.exit.code === 0, `the engine closes only after the page has written everything, and the program ends with it (${p.exit && p.exit.ms} ms later)`);
    ok(JSON.stringify(Object.entries(readCopy().kept).sort()) === JSON.stringify(Object.entries(kept).sort()), 'the second copy of the designs has the same');
    const place = fs.readFileSync(path.join(DATA(), 'window.txt'), 'utf8').trim();
    await p.end();

    const q = await (await new Program('close2', { store: p.store }).start()).up(), w = mainWindow();
    ok(await toast(q, /^Your last design was restored/) && (await design(q)).items.length === 2, 'the next start shows the design again');
    ok(w.state === 'normal' && w.rect.join(' ') === stood && place === `${stood} 0`, `in the same place on the screen (it stood at ${stood}, window.txt says ${place}, now it is at ${w.rect.join(' ')})`);

    /* a Save window is open: the program does not close under it */
    await q.page.click('#bSave'); await saveWindow(); post(CLOSE); await sleep(600);
    ok(!q.exit && dialog() && !q.log.includes('close'), 'with a Save window open it does not close'); hand('cancel'); await until(() => mainWindow().on);

    /* Windows shuts down */
    await tree(q, 0.3, 0.5); await plants(q, 3);
    const sure = await send(SHUTDOWN); ok(sure === '1' && await until(() => inCopy() === 3, 3000), 'when Windows wants to shut down, it agrees, and the second copy is written at once');
    q.put('failed 1'); await sleep(900); ok(q.count('environment') === 1, 'the engine goes first: it is not started again while Windows shuts down'); await send(OFF, 0); await q.up(2); ok(!q.exit && (await design(q)).items.length === 3, 'if that is called off, it goes on, also when the engine has gone meanwhile');
    await tree(q, 0.7, 0.6); await send(SHUTDOWN); ok(inCopy() === 4, 'the answer waits until everything is written'); const t1 = Date.now(); await send(OFF, 1); const took = Date.now() - t1;
    ok(await q.gone(2000) && q.exit.code === 0 && JSON.parse(JSON.parse(await q.atClose)['scottDesign.v1']).items.length === 4 && took < 3000, `otherwise the last change is kept, and Windows waits only for that (${took} ms)`);
    await q.end();

    /* a big plan keeps the page busy just then */
    const u = await (await new Program('busy').start()).up(); await tree(u, 0.45, 0.3); await plants(u, 1); await u.page.keyboard.press('Control+d'); u.page.evaluate(() => { for (const end = Date.now() + 3000; Date.now() < end;); }).catch(() => {});
    post(CLOSE); await u.gone(); ok(inCopy() === 2, 'closed while the page is busy for three seconds: the last change is kept'); await u.end();

    /* Windows ends a program as soon as it has answered this, and the engine still has to write */
    const o = await (await new Program('sign-out', { stays: true }).start()).up(); let back = false; await send(SHUTDOWN); const answer = send(OFF, 1).then(() => { back = true; }); await until(() => o.log.includes('close'), 3000); await sleep(800);
    ok(!back, 'signing out: the answer waits for the end of the engine'); o.put('exited'); await answer; ok(await o.gone(2000), 'and comes then'); await o.end();

    /* a Save window is open when Windows shuts down */
    const v = await (await new Program('shut-save').start()).up(); await v.page.click('#bSave'); await saveWindow(); const t3 = Date.now(); await send(SHUTDOWN); await send(OFF, 1); const over = Date.now() - t3;
    ok(await v.gone(2000) && v.exit.code === 0 && over < 2000, `Windows does not have to wait for an open Save window (${over} ms)`); await v.end();

    /* closed before the page has come */
    const l = await new Program('late', { late: true }).start(); await until(() => l.count('goto'), 10000); await sleep(300); post(CLOSE); ok(await l.gone(3000) && l.exit.code === 0 && l.log.includes('close'), 'closed before the page has come, it ends at once'); await l.end();

    /* a page that does not answer any more; processes of the engine that do not end */
    const s = await (await new Program('deaf', { deaf: true, stays: true }).start()).up(); await tree(s, 0.4, 0.4); await plants(s, 1);
    const t2 = Date.now(), yes = await send(SHUTDOWN); await send(OFF, 0); ok(yes === '1' && Date.now() - t2 < 4500, `a page that does not answer holds up Windows only for two seconds (${Date.now() - t2} ms)`); post(CLOSE);
    ok(await until(() => !mainWindow(), 2000) && !s.exit && !s.log.includes('close'), 'a page that does not answer: the window is gone at once, and the program waits a little for it');
    ok(await until(() => s.log.includes('close'), 13000) && !s.exit, 'then it closes the engine'); ok(await s.gone(8000) && s.exit.code === 0, 'and ends, also when the engine does not'); await s.end();
    ok(/the engine did not end/.test(logFile()), 'which is in log.txt');

    /* started again while the first one is still closing: it waits and then opens */
    const a = await (await new Program('again', { stays: true }).start()).up(), b = new Program('again2', { beside: true }); post(CLOSE); await until(() => a.log.includes('close'), 3000);
    await b.start(); await sleep(1500); ok(!a.exit && !b.log.length, 'started again while it is still closing, it waits'); a.put('exited'); ok(await until(() => b.count('goto'), 6000) && a.exit, 'for the end of the first, and opens then'); await b.up(); await a.end(); await b.end();

    /* closed while it is still starting */
    const c = await new Program('early').start([], { ENGINE_WAIT: '6000' }); await until(() => c.count('environment'), 10000); await sleep(300); post(CLOSE);
    ok(await c.gone(3000) && c.exit.code === 0 && c.log.includes('aborted') && !c.count('goto'), 'closed while it is still starting, it just ends'); ok(!c.todo.length, `without a wrong call ${c.todo}`); await c.end();

    /* X in the moment of a change that the page writes only 0.45 s later: typing, the arrow keys (Ctrl+D is written at once). hand.exe takes longer than that to press it, so the page's timers get slower here */
    {
      const p = await (await new Program('moment').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900); const x0 = (await design(p)).items[0].x;
      await p.page.evaluate(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms + 4000, ...a); }); await p.page.keyboard.press('ArrowRight'); post(CLOSE); await p.gone();
      const moved = (kept) => JSON.parse(kept['scottDesign.v1']).items[0].x - x0, n = moved(JSON.parse(await p.atClose)), c = moved(readCopy().kept); ok(n > 0.9 && c > 0.9, `closed before the page has written a change by itself: it is kept (moved by ${n} ft, in the copy by ${c} ft)`); await p.end();
    }
  },

  /* 5. without the engine, or with one that fails */
  async trouble() {
    engineAt('C:\\none here');
    let p = await new Program('none').start(), d = await question(/WebView2/), n = opened().length;
    ok(d && /needs Microsoft Edge WebView2, a free part of Windows that is not on this computer/.test(d.texts) && Date.now() - p.t0 < 5000, `without the engine it says so at once: “${d && d.texts}”`);
    photo('no-engine');
    hand('press', 'Open in the web browser'); await p.gone();
    ok(p.exit && await until(() => opened().length > n, 8000) && /verdant-studio\.html$/.test(opened().at(-1)) && sha(fs.readFileSync(path.join(DATA(), 'verdant-studio.html'))) === sha(fs.readFileSync(PAGE)), `it opens the same page in the web browser (${opened().at(-1)})`);
    await p.end();
    p = await new Program('none2').start(); await question(/WebView2/); n = opened().length; hand('press', 'Get WebView2 from Microsoft'); await p.gone();
    ok(await until(() => opened().length > n, 8000) && /^https:\/\/developer\.microsoft\.com\/.*webview2/.test(opened().at(-1)), `or goes to where Microsoft gives it away (${opened().at(-1)})`); await p.end();
    p = await new Program('none3').start(); await question(/WebView2/); n = opened().length; hand('press', 'Close'); await p.gone(); await sleep(500);
    ok(p.exit && p.exit.code === 0 && opened().length === n, 'or closes, as one likes'); await p.end();

    /* the engine is gone, and there are designs in this window, and a file was dropped on the .exe. The browser sees neither, so it says how they get there */
    engineAt('C:\\engine\\117.0.2045.28'); p = await (await new Program('had').start()).up(); await tree(p, 0.45, 0.3); await tree(p, 0.55, 0.3); await plants(p, 2); await p.end(); engineAt('C:\\none here'); const teacher = path.join(RUN, 'from the teacher.json'), down = path.join(C, 'users', USER(), 'Downloads/Verdant Studio designs.json'); fs.writeFileSync(teacher, JSON.stringify(lab('pteacher', 5)));
    p = await new Program('had2', { store: p.store }).start([winPath(teacher)]); d = await question(/WebView2/); ok(d && /in Downloads, “Verdant Studio designs\.json”: when the page is there, press Open at the top of it and choose that file/.test(d.texts) && /To see “from the teacher\.json” there, press Open at the top of the page and choose it/.test(d.texts), `with designs in this window: “${d && d.texts}”`); photo('no-engine-with-designs');
    hand('press', 'Open in the web browser'); await p.gone(); ok(await until(() => fs.existsSync(down) && sha(fs.readFileSync(down)) === sha(fs.readFileSync(path.join(DATA(), 'designs.json'))), 5000), 'the file with all of them is in Downloads'); await p.end();
    const browser = await chromium.launch(), web = await browser.newPage(); await web.goto('file://' + path.join(DATA(), 'verdant-studio.html')); await web.click('[data-tour="skip"]').catch(() => {}); await web.setInputFiles('#fileIn', down); await web.waitForSelector('dialog[open] [data-open]');
    ok(/1 design added to My designs/.test(await web.textContent('#toast')) && /2 items/.test(await web.textContent('dialog[open]')), 'and the page in the browser takes them from it'); await browser.close();

    /* an update has just replaced the version that the registry names */
    for (const v of ['99.0.1150.30', '116.0.1938.62', 'other']) fs.mkdirSync(path.join(C, 'engine', v, 'EBWebView/x64'), { recursive: true });
    fs.copyFileSync(path.join(C, 'engine/117.0.2045.28/EBWebView/x64/EmbeddedBrowserWebView.dll'), path.join(C, 'engine/99.0.1150.30/EBWebView/x64/EmbeddedBrowserWebView.dll'));
    engineAt('C:\\engine\\118.0.2088.46\\', 'HKCU'); p = await (await new Program('beside').start()).up(); const licenses = await p.page.evaluate(() => verdantWindow.about());
    ok(/WebView2 117\.0\.2045\.28/.test(licenses) && !dialog(), 'an engine that is not where the registry says: the newest one beside it is taken'); await p.end();
    engineAt('C:\\engine\\117.0.2045.28');

    /* starts that fail. The program tries again for some eight seconds */
    for (const [what, env, options, code] of [['the engine does not start', { ENGINE_FAIL: 'environment:0x80004005' }, {}, '0x80004005'], ['its window does not open', { ENGINE_FAIL: 'controller:0x80070005' }, {}, '0x80070005'], ['the page does not load', {}, { dead: true }, '0x80004005']]) {
      p = await new Program('fail-' + what.replace(/ /g, '-'), options).start([], env); d = await question(/WebView2/, 20000); const took = Date.now() - p.t0;
      ok(d && /did not start/.test(d.texts) && d.texts.includes(code) && took > 7000 && took < 30000 && p.count('environment') >= 3, `${what}: after ${p.count('environment')} tries in ${took} ms “${d && d.texts}”`); hand('press', 'Close'); await p.gone();
      ok(p.exit && p.exit.code === 0, 'and it ends'); await p.end();
    }
    for (const fail of ['controller:0x8007139F:1', 'call:0x80070057:1', 'environment:0x0:1', 'controller:0x0:1', 'controller:0x80004004:2']) {
      p = await (await new Program('try-' + fail.replace(/:/g, '-')).start([], { ENGINE_FAIL: fail })).up(); ok(!dialog() && p.count('environment') === +fail.at(-1) + 1 && !p.todo.length, `${fail}: when it works at the next try, nobody notices`); await p.end();
    }
    p = await (await new Program('called-twice').start([], { ENGINE_TWICE: '1' })).up(); await sleep(700); ok(!dialog() && p.count('environment') === 1 && !p.log.includes('close'), 'an engine that calls back twice does no harm'); await p.end();
    p = await (await new Program('held').start([], { ENGINE_FAIL: 'environment:0x800700AA:22' })).up(); ok(!dialog() && p.count('environment') === 23, `the processes of the last time still hold the folder: it waits for them, up to a minute (here ${Date.now() - p.t0} ms)`); await p.end();

    /* a start that takes long. The program looks at the time itself; its clock is only moved on here */
    const tick = () => hand('send', TIMER, SLOW, 0);
    p = await new Program('slow', { late: true }).start(); await until(() => p.count('goto'), 10000); await sleep(300); photo('starting'); tick(); await sleep(200); photo('starting-slowly'); ok(!dialog(), 'a slow start: first it only says that it takes longer');
    post(TIMER, SLOW); d = await question(/still starting/); ok(d, `then it asks: “${d && d.texts}”`); photo('slow');
    p.options.late = false; p.go(HOME + 'start'); await p.up(); ok(await until(() => !dialog(), 5000), 'and the question goes away by itself when the page comes'); await p.end();
    p = await new Program('slow2', { late: true }).start(); await until(() => p.count('goto'), 10000); tick(); post(TIMER, SLOW); await question(/still starting/); n = opened().length;
    hand('press', 'Open in the web browser'); await p.gone(); ok(p.exit && await until(() => opened().length > n, 8000), 'or the page opens in the web browser, as one likes'); await p.end();

    /* “Run as administrator” */
    p = await new Program('admin', { admin: true }).start(); d = await question(/administrator/); ok(d && !p.log.length, `as administrator: “${d && d.texts}”`); photo('administrator'); hand('press', 'Close'); ok(await p.gone() && p.exit.code === 0, 'Close ends it'); await p.end();
    p = await new Program('admin2', { admin: true }).start(); await question(/administrator/); hand('press', 'Go on'); await p.up(); ok(true, 'and it can go on all the same'); await p.end();

    /* its own folder is closed to it; and only the log, which a virus scanner has for a moment */
    const data = DATA(); asNew(); fs.mkdirSync(data);
    if (small(data, 'size=64k') && shut(data)) {
      p = await new Program('closed', { beside: true }).start(); d = await question(/web browser/); n = opened().length;
      ok(d && /needs a folder for your designs, and Windows does not let it write into C:\\users\\.*Verdant Studio\. .*0x80070005/.test(d.texts) && !p.log.length && Date.now() - p.t0 < 5000, `a folder of its own that it may not write into: “${d && d.texts}”`);
      hand('press', 'Open in the web browser'); await p.gone(); ok(p.exit && await until(() => opened().length > n, 8000) && /Temp.*verdant-studio\.html$/i.test(opened().at(-1)), `then the page opens from the folder for temporary files (${opened().at(-1)})`); await p.end();
      execFileSync('chattr', ['-i', data]); execFileSync('umount', [data]);
    }
    fs.writeFileSync(path.join(data, 'log.txt'), ''); const scanner = await lock(path.join(data, 'log.txt')); p = await (await new Program('log', { beside: true }).start()).up(); ok(!dialog() && !logFile(), 'the log is held by another program: that does not matter'); scanner.kill('SIGKILL'); await p.end();

    /* the file for the browser is there from another day */
    {
      let p = await (await new Program('dl').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await p.end(); engineAt('C:\\none here'); const down = path.join(C, 'users', USER(), 'Downloads/Verdant Studio designs.json'); fs.writeFileSync(down, 'from another day');
      p = await new Program('dl2', { store: p.store }).start(); await question(/WebView2/); hand('press', 'Open in the web browser'); await p.gone(5000); ok(p.exit && fs.readFileSync(down).equals(fs.readFileSync(path.join(DATA(), 'designs.json'))), 'the file in Downloads is the one of today'); if (dialog()) hand('press', 'Go on'); await p.gone(5000); await p.end(); engineAt('C:\\engine\\117.0.2045.28');
    }
  },

  /* a start that takes long, by the program's own clock */
  async slow() {
    const seen = (file) => { photo(file); return sha(execFileSync('convert', [path.join(OUT, file + '.png'), 'rgb:-'], { maxBuffer: 1e8 })); };
    const p = await new Program('waiting', { late: true }).start([], { ENGINE_WAIT: '50000' }), s = () => Math.round((Date.now() - p.t0) / 1000); await until(() => p.count('environment'), 10000); await sleep(500); const first = seen('waiting');
    ok(await until(() => /a slow start/.test(logFile()), 16000, 200) && !dialog(), `after ${s()} s it says that it takes longer`); await sleep(300); ok(seen('waiting-longer') !== first, 'where the person can see it');
    const d = await question(/still starting/, 36000); ok(d, `and asks after ${s()} s`); hand('press', 'Wait'); await until(() => !dialog()); ok(!p.exit && p.count('environment') === 1, 'Wait goes on waiting');
    await until(() => p.count('goto'), 12000); p.put('completed 0 14'); await sleep(900); ok(p.count('environment') === 1, 'a page that only gives way to the next one is no failure');
    p.options.late = false; p.go(HOME + 'start'); await p.up();
    const times = () => (logFile().match(/a slow start/g) || []).length, n = times(); await p.fall(1); const t0 = Date.now(); ok(await until(() => times() > n, 16000, 200) && p.count('environment') === 2, `it crashes and begins anew, slowly again: after ${Math.round((Date.now() - t0) / 1000)} s it says so`);
    await p.end();

    /* somebody thinks about the question for a while: Wait gives the program half a minute more */
    {
      const had = await (await new Program('thinks').start()).up(); await tree(had, 0.45, 0.3); await plants(had, 1); await had.end();
      const p = await new Program('thinks2', { store: had.store, late: true }).start(); await until(() => p.count('goto'), 10000); hand('send', TIMER, SLOW, 0); post(TIMER, SLOW); const d = await question(/still starting/); ok(d && /Verdant Studio designs\.json/.test(d.texts), `the question about a slow start says how the designs get into the browser: “${d && d.texts}”`); await sleep(24000); hand('press', 'Wait'); await until(() => !dialog()); ok(!await until(() => dialog(), 12000, 250), 'after Wait the question does not come back at once'); ok(await question(/still starting/, 25000), 'but half a minute later, for it can take still longer'); hand('press', 'Wait'); p.options.late = false; p.go(HOME + 'start'); await until(() => p.loads, 20000); await p.end();
    }
  },

  /* 6. a part of the engine goes while somebody is drawing */
  async crash() {
    const p = await (await new Program('crash').start()).up(), starts = () => p.count('environment'); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(600);
    await p.fall(1); await p.up(2); ok(starts() === 2 && (await design(p)).items.length === 1 && !dialog(), 'the part that draws the page crashes: the page comes back with the design');
    await p.fall(0); await p.up(3); ok(starts() === 3 && (await design(p)).items.length === 1 && !dialog(), 'the whole engine crashes: the same');
    p.put('failed 2'); await sleep(900); ok(!dialog() && starts() === 3, 'a page that is only busy is left alone');
    const n = p.posts.length; p.put('failed 4'); ok(await until(() => p.posts.slice(n).includes('keep'), 4000) && starts() === 3, 'when a helper of the engine goes, the page writes its designs once more');
    await p.fall(1); await p.up(4); await p.fall(1); let d = await question(/several times/);
    ok(d && /Your designs are still here/.test(d.texts), `the fourth time in ten minutes: “${d && d.texts}”`); photo('crashed');
    await sleep(300); hand('press', 'Start again'); await p.up(5); ok((await design(p)).items.length === 1 && !dialog(), 'Start again: it is there again, with the design');
    await p.fall(1); await p.up(6); ok(!dialog(), 'and the count begins anew');
    for (let i = 0; i < 2; i++) { await p.fall(1); await p.up(7 + i); } await p.fall(1); await question(/several times/); const k = opened().length; hand('press', 'Open in the web browser');
    ok(await p.gone() && await until(() => opened().length > k, 8000), 'or it goes on in the web browser'); ok(!p.todo.length, `no wrong call ${p.todo}`); await p.end();
    const seven = logFile(), o = await (await new Program('crash-open').start()).up(); hand('enable', '0'); await o.fall(1); await o.up(2); ok(mainWindow().on, 'it goes while its Open window is there: the window can be used again'); await o.fall(0, true); await o.up(3); ok(o.count('environment') === 3 && !dialog(), 'the end of its processes and the crash are told in any order'); await o.end();
    ok((seven.match(/a part of the engine failed: kind 1, reason 3, code -1073741819/g) || []).length === 7, 'log.txt has what the engine said about it');

    /* the processes of the engine end without another word */
    {
      const p = await (await new Program('only-exited').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(700); p.put('exited'); ok(await until(() => p.loads >= 2, 8000) && p.count('environment') === 2 && (await design(p)).items.length === 1 && !dialog(), 'the processes of the engine end without another word: it begins anew, with the design'); await p.end();
    }

    /* the processes of the old engine end only when the new one has begun, which hears of it, too */
    {
      const p = await (await new Program('late-end').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(600);
      p.options.stays = true; await p.fall(1); await until(() => p.count('goto') > 1, 9000, 20); p.put('exited'); await sleep(300); ok(await until(() => p.count('goto') > 2, 9000) && /the start failed: 0x80004004/.test(logFile()), 'the end of the old processes is told to the new engine: it begins once more');
      await p.up(2); ok((await design(p)).items.length === 1 && !dialog(), 'and the design is there'); p.options.stays = false; await p.end();
    }
  },

  /* 7. the second copy of the designs. The database of the engine can come back empty or old, for example after a power cut */
  async copy() {
    const file = () => path.join(DATA(), 'designs.json'), said = (p, what) => p.log.includes('said ' + what);
    let p = await (await new Program('copy').start()).up(); const store = p.store, base = path.join(store, 'Default/Local Storage');
    await tree(p, 0.45, 0.3); const t0 = Date.now(); await plants(p, 1);
    ok(await until(() => inCopy() === 1, 25000, 200) && Date.now() - t0 > 9000, `a while after a change (${Math.round((Date.now() - t0) / 1000)} s) the second copy has it, too`);
    const all = await p.page.evaluate(() => ({ ...localStorage })), c = readCopy(); ok(Object.keys(all).every((k) => all[k] === c.kept[k]) && Object.keys(c.kept).length === Object.keys(all).length && c.changes === Number(all['verdantStudio.changes']) && c.changes > 0, `it has everything that the page keeps: ${Object.keys(all).join(', ')}`);
    await p.page.keyboard.press('Control+z'); ok(await until(() => inCopy() === 0, 25000, 200), 'and again after the next change'); await p.page.keyboard.press('Control+y'); await plants(p, 1);
    await p.end(); fs.renameSync(base, base + ' lost');

    p = await (await new Program('copy-lost', { store }).start()).up();
    ok(said(p, 'back') && (await design(p)).items.length === 1 && await toast(p, /^Your last design was restored/) && !await p.page.isVisible('.tourcard'), 'the database of the engine is empty: the design comes back from the copy, and nobody notices');
    ok(p.net.join() === `200 ${HOME}start,200 ${HOME}copy,200 ${HOME}` && /the engine had lost designs; they came back from the copy/.test(logFile()), 'log.txt says so'); await p.end();

    fs.cpSync(base, base + ' older', { recursive: true });
    p = await (await new Program('copy-more', { store }).start()).up(); ok(!said(p, 'back'), 'a database that is as it should be stays as it is'); await tree(p, 0.6, 0.4); await tree(p, 0.3, 0.6); await plants(p, 3); await p.end();
    fs.renameSync(base, base + ' newer'); fs.renameSync(base + ' older', base);
    p = await (await new Program('copy-older', { store }).start()).up(); ok(said(p, 'back') && (await design(p)).items.length === 3, 'an older state of the database: the newer designs come back');

    /* it goes in the middle of the work: another way into the same storage empties it, past the shell and without news of it to the page, as when the database of a real engine is gone */
    await until(() => p.page.evaluate(() => !localStorage.getItem('scottDesign.drawing')));
    const entries = () => p.page.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'scottDesign.drawing').sort().join()), names = await entries(); await p.page.evaluate(() => { const f = document.body.appendChild(document.createElement('iframe')), S = f.contentWindow.Storage.prototype; S.clear.call(localStorage); S.setItem.call(localStorage, 'ldProject.pdeleted', '{}'); f.remove(); });
    ok(await p.page.evaluate(() => Object.keys(localStorage).length) === 1, 'the database is as empty as on the first day while the program runs, but for a design that was deleted since'); const n = p.log.length; await tree(p, 0.7, 0.7); await plants(p, 4);
    const kept = await entries(); ok(p.log.slice(n).includes('said back') && kept === names, `with the next change everything is there again (${kept.split(',').length} entries)`);
    p.fine(); await p.end();

    /* a copy that is damaged, and one that cannot be read */
    fs.renameSync(file(), file() + '.good'); fs.writeFileSync(file(), '{"changes": 99999, "kept": {"scottDes');
    p = await (await new Program('copy-damaged', { store }).start()).up(); ok(!said(p, 'back') && (await design(p)).items.length === 4, 'a damaged copy is not used'); await tree(p, 0.2, 0.3); await plants(p, 5); await send(SHUTDOWN); ok(await until(() => inCopy() === 5, 4000), 'and a new one takes its place'); await p.end();
    fs.renameSync(file(), file() + '.5'); fs.mkdirSync(file());
    p = await (await new Program('copy-barred', { store }).start()).up(); await tree(p, 0.2, 0.6); await plants(p, 6); await send(SHUTDOWN); await sleep(600); ok(p.net.includes(`500 ${HOME}copy`) && !p.log.some((l) => /^said copy/.test(l)) && fs.statSync(file()).isDirectory(), 'one that cannot be read is left alone'); await p.end(); fs.renameSync(file(), file() + ' folder'); fs.renameSync(file() + '.5', file());

    /* a full disk: the old copy stays, it says so once, and tries again */
    let small = false; const was = fs.readFileSync(file()), hinted = () => p.page.isVisible('div[role=status]:has-text("Your last changes could not be stored on this computer")');
    try { execFileSync('mount', ['-t', 'tmpfs', '-o', 'size=2m', 'tmpfs', DATA()], { stdio: 'ignore' }); small = true; } catch (e) { ok(false, 'left out: no small drive can be made here (that needs root)'); }
    if (small) {
      fs.writeFileSync(file(), was); p = await (await new Program('copy-full', { store }).start()).up(); const fill = path.join(DATA(), 'fill'); try { for (;;) fs.appendFileSync(fill, 'x'.repeat(4096)); } catch (e) { /* that is what it is for */ }
      await tree(p, 0.5, 0.7); await plants(p, 7); await send(SHUTDOWN); await send(OFF, 0);
      ok(await until(hinted, 4000) && inCopy() === 5, 'a full disk: it says that the last changes could not be stored, and the old copy stays'); await until(async () => !await hinted(), 15000);
      await send(SHUTDOWN); await send(OFF, 0); ok(!await until(hinted, 800), 'it says that only once'); fs.truncateSync(fill); ok(await until(() => inCopy() === 7, 25000, 200), 'when there is room again the copy is written by itself'); post(CLOSE); await p.gone(); ok(inCopy() === 7, 'and is there at the end'); await p.end();
      const now = fs.readFileSync(file()); execFileSync('umount', [DATA()]); fs.writeFileSync(file(), now);
      p = await (await new Program('copy-held', { store }).start()).up(); await sleep(500); await send(SHUTDOWN); await send(OFF, 0); const other = await lock(file()); await tree(p, 0.15, 0.2); await plants(p, 8); await send(SHUTDOWN); await send(OFF, 0);
      ok(await until(() => p.page.isVisible('div[role=status]:has-text("The second copy of your designs could not be written")'), 4000) && !await hinted(), 'another program has the copy open: there is room on the disk, and it does not say otherwise'); other.kill('SIGKILL'); ok(await until(() => inCopy() === 8, 25000, 200), 'later the copy is written by itself'); await p.end();
    }

    /* Everything ends from one moment to the next, a little after a change. This is what --enable-aggressive-domstorage-flushing is for: otherwise the change would be on the disk only much later */
    p = await (await new Program('copy-power', { store }).start()).up(); const n0 = (await design(p)).items.length, c0 = inCopy(); await tree(p, 0.8, 0.3); await plants(p, n0 + 1); await sleep(1500); hand('kill');
    for (const id of processes(/--user-data-dir=/).filter((id) => fs.readFileSync(`/proc/${id}/cmdline`, 'latin1').includes(`--user-data-dir=${store}\0`))) try { process.kill(id, 'SIGKILL'); } catch (e) { /* it went with the first one */ }
    await p.gone(); await p.end(); ok(inCopy() === c0, 'the power goes 1.5 s after a change; the copy does not have it yet');
    p = await (await new Program('copy-after', { store }).start()).up(); ok((await design(p)).items.length === n0 + 1, 'the next start has it'); post(CLOSE); await p.gone(); ok(inCopy() === n0 + 1, 'and brings the copy up to date, although nothing was changed'); await p.end();

    /* a change while the copy is being written */
    {
      const p = await (await new Program('behind').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(700); const slow = await slowly('fsync', 2500); if (!slow) { await p.end(); return; } p.page.evaluate(() => window.__hear('keep')); await until(() => p.log.some((l) => /^said done/.test(l)), 3000); await tree(p, 0.6, 0.4); await plants(p, 2); await until(() => p.posts.includes('kept'), 9000); slow.kill(); await sleep(500); post(CLOSE); await p.gone(); ok(inCopy() === 2, `a change while the copy is written comes with the next one (${inCopy()})`); await p.end();
    }
  },

  /* 8. it is a program and not a browser */
  async rest() {
    const p = await (await new Program('rest').start()).up();
    await p.page.evaluate(() => { location.href = 'https://example.org/'; }).catch(() => {}); await sleep(500);
    ok(p.net.includes('refused https://example.org/') && await p.page.isVisible('#plan'), 'no other address takes the place of the program');
    p.put('newwindow ' + b64('https://example.org/')); ok(await until(() => p.log.includes('newwindow 1'), 4000), 'no second window opens in it');
    p.put('permission'); ok(await until(() => p.log.includes('permission 2'), 4000), 'and nothing asks for permissions');
    const m = p.posts.length; p.put(`message ${b64('save 5 x.json')} ${b64('https://example.org/')}`); await sleep(400); ok(p.posts.length === m, 'a message from another address is not heard');
    const menu = (sel) => p.page.evaluate((sel) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector(sel).dispatchEvent(e); return !e.defaultPrevented; }, sel);
    ok(!await menu('header.top') && !await menu('#plan') && await menu('#fName'), "the browser's menu comes only in a text field");

    /* Ctrl and the wheel, or a pinch on the touchpad, zoom the plan and never the whole program */
    const box = () => p.page.evaluate(() => document.querySelector('#plan').getAttribute('viewBox') || document.querySelector('#plan svg').getAttribute('viewBox')), turn = (sel, ctrlKey) => p.page.evaluate(([sel, ctrlKey]) => { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, ctrlKey }); document.querySelector(sel).dispatchEvent(e); return e.defaultPrevented; }, [sel, ctrlKey]);
    const wide = await box(), area = await p.page.locator('#plan').boundingBox(); await p.page.mouse.move(area.x + area.width / 2, area.y + area.height / 2); await p.page.keyboard.down('Control'); await p.page.mouse.wheel(0, -240); await p.page.keyboard.up('Control'); await sleep(200);
    ok(await box() !== wide && await p.page.evaluate(() => visualViewport.scale) === 1, 'Ctrl and the wheel zoom the plan'); ok(await turn('header.top', true) && !await turn('header.top', false) && await p.page.evaluate(() => getComputedStyle(document.documentElement).touchAction) === 'pan-x pan-y', 'and do nothing beside it');

    const name = mainWindow().title; p.put('title ' + b64('verdant-studio.localhost/start')); await sleep(300); ok(mainWindow().title === name, 'an address does not stand in the title bar'); p.put('title ' + b64(name));
    const heard = p.posts.length; post(0x218, 4); ok(await until(() => p.posts.slice(heard).includes('keep'), 3000), 'when the computer goes to sleep, the page writes everything');

    /* keys that belong to the window */
    ok(await Promise.race([send(COMMAND, 0xF100, 0), sleep(3000)]) === '0' && !look().some((w) => w.cls === '#32768'), 'Alt alone does not open a menu that nobody sees');
    p.put('key 32 2'); ok(await until(() => look().some((w) => w.cls === '#32768'), 4000, 150), 'Alt and the space bar open the menu of the window'); post(0x1F); ok(await until(() => !look().some((w) => w.cls === '#32768'), 4000, 150), 'and it closes');
    const big = mainWindow().rect.join(), whole = () => until(async () => { const w = mainWindow(); return w && w.rect.join() === '0,0,1440,900' && p.bounds.join() === '0,0,1440,900' && await p.page.evaluate(() => [innerWidth, innerHeight].join()) === '1440,900'; }, 5000);
    p.put('key 122'); ok(await whole(), 'F11 in a window that fills the screen');
    p.put('key 122'); ok(await until(() => mainWindow().rect.join() === big && mainWindow().state === 'max', 5000), 'and back');
    post(COMMAND, 0xF120); await until(() => (mainWindow() || {}).state === 'normal', 5000); const was = mainWindow().rect.join();
    p.put('key 122'); ok(await whole() && p.log.includes('key 1'), 'F11 fills the whole screen with the page');
    ok(await says(p, 'Press F11 to leave full screen'), 'and says how to get back'); p.put('key 122 0 held'); await sleep(300); ok(mainWindow().rect.join() === '0,0,1440,900', 'F11 held down does not flicker'); await p.picture('full-screen');
    hand('scale', 96, 0, 0, 968, 608); ok(await whole(), 'the screen gets another scaling meanwhile, as with a projector: it still fills the screen'); hand('move', 0, 0, 800, 600); await until(() => mainWindow().rect.join() === '0,0,800,600', 3000); post(0x7E, 32, 1440 + 900 * 65536); ok(await whole(), 'and another size as well');
    hand('move', 0, 0, 800, 600); post(COMMAND, 0xF020); await until(() => (mainWindow() || {}).state === 'min', 5000); post(0x7E, 32, 1440 + 900 * 65536); await sleep(300); post(COMMAND, 0xF120); ok(await whole(), 'also when it was minimized while the screen changed');
    const told = p.count('moved'); p.put('key 122'); ok(await until(() => mainWindow().rect.join() === was, 5000), 'and F11 brings the window back to its place'); ok(await until(() => p.count('moved') > told, 3000), 'which the engine hears, or its lists would open where the window was');
    hand('scale', 96, 60, 50, 1160, 780); ok(await until(() => mainWindow().rect.join() === '60,50,1160,780' && p.bounds[2] > 1000, 3000), 'outside of full screen it takes the place that Windows proposes');
    const saves = p.count('said'); await p.page.evaluate(() => { for (let i = 0; i < 5; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, bubbles: true, cancelable: true, repeat: i > 0 })); }); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); await sleep(500);
    ok(!dialog() && p.log.slice(-60).filter((l) => /^said save/.test(l)).length === 1 && p.count('said') > saves, 'Ctrl+S held down opens one Save window and not five');

    const words = await p.page.evaluate(() => { const t = []; for (const m of ['bNew', 'bOpen']) { document.getElementById(m).click(); t.push(document.querySelector('dialog[open]').textContent); document.querySelector('dialog[open]').close(); } return t.join(' '); });
    const mine = await p.page.evaluate(() => { document.querySelectorAll('#menubar [data-menu]')[0].click(); [...document.querySelectorAll('.menu button')].find((q) => q.textContent.startsWith('My designs')).click(); const d = document.querySelector('dialog[open]'), t = d.textContent; d.close(); return t; });
    ok(/tab of its own/.test(words) && /kept in this program/.test(mine) && !/browser/i.test(words) && !/this browser/i.test(mine), 'its texts speak of the program, not of a browser');
    p.errors = p.errors.filter((e) => !/ERR_FAILED|example\.org/.test(e)); p.fine();
    p.put('key 115 2'); ok(await p.gone() && JSON.parse(await p.atClose)['scottDesign.v1'], 'Alt+F4 in the page closes the program'); await p.end();

    /* the lines of the program are to be seen over an open window of the page */
    {
      const p = await (await new Program('hint').start()).up(); await p.page.click('#bExport'); await p.page.waitForSelector('dialog[open]'); await p.page.evaluate(() => window.__hear('hint A line of the program')); ok(await says(p, 'A line of the program') && await p.page.evaluate(() => !!document.querySelector('dialog[open] div[role=status]')), 'a line of the program lies over an open window of the page, not under it'); await p.end();
    }
  },

  /* 9. names and folders that are not plain English */
  async names() {
    const odd = path.join(C, 'users/Jörg Žižek 庭/Local'), dir = path.join(RUN, 'Übung № 1, “Garten”'); fs.mkdirSync(odd, { recursive: true }); fs.mkdirSync(dir, { recursive: true });
    homeAt('C:\\users\\Jörg Žižek 庭\\Local'); fs.copyFileSync(path.join(C, 'VerdantStudio.exe'), path.join(dir, 'VerdantStudio (1).exe'));
    let p = await new Program('odd'); p.exe = winPath(path.join(dir, 'VerdantStudio (1).exe')); p = await (await p.start()).up();
    ok(un64(p.log.find((l) => l.startsWith('environment')).split(' ')[3]).toString() === 'C:\\users\\Jörg Žižek 庭\\Local\\Verdant Studio', 'a user and a folder with foreign letters: the engine keeps its data there');
    const long = 'A long name for a garden, with ä and 庭, '.repeat(3).trim();
    const r = p.page.evaluate((n) => verdantWindow.save(n + '.json', new Blob(['{}'])), long); await saveWindow(); const name = hand('field').trim(); hand('name', winPath(path.join(dir, name)));
    ok(name === long + '.json' && await r === 'saved' && fs.existsSync(path.join(dir, long + '.json')), `a name of ${long.length} letters is kept`);
    const dots = p.page.evaluate(() => verdantWindow.save('my.garden v2.png', new Blob(['x']))); await saveWindow(); hand('name', winPath(path.join(dir, 'my.garden v3')));
    ok(await dots === 'saved' && fs.existsSync(path.join(dir, 'my.garden v3.png')), `a name with a dot and no ending gets the right one: ${fs.readdirSync(dir).filter((f) => /^my/.test(f)).join(', ')}`);
    await p.end(); ok(['window.txt', 'log.txt', 'designs.json'].every((f) => fs.existsSync(path.join(odd, 'Verdant Studio', f))), 'the place of the window, the log and the second copy are kept there as well');
    fs.writeFileSync(path.join(C, 'users/a file'), ''); homeAt('C:\\users\\a file\\Local');   // no folder can be made here
    const q = await new Program('nowhere').start(), d = await question(/folder for your designs/), n = opened().length; hand('press', 'Open in the web browser'); await q.gone();
    ok(d && !q.log.length && await until(() => opened().length > n, 8000) && /Temp\\verdant-studio\.html$/i.test(opened().at(-1)), `where nothing can be kept: “${d && d.texts}”, and it opens in the web browser (${opened().at(-1)})`); await q.end();
    homeAt();
  },

  /* 10. X in the middle of something */
  async closing() {
    const dir = path.join(RUN, 'closing'); fs.mkdirSync(dir, { recursive: true });
    /* Ctrl+S and Alt+F4 in one go, as in Word: the program hears of the one or of the other first (.x) */
    let p; for (const x of ['after', 'before']) {
      p = await (await new Program(`at-once-${x}`).start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); p.x = x; const f = path.join(dir, `at once ${x}.json`);
      await p.page.keyboard.press('Control+s'); const there = await saveWindow() && !p.exit; ok(there, `Ctrl+S and Alt+F4 in the same moment, ${x === 'after' ? 'Save' : 'X'} comes first: the Save window is there`); if (there) { hand('name', winPath(f)); ok(await p.gone() && p.exit.code === 0 && JSON.parse(fs.readFileSync(f, 'utf8')).items.length === 1, 'the file is written, and then the program closes'); } await p.end();
    }

    /* the page has begun to send a file and does not go on */
    p = await (await new Program('stuck').start()).up(); p.put('message ' + b64('save 100 p1 cut.json')); await sleep(300); post(CLOSE); ok(await says(p, 'It closes as soon as this is done') && !p.exit, 'closed while a file is on its way from the page, it waits for it');
    await sleep(1100); post(CLOSE); ok(await p.gone(4000) && p.exit.code === 0, 'a second X closes it all the same'); await p.end();
    p = await (await new Program('double-click').start()).up(); p.put('message ' + b64('save 3 p1 twice.png')); await sleep(60); p.put('key 115 2'); await sleep(500); p.put('key 115 2 held'); await sleep(300); const waits = !p.exit; if (waits) { p.put('message ' + b64('data YWJj')); await sleep(60); p.put('message ' + b64('done')); }
    ok(waits && await saveWindow(), 'but Alt+F4 held down for a moment is one X, and so is a double-click: the Save window comes'); if (waits) { hand('press', 'Cancel'); ok(await p.gone(6000) && p.exit.code === 0, 'and then it closes'); } await p.end();

    /* Save, and X before the program has heard of it */
    p = await (await new Program('late').start()).up(); await p.page.evaluate(() => { setTimeout(() => { const t = performance.now(); while (performance.now() - t < 1500); verdantWindow.save('late.png', new Blob(['abc'])); }, 0); }); await sleep(150); post(CLOSE); const away = await until(() => !mainWindow(), 1000), late = path.join(dir, 'late.png');
    const there = away && await saveWindow() && mainWindow() && await says(p, 'It closes as soon as this is done') && !p.exit; ok(there, 'the page is busy, and Save comes only after X: the window is there again, with its Save window');
    if (there) { hand('name', winPath(late)); ok(await p.gone(6000) && p.exit.code === 0 && fs.readFileSync(late, 'utf8') === 'abc', 'the file is written, and then the program closes'); } await p.end();
    p = await (await new Program('twice-saved').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(800); const twice = path.join(dir, 'twice saved.json'); await p.page.click('#bSave'); await saveWindow(); const late2 = await slowly('fsync', 3000);
    if (late2) { hand('name', winPath(twice)); await says(p, 'Saving…'); await tree(p, 0.6, 0.4); await plants(p, 2); await p.page.keyboard.press('Control+s'); await sleep(200); post(CLOSE); const w = await says(p, 'It closes as soon as this is done') && await saveWindow(); late2.kill(); const one = JSON.parse(fs.readFileSync(twice, 'utf8')).items.length; if (w) { hand('name', winPath(twice)); await question(/already exists/i); hand('press', '&Yes'); }
      ok(w && one === 1 && await p.gone(8000) && p.exit.code === 0 && JSON.parse(fs.readFileSync(twice, 'utf8')).items.length === 2, 'something is drawn while a file goes to a slow drive, Save again, and X: the second Save window comes too, and the file has everything'); } await p.end();

    /* the page goes while it was to write its last changes */
    p = await (await new Program('last-moment', { deaf: true }).start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(700); const t0 = Date.now(); post(CLOSE); await until(() => !mainWindow(), 2000); await p.fall(1); ok(await p.gone(5000) && Date.now() - t0 < 5000, `the page crashes when the window has just closed: it does not wait for an answer (${Date.now() - t0} ms)`); await p.end();

    /* a design file comes from a slow drive: X, and a crash */
    const stick = path.join(dir, 'from the stick.json'); fs.writeFileSync(stick, JSON.stringify(lab('pstick', 7)));
    p = await (await new Program('slow-open').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(800); let slow = await slowly('read,pread64', 3000, stick);
    if (slow) { const n = p.posts.length; await p.twice([winPath(stick)]); ok(await until(() => p.posts.slice(n).some((t) => /^hint Opening/.test(t)), 3000), 'a design file on a slow drive: it says “Opening…”'); await p.fall(1); await p.up(2); ok(await plants(p, 7), 'the page crashes meanwhile: the file is open as soon as the page is there again'); slow.kill(); }
    await p.end(); p = await (await new Program('slow-open2').start()).up(); slow = await slowly('read,pread64', 6000, stick);
    if (slow) { await p.twice([winPath(stick)]); await sleep(900); post(CLOSE); ok(await says(p, 'It closes as soon as this is done') && await p.gone(30000) && p.exit.code === 0, 'closed meanwhile: it closes as soon as the file is read'); slow.kill(); } await p.end();

    /* a file goes to a slow drive, and the person signs out. Soon after the answer Windows ends the program, wherever it is */
    const usb = path.join(dir, 'usb.json'); p = await (await new Program('sign-out-saving').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(800); await p.page.click('#bSave'); await saveWindow(); slow = await slowly('fsync', 2500);
    if (slow) { hand('name', winPath(usb)); ok(await says(p, 'Saving…') && !fs.existsSync(usb) && await send(SHUTDOWN) === '1' && fs.existsSync(usb), 'Windows shuts down while a file goes to a slow drive: the answer comes when it is there'); slow.kill(); await send(OFF, 1); await p.gone(8000); } await p.end();
    /* a moment earlier: the program still reads the file that is there, for it could be another design, and that takes as long on such a drive */
    const inside = () => JSON.parse(fs.readFileSync(usb, 'utf8')).items.length; p = await (await new Program('sign-out-looking', { store: p.store }).start()).up(); await plants(p, 1); await tree(p, 0.6, 0.4); await plants(p, 2); await sleep(800); await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(usb)); await question(/already exists/i); slow = await slowly('read,pread64', 2500, usb);
    if (slow) { hand('press', '&Yes'); ok(await says(p, 'Saving…') && inside() === 1 && await send(SHUTDOWN) === '1' && inside() === 2, 'and while it still looks at the file that is there: the same'); slow.kill(); await send(OFF, 1); await p.gone(8000); } await p.end();
    /* with the question about another version on the screen there is nothing to wait for; when “Replace it” writes, there is */
    p = await (await new Program('sign-out-asking', { store: p.store }).start()).up(); await plants(p, 2); const d = JSON.parse(fs.readFileSync(usb, 'utf8')); fs.writeFileSync(usb, JSON.stringify({ ...d, saves: `${d.saves} othermark`, items: d.items.slice(0, 1) })); await tree(p, 0.3, 0.6); await plants(p, 3); await sleep(800);
    await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(usb)); await question(/already exists/i); hand('press', '&Yes'); await question(/may be newer/); const since = Date.now(); ok(await send(SHUTDOWN) === '1' && Date.now() - since < 8000 && inside() === 1, 'with a question on the screen nobody waits for a file'); await send(OFF, 0); slow = await slowly('fsync', 2500);
    if (slow) { hand('press', 'Replace it'); ok(await says(p, 'Saving…') && inside() === 1 && await send(SHUTDOWN) === '1' && inside() === 3, 'but for the one that “Replace it” writes'); slow.kill(); await send(OFF, 1); await p.gone(8000); } await p.end();
  },

  /* 11. started again while there is one */
  async second() {
    const dir = path.join(RUN, 'second'), next = path.join(dir, 'next one.json'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(next, JSON.stringify(lab('pnext', 7)));
    /* X while a file goes to a slow drive, and then somebody drops the next design on the .exe */
    let p = await (await new Program('changed-mind').start()).up(); const slow = await slowly('fsync', 4000);
    if (slow) {
      const r = p.page.evaluate(() => verdantWindow.save('slow.pdf', new Blob(['x'.repeat(1000)]))); await saveWindow(); hand('name', winPath(path.join(dir, 'slow.pdf'))); await says(p, 'Saving…'); post(CLOSE); await says(p, 'It closes as soon as this is done');
      const code = await p.twice([winPath(next)]); ok(code === 0 && await r === 'saved' && await plants(p, 7) && !p.exit, 'X while a file is written, then started again with another file: the window stays and opens it'); await sleep(700); ok(!p.exit && windows() === 1, 'and does not close after all'); slow.kill();
    }
    /* the window hangs, for example on a network folder. Two of them would write over each other's designs */
    const pid = pidOf(), q = new Program('beside-one-that-hangs', { beside: true }), t0 = Date.now(); process.kill(pid, 'SIGSTOP'); await q.start(); const d = await question(/does not answer at the moment/, 90000), took = Date.now() - t0; process.kill(pid, 'SIGCONT');
    ok(d && !q.log.length && took > 20000, `the first one hangs: after ${Math.round(took / 1000)} s “${d && d.texts}”, and no second one starts`); photo('hangs'); hand('press', 'OK'); ok(await q.gone() && q.exit.code === 0 && windows() === 1 && (await design(p)).items.length === 7, 'the first one goes on when it can'); await q.end(); await p.end();

    /* one that was started as administrator only asks; a normal double-click meanwhile does what it always does */
    const a = await new Program('as-administrator', { admin: true }).start(); await question(/administrator/); const t1 = Date.now(), b = await (await new Program('normal', { beside: true }).start()).up(); ok(Date.now() - t1 < 15000 && windows() === 1, `a normal start does not wait for the question about the administrator (${Date.now() - t1} ms)`);
    hand('press', 'Go on'); await a.gone(); ok(a.exit && a.exit.code === 0 && !a.log.length && windows() === 1 && !b.exit, 'and “Go on” there brings this window to the front, instead of a second one'); await a.end(); await b.end();
  },

  /* 12. other processes of the engine hold its folder, and do not let go of it */
  async held() {
    const p = await new Program('in-use').start([], { ENGINE_FAIL: 'environment:0x800700AA' }), s = () => Math.round((Date.now() - p.t0) / 1000); await until(() => p.count('environment') > 4, 10000);
    const flash = handLater('watch', 5000); await sleep(1500); post(TIMER, SLOW); await sleep(700); post(TIMER, SLOW); await sleep(700); post(TIMER, SLOW); ok(await flash === '' && !p.exit, 'as long as it tries again it does not ask whether to wait: the next try would close the question at once');
    const d = await question(/still in use/, 70000); ok(d && s() >= 59 && s() < 75, `after ${s()} s “${d && d.texts}”`); hand('press', 'Close'); ok(await p.gone(4000) && p.exit.code === 0 && !fs.readdirSync(DATA()).some((f) => /^EBWebView ./.test(f)), 'and the folder stays where it is'); await p.end();

    /* one that hangs at its end does not keep the next one out */
    {
      const h = await (await new Program('hangs-at-its-end', { stays: true }).start()).up(), id = pidOf(); post(CLOSE); await until(() => h.log.includes('close'), 4000); process.kill(id, 'SIGSTOP'); const t0 = Date.now(), n = await new Program('after-it', { beside: true }).start();
      await until(() => n.count('goto') || dialog(), 90000); ok(n.count('goto') && !dialog(), `one that hangs at its end does not keep the next one out (${Math.round((Date.now() - t0) / 1000)} s)`); if (dialog()) hand('press', 'OK');
      process.kill(id, 'SIGCONT'); h.put('exited'); await h.gone(); await h.end(); if (!n.exit) await n.up(); await n.end();
    }
  },

  /* 13. the folder of the engine is damaged, so that it does not start on any day */
  async damaged() {
    const own = () => path.join(DATA(), 'EBWebView'), folders = () => fs.readdirSync(DATA()).filter((f) => /^EBWebView/.test(f)).map((f) => f.replace(/\d+/, '#')).sort().join();
    let p = await (await new Program('day1').start()).up(); await tree(p, 0.45, 0.3); await tree(p, 0.55, 0.3); await plants(p, 2); await p.end(); fs.writeFileSync(path.join(own(), 'damaged'), '0x80004005');
    p = await new Program('day2', { store: path.join(RUN, 'web-new') }).start(); await until(() => p.loads || dialog(), 30000); const took = Date.now() - p.t0; await p.up();   // the new folder is empty, so the page begins with nothing
    ok(!dialog() && (await design(p)).items.length === 2 && p.log.includes('said back') && folders() === 'EBWebView,EBWebView #' && /a new folder for the engine/.test(logFile()), `it begins with a new one after ${Math.round(took / 1000)} s, and the designs come back from the copy (${folders()})`); await p.end();
    p = await (await new Program('day3', { store: path.join(RUN, 'web-new') }).start()).up(); ok(p.count('environment') === 1 && (await design(p)).items.length === 2, 'the next start is as always'); await p.end();

    /* the engine itself is broken: a new folder does not help, and the old one comes back */
    const no = { ENGINE_FAIL: 'environment:0x80004005' }; fs.writeFileSync(path.join(own(), 'mine'), 'x'); p = await new Program('broken', { store: p.store }).start([], no); let d = await question(/did not start/, 40000), t = Date.now() - p.t0; hand('press', 'Close'); await p.gone();
    ok(d && t > 15000 && t < 30000 && fs.existsSync(path.join(own(), 'mine')) && folders() === 'EBWebView,EBWebView #,EBWebView new' && /the old folder is back/.test(logFile()), `where that does not help the old folder comes back (${folders()}), and after ${Math.round(t / 1000)} s it says so`); await p.end();
    p = await new Program('broken2', { store: p.store }).start([], no); d = await question(/did not start/, 40000); t = Date.now() - p.t0; hand('press', 'Close'); await p.gone(); ok(d && t < 14000 && fs.existsSync(path.join(own(), 'mine')), `the next time it does not try that again (${Math.round(t / 1000)} s)`); await p.end();
    p = await (await new Program('repaired', { store: p.store }).start()).up(); ok((await design(p)).items.length === 2 && !p.log.includes('said back'), 'and when the engine works again, everything is there'); await p.end();

    /* X while it exchanges the folders */
    asNew(); p = await (await new Program('day1b').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await p.end(); p = await new Program('impatient', { store: p.store }).start([], no); await until(() => p.count('environment') > 3, 20000); post(CLOSE); ok(await p.gone(6000) && p.exit.code === 0 && !dialog(), 'closed while it tries, it just ends'); await p.end();

    /* an engine that fails before it has made a folder (a policy, for example) */
    asNew(); p = await (await new Program('day1c').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await p.end(); const barred = { ENGINE_FAIL: 'call:0x80070005' };
    p = await new Program('barred', { store: p.store }).start([], barred); await question(/did not start/, 40000); hand('press', 'Close'); await p.gone(); await p.end(); p = await new Program('barred2', { store: p.store }).start([], barred); d = await question(/did not start/, 40000); t = Date.now() - p.t0; hand('press', 'Close'); await p.gone();
    ok(d && t < 14000 && folders() === 'EBWebView,EBWebView new', `an engine that makes no folder: the exchange is not tried again either (${folders()}, ${Math.round(t / 1000)} s)`); await p.end();

    /* the page crashes, and the engine does not start for a while. Its folder was good a moment ago, and it knows more than the copy */
    asNew(); p = await (await new Program('day1d').start()).up(); const { store } = p; await tree(p, 0.45, 0.3); await plants(p, 1); await until(() => inCopy() === 1, 25000); await tree(p, 0.6, 0.3); await plants(p, 2); await sleep(2500); const mark = path.join(own(), 'damaged'); fs.writeFileSync(mark, '0x8007000E');
    await p.fall(1); d = await question(/did not start/, 20000); if (d) { hand('press', 'Close'); await p.gone(5000); } ok(d && folders() === 'EBWebView', `when the page has crashed, its folder is not exchanged (${folders()})`); await p.end();
    if (fs.existsSync(mark)) { fs.renameSync(mark, mark + '-no-more'); p = await (await new Program('day2d', { store }).start()).up(); ok((await design(p)).items.length === 2, 'and the next start has everything'); await p.end(); }

    /* the copy of the designs is damaged, and the engine does not start for a while: a new folder would be an empty program */
    asNew(); p = await (await new Program('day1e').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await p.end(); const mark2 = path.join(own(), 'damaged'); fs.writeFileSync(path.join(DATA(), 'designs.json'), Buffer.alloc(3000)); fs.writeFileSync(mark2, '0x8007000E');
    p = await new Program('day2e', { store: p.store }).start(); d = await question(/did not start/, 20000); if (d) { hand('press', 'Close'); await p.gone(5000); } ok(d && folders() === 'EBWebView', `when the copy of the designs is damaged, the folder is not exchanged either (${folders()})`); await p.end();
    if (fs.existsSync(mark2)) { fs.renameSync(mark2, mark2 + '-no-more'); p = await (await new Program('day3e', { store: p.store }).start()).up(); ok((await design(p)).items.length === 1, 'and later everything is there'); await p.end(); }
  },

  /* 14. no room any more: on the disk of the computer, and in the storage of the page (five million characters for all designs together) */
  async full() {
    const out = path.join(RUN, 'on a stick'), asks = (re) => question(re, 6000); fs.mkdirSync(out, { recursive: true });
    let p = await (await new Program('many').start()).up(), d; await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900);
    await p.page.evaluate(() => { let s = ''; for (let k = 2 ** 22; k >= 1; k = Math.floor(k / 2)) { try { localStorage.setItem('ldProject.photos', s + 'x'.repeat(k)); s += 'x'.repeat(k); } catch (e) { /* too much */ } } });   // other projects with their photos
    for (let i = 0; i < 4; i++) { await tree(p, 0.3 + 0.08 * i, 0.5); await sleep(250); } ok(await toast(p, /The storage is full/), 'the storage of the page is full, and it says so'); await sleep(700);
    ok(await send(SHUTDOWN) === '0' && !dialog(), 'shutting down now would lose the last changes, and Windows hears so'); await send(OFF, 0);
    post(CLOSE); d = await asks(/no room left for all your designs/); ok(d && mainWindow(), `at the end it asks: “${d && d.texts}”`); photo('storage-full'); hand('press', 'Go back'); await until(() => mainWindow().on); ok(!p.exit && !p.log.includes('close'), 'Go back goes back');
    await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(path.join(out, 'full.json'))); await until(() => fs.existsSync(path.join(out, 'full.json')), 5000); await sleep(500);
    ok(JSON.parse(fs.readFileSync(path.join(out, 'full.json'), 'utf8')).items.length === 5, 'the file has everything that is on the screen'); post(CLOSE); ok(await p.gone(6000) && !dialog(), 'and then it closes without a question'); await p.end();
    /* the next day. There was no room for the plan, so the page has it as it was before; what was drawn since is only in the file */
    const shows = (n) => until(() => p.page.evaluate((n) => parseInt(document.querySelector('#sbCount').textContent, 10) === n, n), 6000); p = await (await new Program('next-day', { store: p.store }).start()).up(); ok(await toast(p, /^This is not what you had on the screen last.*press Open/) && await shows(1), 'the next start has the plan as it was before the storage was full, and says so'); await tree(p, 0.6, 0.6); await shows(2); await sleep(900);
    await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(path.join(out, 'full.json'))); await question(/already exists/i); hand('press', '&Yes'); d = await asks(/may be newer than your plan/); ok(d && JSON.parse(fs.readFileSync(path.join(out, 'full.json'), 'utf8')).items.length === 5, 'Save does not put it over the file without a question');
    if (d) hand('press', 'Choose another name'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); post(CLOSE); if (await until(dialog, 3000)) hand('press', 'Close anyway'); await p.gone(6000); await p.end();
    /* somebody looks at one design file after the other, as an instructor does, and there is no room for them any more */
    const one = path.join(out, 'one.json'), two = path.join(out, 'two.json'), box = () => p.page.evaluate(() => { const b = document.querySelector('dialog[open]'); return b ? b.innerText.replace(/\s+/g, ' ') : ''; }); fs.writeFileSync(one, JSON.stringify(lab('pone', 20))); fs.writeFileSync(two, JSON.stringify(lab('ptwo', 12)));
    p = await (await new Program('looks', { store: p.store }).start()).up(); await p.twice([winPath(one)]); await shows(20); await sleep(900); await p.twice([winPath(two)]); ok(await shows(12) && !await box(), 'design files are opened with a double-click, one after the other'); await sleep(900); await p.twice([winPath(one)]); await shows(20); await tree(p, 0.5, 0.35); await shows(21); await sleep(900);
    await p.twice([winPath(two)]); ok(await shows(12) && !await box() && / pone! \*ptwo$/.test(await strip(p)), `something is drawn on one of them, for which there is no room: the next one opens in its own tab, and that one waits with a mark (${await strip(p)})`);
    await p.twice([winPath(one), winPath(two)]); await sleep(2500); ok(await shows(12) && !await box() && / pone! \*ptwo pone_$/.test(await strip(p)), `both files once more: the one that is open comes to the screen, the old version of the other one gets a tab beside it (${await strip(p)})`);
    post(CLOSE); d = await asks(/no room left for all your designs/); ok(d && / \*pone! /.test(await strip(p)) && await shows(21), `at the end it asks, and brings the design to the screen that would be lost (${await strip(p)})`); hand('press', 'Go back'); await until(() => mainWindow().on);
    await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(path.join(out, 'one, drawn on.json'))); await until(() => fs.existsSync(path.join(out, 'one, drawn on.json')), 5000); await sleep(500); post(CLOSE); ok(await p.gone(6000) && !dialog() && JSON.parse(fs.readFileSync(path.join(out, 'one, drawn on.json'), 'utf8')).items.length === 21, `with that one in a file it closes without a question${dialog() ? `: “${dialog().texts}”` : ''}`); if (dialog()) hand('press', 'Close anyway'); await p.end();

    /* the disk. The page's own storage and the second copy are both on it, so what is drawn now is kept nowhere */
    asNew(); const disk = small(path.join(RUN, 'disk'), 'size=120m'), store = path.join(disk, 'web'), fill = path.join(disk, 'fill'); if (!disk) return; let again; const crowd = () => { filled(fill); again = setInterval(() => filled(fill), 150); }, room = () => { clearInterval(again); fs.truncateSync(fill); };
    fs.mkdirSync(path.join(disk, 'data')); fs.mkdirSync(DATA(), { recursive: true }); execFileSync('mount', ['--bind', path.join(disk, 'data'), DATA()]);
    try {
      p = await (await new Program('room', { store }).start()).up(); await tree(p, 0.45, 0.3); await tree(p, 0.55, 0.3); await plants(p, 2); await sleep(800); await p.end(); ok(inCopy() === 2, 'as long as there is room everything is kept');
      p = await (await new Program('looked-at', { store }).start()).up(); await sleep(1200); crowd(); post(CLOSE); ok(await p.gone(8000) && !dialog(), 'the disk is full, but nothing was drawn: it closes without a question'); await p.end(); room();
      p = await (await new Program('no-room', { store }).start()).up(); await sleep(1200); crowd(); await tree(p, 0.35, 0.6); await plants(p, 3); ok(await send(SHUTDOWN) === '0' && !p.exit, 'shutting down now would lose it, and Windows hears so'); await send(OFF, 0); post(CLOSE); d = await asks(/no room left on the disk/);
      ok(d && /In no file yet: “Scott Residence”/.test(d.texts) && mainWindow(), `with something new it asks: “${d && d.texts}”`); photo('disk-full'); hand('press', 'Go back'); await until(() => mainWindow().on); await sleep(300); ok(!p.exit && (await design(p)).items.length === 3, 'Go back: the plan is on the screen as before');
      await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(path.join(out, 'disk.json'))); await until(() => fs.existsSync(path.join(out, 'disk.json')), 5000); await sleep(500); post(CLOSE); ok(await p.gone(8000) && !dialog() && JSON.parse(fs.readFileSync(path.join(out, 'disk.json'), 'utf8')).items.length === 3, 'with the design in a file it closes without a question'); await p.end(); room();
      p = await (await new Program('no-room2', { store }).start()).up(); await sleep(1200); crowd(); await tree(p, 0.25, 0.6); await sleep(600); post(CLOSE); await asks(/no room left on the disk/); hand('press', 'Close anyway'); ok(await p.gone(8000) && p.exit.code === 0, 'Close anyway closes'); await p.end(); room();
      p = await (await new Program('no-room3', { store, ends: true }).start()).up(); await sleep(1200); const had = (await design(p)).items.length; crowd(); await tree(p, 0.25, 0.3); ok(await says(p, 'could not be stored', 20000), 'the disk is full while somebody draws, and it says so'); await tree(p, 0.35, 0.3); await plants(p, had + 2); await sleep(900);
      await p.fall(1); await p.up(2); const now = (await design(p)).items.length; ok(now === had + 2, `then the page crashes, and what was drawn since is still there (${had} + 2, now ${now})`); await sleep(500); ok(await send(SHUTDOWN) === '0', 'shutting down now would lose it, and Windows hears so'); await send(OFF, 0); post(CLOSE); d = await asks(/no room left on the disk/); ok(d, 'it still asks at the end, although the page has just been loaded'); if (d) { hand('press', 'Go back'); await until(() => mainWindow().on); } room();
      if (d) { ok(await until(() => inCopy() === now, 25000, 200), 'with room again the copy has everything'); post(CLOSE); ok(await p.gone(8000) && !dialog(), 'and then it closes without a question'); } await p.end();
      p = await (await new Program('room-again', { store }).start()).up(); const n = (await design(p)).items.length; ok(n >= 2, `the next day, with room again, nothing from before is missing (${n} trees)`); await p.end();
    } finally { clearInterval(again); if (fs.existsSync(fill)) fs.truncateSync(fill); execFileSync('umount', [DATA()]); try { execFileSync('umount', [disk]); } catch (e) { /* the browser still has something open there */ } }

    /* the page could not keep the plan: only the design file counts as saved, not a picture of it */
    {
      const out = path.join(RUN, 'pictures'); fs.mkdirSync(out, { recursive: true }); const p = await (await new Program('picture').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900);
      await p.page.evaluate(() => { let s = ''; for (let k = 2 ** 22; k >= 1; k = Math.floor(k / 2)) { try { localStorage.setItem('ldProject.photos', s + 'x'.repeat(k)); s += 'x'.repeat(k); } catch (e) { /* too much */ } } });
      for (let i = 0; i < 4; i++) { await tree(p, 0.3 + 0.08 * i, 0.5); await sleep(250); } await toast(p, /The storage is full/); await sleep(700);
      const r = p.page.evaluate(() => verdantWindow.save('sheet.png', new Blob(['x']))); await saveWindow(); hand('name', winPath(path.join(out, 'sheet.png'))); await r; post(CLOSE); const d = await question(/no room left for all your designs/, 5000); ok(d && !p.exit, 'a picture of the plan was saved, but not the design: it asks all the same'); if (dialog()) hand('press', 'Close anyway'); await p.gone(6000); await p.end();
    }

    /* a disk that is full already when the program starts for the first time */
    {
      asNew(); const disk = small(path.join(RUN, 'disk2'), 'size=1m'); if (!disk) return; fs.mkdirSync(path.join(disk, 'data')); fs.mkdirSync(DATA(), { recursive: true }); execFileSync('mount', ['--bind', path.join(disk, 'data'), DATA()]); filled(path.join(disk, 'fill'));
      try { const p = await new Program('full-start', { beside: true }).start(); await until(() => p.loads || dialog(), 20000); ok(p.loads && !dialog(), `the disk is full already when it starts for the first time: its window comes all the same ${(dialog() || {}).texts || ''}`); if (dialog()) hand('press', 'Close'); else post(CLOSE); await p.gone(9000); await p.end(); }
      finally { fs.truncateSync(path.join(disk, 'fill')); execFileSync('umount', [DATA()]); execFileSync('umount', [disk]); }
    }
  },

  /* 15. the place and the size of the window */
  async place() {
    let p = await (await new Program('place').start()).up(); const { store } = p, file = path.join(DATA(), 'window.txt'), from = async (text, env, small) => { fs.writeFileSync(file, text + '\n'); const q = new Program('at ' + text, { store }); if (small) q.launch = () => spawn(WINE, ['C:\\hand.exe', 'small', 'C:\\VerdantStudio.exe'], { env: { ...ENV, DISPLAY: SCREEN, ...q.env }, stdio: 'ignore' }); await q.start([], env); if (!env) await q.up(); return q; };
    await p.end();
    for (const [text, what, good] of [['100 100 1100 800 0', 'a place on the screen is taken again', (r) => r.join() === '100,100,1100,800'], ['-1900 100 8 800 0', 'a second screen on the left that is gone', null], ['200 -880 1400 20 0', 'one above it', null], ['300 200 2900 1700 0', 'a window that was bigger than this screen', null], ['100 100 130 120 0', 'a window as small as a stamp', null]]) {
      p = await from(text); const { rect: r, state } = mainWindow(); ok(state === 'normal' && (good ? good(r) : r[0] >= 0 && r[1] >= 0 && r[2] <= 1440 && r[1] < 860 && r[2] - r[0] > 400), `${what}: ${text} -> ${r.join(' ')}`); await p.end();
    }
    p = await from('-1900 100 -10 800 1'); ok(mainWindow().state === 'max' && mainWindow().rect[2] >= 1440 && mainWindow().rect[0] <= 0, 'one that filled a screen that is gone fills this one'); await p.end();

    p = await from('100 60 1300 800 0', null, true); ok(mainWindow().state === 'normal' && p.bounds[2] > 1000, 'a shortcut that is set to “Minimized”: the window comes all the same'); await p.end();
    p = await from('100 60 1300 800 0', { ENGINE_WAIT: '2500' }); await until(() => mainWindow(), 10000); await sleep(400); post(COMMAND, 0xF020); await until(() => (mainWindow() || {}).state === 'min', 5000); await until(() => p.loads, 20000); ok(p.bounds[2] > 1000 && p.bounds[3] > 600 && (await design(p)).items.length === 0, `minimized while it starts: the page has a size and starts (${p.bounds})`);
    post(COMMAND, 0xF120); await until(() => (mainWindow() || {}).state === 'normal', 5000); await p.up(); ok(p.log.filter((l) => /^visible/.test(l)).at(-1) !== 'visible 0', 'and is there when it is brought back'); await p.end();

    /* another size while it says “Starting…”: the words stand in the middle again, as in a window that had this size from the beginning */
    const picture = (name) => { photo(name); return sha(execFileSync('convert', [path.join(OUT, name + '.png'), 'rgb:-'], { maxBuffer: 1e8 })); };
    p = await from('100 60 900 560 1', { ENGINE_WAIT: '5000' }); await until(() => mainWindow(), 10000); await sleep(900); const whole = picture('starting-big'); post(CLOSE); await p.gone(); await p.end();
    p = await from('100 60 900 560 0', { ENGINE_WAIT: '6000' }); await until(() => mainWindow(), 10000); await sleep(900); const less = picture('starting-small'); post(COMMAND, 0xF030); await until(() => mainWindow().state === 'max', 4000); await sleep(600); ok(picture('starting-made-bigger') === whole && less !== whole, 'made bigger while it says “Starting…”, it looks as if it had been that big from the start'); post(CLOSE); await p.gone(); await p.end();

    /* a question while the window is minimized would be out of sight in the corner */
    fs.writeFileSync(file, '100 60 1300 800 0\n'); p = await new Program('asks-small', { store, late: true }).start(); await until(() => p.count('goto'), 10000); await sleep(300); post(COMMAND, 0xF020); await until(() => (mainWindow() || {}).state === 'min', 5000); hand('send', TIMER, SLOW, 0); post(TIMER, SLOW);
    const d = await question(/takes longer than usual/); ok(d && d.rect[0] > 100 && d.rect[1] > 100 && d.rect[2] < 1400 && d.rect[3] < 800, `a question while it is minimized stands in the middle of the screen (${d && d.rect})`); hand('press', 'Wait'); p.options.late = false; p.go(HOME + 'start'); await until(() => p.loads, 20000); await p.end();

    /* the middle of the title bar is on this screen, but not the X; and a log of many years */
    {
      let p = await (await new Program('place2').start()).up(); const { store } = p, file = path.join(DATA(), 'window.txt'); await p.end(); fs.writeFileSync(file, '700 100 1900 900 0\n'); fs.writeFileSync(path.join(DATA(), 'log.txt'), 'a line of the log\r\n'.repeat(40000));
      p = await (await new Program('x-off', { store }).start()).up(); const { rect: r } = mainWindow(); ok(r[2] <= 1440 && r[2] - r[0] > 400, `a window whose X would be off the screen: 700 100 1900 900 -> ${r.join(' ')}`); await p.end(); const size = fs.statSync(path.join(DATA(), 'log.txt')).size; ok(size < 200000, `log.txt does not grow for ever (${size} bytes)`);
    }
  },

  /* 16. the two copies of the designs do not agree */
  async unread() {
    const file = () => path.join(DATA(), 'designs.json'), said = (p, what) => p.log.includes('said ' + what), one = path.join(RUN, 'weeks of work.json'), weeks = lab('pweeks'); fs.writeFileSync(one, JSON.stringify(weeks));
    const mine = (p) => p.page.evaluate(() => Object.fromEntries(Object.entries(JSON.parse(localStorage.ldProjects || '{}')).map(([k, v]) => [k, [v.name, JSON.parse(localStorage['ldProject.' + k] || '{"items":[]}').items.length]]))), counts = async (p) => Object.values(await mine(p)).map((x) => x[1]).sort((a, b) => a - b).join();
    let p = await (await new Program('weeks').start([winPath(one)])).up(); await plants(p, weeks.items.length); await sleep(900); const { store } = p, base = path.join(store, 'Default/Local Storage'), before = await counts(p); await p.end(); const was = fs.readFileSync(file());

    /* The database is empty, and in this moment another program has the copy open for itself. Nothing is known then, so the copy stays as it is, also at the end */
    fs.renameSync(base, base + ' lost'); const backup = await lock(file(), 'alone'); p = await (await new Program('unread', { store }).start()).up();
    ok(await says(p, 'The second copy of your designs could not be read') && !said(p, 'back'), `no design, and the copy cannot be read (${p.net.filter((u) => /copy/.test(u)).length} tries): it says so`); await tree(p, 0.4, 0.4); await tree(p, 0.6, 0.5); await plants(p, 2); await sleep(700); backup.kill('SIGKILL'); await sleep(300); await p.end();
    ok(fs.readFileSync(file()).equals(was), 'the copy stays as it is, also when it can be written again'); p = await (await new Program('read-again', { store }).start()).up(); const both = await counts(p);
    ok(said(p, 'back') && (await design(p)).items.length === 2 && both.split(',').includes(String(weeks.items.length)) && both.split(',').includes('2'), `the next start has both: the new plan on the screen, the old one in My designs (before ${before}, now ${both})`);
    ok(!await p.page.evaluate(() => Object.keys(localStorage).some((k) => /unread/.test(k))) && !await says(p, 'could not be read', 1200), 'and that is over'); await p.end(); ok(Object.keys(readCopy().kept).filter((k) => /^ldProject\./.test(k)).length >= 2, 'the copy has both, too');

    /* the same number of changes on both sides, but the engine has lost something in the middle */
    let c = readCopy(), plan = JSON.parse(c.kept['scottDesign.v1']); const more = JSON.stringify({ ...plan, items: [...plan.items, { ...plan.items[0], id: 'zlast', x: plan.items[0].x + 4 }] }, null, 1); c.kept['scottDesign.v1'] = c.kept['ldProject.' + plan.pid] = more; fs.writeFileSync(file(), JSON.stringify(c));
    p = await (await new Program('same-number', { store }).start()).up(); ok(said(p, 'back') && (await design(p)).items.length === 3, 'the same number on both sides, but not the same designs: the copy, which was written in one piece, counts'); await p.end();
    c = readCopy(); const other = Object.keys(c.kept).find((k) => /^ldProject\./.test(k) && JSON.parse(c.kept[k]).items.length === weeks.items.length); plan = JSON.parse(c.kept[other]); c.kept[other] = JSON.stringify({ ...plan, items: plan.items.slice(1) }, null, 1); c.changes -= 1; fs.writeFileSync(file(), JSON.stringify(c));
    p = await (await new Program('a-hole', { store }).start()).up(); ok(said(p, 'back') && (await mine(p))[other.slice(10)][1] === weeks.items.length - 1 && (await design(p)).items.length === 3, 'a design that both know from the same minute, but not with the same content: the one of the copy, and the rest stays'); await p.end();

    /* the two copies: two versions of one design, and a copy that cannot be read two days in a row */
    {
      const file = () => path.join(DATA(), 'designs.json'), said = (p, what) => p.log.includes('said ' + what), one = path.join(RUN, 'weeks.json'), n = lab().items.length; fs.writeFileSync(one, JSON.stringify(lab('pweeks')));
      const mine = (p) => p.page.evaluate(() => Object.entries(JSON.parse(localStorage.ldProjects || '{}')).map(([k, v]) => { const d = JSON.parse(localStorage['ldProject.' + k] || '{"items":[]}'); return [k, v.name, d.items.length, d.pid === k]; })), brief = (l) => l.map(([k, name, m, own]) => `${name}: ${m}${own ? '' : ' (with the number of another design)'}`).sort().join(', ');
      let p = await (await new Program('version1').start([winPath(one)])).up(); await plants(p, n); await sleep(900); const { store } = p, base = path.join(store, 'Default/Local Storage'), name = (await mine(p)).find((x) => x[0] === 'pweeks')[1]; await p.end(); fs.cpSync(base, base + ' older', { recursive: true });
      p = await (await new Program('version2', { store }).start()).up(); await tree(p, 0.45, 0.3); await plants(p, n + 1); await sleep(900); await p.end(); fs.renameSync(base, base + ' newer'); fs.renameSync(base + ' older', base);
      const backup = await lock(file(), 'alone'); p = await (await new Program('unread1', { store }).start()).up(); await tree(p, 0.45, 0.3); await tree(p, 0.6, 0.5); await tree(p, 0.35, 0.6); await plants(p, n + 3); for (let i = 0; i < 6; i++) { await p.page.keyboard.press('Control+z'); await sleep(60); await p.page.keyboard.press('Control+y'); await sleep(60); } await sleep(900); await p.end();
      p = await (await new Program('unread2', { store }).start()).up(); const day = (await design(p)).items.length; await p.end(); backup.kill('SIGKILL'); await sleep(300);
      p = await (await new Program('both', { store }).start()).up(); const l = await mine(p), two = l.find((x) => x[1] === name + ' (second copy)');
      ok(day === n + 3 && (await design(p)).items.length === n + 3 && l.some((x) => x[0] === 'pweeks' && x[2] === n + 3) && two && two[2] === n + 1 && l.every((x) => x[3]), `two versions of one design, and a copy that could not be read two days in a row: both are there (${brief(l)})`); await p.end();

      /* the program ended hard after the last copy: a design that was changed since stays as it is */
      let c = readCopy(); const k = two ? two[0] : 'none'; if (two) { const list = JSON.parse(c.kept.ldProjects), d = JSON.parse(c.kept['ldProject.' + k]); list[k].t -= 60000; c.kept.ldProjects = JSON.stringify(list); c.kept['ldProject.' + k] = JSON.stringify({ ...d, items: d.items.slice(1) }); c.changes -= 1; fs.writeFileSync(file(), JSON.stringify(c)); }
      p = await (await new Program('newer', { store }).start()).up(); ok(two && !said(p, 'back') && (await mine(p)).find((x) => x[0] === k)[2] === n + 1, 'a design that was changed after the last copy keeps the change'); await p.end();

      /* another program has the copy for a moment, just when the database comes back empty */
      fs.renameSync(base, base + ' lost'); const scan = await lock(file(), 'alone'); setTimeout(() => scan.kill('SIGKILL'), 3500); p = await (await new Program('for-a-moment', { store }).start()).up(); const tried = p.net.filter((u) => /copy/.test(u)).length;
      ok(said(p, 'back') && (await design(p)).items.length === n + 3 && !await says(p, 'could not be read', 1200) && tried > 1, `the copy is held only for a moment: the designs come back (${tried} tries)`);

      /* both together have no room: what is here stays, with its number, and it is tried again the next time */
      await p.page.evaluate(() => { localStorage.setItem('ldProject.pmany', JSON.stringify({ items: [], photo: 'x'.repeat(2700000) })); localStorage.setItem('verdantStudio.unread', '1'); }); await p.end(); c = readCopy(); const list = JSON.parse(c.kept.ldProjects); list.pother = { name: 'Other', kind: 'custom', t: 1700000000000, n: 1, by: '' }; c.kept.ldProjects = JSON.stringify(list); c.kept['ldProject.pother'] = JSON.stringify({ items: [], photo: 'y'.repeat(2700000) }); delete c.kept['ldProject.pmany']; delete c.kept['verdantStudio.unread']; fs.writeFileSync(file(), JSON.stringify(c));
      p = await (await new Program('no-room-for-both', { store }).start()).up(); const s = await p.page.evaluate(() => ({ count: +localStorage['verdantStudio.changes'], unread: localStorage['verdantStudio.unread'], many: (localStorage['ldProject.pmany'] || '').length, listed: Object.keys(JSON.parse(localStorage.ldProjects)).includes('pother') }));
      ok(!said(p, 'back') && s.many > 2700000 && s.count >= c.changes && s.unread && !s.listed && fs.statSync(file()).size > 2700000, `no room for both together: what is here stays, and the copy as well (${JSON.stringify(s)})`); ok(await says(p, 'There is no room here for all of your designs, so some are missing'), 'and it says what helps');
      await p.page.evaluate(() => localStorage.removeItem('ldProject.pmany')); await p.end(); p = await (await new Program('room-for-both', { store }).start()).up(); ok(said(p, 'back') && await p.page.evaluate(() => 'pother' in JSON.parse(localStorage.ldProjects) && localStorage['ldProject.pother'].length > 2700000), 'when something is deleted, the others come back with the next start'); await p.end();
    }
  },

  /* 17. what the designs go through when two things go wrong at once, and in a storage that is nearly full */
  async twofold() {
    const file = () => path.join(DATA(), 'designs.json'), said = (p, what) => p.log.includes('said ' + what), big = path.join(RUN, 'big.json'), all = lab('pbig'), N = all.items.length; fs.writeFileSync(big, JSON.stringify(all));
    const mine = (p) => p.page.evaluate(() => Object.keys(JSON.parse(localStorage.ldProjects || '{}')).map((k) => JSON.parse(localStorage['ldProject.' + k] || '{"items":[]}').items.length).sort((a, b) => a - b).join());
    const other = (p) => p.page.evaluate(() => { document.querySelector('#bNew').click(); document.querySelector('#dlg [data-new="scott"]').click(); }), again = (p, id) => p.page.evaluate((id) => { document.querySelectorAll('#menubar [data-menu]')[0].click(); [...document.querySelectorAll('.menu button')].find((q) => q.textContent.startsWith('My designs')).click(); document.querySelector(`#dlg [data-open="${id}"]`).click(); }, id);

    /* the engine has lost its database while another program holds the copy; at the next start both are put together, and just then the window is closed. The copy was written just after a change: the plan
     * on the screen has it, and its copy in My designs does not have it yet */
    let p = await (await new Program('twice-weeks').start([winPath(big)])).up(), d; await plants(p, N); await sleep(900); const { store } = p, base = path.join(store, 'Default/Local Storage'); await p.end();
    const c = readCopy(), plan = JSON.parse(c.kept['scottDesign.v1']); plan.items.push({ ...plan.items[0], id: 'the-last-one' }); c.kept['scottDesign.v1'] = JSON.stringify(plan); c.changes += 500; fs.writeFileSync(file(), JSON.stringify(c));
    fs.renameSync(base, base + ' lost'); const holds = await lock(file(), 'alone'); p = await (await new Program('twice-without', { store }).start()).up(); await tree(p, 0.3, 0.3); await tree(p, 0.6, 0.5); await plants(p, 2); await sleep(700); holds.kill('SIGKILL'); await sleep(300); await p.end();
    p = await new Program('closed-early', { store, hold: HOME }).start(); ok(await until(() => said(p, 'back'), 20000) && !said(p, 'ready'), 'both are put together, and before the page has come the window is closed'); await p.end();
    p = await (await new Program('after-that', { store }).start()).up(); const l = await mine(p); ok((await design(p)).items.length === 2 && l.split(',').includes('2'), `the next start still has what was drawn without the copy (${l})`);
    ok(l.split(',').includes(String(N + 1)), `and the design of the copy as it was on the screen, not as it was in My designs a moment before (${N + 1})`); await p.end();

    /* the disk was full for a while, and the engine has not written everything of that time. The number of the last change is right, but the text of a design that was deleted then is still there */
    p = await (await new Program('left-over').start()).up(); await tree(p, 0.3, 0.3); await tree(p, 0.6, 0.5); await plants(p, 2); await sleep(900); const web = p.store, beside = (k, v) => p.page.evaluate(([k, v]) => { const f = document.body.appendChild(document.createElement('iframe')); f.contentWindow.localStorage.setItem(k, v); f.remove(); }, [k, v]);   // the program does not know of it
    await beside('ldProject.pdeleted', JSON.stringify(lab('pdeleted', 7))); await p.end(); p = await (await new Program('left-over2', { store: web }).start()).up(); ok(await p.page.evaluate(() => !localStorage.getItem('ldProject.pdeleted')), 'nothing is left of it after the next start');
    /* or a design is there as it was before, and this is noticed only when the process that keeps the designs has crashed */
    await other(p); await sleep(900); const [id, text] = await p.page.evaluate(() => Object.entries(localStorage).find(([k, v]) => /^ldProject\./.test(k) && JSON.parse(v).items.length === 2)), was = JSON.parse(text); was.items.pop(); await beside(id, JSON.stringify(was));
    p.put('failed 4'); ok(await until(() => p.page.evaluate((k) => JSON.parse(localStorage[k]).items.length === 2, id), 6000), 'a design that came back as it was before is put right when the process has crashed that keeps the designs'); await p.end();

    /* nearly full: a design is opened that is in My designs, but there is no room for it as the plan on the screen. Nothing would be lost */
    p = await (await new Program('nearly-full').start([winPath(big)])).up(); await plants(p, N); await sleep(900); await other(p); await sleep(900); await crowd(p, 500); await again(p, 'pbig'); ok(await until(async () => (await strip(p)).includes('*pbig')) && (await design(p)).pid !== 'pbig', 'a design is opened in a storage that is nearly full: there is no room for it as the plan of the next start'); await sleep(700);
    post(CLOSE); ok(await p.gone(6000) && !dialog(), `it is in My designs, so the program closes without a question${dialog() ? `: “${dialog().texts}”` : ''}`); if (dialog()) hand('press', 'Close anyway'); await p.end();

    /* a file of a design that is here in another version, and no room for both: the one from the file gets another number here (keepOther). It is the same design all the same */
    const yard = path.join(RUN, 'yard.json'), pid = () => p.page.evaluate(() => JSON.parse(localStorage.getItem('scottDesign.v1')).pid); fs.writeFileSync(yard, JSON.stringify(lab('pyard', 6))); p = await (await new Program('no-room-for-two').start([winPath(yard)])).up(); await plants(p, 6); await tree(p, 0.45, 0.3); await plants(p, 7); await sleep(900); await crowd(p, 500);
    fs.writeFileSync(yard, JSON.stringify({ ...lab('pyard', 5), saves: 'markone marktwo' })); await p.twice([winPath(yard)]); ok(await plants(p, 5) && await pid() === 'pyard_', 'a file of a design that is here in another version, and no room for both'); await tree(p, 0.45, 0.3); await sleep(900);
    await p.page.click('#bSave'); await saveWindow(); const offers = hand('field').trim(); hand('name', winPath(yard)); await question(/already exists/i); hand('press', '&Yes'); d = await question(/Replace another design|may be newer/, 2500); ok(offers === 'yard.json' && !d && JSON.parse(fs.readFileSync(yard, 'utf8')).items.length === 6, `Save goes on in its file without a question${d ? `: “${d.texts}”` : ''}`); if (d) hand('press', 'Replace it'); await sleep(500);
    await again(p, 'pyard'); await sleep(900); await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(yard)); await question(/already exists/i); hand('press', '&Yes'); d = await question(/may be newer/, 6000); ok(d && JSON.parse(fs.readFileSync(yard, 'utf8')).items.length === 6, 'but the version that was here before does not go over it like that'); if (d) hand('press', 'Choose another name'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); post(CLOSE); if (await until(dialog, 2500)) hand('press', 'Close anyway'); await p.gone(6000); await p.end();

    /* full to the last letter. A design that was made yesterday is written in a few more letters at the first start with it; nothing was drawn */
    p = await (await new Program('brim').start()).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(1500); await crowd(p); post(CLOSE); await p.gone(6000); if (dialog()) hand('press', 'Close anyway'); await p.end();
    p = await (await new Program('brim2', { store: p.store }).start()).up(); await sleep(1500); const one = (await design(p)).items.length; post(CLOSE); ok(await p.gone(6000) && one === 1, 'the next day, with nothing drawn, it closes without a question'); if (dialog()) hand('press', 'Close anyway'); await p.end();

    /* two trees too many for a plan that is kept twice, but not for one that is kept once: it goes into My designs, and nobody has to be asked before a file from outside is opened */
    const three = path.join(RUN, 'three.json'); fs.writeFileSync(three, JSON.stringify(lab('pthree', 3))); p = await (await new Program('once-not-twice').start()).up(); for (let i = 0; i < 5; i++) { await tree(p, 0.3 + 0.08 * i, 0.3); await tree(p, 0.3 + 0.08 * i, 0.6); } await plants(p, 10); await sleep(900); await crowd(p, 60); await tree(p, 0.45, 0.45); await tree(p, 0.55, 0.45); await plants(p, 12); await toast(p, /The storage is full/);
    await p.twice([winPath(three)]); ok(await plants(p, 3) && (await mine(p)).split(',').includes('12'), 'there is no room for the plan twice, but once: it goes into My designs, and a file from outside is opened without a question'); if (await p.page.isVisible('#bAnyway')) await p.page.click('#bAnyway'); await sleep(900); post(CLOSE); if (await until(dialog, 2500)) hand('press', 'Close anyway'); await p.gone(6000); await p.end();

    /* a guest, whose files Windows throws away: here My designs has the design as it was, and only the plan on the screen has what was drawn */
    const back = await guests(); try {
      p = await (await new Program('guest-full').start([winPath(big)], guest())).up(); await plants(p, N); await sleep(900); const more = await p.page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('scottDesign.v1')).items).length); await crowd(p, Math.round(more * 1.4));
      await p.page.keyboard.press('Escape'); await p.page.keyboard.press('Control+a'); await p.page.keyboard.press('Control+d'); ok(await plants(p, 2 * N) && await toast(p, /The storage is full/), 'a guest draws on in a design from a file, and there is room for the plan on the screen, but not in My designs'); await sleep(700);
      post(CLOSE); d = await question(/In no file yet: “Scott Residence”/, 6000); ok(d, `at the end it asks: “${d && d.texts}”`); if (d) hand('press', 'Close anyway'); ok(await p.gone(6000), 'Close anyway closes'); await p.end();
      /* two versions of a design, each in a file of its own. The first one is opened again, then the second one under My designs */
      const one = path.join(RUN, 'version one.json'), two = path.join(RUN, 'version two.json'); fs.writeFileSync(one, JSON.stringify(lab('pversions', 3))); p = await (await new Program('guest-two').start([winPath(one)], guest())).up(); await plants(p, 3); await tree(p, 0.45, 0.3); await plants(p, 4);
      await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(two)); await toast(p, /^Design file saved$/); await p.twice([winPath(one)]); await plants(p, 3); await sleep(900); const other2 = await p.page.evaluate(() => Object.keys(localStorage).find((k) => /^ldProject\./.test(k) && JSON.parse(localStorage[k]).items.length === 4)); if (other2) await again(p, other2.slice(10));
      ok(await plants(p, 4) && fs.existsSync(two), 'a guest looks at two versions of a design, and each is in a file'); await sleep(900); post(CLOSE); ok(await p.gone(6000) && !dialog(), `it closes without a question${dialog() ? `: “${dialog().texts}”` : ''}`); if (dialog()) hand('press', 'Close anyway'); await p.end();
    } finally { back(); }
  },

  /* 18. a guest, whose files Windows throws away */
  async guest() {
    const back = await guests(); let p, d; try {
    p = await (await new Program('guest').start([], guest())).up(); ok(await says(p, 'Your designs may be gone from this computer when you sign out'), 'a guest is told to save the designs as files');
    post(CLOSE); await p.gone(4000); ok(p.exit && !dialog(), 'where nothing was drawn it closes without a question'); await p.end();
    p = await (await new Program('guest2').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); post(CLOSE); d = await question(/In no file yet: “Scott Residence”/); ok(d && mainWindow(), `somebody who has drawn is asked at the end: “${d && d.texts}”`); photo('guest');
    hand('press', 'Go back'); await until(() => !dialog()); await sleep(300); ok(!p.exit && !p.log.includes('close') && mainWindow().on, 'Go back goes back');
    const usb = path.join(RUN, 'usb.json'); await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(usb)); await until(() => fs.existsSync(usb), 5000); await toast(p, /^Design file saved$/); post(CLOSE); await p.gone(4000); ok(p.exit && !dialog() && JSON.parse(fs.readFileSync(usb, 'utf8')).items.length === 1, 'and with everything in a file it closes without a question'); await p.end();
    p = await (await new Program('guest3').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); post(CLOSE); await question(/In no file yet/); hand('press', 'Close anyway'); ok(await p.gone(4000) && p.exit.code === 0, 'Close anyway closes'); await p.end();
    p = await (await new Program('guest4').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); ok(await send(SHUTDOWN, 0, 0x80000000) === '0' && !dialog(), 'signing out without closing it first: Windows hears no, as long as a design is in no file');
    post(CLOSE); ok(await question(/In no file yet/), 'then it goes on as before, even when Windows says nothing more: X still asks'); hand('press', 'Go back'); await until(() => mainWindow().on); await sleep(300);
    await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(path.join(RUN, 'usb2.json'))); await toast(p, /^Design file saved$/); ok(await send(SHUTDOWN, 0, 0x80000000) === '1', 'and yes when it is in one'); await send(OFF, 1); ok(await p.gone(6000) && p.exit.code === 0, 'then it ends'); await p.end();
    const docs = (n) => [`C:\\users\\${USER()}\\Documents\\lost ${process.pid} ${n}.json`, path.join(C, 'users', USER(), 'Documents', `lost ${process.pid} ${n}.json`)]; p = await (await new Program('guest5').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1);
    await p.page.click('#bSave'); await saveWindow(); hand('name', docs(1)[0]); d = await question(/throws away everything in this folder/); ok(d && !fs.existsSync(docs(1)[1]), `his Documents are thrown away too, and it says so before it saves there: “${d && d.texts}”`); photo('guest-documents');
    hand('press', 'Choose another place'); ok(await saveWindow(), 'the Save window comes again'); hand('name', winPath(path.join(RUN, 'usb3.json'))); ok(await toast(p, /^Design file saved$/) && fs.existsSync(path.join(RUN, 'usb3.json')), 'a USB drive is fine');
    for (const n of [2, 3]) { await tree(p, 0.45 + n / 20, 0.3); await p.page.click('#bSave'); await saveWindow(); hand('name', docs(n)[0]); if (n === 2) { await question(/throws away everything/); hand('press', 'Save it here'); } ok(await until(() => fs.existsSync(docs(n)[1]), 5000) && !dialog(), n === 2 ? 'whoever wants it all the same can have it' : 'and is not asked again'); await until(() => mainWindow().on); await sleep(300); } await p.end();
    p = await (await new Program('guest6').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); post(COMMAND, 0xF020); await until(() => mainWindow().state === 'min'); post(CLOSE); await question(/In no file yet/); hand('press', 'Go back'); await until(() => !dialog()); await sleep(300); ok(mainWindow().state !== 'min', 'closed while it is minimized: Go back brings the window back');
    p.put('message ' + b64('save 3 p1 big.png')); await sleep(60); post(CLOSE); await sleep(1100); post(CLOSE); await question(/In no file yet/); hand('press', 'Go back'); await until(() => !dialog()); p.put('message ' + b64('data YWJj')); await sleep(60); p.put('message ' + b64('done')); await until(() => { const q = dialog(); return q && /File name/i.test(q.texts); }, 15000); hand('press', 'Cancel'); await sleep(1500); ok(!dialog() && !p.exit, 'X twice while a file is on its way, and Go back: it does not close by itself afterwards');
    const handed = path.join(RUN, 'handed.json'); fs.writeFileSync(handed, JSON.stringify(lab('phanded', 6))); post(CLOSE); await question(/In no file yet/); await p.twice([winPath(handed)]); hand('press', 'Close anyway'); ok(await plants(p, 6) && !p.exit, 'a file that comes while the question is open is opened, whatever the answer'); post(CLOSE); await question(/In no file yet/); hand('press', 'Close anyway'); await p.gone(4000); await p.end();
    p = await (await new Program('guest7').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900); await p.fall(1); await sleep(150); post(CLOSE); await sleep(1200); post(CLOSE); ok(await question(/In no file yet: “Scott Residence”/) && !p.exit, 'the page crashes, and X is pressed twice before it is back: it asks when the page can say what is in no file'); hand('press', 'Close anyway'); await p.gone(4000); await p.end();
    p = await (await new Program('guest8').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900); p.page.evaluate(() => { setTimeout(() => { const t = Date.now(); while (Date.now() - t < 2500); }, 0); }).catch(() => {}); await sleep(100); post(CLOSE); await sleep(400); await p.fall(0, true); ok(await question(/In no file yet: “Scott Residence”/, 12000) && !p.exit, 'X, and the whole engine goes before the page has answered: it asks as well, when the page is back'); hand('press', 'Close anyway'); await p.gone(4000); await p.end();
    p = await (await new Program('guest9').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900); for (let i = 2; i < 5; i++) { await p.fall(1); await p.up(i); } await p.fall(1); d = await question(/several times/); ok(d && /throws them away when you sign out/.test(d.texts), 'the fourth crash in ten minutes: the message does not say that all is well'); hand('press', 'Close'); await p.gone(6000); await p.end();
    /* the engine does not come back at all */
    p = await (await new Program('guest10').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900); const bad = path.join(DATA(), 'EBWebView/damaged'); fs.writeFileSync(bad, '0x8007000E'); await p.fall(1); await sleep(300); post(CLOSE);
    d = await question(/web browser/, 30000); ok(d && !p.exit && /throws them away when you sign out/.test(d.texts), `the page does not come back after a crash, and X was pressed: it does not end without a word (“${d && d.texts}”)`); if (d) hand('press', 'Close'); await p.gone(8000); await p.end(); fs.renameSync(bad, bad + '-no-more');
    } finally { back(); }
  },

  /* 19. a campus computer. A profile that is the same for everybody is thrown away as well (4), one that comes from a server only on some computers (2) */
  async campus() {
    const back = await guests(); let p; try {
    p = await (await new Program('mandatory').start([], guest(4))).up(); await tree(p, 0.45, 0.3); await plants(p, 1); post(CLOSE); const d = await question(/In no file yet/, 4000); ok(d && !p.exit, 'a profile that is the same for everybody (a computer room) is thrown away as well: it asks');
    await sleep(10500); ok(!!dialog() && !p.exit && !p.log.includes('close'), 'and the question waits as long as the person does'); if (dialog()) hand('press', 'Close anyway'); await p.gone(4000); await p.end();

    /* “Sign out anyway”: Windows does not wait for another answer */
    p = await (await new Program('signs-out').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await send(SHUTDOWN); send(OFF, 1); ok(await p.gone(7000) && !dialog(), 'a guest signs out all the same: the program ends without a question of its own'); if (dialog()) hand('press', 'Close anyway'); await p.gone(3000); await p.end();

    /* the design is on its way to a slow USB drive, the only place where it stays */
    p = await (await new Program('usb-and-out').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(800); await p.page.click('#bSave'); await saveWindow(); const usb = path.join(RUN, 'on its way.json'), slow = await slowly('fsync', 2500);
    if (slow) { hand('name', winPath(usb)); ok(await says(p, 'Saving…') && !fs.existsSync(usb) && await send(SHUTDOWN, 0, 0x80000000) === '1' && fs.existsSync(usb), 'a guest signs out while the design goes to a slow USB drive: yes, but only when it is there'); slow.kill(); await send(OFF, 1); await p.gone(8000); } await p.end();

    /* a user whose files wander from the server to each computer and back. The folder of the program does not go back, and some computers delete what stays (Windows' policy “Delete cached copies of roaming profiles”) */
    const docs = [`C:\\users\\${USER()}\\Documents\\server ${process.pid}.json`, path.join(C, 'users', USER(), 'Documents', `server ${process.pid}.json`)], drops = (on) => wine(['reg', 'add', 'HKLM\\Software\\Policies\\Microsoft\\Windows\\System', '/v', 'DeleteRoamingCache', '/t', 'REG_DWORD', '/d', String(on), '/f']);
    p = await (await new Program('roams').start([], guest(2))).up(); await tree(p, 0.45, 0.3); await plants(p, 1); ok(await send(SHUTDOWN, 0, 0x80000000) === '1', 'a computer that only may throw it away: no question at sign-out'); await send(OFF, 0); post(CLOSE); ok(await p.gone(5000), 'and none at the end'); await p.end();
    drops(1); try {
      p = await (await new Program('roams2').start([], guest(2))).up(); await tree(p, 0.45, 0.3); await plants(p, 1); post(CLOSE); ok(await question(/In no file yet/), 'a computer that deletes them each time asks at the end'); hand('press', 'Go back'); await until(() => mainWindow().on); await sleep(300);
      await p.page.click('#bSave'); await saveWindow(); hand('name', docs[0]); ok(await toast(p, /^Design file saved$/) && fs.existsSync(docs[1]) && !dialog(), 'but not about his Documents: those go to the server'); await p.end();
    } finally { drops(0); }

    /* a guest whose designs are all in a file is not asked: one was only looked at, the other was drawn on, saved, and then the first file was opened again */
    const stick = path.join(RUN, 'from a stick.json'), more = path.join(RUN, 'drawn on.json'); fs.writeFileSync(stick, JSON.stringify(lab('pstick'))); const n = lab().items.length;
    p = await (await new Program('looked-at').start([winPath(stick)], guest())).up(); await plants(p, n); await sleep(900); post(CLOSE); ok(await p.gone(15000) && !dialog(), `a guest who has only looked at a design file is not asked ${(dialog() || {}).texts || ''}`); if (dialog()) hand('press', 'Close anyway'); await p.gone(3000); await p.end();
    p = await (await new Program('to-and-fro').start([winPath(stick)], guest())).up(); await plants(p, n); await tree(p, 0.45, 0.3); await plants(p, n + 1); await sleep(900); await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(more)); await until(() => fs.existsSync(more), 5000); await toast(p, /^Design file saved$/); await p.page.setInputFiles('#fileIn', stick); await plants(p, n); await sleep(900); post(CLOSE); ok(await p.gone(15000) && !dialog(), `nor one who has saved a design and then opened the older file again ${(dialog() || {}).texts || ''}`); if (dialog()) hand('press', 'Close anyway'); await p.gone(3000); await p.end();
    p = await (await new Program('asked').start([], guest())).up(); await tree(p, 0.45, 0.3); await plants(p, 1); await sleep(900); post(CLOSE); await question(/In no file yet/); const second = p.twice([winPath(stick)]); await sleep(2500); hand('press', 'Go back'); ok(await until(async () => (await design(p)).items.length === n, 9000), 'a design file that is opened while it asks at the end: after Go back it comes'); await second; post(CLOSE); await question(/In no file yet/); hand('press', 'Close anyway'); await p.gone(4000); await p.end();
    } finally { back(); }
  },

  /* 21. two computers and one USB drive. At home the plan is still the one from before the computer lab, and whoever forgets to open the file there would save the older plan over the newer one */
  async computers() {
    const dir = path.join(RUN, 'one stick'), at = (n) => path.join(dir, n), read = (n) => JSON.parse(fs.readFileSync(at(n), 'utf8')), F = 'scott-design.json', other = /may be newer than your plan/; fs.mkdirSync(dir);
    const save = async (p, to) => { await sleep(900); await p.page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await p.page.click('#bSave'); await saveWindow(); const n = to || hand('field').trim(), old = fs.existsSync(at(n)); hand('name', to ? winPath(at(n)) : n); if (old) { await question(/already exists/i); hand('press', '&Yes'); } }, xs = () => read(F).items.map((i) => i.x).join();
    const done = async (p) => { const r = await until(async () => (dialog() && other.test(dialog().texts) && 'asks') || await p.page.evaluate(() => document.querySelector('#toast').textContent === 'Design file saved' && 'saved'), 9000); await sleep(300); return r; };
    const away = (who) => { const to = `${DATA()} of ${who} ${path.basename(RUN)}`; fs.renameSync(DATA(), to); return () => { asNew(); fs.renameSync(to, DATA()); }; };

    let p = await (await new Program('home').start()).up(); await tree(p, 0.35, 0.3); await tree(p, 0.6, 0.55); await plants(p, 2); await sleep(900); await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(at(F))); ok(await done(p) === 'saved' && read(F).items.length === 2, 'at home a design is saved on a USB drive'); await p.end(); const { store } = p, home = away('home'), first = xs();

    p = await (await new Program('lab').start([winPath(at(F))])).up(); await plants(p, 2); await p.page.keyboard.press('Escape'); await p.page.keyboard.press('Control+a'); for (let i = 0; i < 4; i++) await p.page.keyboard.press('ArrowRight'); await save(p); const lab1 = await done(p), moved = xs();
    ok(lab1 === 'saved' && read(F).items.length === 2 && moved !== first, 'in the computer lab it is opened, two trees are moved, and Save goes on in the same file without a question'); await p.end(); away('lab'); home();

    /* at home again. First the file is opened while a form is half filled: the page refuses it, and that does not count as opened */
    p = await (await new Program('home2', { store }).start()).up(); await plants(p, 2); await p.page.click('#bNew'); await p.page.click('[data-new="pro"]'); await p.page.fill('[data-pj="name"]', 'Garcia Residence'); await sleep(300); await p.twice([winPath(at(F))]); const no = await toast(p, /^Close this window first/);
    for (let i = 0; i < 3 && await p.page.isVisible('dialog[open]'); i++) { await p.page.keyboard.press('Escape'); await sleep(300); } await tree(p, 0.5, 0.7); await plants(p, 3); await save(p); const d = await question(other, 9000); photo('newer');
    ok(no && d && xs() === moved, `at home again it was not opened, and Save says so before it replaces the file, also when there are not more trees in it: “${d && d.texts}”`); photo('newer');
    hand('press', 'Choose another name'); await until(() => /\(2\)/.test(hand('field')), 8000, 150); const two = hand('field').trim(); hand('name', two); ok(two === 'scott-design (2).json' && await done(p) === 'saved' && read(two).items.length === 3 && xs() === moved, `then both versions are there (“${two}”)`);
    await tree(p, 0.7, 0.7); await plants(p, 4); await save(p); ok(await done(p) === 'saved' && read(two).items.length === 4, 'a version that was saved here is replaced without a question');
    p.paths = { [F]: winPath(at(F)) }; await p.page.click('#bOpen'); const [c] = await Promise.all([p.page.waitForEvent('filechooser'), p.page.click('#bPick')]); await c.setFiles(at(F)); await toast(p, /^Opened/); await plants(p, 2); await tree(p, 0.45, 0.45); await plants(p, 3); await save(p);
    ok(await done(p) === 'saved' && read(F).items.length === 3, 'and one that was opened in the page as well'); await p.end();

    p = await (await new Program('home3', { store }).start()).up(); await plants(p, 3); await tree(p, 0.3, 0.6); await plants(p, 4); await save(p); ok(await done(p) === 'saved' && read(F).items.length === 4, 'the next day it goes on in the same file without a question');
    /* an older version is opened again, from the file with the other name. The newest one was on the screen here a moment ago, but this plan does not go back to it */
    await p.twice([winPath(at(two))]); await toast(p, /^Opened/); await tree(p, 0.3, 0.45); await plants(p, 5); await save(p); const goes = await done(p); await tree(p, 0.55, 0.3); await plants(p, 6); await save(p, F); const known = await done(p);
    ok(goes === 'saved' && read(two).items.length === 5 && known === 'asks' && read(F).items.length === 4, 'a plan that comes from an older version does not replace the newest one without a question, although that was made here'); if (dialog()) hand('press', 'Choose another name'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); await p.end();
/* files from before 1.0.2 do not say which saves they go back to: their bytes do */
    const early = path.join(dir, 'early.json'), bare = (n) => { const d = lab('pearly', n); delete d.saves; d.meta = { ...d.meta, name: 'José Łódź 山' }; fs.writeFileSync(early, JSON.stringify(d, null, 1)); }; bare(3); p = await (await new Program('early', { store }).start([winPath(early)])).up(); await toast(p, /^Opened/); await plants(p, 3); await sleep(900); await p.end();
    bare(5); p = await (await new Program('early2', { store }).start()).up(); await plants(p, 3); await tree(p, 0.3, 0.45); await plants(p, 4); await save(p); ok(await done(p) === 'asks' && read('early.json').items.length === 5, 'a file that an older Verdant Studio has written since: it asks as well'); if (dialog()) hand('press', 'Choose another name'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on);
    bare(3); await save(p); ok(await done(p) === 'saved' && read('early.json').items.length === 4, 'the one that this plan came from is replaced without a question'); bare(6); await tree(p, 0.4, 0.7); await plants(p, 5); await save(p); ok(await done(p) === 'asks', 'and it asks again when somebody has gone on with the old one'); if (dialog()) hand('press', 'Replace it'); ok(await until(() => read('early.json').items.length === 5, 6000), 'it can be replaced all the same');
    /* the plan comes from there, too: it was opened or saved with a program that had no marks yet */
    await p.page.evaluate(() => { for (const k of ['scottDesign.v1', 'ldProject.pearly']) { const d = JSON.parse(localStorage.getItem(k)); delete d.saves; localStorage.setItem(k, JSON.stringify(d)); } }); bare(5); await p.end();
    p = await (await new Program('early3', { store }).start()).up(); await plants(p, 5); await tree(p, 0.55, 0.3); await plants(p, 6); await save(p); ok(await done(p) === 'asks' && read('early.json').items.length === 5 && /may have something in it that your plan does not have/.test(dialog().texts), `and nobody can tell whether the file is newer than a plan from that time: it asks, and does not say more than it knows${dialog() ? ` (“${dialog().texts}”)` : ''}`); if (dialog()) hand('press', 'Replace it'); await until(() => read('early.json').items.length === 6, 6000); await tree(p, 0.6, 0.6); await plants(p, 7); await save(p); ok(await done(p) === 'saved' && read('early.json').items.length === 7, 'but only once'); p.fine(); await p.end();
    /* the page goes down while the Save window is there: the file is written all the same, and the next Save knows it */
    p = await (await new Program('down').start()).up(); await tree(p, 0.35, 0.3); await plants(p, 1); await save(p, 'down.json'); await done(p); await tree(p, 0.55, 0.3); await plants(p, 2); await sleep(900); await p.page.click('#bSave'); await saveWindow(); await p.fall(1); await sleep(500); hand('name', winPath(at('down.json'))); await question(/already exists/i); hand('press', '&Yes'); await until(() => read('down.json').items.length === 2, 6000); await p.up(2); await plants(p, 2);
    await tree(p, 0.7, 0.3); await plants(p, 3); await save(p, 'down.json'); ok(await done(p) === 'saved' && read('down.json').items.length === 3, 'the page crashed while the Save window was there: that file is not taken for one from another computer'); if (dialog()) { hand('press', 'Replace it'); await done(p); }
    /* another version of the design is dropped on the window while a slow drive still writes */
    fs.copyFileSync(at('down.json'), at('monday.json')); await tree(p, 0.3, 0.6); await plants(p, 4); await sleep(900); p.paths = { 'monday.json': winPath(at('monday.json')) }; const slow = await slowly('fsync', 5000);
    if (slow) { await save(p, 'down.json'); await says(p, 'Saving…'); await p.page.evaluate((s) => { const t = new DataTransfer(); t.items.add(new File([s], 'monday.json')); document.querySelector('#plan').dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })); }, fs.readFileSync(at('monday.json'), 'utf8')); await toast(p, /^Opened monday/); await until(() => read('down.json').items.length === 4, 15000); slow.kill(); await sleep(1000);
      await tree(p, 0.6, 0.6); await plants(p, 4); await save(p, 'down.json'); ok(await done(p) === 'asks', 'a version that was dropped there while a slow drive still wrote is not the one that was saved'); if (dialog()) { hand('press', 'Choose another name'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); } }
    /* the file is there, but it cannot be read: a file of OneDrive that is only on the web, for example, and no network */
    const far = at('down.json'), more = read('down.json'); fs.writeFileSync(far, JSON.stringify({ ...more, saves: `${more.saves} othermark`, items: more.items.concat(more.items.map((i) => ({ ...i, id: i.id + 'b' }))) }, null, 1)); const all = read('down.json').items.length; await sleep(900); await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(far)); await question(/already exists/i);
    const bad = spawn('strace', ['-f', '-qq', '-p', String(pidOf()), '-P', far, '-e', 'trace=read,pread64', '-e', 'inject=read,pread64:error=EIO', '-o', '/dev/null'], { stdio: 'ignore' }); let there = true; bad.on('error', () => { there = false; }); await sleep(900); hand('press', '&Yes'); const said = await question(/cannot be read now/, 6000); bad.kill();
    ok(there && said && read('down.json').items.length === all, `a file that is there and cannot be read is not replaced without a word${said ? ` (“${said.texts}”)` : there ? '' : ', left out: this needs strace'}`); if (dialog()) { hand('press', 'Choose another name'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); }
    /* another program has the newer file for itself for a moment: OneDrive, for example, which is just putting it there */
    await sleep(900); await p.page.click('#bSave'); await saveWindow(); hand('name', winPath(far)); await question(/already exists/i); const held = spawn(WINE, ['C:\\hand.exe', 'lock', winPath(far), '700', 'alone'], { env: { ...ENV, DISPLAY: SCREEN }, stdio: ['ignore', 'pipe', 'ignore'] }); await new Promise((r) => held.stdout.once('data', r)); hand('press', '&Yes');
    ok(await done(p) === 'asks' && read('down.json').items.length === all, 'one that another program has for itself for a moment is looked at a little later, and not replaced unseen'); if (dialog()) { hand('press', 'Choose another name'); await saveWindow(); hand('cancel'); await until(() => mainWindow().on); } p.fine(); await p.end();
  },

  /* 22. several designs at the same time, each behind its own tab */
  async tabs() {
    const dir = path.join(RUN, 'tabs'), at = (n) => path.join(dir, n), read = (n) => JSON.parse(fs.readFileSync(at(n), 'utf8')), said = (p, re) => p.log.filter((l) => re.test(l)).length, file = () => path.join(DATA(), 'designs.json'); fs.mkdirSync(dir, { recursive: true });
    const yard = (pid, name, n) => ({ version: 3, meta: { date: '01/02' }, pid, site: { kind: 'custom', pro: true, name, client: '', w: 90, h: 110, street: 'bottom', north: 0 }, wants: [], items: Array.from({ length: n }, (_, i) => ({ id: `${pid}${i}`, type: 'dshrub', x: 8 + (i % 9) * 8, y: 8 + Math.floor(i / 9) * 7, r: 2 })) });
    const make = (n, pid, name, k) => { fs.writeFileSync(at(n), JSON.stringify(yard(pid, name, k))); return winPath(at(n)); }, has = (p, want, ms = 6000) => until(async () => await strip(p) === want, ms), title = (name) => until(() => ((mainWindow() || {}).title || '').startsWith(`${name} · `), 4000);
    const go = async (p, pid) => { await p.page.click(`.doctab[data-doc="${pid}"] [role="tab"]`); await until(async () => (await strip(p)).includes('*' + pid), 4000); }, kept = (p, pid) => p.page.evaluate((k) => JSON.parse(localStorage['ldProject.' + k] || '{"items":[]}').items.length, pid);
    /* Save, and Enter in its window: the file that it offers. That one is there already, so Windows asks */
    const save = async (p, to) => { await p.page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await p.page.click('#bSave'); await saveWindow(); const offers = hand('field').trim(), there = fs.existsSync(at(to || offers)); hand('name', winPath(at(to || offers))); if (there) { await question(/already exists/i); hand('press', '&Yes'); } return offers; };
    const a = make('garcia.json', 'pa', 'Garcia Residence', 3), b = make('miller.json', 'pb', 'Miller Garden', 5), c = make('lee.json', 'pc', 'Lee Courtyard', 7);

    /* three files dropped on the .exe together */
    let p = await (await new Program('tabs').start([a, b, c])).up(), d; const { store } = p, base = path.join(store, 'Default/Local Storage');
    ok(await has(p, 'pa pb *pc') && await says(p, '3 files were opened. Each has a tab of its own above the plan.') && said(p, /^said opened \d+ p[abc]$/) === 3 && await title('Lee Courtyard'), `three design files dropped on the .exe open in three tabs, and the last one is on the screen (${await strip(p)}; “${mainWindow().title}”)`); await p.picture('tabs');
    const offers = []; for (const pid of ['pc', 'pa', 'pb']) { await go(p, pid); offers.push(await save(p)); await toast(p, /^Design file saved$/); await until(() => mainWindow().on); await sleep(250); }
    ok(offers.join() === 'lee.json,garcia.json,miller.json' && ['garcia.json', 'miller.json', 'lee.json'].map((n) => `${read(n).pid} ${read(n).items.length}`).join() === 'pa 3,pb 5,pc 7' && await title('Miller Garden'), `Save in each tab offers the file of its own design, and puts it there (${offers.join(', ')})`);

    /* a slow drive, and somebody goes to another tab while it is still writing */
    await go(p, 'pa'); await tree(p, 0.45, 0.6); await sleep(900); const brake = await slowly('fsync', 2500);
    if (brake) { await save(p); await go(p, 'pb'); await tree(p, 0.45, 0.6); const t = await toast(p, /saved$/, 15000); brake.kill(); await sleep(300); ok(/“Garcia Residence” saved/.test(t) && read('garcia.json').pid === 'pa' && read('garcia.json').items.length === 4 && read('miller.json').items.length === 5, `another tab is clicked while a slow drive still writes: the file has the design it was made for, and the message names it (“${t}”)`); }
    await sleep(700); ok(await kept(p, 'pa') === 4 && await kept(p, 'pb') === 6, 'and each design has its own tree');

    /* drawn in one, another one clicked, and X at once */
    await go(p, 'pc'); await tree(p, 0.45, 0.6); await p.page.click('.doctab[data-doc="pa"] [role="tab"]'); post(CLOSE); ok(await p.gone() && !dialog(), 'X right after a click on another tab closes without a question'); const last = JSON.parse(await p.atClose), copy = readCopy().kept, n = (all, k) => JSON.parse(all['ldProject.' + k]).items.length;
    ok([last, copy].every((x) => ['pa', 'pb', 'pc'].map((k) => n(x, k)).join() === '4,6,8' && x['scottDesign.tabs'].trim() === '{"at":"pa","open":["pa","pb","pc"]}'), 'what was drawn last in the other one is stored, and in the second copy as well'); await p.end();
    p = await (await new Program('tabs2', { store }).start()).up(); ok(await has(p, '*pa pb pc') && await title('Garcia Residence') && await toast(p, /^Your last design was restored: Garcia Residence/), `the next start has the same tabs, in the same order, with the same one on the screen (${await strip(p)})`);
    await go(p, 'pb'); ok(await plants(p, 6), 'and a click on one of them opens its design');

    /* the page crashes; then the engine has lost its database */
    await go(p, 'pc'); await sleep(500); await p.fall(1); await p.up(2); ok(await has(p, 'pa pb *pc') && await plants(p, 8) && !dialog(), `the page crashes: the same tabs are there again (${await strip(p)})`); await p.end();
    fs.renameSync(base, base + ' gone'); p = await (await new Program('tabs3', { store }).start()).up(); ok(await has(p, 'pa pb *pc') && await plants(p, 8) && await kept(p, 'pa') === 4, `the engine has lost its database: the tabs come back from the second copy (${await strip(p)})`);

    /* a file of a design that waits behind its tab */
    await go(p, 'pb'); await p.twice([a]); ok(await has(p, '*pa pb pc') && await plants(p, 4) && windows() === 1, `a second start with the file of a design that is open brings its tab to the screen, and makes no second one (${await strip(p)})`);
    await p.twice([make('newer.json', 'pd', 'Evans Yard', 2)]); ok(await has(p, 'pa pb pc *pd') && await title('Evans Yard'), 'one that is not open yet gets a tab of its own');

    /* the storage is full, and the design for which there was no room waits behind its tab */
    await go(p, 'pa'); await crowd(p); for (let i = 0; i < 3; i++) for (const k of ['Escape', 'Control+a', 'Control+d']) await p.page.keyboard.press(k); await sleep(900); const many = await p.page.textContent('#sbCount'); await go(p, 'pb'); ok(await has(p, 'pa! *pb pc pd'), `there is no room for what was drawn on one of them: its tab has a mark (${await strip(p)})`); photo('tabs-full');
    ok(await send(SHUTDOWN) === '0' && !dialog(), 'shutting down now would lose it, and Windows hears so, although another one is on the screen'); await send(OFF, 0); ok(await has(p, '*pa! pb pc pd'), `called off, that one is on the screen: it is the one to save (${await strip(p)})`); await go(p, 'pb');
    post(CLOSE); d = await question(/no room left for all your designs/); ok(d && await has(p, '*pa! pb pc pd'), `X asks, and the design that would be lost comes to the screen (${await strip(p)})`); hand('press', 'Go back'); await until(() => mainWindow().on);
    await go(p, 'pb'); await save(p); await toast(p, /^Design file saved$/); await sleep(300); post(CLOSE); d = await question(/no room left for all your designs/); ok(d && !p.exit, 'Save of another one does not silence that question'); hand('press', 'Go back'); await until(() => mainWindow().on); await has(p, '*pa! pb pc pd');
    await save(p, 'garcia, drawn on.json'); await toast(p, /^Design file saved$/); await sleep(300); ok(await has(p, '*pa pb pc pd') && read('garcia, drawn on.json').items.length === 32 && /^32 /.test(many), `its own Save takes the mark away, and the file has everything (${many})`); post(CLOSE); ok(await p.gone(8000) && !dialog(), `and then it closes without a question${dialog() ? `: “${dialog().texts}”` : ''}`); if (dialog()) hand('press', 'Close anyway'); await p.end();

    /* a guest, whose files Windows throws away: every design that is in no file is named, whichever tab is open */
    const back = await guests(); try {
      p = await (await new Program('tabs-guest').start([make('one.json', 'pe', 'Garcia Residence', 3), make('two.json', 'pf', 'Miller Garden', 4), make('three.json', 'pg', 'Lee Courtyard', 5)], guest())).up(); await has(p, 'pe pf *pg'); for (const pid of ['pe', 'pf']) { await go(p, pid); await tree(p, 0.45, 0.6); await sleep(900); } await go(p, 'pg');
      post(CLOSE); d = await question(/In no file yet/); ok(d && /“Garcia Residence”/.test(d.texts) && /“Miller Garden”/.test(d.texts) && !/Lee/.test(d.texts), `a guest who has drawn on two of three designs hears of both: “${d && d.texts}”`); hand('press', 'Go back'); await until(() => mainWindow().on);
      await go(p, 'pe'); await save(p, 'one, drawn on.json'); await toast(p, /^Design file saved$/); await sleep(300); post(CLOSE); d = await question(/In no file yet/); ok(d && !/“Garcia Residence”/.test(d.texts) && /“Miller Garden”/.test(d.texts), 'and when one of them is saved, only of the other'); hand('press', 'Go back'); await until(() => mainWindow().on);
      await go(p, 'pf'); await save(p, 'two, drawn on.json'); await toast(p, /^Design file saved$/); await sleep(300); post(CLOSE); ok(await p.gone(6000) && !dialog(), 'with both in files it closes without a question'); if (dialog()) hand('press', 'Close anyway'); await p.end();
    } finally { back(); }

    /* the Scott lab turned off under File → Settings, for somebody who works with clients */
    const settings = (p) => p.page.evaluate(() => { document.querySelectorAll('#menubar [data-menu]')[0].click(); [...document.querySelectorAll('.menu button')].find((q) => q.textContent.startsWith('Settings')).click(); });
    p = await (await new Program('no-lab').start()).up(); const s2 = p.store, base2 = path.join(s2, 'Default/Local Storage'); await settings(p); const words = await p.page.textContent('#dlg'); await p.page.click('#setScott'); await sleep(300); ok(!await p.page.isChecked('#setScott') && /kept in this program/.test(words) && !/browser/i.test(words) && await title('Untitled project'), `the lab is turned off: an empty project takes the place of the plan with nothing in it (“${mainWindow().title}”)`); await p.picture('settings'); await p.page.keyboard.press('Escape'); await sleep(500);
    post(CLOSE); ok(await p.gone(6000) && !dialog(), 'nothing was drawn: it closes without a question'); await p.end(); p = await (await new Program('no-lab2', { store: s2 }).start()).up(); await p.page.click('#bNew'); ok(await title('Untitled project') && await p.page.locator('#dlg [data-new]').count() === 2, 'the next start begins with an empty project, and New has the two choices without the lab'); await p.page.keyboard.press('Escape'); await p.end();
    fs.renameSync(base2, base2 + ' gone'); p = await (await new Program('no-lab3', { store: s2 }).start()).up(); ok(await title('Untitled project'), 'also when the engine has lost its database'); await settings(p); await p.page.click('#setScott'); await sleep(300); await p.page.keyboard.press('Escape'); ok(await title('Scott Residence'), 'turned on again, the plan of the lab is back'); p.fine(); await p.end();
  },
};

(async () => {
  fs.mkdirSync(RUN, { recursive: true });
  const tools = path.join(OUT, 'engine'); execFileSync('python3', [path.join(__dirname, 'build.py'), tools], { stdio: 'inherit' });
  const screen = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1440x900x24', '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });   // it finds a free number itself, so several runs can go on side by side
  screen.stdio[3].on('data', (d) => { SCREEN += d; }); await until(() => SCREEN.endsWith('\n'), 10000); SCREEN = ':' + SCREEN.trim();
  putBack(true); if (!fs.existsSync(C)) { console.log('[windows] making a place for Wine'); wine(['cmd', '/c', 'ver']); } else try { wine(['wineboot', '-k']); } catch (e) { /* nothing was running */ }   // a run that was broken off can have left its program: this one would only bring it to the front
  fs.cpSync(tools, path.join(C, 'engine/117.0.2045.28'), { recursive: true }); fs.copyFileSync(path.join(tools, 'hand.exe'), path.join(C, 'hand.exe')); fs.copyFileSync(path.join(ROOT, 'dist/VerdantStudio.exe'), path.join(C, 'VerdantStudio.exe'));
  engineAt('C:\\engine\\117.0.2045.28'); homeAt();   // a run that was stopped in the part names has left it at another place
  wine(['reg', 'add', 'HKCU\\Software\\Wine\\X11 Driver', '/v', 'Managed', '/d', 'N', '/f']);   // Wine draws the frames and moves the windows itself: there is no window manager here
  for (const kind of ['standin', 'https']) wine(['reg', 'add', `HKCR\\${kind}\\shell\\open\\command`, '/ve', '/d', 'C:\\hand.exe opened "%1"', '/f']);   // hand.exe plays the web browser
  wine(['reg', 'add', 'HKCR\\.html', '/ve', '/d', 'standin', '/f']);
  const only = (process.env.ONLY || '').split(',').filter(Boolean); process.on('unhandledRejection', (e) => ok(false, `something broke off: ${String((e && e.stack) || e).slice(0, 700)}`));   // for example a Chromium for which there was no memory: the part says so, and the others still run
  for (const n of only) if (!parts[n]) ok(false, `there is no part “${n}”, only ${Object.keys(parts).join(', ')}`);
  for (const [name, part] of Object.entries(parts)) {
    if (only.length && !only.includes(name)) continue;
    const t0 = Date.now(); putBack(true); engineAt('C:\\engine\\117.0.2045.28');   // whatever a part that broke off has left
    try { await Promise.race([part(), sleep(480000).then(() => { throw new Error('it hangs'); })]); } catch (e) { ok(false, `${name} stopped: ${e.stack.slice(0, 700)}`); hand('kill'); homeAt(); if (e.message === 'it hangs') { console.log('[windows] it may still go on beside what comes next, so this is the end. ONLY=… runs the other parts'); break; } }
    console.log(`[windows] ${name}: ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  putBack(true); try { wine(['wineboot', '-k']); } catch (e) { /* it has ended */ }
  screen.kill(); process.exit();
})();
