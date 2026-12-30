/* ------------------------------------------------------------------ tabs: several designs open at the same time
 * One design is on the screen: `state` with its undo steps, marks and view, in app.js. The others wait behind their tabs above the plan, and what belongs to a waiting one stays with its tab (`held`): the
 * plan as it was left, its undo steps, what was selected or half drawn, the part that was in view. It is in My designs as well (`leavePlan`). Where there is no room for it there, its tab is the only place
 * where it is: then the tab has a mark, and nobody closes it without being asked. After a new start the tabs are there again, and a design is read from My designs when its tab is clicked.
 * A design is in one tab only. What waits for an answer (Save, a photo that is being read) keeps the tab it belongs to, for another design can be on the screen by then. */
const TABS_KEY = 'scottDesign.tabs';
const UNDO_ROOM = 4e7;             // so many letters may the undo steps of all waiting designs take together
const DRAWN_ROOM = 2.4e7, DRAWN_KEPT = 3;   // and the finished drawings of the last ones that were left
const LAYERS = { design: 'gDesign', notes: 'gNotes', diagram: 'gDiagram', words: 'gWords', tags: 'gTags' };
let tabs = [], heldNo = 0;         // from left to right: { pid, name, client, by, kind, held, file, late }
const tabOf = (pid) => tabs.find((t) => t.pid === pid);
const stored = (pid) => { try { return localStorage.getItem(PROJ_KEY(pid)); } catch (e) { return null; } };   // what My designs has of a design
const nextIs = () => { try { return pidIn(localStorage.getItem(STORE_KEY)); } catch (e) { return undefined; } };   // which design the next start opens
/* The newest version of a design that this browser has. Every change goes into the plan of the next start at once, and into My designs 0.7 s later (autosave), or not at all when there is no room. So when these two
 * are different versions of one design, that plan is the newer one. The case where it is not has a note (older) */
function newest(pid) {
  const there = stored(pid), next = there === null ? null : nextOf(pid);
  return next === null || sameIn(next, there) ? there : next;
}
/* the plan of the next start, when it is this design and no older version of it */
function nextOf(pid) {
  try { const next = localStorage.getItem(STORE_KEY); return next !== null && (next === stored(pid) || pidIn(next) === pid) && !nextOld() ? next : null; } catch (e) { return null; }
}
/* the same version of a design, perhaps in other words. A start puts in the date where there is none */
function sameIn(a, b) {
  if (a === b) return true;
  try { const [x, y] = [a, b].map((s) => cleanState(JSON.parse(s))); if (!x.meta.date || !y.meta.date) x.meta.date = y.meta.date = ''; return plain(x) === plain(y); } catch (e) { return false; }
}
const allMarks = (a, b) => [...new Set(`${a || ''} ${b || ''}`.split(' ').filter(Boolean))].slice(-300).join(' ');

/* What is picked for the thing that is being drawn point by point: material, style, height, plant, curved or straight. These belong to the program, not to a design, and in another tab somebody may pick something
 * else for the same tool. So they wait along with the points */
const picked = () => ({ preset: toolPreset[tool] && clone(toolPreset[tool]), sp: curSp[tool], smooth: drawSmooth[tool], fence: { ...lastFence } });
function pickAgain(tl, { preset, sp, smooth, fence }) {
  if (preset) toolPreset[tl] = preset; else delete toolPreset[tl];
  if (PLANT_BY_ID[sp]) curSp[tl] = sp;
  if (smooth !== undefined) drawSmooth[tl] = smooth;
  Object.assign(lastFence, fence);
}
/* half drawn or half typed is something, too: such a plan is not an untouched one */
const halfWish = () => ($('wantNew') ? $('wantNew').value : ''), begun = () => !!draft || jobs.length > 0 || !!halfWish().trim();
/* the design on the screen as it is now. kept: My designs has this version */
function holdPlan(kept) {
  const s = snapshot(), last = hist[hIdx] && hist[hIdx].s, job = jobs.length > 0 && tool === JOB_TOOLS[jobs[0]];
  return { state, hist, hIdx, saves, sel, jobs, job, draft, tool: draft || job ? tool : 'select', pick: draft || job ? picked() : null, check: checkRun, refit: showStarters.refit === state.pid, wish: halfWish(), begun: begun(),
    at: [view.cx, view.cy, view.k], s: s === last ? last : s, text: projText, kept, no: ++heldNo };
}
const heldText = (h) => fullText(h.s, h.saves);
const tabText = (t) => (t.pid === state.pid ? fullText(snapshot()) : t.held ? heldText(t.held) : stored(t.pid));
/* Its finished drawing waits along, or drawing two hundred things anew would take a quarter of a second, and a thousand of them two. `renderPlan` compares every thing with it afterwards, as always, so it can
 * never be out of date. There is only one drawing in the page at a time: two designs can have parts of the same name */
function parkDrawing() {
  let size = 0;
  for (const k in LAYERS) for (const s of drawn[k].values()) size += s.length;
  if (size > DRAWN_ROOM) return null;
  const pic = { size, layers: {} };
  for (const k in LAYERS) { const g = $(LAYERS[k]), box = document.createDocumentFragment(); while (g.firstChild) box.appendChild(g.firstChild); pic.layers[k] = [box, drawn[k]]; drawn[k] = new Map(); }
  return pic;
}
function hangDrawing(pic) { for (const k in LAYERS) { const g = $(LAYERS[k]); g.textContent = ''; [, drawn[k]] = pic.layers[k]; g.appendChild(pic.layers[k][0]); } }
madeParked = () => tabs.flatMap((t) => (t.held && t.held.pic ? Object.values(t.held.pic.layers).map(([box]) => box) : []));   // objects.js keeps the pictures that they use

/* A plan in which nothing was done yet: the one of a first start, or the empty project where the lab is turned off. The next design that is opened takes its tab, and it does not stay in My designs. A name in
 * the title block doesn't count: that goes along */
