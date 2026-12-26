// Review toolbar. Added to the page only by tools/review/serve.py, never on the public site.
{
  const COLORS = ['#e5322d', '#1f6feb', '#f2b705'];
  const TOOLS = [
    ['browse', 'Browse', 'V'], ['select', 'Select', 'S'], ['arrow', 'Arrow', 'A'],
    ['box', 'Box', 'B'], ['ellipse', 'Circle', 'O'], ['pen', 'Pen', 'P']
  ];
  const NS = 'http://www.w3.org/2000/svg';
  let notes = [], tool = 'browse', color = COLORS[0], draft = null, start = null, editing = null, undo = [], error = '';

  const host = document.createElement('div');
  host.id = 'review-host';
  host.style.cssText = 'all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    *{box-sizing:border-box}[hidden]{display:none!important}
    svg{position:absolute;top:0;left:0;width:1px;height:1px;overflow:visible;pointer-events:none}
    #layer{position:fixed;inset:0;cursor:crosshair;touch-action:none}
    button,textarea{font:500 14px/1.3 system-ui,sans-serif}
    button{min-height:36px;padding:0 11px;border:0;border-radius:6px;background:#34343a;color:#fff;cursor:pointer}
    button:hover{background:#4a4a52}button:focus-visible,textarea:focus-visible{outline:2px solid #8ab8ff;outline-offset:2px}
    [aria-pressed=true]{background:#fff;color:#18181b}[aria-pressed=true]:hover{background:#fff}
    #bar,#pop,#panel{position:fixed;background:#18181b;color:#fff;border-radius:10px;box-shadow:0 6px 28px #0008;font:14px/1.45 system-ui,sans-serif}
    #bar{left:50%;bottom:14px;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:5px;padding:7px;width:max-content;max-width:calc(100vw - 16px)}
    .dot{width:36px;padding:0;border:8px solid #18181b;border-radius:50%}.dot[aria-pressed=true]{border:4px solid #fff}
    .badge{position:absolute;min-height:0;width:26px;height:26px;padding:0;margin:-13px;border:2px solid #fff;border-radius:50%;font-weight:700;box-shadow:0 1px 5px #0007}
    .badge.done{opacity:.55}
    #pop{width:290px;padding:12px}#pop p{margin:0 0 8px;font-size:13px;color:#c9c9d1;overflow-wrap:anywhere}
    textarea{display:block;width:100%;height:84px;padding:8px;border:1px solid #66666f;border-radius:6px;background:#fff;color:#111;resize:vertical}
    .row{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
    #panel{top:14px;right:14px;width:310px;max-width:calc(100vw - 28px);max-height:calc(100vh - 150px);overflow:auto;padding:12px}
    #panel article{padding:10px 0;border-top:1px solid #44444c}#panel p{margin:0 0 4px;overflow-wrap:anywhere;white-space:pre-wrap}
    #panel small{color:#c9c9d1;overflow-wrap:anywhere;font-size:13px}#panel h2{font-size:16px;margin:0 0 8px}
    #err{flex-basis:100%;text-align:center;color:#ffb4ae}
  </style>
  <div id="layer" hidden></div><svg></svg><div id="badges"></div>
  <div id="panel" role="region" aria-label="Review notes" hidden></div>
  <div id="pop" role="dialog" aria-label="Comment" hidden><p></p><textarea aria-label="Comment" placeholder="What should change?"></textarea>
    <div class="row"><button data-do="save">Save</button><button data-do="cancel">Cancel</button><button data-do="parent">Select parent</button><button data-do="delete">Delete</button></div></div>
  <div id="bar" role="toolbar" aria-label="Review tools"><span id="err" role="alert" hidden></span></div>`;
  document.documentElement.append(host);
  const $ = s => root.querySelector(s);
  const layer = $('#layer'), svg = $('svg'), pop = $('#pop'), panel = $('#panel'), bar = $('#bar'), area = $('textarea');

  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const find = s => { try { return document.querySelector(s); } catch { return null; } };
  const page = location.pathname.replace(/index\.html$/, '');
  const here = n => n.page === page;

  // ---- anchoring: notes are stored relative to a page element, so they follow it when the layout changes
  const under = (x, y) => document.elementsFromPoint(x, y).find(e => e !== host) || document.body;
  const selector = e => {
    const path = [];
    for (; e && e !== document.documentElement; e = e.parentElement) {
      if (e.id && document.querySelectorAll('#' + CSS.escape(e.id)).length === 1) { path.unshift('#' + CSS.escape(e.id)); break; }
      const tag = e.localName, same = [...(e.parentElement?.children || [])].filter(c => c.localName === tag);
      path.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(e) + 1})` : tag);
    }
    return path.join(' > ') || 'html';
  };
  const describe = e => ({ selector: selector(e), element: e.cloneNode(false).outerHTML.slice(0, 200), text: (e.innerText || e.alt || '').trim().slice(0, 120) });
  const bounds = pts => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const holder = pts => { // smallest element around the middle of the shape that contains nearly all of it
    const [l, t, r, b] = bounds(pts);
    let e = under((l + r) / 2, (t + b) / 2);
    while (e.parentElement && e !== document.body) {
      const q = e.getBoundingClientRect();
      if (q.left <= l + 12 && q.top <= t + 12 && q.right >= r - 12 && q.bottom >= b - 12) break;
      e = e.parentElement;
    }
    return e;
  };
  const toShape = (type, pts, e) => {
    const q = e.getBoundingClientRect(), f = p => [(p[0] - q.left) / (q.width || 1), (p[1] - q.top) / (q.height || 1)].map(v => +v.toFixed(4));
    if (type === 'arrow') return { tip: f(pts[1]), tail: [pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]].map(Math.round) };
    return { points: pts.map(f) };
  };
  const toPage = n => {
    const e = find(n.selector);
    if (!e) return null;
    const q = e.getBoundingClientRect(), f = p => [q.left + scrollX + p[0] * q.width, q.top + scrollY + p[1] * q.height];
    if (n.type === 'arrow') { const tip = f(n.shape.tip); return [[tip[0] + n.shape.tail[0], tip[1] + n.shape.tail[1]], tip]; }
    return n.type === 'select' ? [f([0, 0]), f([1, 1])] : n.shape.points.map(f);
  };

  // ---- drawing
  const mark = (type, pts, c, done) => {
    const [l, t, r, b] = bounds(pts), g = document.createElementNS(NS, 'g');
    const add = (tag, a) => { const s = document.createElementNS(NS, tag); for (const k in a) s.setAttribute(k, a[k]); g.append(s); };
    const draw = (stroke, w) => {
      const a = { fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
      if (type === 'arrow') {
        const [p, q] = pts, k = Math.atan2(q[1] - p[1], q[0] - p[0]), h = d => `${q[0] - 17 * Math.cos(k + d)} ${q[1] - 17 * Math.sin(k + d)}`;
        add('path', { ...a, d: `M${p.join(' ')}L${q.join(' ')}M${h(.5)}L${q.join(' ')}L${h(-.5)}` });
      } else if (type === 'ellipse') add('ellipse', { ...a, cx: (l + r) / 2, cy: (t + b) / 2, rx: (r - l) / 2, ry: (b - t) / 2 });
      else if (type === 'pen') add('path', { ...a, d: 'M' + pts.map(p => p.join(' ')).join('L') });
      else add('rect', { ...a, x: l, y: t, width: r - l, height: b - t, ...(type === 'select' ? { 'stroke-dasharray': '7 6' } : {}) });
    };
    draw('#fff', 7); draw(c, 3.5);
    if (done) g.setAttribute('opacity', '.4');
    svg.append(g);
  };
  const paint = () => {
    svg.replaceChildren(); $('#badges').replaceChildren();
    for (const n of [...notes.filter(here), ...(draft ? [draft] : [])]) {
      const pts = toPage(n);
      if (!pts) continue;
      mark(n.type, pts, n.color, n.done);
      if (!n.n) continue;
      const [l, t] = n.type === 'arrow' ? pts[0] : bounds(pts);
      const b = el('button', { className: 'badge' + (n.done ? ' done' : ''), textContent: n.n, title: n.comment || 'No comment' });
      b.setAttribute('aria-label', `Note ${n.n}: ${n.comment || 'no comment'}`);
      b.style.cssText = `left:${Math.min(Math.max(l, 15), document.documentElement.clientWidth - 15)}px;top:${Math.max(t, 15)}px;background:${n.color};color:${n.color === COLORS[2] ? '#111' : '#fff'}`;
      b.onclick = () => edit(n);
      $('#badges').append(b);
    }
    if (start) mark(tool, start.pts, color);
  };
  const list = () => {
    const mine = notes.filter(here), kids = [el('h2', { textContent: 'Review notes' })];
    if (!mine.length) kids.push(el('p', { textContent: 'No notes yet. Pick a tool, then click or drag on the page.' }));
    for (const n of mine) {
      const target = find(n.selector);
      const row = el('div', { className: 'row' });
      if (target) row.append(el('button', { textContent: 'Show', onclick: () => target.scrollIntoView({ block: 'center' }) }));
      row.append(el('button', { textContent: 'Edit', onclick: () => edit(n) }),
        el('button', { textContent: n.done ? 'Reopen' : 'Mark done', onclick: () => change(n, { done: !n.done }) }));
      const a = el('article', {}, el('p', { textContent: `${n.n}. ${n.comment || '(no comment)'}${n.done ? ' (done)' : ''}` }));
      if (n.reply) a.append(el('p', { textContent: 'Reply: ' + n.reply }));
      a.append(el('small', { textContent: target ? n.selector : 'This element is no longer on the page: ' + n.selector }), row);
      kids.push(a);
    }
    panel.replaceChildren(...kids);
    $('#count').textContent = `Notes (${mine.filter(n => !n.done).length})`;
    $('#undo').disabled = !undo.length;
  };
  const refresh = () => { paint(); list(); };

  // ---- saving
  const api = async (method, path, body) => {
    try {
      const r = await fetch('/__review/notes' + path, { method, body: body && JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      const changed = JSON.stringify(notes) !== JSON.stringify(d.notes);
      notes = d.notes; error = '';
      if (changed) refresh();
      return true;
    } catch (e) {
      error = 'Not saved: ' + (e instanceof TypeError ? 'the review server is not running.' : e.message);
      return false;
    } finally { $('#err').textContent = error; $('#err').hidden = !error; }
  };
  const put = n => api('PUT', '/' + n.id, n), del = n => api('DELETE', '/' + n.id);
  const change = async (n, patch) => { const old = Object.fromEntries(Object.keys(patch).map(k => [k, n[k] ?? null])); if (await put({ id: n.id, ...patch })) { undo.push(() => put({ id: n.id, ...old })); list(); return true; } };
  const undoLast = async () => { const f = undo.pop(); if (f && !await f()) undo.push(f); list(); };

  // ---- comment box
  const edit = (n, x, y) => {
    editing = n; pop.hidden = false; area.value = n.comment || '';
    pop.querySelector('p').textContent = n.selector;
    pop.querySelector('[data-do=parent]').hidden = !(n === draft && n.type === 'select');
    pop.querySelector('[data-do=delete]').hidden = n === draft;
    if (x === undefined) { const p = toPage(n)?.[0]; x = p ? p[0] - scrollX : 20; y = p ? p[1] - scrollY : 20; }
    pop.style.left = Math.max(8, Math.min(x + 16, innerWidth - 298)) + 'px';
    pop.style.top = Math.max(8, Math.min(y + 16, innerHeight - pop.offsetHeight - 76)) + 'px';
    area.focus({ preventScroll: true });
  };
  const close = () => { editing = draft = null; pop.hidden = true; paint(); };
  const actions = {
    cancel: close,
    async save() {
      const n = editing, comment = area.value.trim();
      if (n !== draft) { if (await change(n, { comment })) close(); return; }
      if (await put({ ...n, comment })) { undo.push(() => del(n)); close(); list(); }
    },
    async delete() { const n = editing; if (await del(n)) { undo.push(() => put(n)); close(); list(); } },
    parent() {
      const p = find(draft.selector)?.parentElement;
      if (p && p !== document.documentElement) { Object.assign(draft, describe(p)); pop.querySelector('p').textContent = draft.selector; paint(); }
    }
  };
  pop.addEventListener('click', e => { const f = actions[e.target.dataset.do]; if (f) f(); });

  // ---- pointer
  const begin = (type, e, shape, x, y) => {
    draft = { id: crypto.randomUUID(), page, type, color, ...describe(e), shape, viewport: [innerWidth, innerHeight], created: new Date().toISOString(), done: false };
    paint(); edit(draft, x, y);
  };
  const pagePt = e => [e.clientX + scrollX, e.clientY + scrollY], toView = p => [p[0] - scrollX, p[1] - scrollY];
  layer.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    if (editing) { if (editing === draft && area.value.trim()) return area.focus(); close(); }
    if (tool === 'select') return begin('select', under(e.clientX, e.clientY), {}, e.clientX, e.clientY);
    try { layer.setPointerCapture(e.pointerId); } catch {}
    start = { pts: [pagePt(e), pagePt(e)] };
  });
  layer.addEventListener('pointermove', e => {
    if (start) { if (tool === 'pen') start.pts.push(pagePt(e)); else start.pts[1] = pagePt(e); return paint(); }
    if (tool === 'select' && !editing) { paint(); const q = under(e.clientX, e.clientY).getBoundingClientRect(); mark('select', [[q.left + scrollX, q.top + scrollY], [q.right + scrollX, q.bottom + scrollY]], color); }
  });
  layer.addEventListener('pointerup', e => {
    if (!start) return;
    const pts = start.pts.map(toView), [l, t, r, b] = bounds(pts);
    start = null;
    if (Math.hypot(r - l, b - t) < 8) return paint(); // a click, not a drag
    const target = tool === 'arrow' ? under(...pts[1]) : holder(pts);
    begin(tool, target, toShape(tool, pts, target), e.clientX, e.clientY);
  });
  layer.addEventListener('pointercancel', () => { start = null; paint(); });

  // ---- toolbar
  const setTool = t => {
    tool = t; start = null; layer.hidden = t === 'browse';
    if (editing) close(); else paint();
    bar.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t));
  };
  const setColor = c => { color = c; bar.querySelectorAll('.dot').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c)); };
  for (const [id, name, key] of TOOLS) { const b = el('button', { textContent: name, title: `${name} (${key})`, onclick: () => setTool(id) }); b.dataset.tool = id; bar.append(b); }
  COLORS.forEach((c, i) => { const b = el('button', { className: 'dot', onclick: () => setColor(c) }); b.dataset.c = c; b.style.backgroundColor = c; b.setAttribute('aria-label', ['Red', 'Blue', 'Yellow'][i]); bar.append(b); });
  bar.append(el('button', { id: 'undo', textContent: 'Undo', title: 'Undo (Ctrl+Z)', onclick: undoLast }),
    el('button', { id: 'count', onclick: () => { panel.hidden = !panel.hidden; } }));
  addEventListener('keydown', e => {
    const at = e.composedPath()[0], typing = at.matches?.('input,textarea,select,[contenteditable]');
    if (e.key === 'Escape') return editing ? close() : setTool('browse');
    if (typing) { if (at === area && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) actions.save(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return undoLast(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = TOOLS.find(t => t[2] === e.key.toUpperCase());
    if (t) setTool(t[0]);
  });
  new ResizeObserver(paint).observe(document.body);
  addEventListener('resize', paint); addEventListener('load', paint);
  setTool('browse'); setColor(color); list();
  api('GET', '');
  setInterval(() => { if (!document.hidden && !start && !editing) api('GET', ''); }, 3000);

  // ---- reload when the page, its styles or its scripts change on disk
  const parts = [location.pathname, ...[...document.querySelectorAll('link[rel=stylesheet],script[src]')].map(e => e.href || e.src)
    .filter(u => u.startsWith(location.origin) && !u.includes('/__review/'))];
  const snapshot = async () => {
    const all = await Promise.all(parts.map(async u => { const r = await fetch(u); if (!r.ok) throw Error(u); return r.text(); }));
    return all.join('\n');
  };
  let loaded = null;
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const now = await snapshot();
      if (loaded === null) loaded = now;
      else if (now !== loaded && !start && !editing) location.reload();
    } catch {} // the server is stopped or a file is being saved: try again next time
  }, 2000);
}
