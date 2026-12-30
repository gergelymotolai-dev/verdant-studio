/* What the Windows program adds to the page. main.cpp puts this in before the page's own script runs: files go through a Save window that says whether they were written (saveBlob in src/app.js asks
 * verdantWindow for it), there is a second copy of all designs, a design file can be dropped on the window or on the program, and there is no browser menu on the plan. The two talk in short messages;
 * both ends are listed in CLAUDE.md. */
(() => {
  const host = window.chrome && window.chrome.webview;
  if (!host || window !== window.top) return;
  const say = (text) => host.postMessage(text);

  /* The engine keeps the designs in a database of its own, and it can lose them without a word: after a power cut the database comes back empty or old, on a full disk the engine throws it away, and when the
   * process that has it crashes, the page is given what was on the disk. So all changes are counted, and there are two copies of everything: one here in memory, one in a file of the program. When a copy knows
   * of more changes than the database, it goes back in. The file: that is looked at in start.html, before the program itself begins */
  const PLAN = 'scottDesign.v1', COUNT = 'verdantStudio.changes', UNREAD = 'verdantStudio.unread', { getItem, setItem, clear } = Storage.prototype, changes = () => Number(getItem.call(localStorage, COUNT)) || 0;
  const put = (kept) => { clear.call(localStorage); for (const k in kept) if (k !== COUNT) setItem.call(localStorage, k, kept[k]); setItem.call(localStorage, COUNT, kept[COUNT] || 0); };   // the number last: if this is cut off, it begins anew the next time
  if (location.pathname === '/start') {
    addEventListener('load', async () => {
      const now = { ...localStorage }, P = 'ldProject.', list = (o) => { try { return JSON.parse(o.ldProjects) || {}; } catch (e) { return {}; } };
      try {
        let r, copy = {}, next = now;
        for (let i = 0; i < 20; i++) { r = await fetch('/copy'); if (r.status !== 500) break; await new Promise((f) => setTimeout(f, 250)); }   // another program can have it open for a moment
        if (!r.ok && r.status !== 404) throw new Error('it is there, but cannot be read');
        try { copy = JSON.parse(await r.text()); } catch (e) { /* there is none yet, or it is damaged: a new one takes its place */ }
        const n = copy.changes, kept = copy.kept;
        if (n > now[UNREAD]) {   // the last time it could not be read, and the engine knew less: each has something that the other does not know. What only the copy has comes into My designs
          const mine = list(now), its = list(kept), plan = JSON.parse(kept[PLAN] || '{}'); if (its[plan.pid]) { kept[P + plan.pid] = kept[PLAN]; its[plan.pid].n = plan.items.length; }   // what was on the screen is newer than its copy in My designs, when the last change was just before
          next = { ...now, [COUNT]: Math.max(n, changes()) + 1 };   // more than both have: if it ends before the page has written anything, the copy must not count as the newer one
          for (const id in its) if (kept[P + id] && kept[P + id] !== now[P + id]) {
            const k = now[P + id] ? `c${Date.now().toString(36)}${Object.keys(mine).length}` : id;   // both have it, in two versions
            next[P + k] = k === id ? kept[P + id] : JSON.stringify({ ...JSON.parse(kept[P + id]), pid: k }); mine[k] = { ...its[id], name: its[id].name + (k === id ? '' : ' (second copy)') };
          }
          next.ldProjects = JSON.stringify(mine);
        } else if (n > changes() || (n === changes() && (Object.keys(kept).some((k) => kept[k] !== now[k]) || Object.keys(now).some((k) => k !== UNREAD && !(k in kept))))) next = { ...kept, [COUNT]: n };   // the same number, too: the engine can have lost something in the middle, also that a design was deleted
        else if (n) { const mine = list(now), its = list(kept); for (const id in mine) if (its[id] && its[id].t === mine[id].t && kept[P + id] && ![kept[P + id], kept[PLAN]].includes(now[P + id])) next = { ...next, [P + id]: kept[P + id] }; }   // the same here
        if (next !== now) { try { delete next[UNREAD]; put(next); } catch (e) { put(now); sessionStorage.setItem('full', 1); throw e; } say('back'); }   // no room for both: as it was, and the page says so
        localStorage.removeItem(UNREAD);
      } catch (e) { if (!now[UNREAD]) localStorage.setItem(UNREAD, changes()); }   // then the copy stays as it is this time, and the next start knows how far the engine was
      finally { location.replace('/'); }
    });
    return;
  }
  /* the one in memory: before the page reads or writes anything */
  let all = { ...localStorage }, count = changes(), timer = 0, weight = 0, behind = false, tried = 0, short = false, safe = { ...all }; const unread = getItem.call(localStorage, UNREAD);   // behind: the file does not have everything yet. The page writes at every start, so an old copy is renewed soon. safe: what is on the disk for certain
  function whole(look) {   // look: at all of it, not only at the number. When the disk was full for a while, something is missing in the middle of what the engine gives back
    if (changes() >= count && !(look && Object.keys(all).some((k) => getItem.call(localStorage, k) !== all[k]))) return;
    try { put(all); say('back'); } catch (e) { count = changes(); }
  }
  for (const what of ['getItem', 'setItem', 'removeItem', 'clear']) {
    const real = Storage.prototype[what];
    Storage.prototype[what] = function (...a) {
      if (this !== localStorage) return real.apply(this, a);
      whole();
      const plan = what === 'setItem' && a[0] === PLAN; if (plan) short = true;
      const r = real.apply(this, a);
      if (plan) short = false;   // otherwise the storage is full, and the plan on the screen is kept nowhere
      if (what === 'getItem') return r;
      if (what === 'setItem') all[a[0]] = String(a[1]); else if (what === 'removeItem') delete all[a[0]]; else all = {};
      try { setItem.call(this, COUNT, count + 1); all[COUNT] = String(++count); } catch (e) { /* no room: the next change is counted */ }
      if (!unread) { behind = true; later(); }
      return r;
    };
  }
  function later() { if (!timer) timer = setTimeout(keep, 15000 + weight / 100); }   // photos to trace make it heavy, then it goes out less often
  function keep() {
    clearTimeout(timer); timer = 0;
    const copy = new Blob([JSON.stringify({ changes: count, kept: all })]), upTo = count, now = { ...all };
    weight = copy.size;
    turn = turn.then(() => send(`copy ${copy.size}`, copy)).then(() => { tried = 0; safe = now; if (count === upTo) behind = false; }, (e) => {   // it tries again, and says so about once a minute. On a full disk the engine keeps nothing either
      if (!(tried++ % 4)) hint(e.message === 'full' ? 'Your last changes could not be stored on this computer. Make room on its disk, or press Save and keep your design on a USB drive.' : 'The second copy of your designs could not be written. Use Save to keep designs as files.');
      later();
    });
  }

  /* Files go over as base64, a piece at a time, and the next piece only when the program has answered: very large messages are said to get stuck on some computers. A multiple of three bytes each, so the
   * pieces can be put together as they come */
  const PIECE = 3 * 2 ** 16;
  const base64 = (blob) => new Promise((yes, no) => {
    const r = new FileReader();
    r.onload = () => yes(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });
  let turn = Promise.resolve(), told = null, asking = false; const going = new Map();
  const word = (text) => new Promise((yes, no) => { told = (what, more) => (what === 'failed' ? no(new Error(more || 'it did not arrive whole')) : yes(what)); say(text); });
  async function send(head, blob) {
    await word(head);
    for (let i = 0; i < blob.size; i += PIECE) await word(`data ${await base64(blob.slice(i, i + PIECE))}`);
    return word('done');
  }
  window.verdantWindow = {
    /* 'saved' or 'declined', or an error when the file could not be handed over. One Save window at a time: the next file waits. id: the design it belongs to, for the name it gets */
    save(name, blob, id = '') {
      const key = [count, id, blob.size, name].join(' ');
      if (going.has(key)) return going.get(key);   // pressed again before the Save window was there, and nothing has changed since: it comes once. The design in another tab can have the same name
      const r = turn.then(() => { asking = true; return send(`save ${blob.size} ${id} ${name}`, blob); }).finally(() => { asking = false; going.delete(key); });
      turn = r.catch(() => {});
      going.set(key, r);
      return r;
    },
    /* A design from this file is on the screen, says the page: it does not take every file. Save goes on in it then, and not in the one of another version. The page cannot see where it lies, but the engine tells
     * the program (from 2023 on; an older one does not: then Save offers a name of its own). id: the number that the design has here */
    opened(file, id) {
      const one = origins.get(file) || file; ids.add(id); taken = file;
      if (one > 0) say(`opened ${one} ${id}`); else try { host.postMessageWithAdditionalObjects(`from ${id}`, [one]); } catch (e) { say(`from ${id}`); }
    },
    /* the version of the program and the licenses of its parts */
    about: () => fetch('/licenses.txt').then((r) => r.text()),
  };

  /* a file goes the way of one chosen in the Open window, with the same checks and the same messages. Several of them go in the order in which they came: each opens in a tab of its own, the last one is on the
   * screen, and a line says so */
  const origins = new WeakMap();   // a file as the page has it -> the one that was dropped, or the number of one that the program hands out
  let opening = Promise.resolve(), waiting = 0, came = 0, opened = 0, taken = null; const ids = new Set();   // ids: which designs are in them; taken: the file that the page opened last
  function open(get, number) {
    if (!waiting++) ids.clear();
    opening = opening.then(async () => {
      const file = await get(), input = document.getElementById('fileIn'), t = new DataTransfer();
      if (!file || !input) return;
      t.items.add(file); input.files = t.files; came++; origins.set(input.files[0], number || file);
      input.dispatchEvent(new Event('change', { bubbles: true }));
      const pause = (ms) => new Promise((r) => setTimeout(r, ms)), there = () => taken !== null && taken === input.files[0];
      await Promise.race([file.text(), pause(15000)]);   // the page reads it in the same way, at the same time
      for (let i = 0; i < 20 && !there(); i++) await pause(25);
      if (there()) opened++;
    }).catch(() => {}).then(() => {   // one that cannot be read is still where it was
      if (--waiting) return;
      if (came > 1 && opened) hint(`${opened < came ? `Only ${opened} of ${came} files could be opened.` : `${came} files were opened.`}${opened < 2 ? '' : ids.size < opened ? ' Where two of them are the same design, they share a tab.' : ' Each has a tab of its own above the plan.'}`);
      came = opened = 0;
    });
  }
  host.addEventListener('message', async (e) => {
    const [, what, rest] = /^(\w+) ?([^]*)$/.exec(String(e.data)) || [];
    if (/^(next|saved|declined|kept|failed)$/.test(what)) { const f = told; told = null; if (f) f(what, rest); }
    if (what === 'hint') hint(rest);
    if (what === 'open') {   // “open 3 My yard.json”: the program hands the file out under /open/3
      const [, id, name] = /^(\d+) ([^]*)$/.exec(rest);
      open(async () => { const r = await fetch(`/open/${id}`); return r.ok && new File([await r.blob()], name, { type: 'application/json' }); }, +id);
    }
    if (what === 'keep' || what === 'leave') {   // the computer may be off in a moment, or the database has just been away; the program is about to end (“wipes” after it: on a computer that then throws everything away)
      whole(true); dispatchEvent(new Event('pagehide'));   // the page writes what it has not written yet
      if (!asking) { if (behind) keep(); await turn; }
      let lost = short, loose = '', tab = null;   // short: the last thing that the page wrote, for when it cannot say it itself
      try {
        lost = !verdantWindow.kept();
        if (!lost) { tab = verdantWindow.adrift()[0]; lost = !!tab; }
        if (rest || tried) loose = verdantWindow.loose(rest ? {} : safe);
      } catch (err) { /* then nobody knows */ }
      say((what === 'leave' ? 'left' : 'safe') + (lost ? ' short' : loose ? ` loose ${loose}` : ''));
      if (tab && what === 'leave') verdantWindow.show(tab);
    }
    if (what === 'show') try { const tab = verdantWindow.kept() && verdantWindow.adrift()[0]; if (tab) verdantWindow.show(tab); } catch (err) { /* then nobody knows */ }   // Windows says “Press Cancel, then Save”
  });

  /* a line in the look of the page's own messages, for things that the page does not know of. One at a time: a new one takes the place of the last one, and the same again only stays longer */
  let line = null, end = 0;
  function hint(text) {
    const d = document.createElement('div'), box = document.querySelector('#dlg[open]') || document.querySelector('dialog[open]') || document.body;   // like the page's own messages: an open window would cover it
    clearTimeout(end); end = setTimeout(() => line.remove(), 2000 + 60 * text.length);
    if (line && line.textContent === text && line.parentNode === box) return;
    if (line) line.remove();
    line = d; d.setAttribute('role', 'status'); d.textContent = text;
    d.style.cssText = 'position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:9999;pointer-events:none;background:#111210;border:1px solid #4A4C46;color:#fff;padding:7px 14px;border-radius:3px;font-size:13px;box-shadow:0 6px 18px rgba(0,0,0,.4)';
    box.appendChild(d);
  }

  /* anything that is dropped would take the place of the program. A field for files (the photo to trace) may have it */
  for (const what of ['dragover', 'drop']) addEventListener(what, (e) => {
    const t = e.dataTransfer, kinds = t ? [...t.types] : [], file = kinds.includes('Files');
    if ((!file && !kinds.includes('text/uri-list')) || (file && e.target.type === 'file')) return;
    e.preventDefault();
    const f = t.files[0], field = f && !/\.json$/i.test(f.name) && document.querySelector('dialog[open] input[type="file"]');   // the photo for a new project, dropped beside its field
    if (what === 'dragover') t.dropEffect = file ? 'copy' : 'none';
    else if (field) { field.files = t.files; field.dispatchEvent(new Event('change', { bubbles: true })); } else for (const one of [...t.files]) open(() => one);
  }, true);

  /* Ctrl and the wheel, or a pinch, zoom the plan and never the whole program: there is no browser menu to take that back */
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { capture: true, passive: false });
  addEventListener('DOMContentLoaded', () => { document.documentElement.style.touchAction = 'pan-x pan-y'; });

  /* the browser's own menu only where it helps: in a field, on marked text, on a picture that is shown to be saved by hand */
  addEventListener('contextmenu', (e) => {
    const t = e.target, field = t.closest && t.closest('textarea, input, [contenteditable]');
    if (t.tagName === 'IMG' || (field && !/^(checkbox|radio|range|color|button|file)$/.test(field.type)) || String(getSelection())) return;
    e.preventDefault();
  });

  addEventListener('load', () => { say('ready'); if (unread) hint(sessionStorage.getItem('full') ? 'There is no room here for all of your designs, so some are missing. Save the ones you see as files and delete them under File → My designs. Then close the program and start it again: the others come back.'
    : 'The second copy of your designs could not be read. If a design is missing, close the program and start it again. Use Save to keep designs as files.'); });
})();