const bareText = (st) => plain({ ...cleanState(st), pid: 0, meta: 0 });
const untouched = (st) => !st.items.length && bareText(st) === bareText(st.site ? yardState() : blankState());
const nothingYet = (st, steps) => untouched(st) && steps.every((h) => h.s.includes('"items":[]'));
/* the empty plan that somebody has handed in is one, too, but whoever opens it wants to see that: it keeps its tab */
const outOfFile = (pid) => { const r = readIndex()[pid] || {}; return !!(r.file || r.saved || (tabOf(pid) || {}).file); };
const spare = (pid, st, steps) => nothingYet(st, steps) && !outOfFile(pid);
const emptyText = (text) => { try { return untouched(cleanState(JSON.parse(text))); } catch (e) { return false; } };
function forget(pid, text) {   // not when another window has drawn in it since
  try { if (text === null || stored(pid) !== text) return; localStorage.removeItem(PROJ_KEY(pid)); const idx = readIndex(); delete idx[pid]; localStorage.setItem(INDEX_KEY, JSON.stringify(idx)); } catch (e) { /* then it stays there */ }
}

/* What is being typed or dragged belongs to the design in which that began: a field takes over what is in it when it is left */
function leaveField() {
  const at = document.activeElement;
  if (at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) && !at.closest('dialog')) at.blur();
  if (editingWant !== -1) saveWant();
  dropDrag(); flush();
}
/* A design comes to the screen: what holdPlan() gave, or { state, saves } of one that was just made or read. It is stored after that, by the caller, so a start never gets a design that this browser cannot
 * draw. on: it is only another version of the design that is there already. Then the tool, a line that is half drawn and what the pointer is down on stay as they are */
function bring(h) {
  const own = JSON.stringify(state.customPlants || []), lab = isScott();
  clearTimeout(libTimer); editingWant = -1; checkRun = false; baseKey = '';
  if (!h.on) { hideTip(); closeMenus(); dropLibDrag(); rowDrag = null; draft = null; measure = null; hover = null; }
  state = h.state; saves = h.saves || ''; sel = h.sel || []; jobs = h.jobs || []; projText = h.text === undefined ? null : h.text; showStarters.refit = h.refit ? state.pid : '';
  registerCustom(state.customPlants);
  if (JSON.stringify(state.customPlants || []) !== own || (libTab !== 'plants' && isScott() !== lab)) {
    for (const k in curSp) if (!PLANT_BY_ID[curSp[k]]) curSp[k] = SP_DEFAULT[k];   // a plant of the other design
    if (!PLANT_BY_ID[libSp]) libSp = SP_DEFAULT.dtree;
    renderLib(); if (h.on) setTool(tool, true);
  } else renderLibInfo();   // its buttons are for the thing that is selected
  $('issues').innerHTML = ''; $('checkBadge').textContent = '';
  [hist, hIdx] = h.hist ? [h.hist, h.hIdx] : [[{ s: snapshot(), label: 'Open' }], 0];
  if (h.pic) hangDrawing(h.pic);
  drawing(); syncMeta(); if (h.wish) $('wantNew').value = h.wish;
  if (h.pick) pickAgain(h.tool, h.pick);
  if (!h.on) { setTool(h.tool || 'select', !!(h.pick && h.pick.preset)); draft = h.draft || null; }
  if (h.at) [view.cx, view.cy, view.k] = h.at; else aim();
  checkRun = !!h.check; renderAll(); allDrawn(); applyView();
  if (h.job) nextJob();
}
/* The plan on the screen goes behind its tab, and `h` comes to the screen in tab `t`. list: the tabs that there are then. When this browser cannot draw it, everything is as it was before */
function swap(h, t, list) {
  const back = holdPlan(leavePlan()), from = tabOf(state.pid), was = tabs, { held, pid } = t;
  back.pic = parkDrawing();
  tabs = list; from.held = back; t.held = null; t.pid = h.state.pid;
  try { bring(h); } catch (e) {
    tabs = was; t.pid = pid; t.held = held; from.held = null;
    bring(back); autosave(snapshot(), true); throw e;
  }
  clearTimeout(projTimer); projTimer = 0; projPending = null; fromNext = null;   // where there was no room for the one that left, its tab has it now
}
/* A design that was just made, or read from a file or from My designs, comes to the screen: in its tab when it has one, in that of a plan in which nothing was done yet, or in a new one */
function switchTo(st, msg) {
  leaveField();
  const marks = st.saves || '', from = tabOf(state.pid), there = tabOf(st.pid), t = there || { pid: st.pid }, spent = !there && !begun() && spare(state.pid, state, hist);
  delete st.saves;
  swap({ state: st, saves: marks, text: stored(st.pid) }, t, there ? tabs : spent ? tabs.map((x) => (x === from ? t : x)) : [...tabs, t]);
  t.file = t.late = ''; t.two = null;
  autosave(snapshot(), true);
  if (spent) forget(from.pid, from.held.text);
  tabsDone();
  if (msg) toast(msg);
}
function tabsDone() { keepTabs(); slimTabs(); saveTabs(); renderTabs(); }

/* Does this window know this version of a design that waits? It is the one that waits, or the one that My designs had when it was left, or what this window has written for the next start. As long as there is nothing
 * else, nobody has drawn on in it in another window */
const known = (h, text) => [h.text, planText].some((x) => x && sameIn(text, x)) || sameIn(text, heldText(h));
const strange = (t) => [stored(t.pid), nextOf(t.pid)].some((x) => x !== null && !known(t.held, x));
const twoOf = (t) => [tabLabel(t), t.pid];   // before it gets a number of its own
const twoSay = ([name, pid]) => `“${name}” was changed in another window, too. This is your version. The other one is ${stored(pid) === null ? 'in that window, or comes with the next start' : 'under File → My designs'}.`;
const notLast = (name) => `This is not the last version of “${name}”: there was no room to keep that one here. If you saved it as a design file, open that file.`;
const stillOld = (t) => !!t.late && sameIn(t.late, stored(t.pid));   // the start found an older version of it, and there is no other one yet

/* to a tab that is there. Returns whether its design is on the screen now */
function goTab(t) {
  if (!t || t.pid === state.pid || !tabs.includes(t)) return !!t && t.pid === state.pid;
  if (dlg.open || baOpen() || madeBusy()) return false;   // a window about the plan on the screen is open, or something is being dragged on it
  leaveField();
  const label = tabLabel(t), listed = stored(t.pid); let h = t.held, there = newest(t.pid), say = '';
  if (h && (h.kept ? there !== null && !known(h, there) : strange(t))) {   // another window of this browser has drawn on in the same design
    if (h.kept) { if (h.hist.length > 1) newer(h, there); else h = null; say = `“${label}” was changed in another window. This is the newer version.`; }
    else { t.two = twoOf(t); renumber(t, versionId(t.pid)); there = null; }
  } else if (h && listed !== null && known(h, listed)) h.text = listed;
  if (!h) try { const st = cleanState(JSON.parse(there)), { saves: marks } = st; delete st.saves; st.pid = t.pid; h = { state: st, saves: marks, text: listed, at: t.held && t.held.at }; } catch (e) {
    tabs = tabs.filter((x) => x !== t); saveTabs(); renderTabs();
    toast(there === null ? `“${label}” is not under My designs any more.` : `“${label}” couldn't be read.`); return false;
  }
  try { swap(h, t, tabs); } catch (e) { renderTabs(); toast(`This ${BROWSER} could not draw “${label}”, so the other plan is on the screen again.`); return false; }
  /* somebody may only look at it: then My designs stays as it is, with the day of the last change. The next start opens it, though */
  const text = fullText(snapshot());
  if (there === null || !sameIn(there, text)) autosave(snapshot(), true);
  else if (there !== listed) onlyNext(there, listed);
  else { projText = there; planLooked(); }
  if (t.two) { say = say || twoSay(t.two); t.two = null; }
  if (t.late) { if (sameIn(t.late, there)) say = say || notLast(label); t.late = ''; }
  tabsDone();
  if (say) toast(say);
  return true;
}
function stepTab(d) { if (tabs.length > 1) goTab(tabs[(tabs.indexOf(tabOf(state.pid)) + d + tabs.length) % tabs.length]); }

/* ------------------------------------------------------------------ the same design in two windows of this browser
 * `projText` is what this window knows of its copy in My designs (null: there was none under this number). When there is another one now, and nothing was drawn here that is not stored, the newer version comes as one more step, so undo goes back to
 * the one that was here */
function newer(h, there) {
  const st = cleanState(JSON.parse(there)); h.saves = allMarks(h.saves, st.saves); delete st.saves; st.pid = h.state.pid;
  const s = snapshot(st), has = new Set(st.items.map((i) => i.id));
  h.hist = [...h.hist.slice(0, h.hIdx + 1), { s, label: 'Changes in another window' }].slice(-100);
  Object.assign(h, { state: st, s, hIdx: h.hist.length - 1, sel: h.sel.filter((id) => has.has(id)), draft: null, pick: null, job: false, tool: 'select', text: there, kept: true });
}
/* The version on the screen came out of the plan of the next start, where another window has written it, and My designs doesn't have it yet. That window does this itself in a moment. This one does it only when
 * nobody else has (the other window was closed, or had no room), and nothing counts as drawn here until something is drawn: `theirs` */
let fromNext = null;   // that version. In a slow browser it can get into My designs only after the next thing was drawn here, and it is no news then
function onlyNext(there, listed) {
  fromNext = there; projText = listed; planText = there; planSeen = false; planOk = true;
  projPending = { pid: state.pid, text: there, ok: true, theirs: true, entry: lineOf(state, Date.now()) };
  clearTimeout(projTimer); projTimer = setTimeout(flushProj, 700);
}
/* has the other window done it by now, or has it even gone on? Then there is nothing to store here, and the next look brings what is newer */
function theirsKept({ pid, text }) {
  const has = stored(pid), last = has === projText ? newest(pid) : null;
  if (has === null || (has === projText && (last === has || sameIn(last, text)))) return false;
  projPending = null; projText = sameIn(has, text) ? has : text; saveTabs(); return true;
}
/* Somebody comes to this window, and the design on the screen may have gone on in another one. A window looks before anything is done in it: only what is drawn in both makes two versions out of a design. With an
 * ordinary click the button is down already when that arrives which was typed over there until this very moment. As long as the press has changed nothing, it goes on with the newer version, and so does a line that
 * is half drawn. When it has, or a window about the plan is open, the look is owed until that is over */
let cameAt = 0, owed = false, typedIn = null;   // when somebody came here; a look is owed; the field in which something was typed that is not taken over yet
const midway = () => pinch || (drag && (drag.moved || drag.copied || /^(lot|measure)$/.test(drag.mode))) || dlg.open || baOpen() || editingWant !== -1 || (typedIn && typedIn === document.activeElement);
/* something was drawn here that no other window can know yet, or that is kept nowhere. In a full storage the plan of the next start can be its only place, but there the others see it */
const unseen = () => commitTimer || (projPending && !projPending.theirs && (projTimer || !projPending.ok));
/* My designs had no room for what was drawn here, so it was only in the plan of the next start. Another window has taken it over there and gone on (arrives): then it is in that one's version, and nothing waits here
 * any more, unless somebody comes back to this window */
const goneOn = () => !!projPending && !!projPending.gone && [nextOf(state.pid), stored(state.pid)].some((x) => x !== null && !sameIn(x, projPending.text) && !sameIn(x, projText));
function catchUp() {
  owed = false;
  if (projPending && !projTimer) renderTabs();   // My designs had no room for this plan, and another window may have taken the only place that it had: then its tab has the mark now
  if (document.hidden || starting || unseen()) return;
  if (midway()) { owed = true; return; }
  const listed = stored(state.pid), there = listed === null ? nextOf(state.pid) : newest(state.pid), mine = projPending ? projPending.text : projText === null ? planText : projText;   // one that never found room there is in the plan of the next start
  if (!there || sameIn(there, mine)) { planAgain(); return; }
  if (projPending && there === projText && nextOf(state.pid) === null) return;   // the one on the screen came out of the plan of the next start, and another window is just moving it into My designs: nothing is newer than this
  const back = { ...holdPlan(true), on: true }, h = { ...back }, at = document.activeElement, field = at && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(at.tagName) ? fieldKey(at) : '', cursor = at === cursorIn;
  try { newer(h, there); bring(h); } catch (e) { bring(back); return; }
  if (field && !at.isConnected) backIn(document, field, cursor);
  if (drag && drag.orig) {   // the things that will be moved, as they are now
    drag.orig = drag.orig.map((o) => byId(o.id)).filter(Boolean).map((o) => clone(o)); const [o] = drag.orig;
    if (o) drag.anchor = o.pts ? o.pts[0] : [o.x, o.y]; else drag = null;
  }
  clearTimeout(projTimer); projTimer = 0; projPending = null; fromNext = null;
  if (there === listed) planLooked(); else onlyNext(there, listed);
  renderTabs();
  toast(`“${tabLabel(tabOf(state.pid))}” was changed in another window. This is the newer version.`);
}
/* What another window writes arrives here a few thousandths of a second later. So for a moment after somebody has come here it looks again when something arrives. And when nothing was drawn in it, but it has put
 * the version that it knew over a newer one, that one comes back: where somebody has only looked at the design, or where this window has moved it (keepPlan) */
function arrives({ key, newValue: text }) {
  if (starting || !key || (key !== STORE_KEY && !key.startsWith(PROJ_KEY('')))) return;
  try {
    const pid = key === STORE_KEY && pidIn(text), now = localStorage.getItem(STORE_KEY);
    if (pid && pid === state.pid && projPending && projPending.gone === undefined) projPending.gone = projPending.ok && Date.now() - planAt > 3000;   // sooner than that it may not have known it
    if (pid && moved && pid === moved.pid && (now === null || now === planText) && stored(pid) === moved.text) { localStorage.setItem(PROJ_KEY(pid), text); moved.text = text; }
    if (key === STORE_KEY && planSeen && text !== planText) {
      planSeen = now === planText;
      if (planSeen && pid && (pid === pidIn(planText) || onlyThere(text, pid))) { localStorage.setItem(STORE_KEY, text); planText = null; planLooked(); }
    }
  } catch (e) { /* nothing is kept here, or there is no room any more */ }
  if (owed || Date.now() - cameAt < 3000) catchUp();
}
/* Something was drawn in both: this one goes on as a design of its own, or it would go over the other one. Called before anything is written. Returns whether that was so. When the other window has only stored
 * what was drawn here, it was not */
function ownNumber() {
  const own = (text) => [projText, fromNext, projPending && projPending.text, planText].some((x) => x && sameIn(text, x)) || sameIn(text, fullText(snapshot())), there = stored(state.pid);
  if (there === null || own(there)) {
    if (there !== null) projText = there;
    /* in a full storage the version of the other window can be the plan of the next start and nothing else */
    let next = null; try { next = localStorage.getItem(STORE_KEY); } catch (e) { /* nothing is kept here */ }
    if (next === null || next === planText || pidIn(next) !== state.pid || nextOld() || own(next)) return false;
  }
  const t = nameTab(tabOf(state.pid));
  const both = twoOf(t);
  renumber(t, versionId(state.pid)); projText = null;
  setTimeout(() => toast(twoSay(both)), 60);   // after the message of the step that is just being stored
  return true;
}
/* The number of another version of a design. The Windows program knows by it that both began as the same one (`lost` in windows/main.cpp) */
function versionId(pid) {
  const idx = readIndex(); let id = pid + '_';
  while (id.length <= 36 && (inTable(idx, id) || stored(id) !== null || tabOf(id) || nextIs() === id)) id += '_';
  return id.length <= 36 ? id : uid();
}
/* an open design gets another number, in its undo steps as well */
function renumber(t, id) {
  const from = t.pid, h = t.held, was = `"pid":"${from}"`, now = `"pid":"${id}"`, step = (x) => ({ ...x, s: x.s.replace(was, now) });
  try { const text = tabText(t); if (filed.has(markIn(text))) filed.add(markIn(text.replace(was, now))); } catch (e) { /* then it counts as one that is in no file */ }
  if (from === state.pid) { state.pid = id; hist = hist.map(step); } else if (h) { h.state.pid = id; h.hist = h.hist.map(step); h.s = h.s.replace(was, now); h.text = null; h.mark = ''; }
  if (showStarters.refit === from) showStarters.refit = id;
  if (tour) for (const k of ['pid', 'on']) if (tour[k] === from) tour[k] = id;
  t.pid = id;
  for (const el of $('docList').children) if (el.dataset.doc === from) el.dataset.doc = id;   // the row may only be drawn again when a press on it is over
}

/* ------------------------------------------------------------------ keeping them
 * what waits behind a tab and found no room is tried again whenever there may be some */
function keepTabs() {
  let news = false;
  for (const t of tabs) {
    const h = t.held;
    if (!h || (h.kept && stored(t.pid) !== null)) continue;
    news = true;
    if (strange(t)) { t.two = twoOf(t); renumber(t, versionId(t.pid)); }   // another window has drawn on in it: that one has the old place, under My designs or for the next start
    try { putAway(JSON.parse(heldText(h)), t.pid, Date.now()); h.kept = true; h.text = stored(t.pid); if (nextIs() === t.pid) oldNext(); } catch (e) { h.kept = false; }
  }
  if (news) renderTabs();   // its number and its mark can be others now
}
/* the undo steps of waiting designs: the oldest go first, and those of the design that waits longest before all others. One stays, so that it is known that something was drawn. The same for the drawings */
function slimTabs() {
  let room = UNDO_ROOM, drawings = DRAWN_ROOM, k = 0;
  for (const h of tabs.map((t) => t.held).filter(Boolean).sort((a, b) => b.no - a.no)) {
    let i = h.hist.length, used = 0;
    while (i > 0 && (used += h.hist[i - 1].s.length) <= room) i--;
    i = Math.max(0, Math.min(i, h.hIdx - 1));
    if (i) { h.hist = h.hist.slice(i); h.hIdx -= i; }
    room = Math.max(0, room - h.hist.reduce((sum, x) => sum + x.s.length, 0));
    if (h.pic && (++k > DRAWN_KEPT || (drawings -= h.pic.size) < 0)) h.pic = null;
  }
}
/* The next start has the same tabs again, and `at` is the one that was on the screen. This page writes the list only when its own tabs have changed: another window has its own. One design alone needs a list only
 * when there was no room for it as the plan of the next start. A design whose last version found no room comes with its name, so that the next start can say so, also when that version is in a file: what the tab would open is an older one */
let tabsText = null;
const atNext = (t) => { const next = nextOf(t.pid); return next !== null && sameIn(next, heldText(t.held)); };   // the next start opens this very version of it
function saveTabs() {
  const nowhere = !!projPending && !projTimer && !untouched(state) && !goneOn(), old = (t) => stillOld(t) || (t.pid === state.pid ? nowhere : !!t.held && !t.held.kept && !untouched(t.held.state) && !atNext(t));
  /* no room at all for the one on the screen, and none for the plan of the next start either: that one opens the design that had this place before (moveNext) */
  const more = nowhere && !planOk && moved && !tabOf(moved.pid) && stored(moved.pid) !== null && nextIs() === undefined ? [moved.pid] : [];
  const list = (f) => JSON.stringify({ at: state.pid, open: [...tabs.map((t) => (f(t) ? [t.pid, t.name] : t.pid)), ...more] });
  const now = tabs.length > 1 || !planOk ? list(old) : '', text = now && now.padEnd(list(() => true).length);   // with room for all names, which come when no room is left
  if (text === tabsText) return;
  for (const x of new Set([text, now])) try { if (x) localStorage.setItem(TABS_KEY, x); else localStorage.removeItem(TABS_KEY); tabsText = text; return; } catch (e) { /* no room: then these designs are only under My designs at the next start */ }
}
function readTabs() {
  let list = {}; const ids = new Map();
  try { tabsText = localStorage.getItem(TABS_KEY) || ''; list = JSON.parse(tabsText || '{}') || {}; } catch (e) { /* it is damaged */ }
  for (const x of (Array.isArray(list.open) ? list.open : []).slice(0, 200)) {
    const [pid, name] = Array.isArray(x) ? x : [x];
    if (typeof pid === 'string' && /^[a-z\d][\w-]{0,39}$/i.test(pid)) ids.set(pid, typeof name === 'string' ? name.slice(0, 80) : '');
  }
  return { at: ids.has(list.at) ? list.at : '', ids };
}
/* list: what readTabs() gave. skip: a design that could not be drawn at the last starts. Returns the names of those that are not there any more, because there was no room for them */
function startTabs(list, skip) {
  const idx = readIndex(), gone = [];
  tabs = [];
  for (const [pid, late] of list.ids) {
    const r = inTable(idx, pid) && idx[pid], here = pid === state.pid;
    if (here) tabs.push({ pid });
    else if (!r || stored(pid) === null) { if (late) gone.push(late); } else if (pid !== skip && (late || labOn || r.kind !== 'scott' || r.n > 0 || outOfFile(pid) || !emptyText(stored(pid)))) tabs.push({ pid, name: r.name, client: r.client, by: r.by, kind: r.kind, late: late && stored(pid) });
  }
  if (!tabOf(state.pid)) tabs.push({ pid: state.pid });
  return gone;
}
/* a design that is there, but not in the list of My designs, would never be found again. Only its line is missing: the design itself stays as it is */
function mendIndex() {
  try {
    const idx = readIndex(), P = PROJ_KEY(''), lost = Object.keys(localStorage).filter((x) => x.startsWith(P) && !inTable(idx, x.slice(P.length)));
    for (const k of lost) try { idx[k.slice(P.length)] = lineOf(cleanState(JSON.parse(localStorage.getItem(k))), Date.now()); } catch (e) { /* it cannot be read */ }
    if (lost.length) localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch (e) { /* nothing is kept here, or there is no room for the line */ }
}

/* ------------------------------------------------------------------ files of a design that is open
 * A file has the number of the design it was saved from. What becomes of the version in the tab? 'same': there is no difference, so its tab comes to the front. 'next': the file goes on from it, or it came out
 * of a file itself and nothing was done in it, so the file takes its tab. 'beside': each has something that the other one does not have, or these are two files that somebody wants to see side by side.
 * Files that began as copies of one file (a new project made out of an old one, a class that got the same file to start with) have the same number, but each is a project of its own.
 * A file of the time before there were marks (fileMark) doesn't say where it goes on from. When the version in the tab was saved, such a file is taken for what became of it on another computer: keepOther
 * keeps the saved one, or somebody who carries such files to and fro would get one more tab every day */
const people = (st) => [projNameOf(st), st.site ? st.site.client : '', st.site && st.site.pro ? '' : st.meta.name], another = (a, b) => { const [x, y] = [a, b].map(people); return x.some((s, i) => s && y[i] && s !== y[i]); };
/* what a tab would show when it is clicked: where another window has drawn on in the design, the version of that one */
function shown(t) {
  const h = t.held, now = t.pid === state.pid || (h && !h.kept) ? null : newest(t.pid);
  return now === null || (h && sameIn(now, h.text)) ? tabText(t) : now;
}
/* the number that the project of a file has here. The first of its row that is free, or that has a version of this very project */
function numberOf(st) {
  for (let id = st.pid; id.length <= 36; id += '_') {
    const t = tabOf(id), text = t ? shown(t) : stored(id);
    try { if (text === null || !another(cleanState(JSON.parse(text)), st)) return id; } catch (e) { return id; }   // it cannot be read
  }
  return uid();
}
function meeting(t, st, file) {
  try {
    const was = cleanState(JSON.parse(shown(t))), r = readIndex()[t.pid] || {}, mark = markOf(plain(was)), marks = st.saves || '', old = /^[\da-f]{16}$/.test(marks);
    if (!st.meta.date) was.meta.date = '';
    if (plain(was) === plain(st)) return 'same';
    return likeIt(was, st) || ((!t.file || !file || t.file === file.name) && (r.file === mark || (old && r.saved === mark) || marks.split(' ').includes(shortMark(mark)))) ? 'next' : 'beside';
  } catch (e) { return 'next'; }   // there is nothing to read behind it
}
/* an emptied plan is worth keeping only for its lot, wishes, plants or prices. `was` gets the things of `st` for that */
function likeIt(was, st) {
  if (!was.items.length) { was.items = st.items; was.wants.forEach((w, i) => { w.d = !!(st.wants[i] && st.wants[i].d); }); }
  return plain(was) === plain(st);
}
/* the number for a file whose own is taken by another version: the same every time, so the same file does not come twice */
function besideId(st) {
  for (let id = st.pid + '_'; id.length <= 36; id += '_') {
    const t = tabOf(id), text = t ? shown(t) : newest(id);
    if (text === null ? !inTable(readIndex(), id) : sameIn(text, JSON.stringify({ ...st, pid: id }))) return id;
  }
  return uid();
}

/* ------------------------------------------------------------------ closing
 * Would this design be lost with its tab, or with the page? Not when My designs has it as it is now, or a file, and not when there is nothing in it. The plan on the screen has two places, and one is enough. But the
 * plan of the next start can be gone when My designs had no room for it: there is one such place for all windows */
const lostWith = (h) => !h.kept && !untouched(h.state) && !filed.has(h.mark || (h.mark = markIn(heldText(h))));
const adrift = (t) => (t.pid !== state.pid ? !!t.held && lostWith(t.held) : (!planOk || (!!projPending && !projTimer)) && !untouched(state) && !goneOn() && !planThere());
/* The plan on the screen: in a full storage there can be no room for it as the plan of the next start, but it is in My designs, or it would only be written in other words, or somebody only looked at a file.
 * My designs does not count when the next start would open an older version of this design without knowing it (older): that one would take its place there */
function planThere() {
  let next = null; try { next = localStorage.getItem(STORE_KEY); } catch (e) { /* nothing is kept here */ }
  if (next === fullText(snapshot())) return true;
  const now = markIn(designJSON()), is = (text) => { try { return markIn(text) === now; } catch (e) { return false; } };
  return filed.has(now) || is(next) || ((pidIn(next) !== state.pid || nextOld()) && !!readIndex()[state.pid] && is(stored(state.pid)));
}
/* the plan of the next start had no room, or the only place was taken by a design that waited behind its tab: that may be over now */
const planLooked = () => { if (keepPlan(fullText(snapshot()), true)) lateNote(state.pid); }, planAgain = () => { if (!planOk && !projPending) planLooked(); };
/* a tab was closed whose design has no room under My designs: it is in a file, or somebody wants it so. Then the plan of the next start is not its place any more, and no place for an earlier version of it either */
function letGo(t) {
  const h = t.held;
  if (h && !h.kept) try {
    const next = localStorage.getItem(STORE_KEY);
    if (next !== null && pidIn(next) === t.pid && known(h, next) && (nextOld() || sameIn(next, heldText(h)) || !setAside(JSON.parse(next), Date.now()))) localStorage.removeItem(STORE_KEY);
  } catch (e) { /* nothing is kept here */ }
}
/* that may have made room: first for what is kept nowhere, behind a tab or on the screen */
function roomNow() { keepTabs(); if (projPending && !projTimer && !projPending.theirs) autosave(snapshot(), true); else planAgain(); }
function closeTab(t, sure) {
  if (tabs.length < 2 || !tabs.includes(t) || dlg.open || baOpen() || madeBusy()) return;
  leaveField();
  const here = t.pid === state.pid, label = tabLabel(t);
  if (!here) keepTabs();
  const h = here ? holdPlan(leavePlan()) : t.held;
  if (h && !sure && lostWith(h)) {
    if (!goTab(t)) return;
    openDialog(`<h3>Close this design?</h3><p>There was no room to keep <b>${esc(label)}</b> in this ${BROWSER} as it is now. If you close it without saving a design file, what you see here is lost.</p>
      <div class="btnrow"><button type="button" class="btn gold" id="tcSave" autofocus>Save a design file</button><button type="button" class="btn danger" id="tcGo">Close without saving</button><button type="button" class="btn" data-close>Cancel</button></div>`);
    $('tcSave').addEventListener('click', async () => { closeDialog(); if (await saveDesign() === 'saved' && tabs.includes(t) && !adrift(t)) closeTab(t); });
    $('tcGo').addEventListener('click', () => { closeDialog(); closeTab(t, true); });
    return;
  }
  if (here) {   // the next one to the right comes to the screen, or the one to the left
    const i = tabs.indexOf(t);
    if (![...tabs.slice(i + 1), ...tabs.slice(0, i).reverse()].some((x) => goTab(x))) return;
  }
  const spent = h ? spare(t.pid, h.state, h.hist) : emptyText(stored(t.pid)) && !outOfFile(t.pid);
  tabs = tabs.filter((x) => x !== t);
  if (spent) forget(t.pid, h ? h.text : stored(t.pid));
  letGo(t); roomNow(); tabsDone();
  const has = stored(t.pid), old = stillOld(t) || (has !== null && h && !h.kept && !sameIn(has, heldText(h)));
  if (!spent) toast(`“${label}” is closed.${has === null ? '' : old ? ' An earlier version of it is under File → My designs.' : ' You find it under File → My designs.'}`);
}
/* the others are closed; one that would be lost stays */
function closeOthers(t) {
  if (!goTab(t)) return;
  keepTabs();
  for (const x of tabs) if (x !== t && x.held && spare(x.pid, x.held.state, x.held.hist)) forget(x.pid, x.held.text);
  const gone = [], go = () => { const l = tabs.filter((x) => x !== t && !adrift(x)); tabs = tabs.filter((x) => !l.includes(x)); l.forEach(letGo); gone.push(...l); };
  go(); roomNow(); go();   // what went may have made room for one that was kept nowhere
  const here = gone.every((x) => !stillOld(x) && (!x.held || x.held.kept));
  tabsDone();
  const left = tabs.length - 1;
  toast(left ? `${left > 1 ? `${left} tabs are` : 'One tab is'} still open: there was no room to keep ${left > 1 ? 'those designs' : 'that design'} in this ${BROWSER}. Save a design file first.` : `The other tabs are closed. You find those designs under File → My designs${here ? '' : ', or in the files you saved'}.`);
}

/* ------------------------------------------------------------------ the strip above the plan
 * What a tab says: the name of the project. Where projects of different people have the same one (five files of the lab), whose it is comes first, and a number where that is the same as well. The number is a
 * part of its own: a long name is cut off, and it is all that tells two versions of a design from each other */
const whose = (t) => (t.kind === 'scott' ? t.by : t.client || t.by) || '';
const owner = (t, all) => (all.some((q) => q.name === t.name && whose(q) !== whose(t)) ? whose(t) : '');   // My designs says it in the same way
function tabNames() {
  const seen = {};
  return tabs.map((t) => {
    const own = owner(t, tabs), k = `${own}\n${t.name}`, no = seen[k] = (seen[k] || 0) + 1;
    return [own || t.name, no > 1 ? ` (${no})` : '', own ? ` · ${t.name}` : ''];
  });
}
const tabLabel = (t) => (tabNames()[tabs.indexOf(t)] || [t.name]).join('');
const nameTab = (t) => Object.assign(t, { name: projName(), client: isScott() ? '' : state.site.client || '', by: state.meta.name || '', kind: planKind() });   // that of the design on the screen
let stripKey = '', stripAt = '';   // stripAt: the design whose tab was brought into view last
function renderTabs() {
  const now = tabOf(state.pid), list = $('docList');
  if (!now) return;   // while the program starts
  nameTab(now);
  if (waits($('docbar'), renderTabs)) return;
  /* In a full storage My designs can be the only place for the plan on the screen, and it gets there 0.7 s after a change: until then its mark stays as it is, or it would come and go with every change */
  for (const t of tabs) if (t !== now || planOk || !projTimer) t.loose = adrift(t);
  const names = tabNames(), key = JSON.stringify([labOn, ...tabs.map((t, i) => [t.pid, names[i], t.name, t.client, t.by, t.kind, !!t.loose, t === now])]);
  if (key === stripKey) return;
  stripKey = key;
  /* somebody who has gone to the other end of a long row and closes a tab there wants to stay there */
  const was = list.querySelector('.on'), show = stripAt !== state.pid || !was || (was.offsetLeft >= list.offsetLeft + list.scrollLeft && was.offsetLeft + was.offsetWidth <= list.offsetLeft + list.scrollLeft + list.clientWidth);
  stripAt = state.pid;
  $('docbar').classList.toggle('one', tabs.length < 2);
  tabs.forEach((t, i) => {   // the elements stay, so the one with the cursor keeps it
    let el = list.children[i];
    if (!el) {
      el = document.createElement('div'); el.className = 'doctab'; el.setAttribute('role', 'presentation');
      el.innerHTML = `<button type="button" role="tab"></button><button type="button" class="docx" tabindex="-1"><svg viewBox="0 0 24 24" aria-hidden="true">${IC.del}</svg></button>`;
      list.appendChild(el);
    }
    const [b, x] = el.children, [a, no, more] = names[i], on = t === now;
    el.dataset.doc = t.pid; el.dataset.name = a + no + more; el.classList.toggle('on', on); el.classList.toggle('loose', !!t.loose);
    b.innerHTML = `<b>${esc(a)}</b>${no && `<i>${no}</i>`}${more && `<span>${esc(more)}</span>`}`;
    b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
    b.title = [t.name + no, t.client && `Client: ${t.client}`, t.by && `Designer: ${t.by}`, kindName(t.kind), t.loose && `Not kept in this ${BROWSER}: ${on ? '' : 'open it and '}press Save`].filter(Boolean).join('\n');
    x.setAttribute('aria-label', `Close ${a}${no}`); x.title = `Close this tab${on ? ` (Ctrl+${inWindow ? '' : 'Alt+'}W)` : ''}`;
  });
  while (list.children.length > tabs.length) list.lastElementChild.remove();
  fitTabs(show);
}
/* the list of all open designs comes when they don't all fit. show: the open one comes into view */
function fitTabs(show) {
  const list = $('docList'), more = $('docMore'), at = list.scrollLeft, had = document.activeElement === more;
  more.hidden = true;
  more.hidden = list.scrollWidth <= list.clientWidth + 1;
  if (had && !more.hidden) more.focus({ preventScroll: true });
  list.scrollLeft = at;   // for a moment there was more room, and less to scroll
  $('docbar').classList.toggle('full', !more.hidden);
  more.firstElementChild.textContent = tabs.length;
  more.setAttribute('aria-label', `All ${tabs.length} open designs`);
  if (show) showTabAt(list.querySelector('.on'));
}
function showTabAt(el) {   // not scrollIntoView: on a phone that would move the page as well
  const list = $('docList');
  if (!el) return;
  const a = el.offsetLeft - list.offsetLeft, z = a + el.offsetWidth;
  if (a < list.scrollLeft) list.scrollLeft = a; else if (z > list.scrollLeft + list.clientWidth) list.scrollLeft = z - list.clientWidth;
}
/* once, before the program starts */
function startStrip() {
  const bar = $('docbar'), list = $('docList'), more = $('docMore'), at = (e) => { const el = e.target.closest('.doctab'); return el && tabOf(el.dataset.doc); };
  let finger = false, from = null;   // from: the button of the strip that had the keyboard when a menu was opened with it
  /* the tab at place i gets the keyboard. byKey: only after a key */
  const focusAt = (i, byKey) => {
    const all = [...list.querySelectorAll('[role="tab"]')], b = all[Math.min(i, all.length - 1)];
    if (!byKey || !b || dlg.open) return;
    all.forEach((q) => { q.tabIndex = q === b ? 0 : -1; }); b.focus({ preventScroll: true }); showTabAt(b.parentElement);
  };
  const closeHere = (t, byKey) => { const i = tabs.indexOf(t); closeTab(t); focusAt(i, byKey); };   // then the next one has it, as in every list
  bar.addEventListener('pointerdown', (e) => { finger = e.pointerType === 'touch'; });
  /* The mouse never gives the keyboard to the strip, not with a double click, the right button or a try to drag a tab either: it belongs to the plan. Or Delete would close a design where somebody wanted to
   * remove a plant. A field that was typed in is left at that moment, as with every other click */
  bar.addEventListener('mousedown', (e) => {
    e.preventDefault(); window.focus();   // in a frame (Blackboard) the program itself would not get it otherwise
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  });
  list.addEventListener('click', (e) => {
    const t = at(e), x = e.target.closest('.docx');
    if (!t) return;
    if (x && !(finger && t.pid !== state.pid)) { closeTab(t); return; }   // the x of a waiting tab only shows under a mouse: a finger there means the tab
    const i = tabs.indexOf(t);
    if (!goTab(t) && !tabs.includes(t)) focusAt(i, !e.detail);   // its design is gone
  });
  list.addEventListener('auxclick', (e) => { const t = e.button === 1 && at(e); if (t) { e.preventDefault(); closeTab(t); } });
  list.addEventListener('wheel', (e) => {
    if (e.ctrlKey || innerWidth <= 1000 || list.scrollWidth <= list.clientWidth) return;   // in the narrow layout the page scrolls
    e.preventDefault(); list.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : 1);
  }, { passive: false });
  const extra = (id, l, act, more) => (CTX_EXTRA[id] = { id, l, act, ...more });
  const menu = (items, x, y, opt) => {
    from = bar.contains(document.activeElement) ? document.activeElement : null;
    openCtx(items, x, y, opt); ctx.dataset.of = 'docbar'; ctx.from = from;
    if (from) (ctx.querySelector('[aria-checked="true"]') || ctx.querySelector('button:not(:disabled)')).focus();   // or somebody with the keyboard would have to go through the whole page to get into it
  };
  bar.addEventListener('contextmenu', (e) => {
    const t = at(e), en = () => tabs.length > 1;
    e.preventDefault();
    menu([...(t ? [extra('tabclose', 'Close this tab', (byKey) => closeHere(t, byKey), { en }), extra('tabothers', 'Close the other tabs', (byKey) => { closeOthers(t); focusAt(tabs.indexOf(t), byKey); }, { en }), '-'] : []), MI.new, MI.open, MI.mine], e.clientX, e.clientY, { name: 'Tab menu' });
  });
  list.addEventListener('keydown', (e) => {
    const all = [...list.querySelectorAll('[role="tab"]')], i = all.indexOf(e.target), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^Arrow|^(Home|End|Delete|Backspace)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); }   // or the arrows would move what is selected on the plan, and Delete would remove it
    if (e.key === 'Delete' && !e.repeat) closeHere(tabOf(e.target.parentElement.dataset.doc), true);   // held down a little too long, it would close them all
    if (to !== undefined) focusAt((to + all.length) % all.length, true);
  });
  list.addEventListener('focusout', (e) => { if (!list.contains(e.relatedTarget)) list.querySelectorAll('[role="tab"]').forEach((q) => { q.tabIndex = q.getAttribute('aria-selected') === 'true' ? 0 : -1; }); });
  more.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = more.getAttribute('aria-expanded') === 'true';
    closeMenus();
    if (open) return;
    const names = tabNames(), r = more.getBoundingClientRect();
    menu(tabs.map((t, i) => extra('tab-' + i, names[i].join(''), (byKey) => { if (goTab(t)) focusAt(tabs.indexOf(t), byKey); }, { ck: () => t.pid === state.pid })), r.right, r.bottom, { list: true, name: 'Open designs' });
    more.setAttribute('aria-expanded', 'true');
  });
  /* The arrows, Home, End and Escape in an open menu. One of the strip has all plain keys for itself, also when it was opened with the mouse: they would do something on the plan behind it, where nobody looks */
  document.addEventListener('keydown', (e) => {
    const own = ctx.dataset.of === 'docbar';
    if (!ctx.classList.contains('open') || e.ctrlKey || e.metaKey || e.altKey) return;
    const all = [...ctx.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: Math.max(i, 0) - 1, Home: 0, End: all.length - 1 }[e.key];
    if (i < 0 && !own) return;
    if (to !== undefined) { e.preventDefault(); e.stopPropagation(); all[(to + all.length) % all.length].focus(); }
    else if (e.key === 'Escape' || (own && e.key === 'Tab')) { if (e.key === 'Escape') e.stopPropagation(); closeMenus(); if (own && from) from.focus({ preventScroll: true }); }   // with Tab the browser goes on from there
    else if (own && !(i >= 0 && /^(Enter| )$/.test(e.key))) e.stopPropagation();
  }, true);
  $('docNew').addEventListener('click', () => showNew());
  if (window.ResizeObserver) new ResizeObserver(() => fitTabs(true)).observe(bar); else addEventListener('resize', () => fitTabs(true));
  addEventListener('focus', () => { cameAt = Date.now(); catchUp(); }); document.addEventListener('visibilitychange', catchUp); addEventListener('storage', arrives);
  for (const el of [dlg, baEl]) el.addEventListener('close', () => { if (owed) catchUp(); });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (owed) setTimeout(catchUp); });
  document.addEventListener('input', (e) => { typedIn = e.target; }, true); document.addEventListener('change', () => { typedIn = null; }, true);
  /* the next click may be in another window with the same design: nothing may wait here until then, or it would be stored after that window has looked */
  addEventListener('blur', () => { cameAt = 0; owed = false; typedIn = null; if (editingWant !== -1) saveWant(); flush(); if (projPending && projTimer) flushProj(); });
  /* a browser asks before it closes a page with something in it that is kept nowhere. The Windows program does that itself */
  if (!inWindow) addEventListener('beforeunload', (e) => { try { flush(); flushProj(); keepTabs(); if (!tabs.some(adrift)) return; } catch (err) { return; } e.preventDefault(); e.returnValue = ''; });
}
