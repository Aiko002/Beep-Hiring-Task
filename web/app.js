import { search, normalizeCity, titleCase, cleanUrl } from "./feed.js";

/* ---------- helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
const range = (v, a, b) => clamp((v - a) / (b - a)); // how far v is through [a, b], 0..1
const ease = {
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const displayTitle = (t) => (t === t.toUpperCase() ? titleCase(t) : t);
const pageTop = (el) => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
const fmtDate = (iso, withYear = false) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso || "";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(withYear && { year: "numeric" }), timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
};
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
let reduce = motionQuery.matches;
motionQuery.addEventListener?.("change", (e) => (reduce = e.matches));

const body = document.body;
const els = {
  bar: $("#bar"), barRow: $(".bar-row"), barInner: $(".bar-expand-inner"), menuBtn: $(".pill-menu"), menu: $("#menu"),
  intro: $(".intro"), scene: $("#scene"), pin: $("#scene-pin"), stage: $("#stage"), fit: $("#stage-fit"), cluster: $("#cluster"),
  g1: $(".giant-1"), g2: $(".giant-2"), captions: $(".scene-captions"), hint: $(".scroll-hint"),
  phone: $("#phone"), phoneInner: $("#phone-inner"),
  tagPin: $("#tag-pin"), split: $(".split"), splitL: $(".split-l"), splitR: $(".split-r"), stat: $("#stat"), statNum: $("#stat-num"),
  q: $("#q"), clear: $(".search-clear"), chips: $("#chips"), meta: $("#meta"), reset: $("#reset"),
  list: $("#jobs"), empty: $("#empty"), more: $("#more"), feed: $("#feed"),
};

/* ---------- word-by-word reveal ---------- */
function splitWords(el) {
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        for (const part of child.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.append(" "); continue; }
          const outer = document.createElement("span");
          const inner = document.createElement("span");
          outer.className = "w";
          inner.className = "wi";
          inner.textContent = part;
          outer.append(inner);
          frag.append(outer);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== "BR") {
        walk(child);
      }
    }
  };
  walk(el);
  $$(".wi", el).forEach((w, i) => w.style.setProperty("--d", 150 + Math.min(i * 22, 650)));
}
const revealer = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("revealed"); revealer.unobserve(e.target); }
}, { threshold: 0.2 });
$$("[data-reveal]").forEach((el) => { splitWords(el); revealer.observe(el); });

/* ---------- music: small Web Audio synth, nothing to download ---------- */
const Music = (() => {
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const TRACKS = {
    voice:  { len: 18, bpm: 84,  wave: "triangle", chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], pattern: [0, 1, 2, 1, 2, 1, 0, 2], lead: [76, 74, 72, 69, 72, 74, 76, 79] },
    warmup: { len: 24, bpm: 104, wave: "sine",     chords: [[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59], [57, 60, 64, 67]], pattern: [0, 2, 1, 3, 2, 1, 3, 2] },
    offer:  { len: 16, bpm: 122, wave: "triangle", chords: [[48, 52, 55, 60], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]], pattern: [0, 1, 2, 3, 2, 3, 1, 2], lead: [79, 76, 74, 76, 79, 81, 79, 76] },
  };
  const state = {};
  let ctx, out, current = null, timer = 0, onChange = () => {};

  function build(tr) {
    const step = 60 / tr.bpm / 2;
    const events = [];
    for (let k = 0; k * step < tr.len - 0.1; k++) {
      const time = k * step;
      const chord = tr.chords[Math.floor(k / 8) % tr.chords.length];
      events.push({ time, f: midi(chord[tr.pattern[k % 8] % chord.length] + 12), dur: step * 1.9, type: tr.wave, gain: 0.08 });
      if (k % 8 === 0) events.push({ time, f: midi(chord[0] - 12), dur: step * 7.5, type: "sine", gain: 0.13 });
      if (tr.lead && k % 4 === 0) events.push({ time, f: midi(tr.lead[(k / 4) % tr.lead.length]), dur: step * 3, type: "sine", gain: 0.05 });
    }
    return events;
  }
  function audio() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    const delay = ctx.createDelay(1);
    const feedback = ctx.createGain();
    const wet = ctx.createGain();
    delay.delayTime.value = 0.28;
    feedback.gain.value = 0.28;
    wet.gain.value = 0.22;
    out.connect(comp);
    out.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(comp);
    comp.connect(ctx.destination);
    return ctx;
  }
  function note(e, when) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = e.type;
    osc.frequency.value = e.f;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(e.gain, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + e.dur);
    osc.connect(gain).connect(out);
    osc.start(when);
    osc.stop(when + e.dur + 0.05);
  }
  function tick() {
    if (!current) return;
    const s = state[current];
    const now = ctx.currentTime;
    while (s.idx < s.events.length && s.startAt + s.events[s.idx].time < now + 0.15) {
      const e = s.events[s.idx++];
      note(e, Math.max(now, s.startAt + e.time));
    }
    if (now - s.startAt >= TRACKS[current].len) stop(current);
  }
  function play(id) {
    audio().resume();
    if (current && current !== id) pause(current);
    const s = (state[id] ||= { pos: 0, events: build(TRACKS[id]) });
    s.startAt = ctx.currentTime - s.pos + 0.04;
    s.idx = s.events.findIndex((e) => e.time >= s.pos);
    if (s.idx < 0) s.idx = s.events.length;
    current = id;
    clearInterval(timer);
    timer = setInterval(tick, 25);
    tick();
    onChange();
  }
  function pause(id) {
    if (current !== id) return;
    state[id].pos = Math.max(0, ctx.currentTime - state[id].startAt);
    current = null;
    clearInterval(timer);
    onChange();
  }
  function stop(id) {
    delete state[id];
    if (current === id) { current = null; clearInterval(timer); }
    onChange();
  }
  return {
    toggle: (id) => (current === id ? pause(id) : play(id)),
    pauseAll: () => current && pause(current),
    isPlaying: (id) => current === id,
    length: (id) => TRACKS[id].len,
    elapsed(id) {
      const s = state[id];
      if (!s) return null;
      return current === id ? Math.max(0, ctx.currentTime - s.startAt) : s.pos;
    },
    onChange: (fn) => (onChange = fn),
  };
})();

/* ---------- the live room (collage of cards + named cursors) ---------- */
const W = 610, H = 620;
const CARDS = {
  A: { w: 152, h: 95,  loose: [168, 0],   tight: [228, 97],  d: 0.02 },
  B: { w: 143, h: 165, loose: [276, 103], tight: [228, 204], d: 0.06 },
  C: { w: 142, h: 95,  loose: [420, 232], tight: [383, 220], d: 0.0 },
  D: { w: 165, h: 95,  loose: [436, 346], tight: [383, 328], d: 0.04 },
  E: { w: 172, h: 132, loose: [0, 237],   tight: [50, 158],  d: 0.08 },
  F: { w: 143, h: 165, loose: [177, 300], tight: [76, 299],  d: 0.0 },
  G: { w: 143, h: 132, loose: [180, 477], tight: [228, 382], d: 0.05 },
};
Object.entries(CARDS).forEach(([id, c], i) => {
  c.el = $(`[data-card="${id}"]`);
  c.el.style.width = `${c.w}px`;
  c.el.style.height = `${c.h}px`;
  c.i = i;
  const dx = c.loose[0] + c.w / 2 - W / 2, dy = c.loose[1] + c.h / 2 - H / 2;
  c.ox = dx * 0.9 + (i % 2 ? 36 : -36);
  c.oy = dy * 0.9 + 70;
  c.or = (i % 2 ? 1 : -1) * (6 + i);
  c.x = c.loose[0];
  c.y = c.loose[1];
  c.track = $(".play", c.el)?.dataset.track;
  c.time = $("[data-time]", c.el);
  c.play = $(".play", c.el);
  c.label = $(".card-title", c.el)?.textContent;
});
const CURSORS = ["priya", "arjun", "meera"].map((name, i) => ({ name, el: $(`[data-cursor="${name}"]`), x: null, y: null, ph: i * 2.1 }));

// Player cards: click anywhere on the card to play or pause.
for (const c of Object.values(CARDS)) {
  if (!c.track) continue;
  c.el.addEventListener("click", () => Music.toggle(c.track));
}
Music.onChange(() => {
  for (const c of Object.values(CARDS)) {
    if (!c.track) continue;
    const on = Music.isPlaying(c.track);
    c.play.classList.toggle("is-playing", on);
    c.el.classList.toggle("is-playing", on);
    c.play.setAttribute("aria-label", `${on ? "Pause" : "Play"}: ${c.label}`);
  }
});
document.addEventListener("visibilitychange", () => document.hidden && Music.pauseAll());

const BASE_PROGRESS = { A: 0.3, C: 0.22, D: 0.12 };
const knobAt = (c, p) => [c.x + 36 + p * (c.w - 50), c.y + 24];

/* ---------- layout measurements (recomputed on resize) ---------- */
const STAT_START = 0.34; // desktop: the tagline card starts at this scale
const m = { vh: innerHeight, vw: innerWidth, desktop: false, sceneTop: 0, choreo: 1, tagTop: 0, tagChoreo: 1, introBottom: 0, k: 1, panels: [] };
function measure() {
  m.vw = innerWidth;
  m.vh = els.pin.offsetHeight || innerHeight;
  m.desktop = matchMedia("(min-width: 1024px)").matches;
  if (!m.desktop) {
    const full = Math.round(els.bar.offsetTop + 12 + els.barRow.offsetHeight + els.barInner.scrollHeight - 54);
    document.documentElement.style.setProperty("--bar-full", `${full}px`);
  }
  m.introBottom = m.desktop ? els.intro.offsetHeight : 0;
  m.sceneTop = pageTop(els.scene);
  m.choreo = Math.max(1, els.scene.offsetHeight - 2 * m.vh);
  m.tagTop = pageTop(els.tagPin);
  m.tagChoreo = Math.max(1, els.tagPin.offsetHeight - 2 * m.vh);
  m.k = els.stage.clientWidth / W;
  els.fit.style.setProperty("--k", m.k.toFixed(4));
  m.panels = $$(".panel").map((el) => ({ el, top: pageTop(el), last: -1 }));
  // Desktop tagline: both halves start just either side of the small card, then move apart as it grows.
  if (m.desktop) {
    const mid = els.split.clientWidth / 2;
    const gap = (els.stat.offsetWidth * STAT_START) / 2 + 20;
    els.split.style.setProperty("--shift-l", `${mid - gap - (els.splitL.offsetLeft + els.splitL.offsetWidth)}px`);
    els.split.style.setProperty("--shift-r", `${mid + gap - els.splitR.offsetLeft}px`);
  }
}

/* ---------- desktop tilt for the rising card ---------- */
const tilt = { rx: 0, ry: 0, tx: 0, ty: 0, target: { rx: 0, ry: 0, tx: 0, ty: 0 } };
if (matchMedia("(pointer: fine)").matches) {
  els.pin.addEventListener("pointermove", (e) => {
    if (innerWidth < 640) return;
    const r = els.phone.getBoundingClientRect();
    const nx = clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
    const ny = clamp((e.clientY - (r.top + r.height / 2)) / (r.height / 2), -1, 1);
    Object.assign(tilt.target, { ry: nx * 4, rx: -ny * 4, tx: nx * 10, ty: ny * 10 });
  });
  els.pin.addEventListener("pointerleave", () => Object.assign(tilt.target, { rx: 0, ry: 0, tx: 0, ty: 0 }));
}

/* ---------- animation loop ---------- */
const t0 = performance.now();
let sceneS = 0, atTop = null, showBar = null, statStart = null, statTotal = 0;

function renderScene(s, cover, t) {
  // Big title: slides in on load, drifts apart and fades as you scroll.
  const intro = reduce ? 1 : ease.outExpo(range(t, 0.15, 1.7));
  const out = range(s, 0, 0.3);
  els.g1.style.transform = `translate3d(${30 * (1 - intro) - 10 * out}%, ${-25 * out}%, 0)`;
  els.g2.style.transform = `translate3d(${-30 * (1 - intro) + 10 * out}%, ${-25 * out}%, 0)`;
  els.g1.style.opacity = els.g2.style.opacity = (intro * (1 - out)).toFixed(3);
  els.captions.style.opacity = (1 - range(s, 0.1, 0.3)).toFixed(3);
  els.hint.style.opacity = ((1 - range(s, 0, 0.05)) * (reduce ? 1 : range(t, 1.8, 2.4))).toFixed(3);

  // Cards: fly in on load, then slide from a loose to a tight layout as you scroll.
  const grab = range(s, 0.19, 0.23) * (1 - range(s, 0.52, 0.56));
  const dragD = s >= 0.36 && s < 0.74;
  for (const [id, c] of Object.entries(CARDS)) {
    const tt = id === "F" ? ease.inOut(range(s, 0.22, 0.52)) : ease.inOut(range(s, 0.12 + c.d, 0.42 + c.d));
    let x = lerp(c.loose[0], c.tight[0], tt);
    let y = lerp(c.loose[1], c.tight[1], tt);
    c.x = x;
    c.y = y;
    const ci = reduce ? 1 : ease.outExpo(range(t, 0.45 + c.i * 0.075, 1.8 + c.i * 0.075));
    x += c.ox * (1 - ci);
    y += c.oy * (1 - ci) + (reduce ? 0 : Math.sin(t * 1.1 + c.i * 1.7) * 2.2);
    let rot = c.or * (1 - ci), sc = lerp(0.86, 1, ci);
    if (id === "F") { sc *= 1 + 0.045 * grab; rot -= 2.5 * grab; c.el.style.zIndex = grab > 0 ? 6 : ""; }
    c.el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
    c.el.style.opacity = clamp(ci * 2).toFixed(3);

    if (c.track) {
      const elapsed = Music.elapsed(c.track);
      const len = Music.length(c.track);
      let p = elapsed != null ? elapsed / len : BASE_PROGRESS[id];
      if (id === "D" && elapsed == null) p = dragD ? lerp(0.12, 0.72, ease.inOut(range(s, 0.4, 0.68))) : BASE_PROGRESS.D;
      c.p = clamp(p);
      c.el.style.setProperty("--p", c.p.toFixed(4));
      const label = Music.isPlaying(c.track) ? fmtTime(elapsed) : fmtTime(len);
      if (c.time.textContent !== label) c.time.textContent = label;
    }
  }
  CARDS.F.el.classList.toggle("is-lime", grab > 0.5);
  CARDS.D.el.classList.toggle("is-blue", dragD);
  CARDS.E.el.style.setProperty("--press", (1 - 0.18 * range(s, 0.47, 0.5) * (1 - range(s, 0.53, 0.56))).toFixed(3));

  // Cursors: each one follows a path tied to scroll, with a little idle drift.
  const F = CARDS.F, D = CARDS.D, E = CARDS.E;
  const grabPoint = [F.x + 96, F.y + 152];
  const knob = knobAt(D, D.p ?? BASE_PROGRESS.D);
  const plus = [E.x + 22, E.y + E.h - 26];
  const targets = {
    meera: s < 0.12 ? [330, 447] : s < 0.2 ? mix([330, 447], grabPoint, ease.inOut(range(s, 0.12, 0.2))) : s < 0.54 ? grabPoint : mix(grabPoint, [300, 585], ease.inOut(range(s, 0.54, 0.72))),
    arjun: s < 0.28 ? [480, 300] : s < 0.38 ? mix([480, 300], knob, ease.inOut(range(s, 0.28, 0.38))) : s < 0.7 ? knob : mix(knob, [565, 250], ease.inOut(range(s, 0.7, 0.84))),
    priya: s < 0.38 ? mix([192, 163], [24, 118], ease.inOut(range(s, 0, 0.38))) : s < 0.46 ? mix([24, 118], plus, ease.inOut(range(s, 0.38, 0.46))) : s < 0.58 ? plus : mix(plus, [150, 70], ease.inOut(range(s, 0.58, 0.76))),
  };
  const grabbing = { meera: s >= 0.2 && s < 0.54, arjun: s >= 0.38 && s < 0.7, priya: false };
  const show = reduce ? 1 : range(t, 1.3, 1.9);
  for (const cur of CURSORS) {
    const [tx, ty] = targets[cur.name];
    const held = grabbing[cur.name] || (cur.name === "priya" && s >= 0.46 && s < 0.58);
    if (cur.x == null || reduce) { cur.x = tx; cur.y = ty; }
    cur.x = lerp(cur.x, tx, held ? 0.35 : 0.12);
    cur.y = lerp(cur.y, ty, held ? 0.35 : 0.12);
    const drift = reduce || held ? 0 : 1;
    const wx = Math.sin(t * 1.3 + cur.ph) * 5 * drift, wy = Math.cos(t * 1.05 + cur.ph) * 4 * drift;
    cur.el.style.transform = `translate3d(${(cur.x + wx).toFixed(2)}px, ${(cur.y + wy).toFixed(2)}px, 0)`;
    cur.el.style.opacity = show.toFixed(3);
    cur.el.classList.toggle("is-grab", grabbing[cur.name]);
  }

  // End of the room: the collage shrinks and the card rises from the bottom.
  const shrink = ease.inOut(range(s, 0.66, 0.94));
  els.cluster.style.transform = `translate3d(0, ${(-70 * shrink).toFixed(2)}px, 0) scale(${(1 - 0.38 * shrink).toFixed(4)})`;
  const rise = ease.out(range(s, 0.62, 0.95));
  els.phone.style.setProperty("--rise", rise.toFixed(4));
  els.phone.style.visibility = rise > 0 ? "" : "hidden";
  for (const k of ["rx", "ry", "tx", "ty"]) tilt[k] = lerp(tilt[k], rise > 0.6 ? tilt.target[k] : 0, 0.08);
  els.phoneInner.style.setProperty("--rx", `${tilt.rx.toFixed(3)}deg`);
  els.phoneInner.style.setProperty("--ry", `${tilt.ry.toFixed(3)}deg`);
  els.phoneInner.style.setProperty("--tx", `${tilt.tx.toFixed(2)}px`);
  els.phoneInner.style.setProperty("--ty", `${tilt.ty.toFixed(2)}px`);

  // While the next panel slides over, the room dims and steps back.
  els.pin.style.opacity = (1 - 0.5 * cover).toFixed(3);
  els.pin.style.transform = cover > 0 ? `scale(${(1 - 0.05 * cover).toFixed(4)})` : "";
}

function renderTagline(y, now) {
  const before = clamp((y - (m.tagTop - m.vh)) / m.vh); // 0 → 1 while the pin scrolls into view
  const tp = clamp((y - m.tagTop) / m.tagChoreo); // 0 → 1 while it is pinned
  els.split.style.setProperty("--rv1", ease.out(range(before, 0.45, 0.85)).toFixed(4));
  els.split.style.setProperty("--rv2", ease.out(range(before, 0.6, 1)).toFixed(4));
  const sp = ease.inOut(range(tp, 0.02, 0.6));
  els.split.style.setProperty("--sp", sp.toFixed(4));
  els.stat.style.setProperty("--cs", (m.desktop ? lerp(STAT_START, 1, sp) :lerp(0.82, 1, ease.out(range(before, 0.5, 1)))).toFixed(4));
  if (statStart == null && before > 0.6 && statTotal) statStart = now;
  if (statStart != null) {
    const v = Math.round(statTotal * (reduce ? 1 : ease.outExpo(range(now - statStart, 0, 1600))));
    if (els.statNum.textContent !== String(v)) els.statNum.textContent = v;
  }
}

function renderPanels(y) {
  for (const p of m.panels) {
    const enter = clamp((m.vh - (p.top - y)) / (m.vh * 0.85));
    if (Math.abs(enter - p.last) < 0.0005) continue;
    p.last = enter;
    p.el.style.setProperty("--s", (0.95 + 0.05 * enter).toFixed(4));
    p.el.style.setProperty("--r", `${(30 - 14 * enter).toFixed(2)}px`);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const y = scrollY;
  const t = (now - t0) / 1000;

  const top = y < 12;
  if (top !== atTop) body.classList.toggle("at-top", (atTop = top));
  const bar = y > m.introBottom - 60;
  if (bar !== showBar) body.classList.toggle("show-bar", (showBar = bar));

  const target = clamp((y - m.sceneTop) / m.choreo);
  sceneS = reduce ? target : lerp(sceneS, target, 0.14);
  if (Math.abs(sceneS - target) < 1e-4) sceneS = target;
  if (y < m.sceneTop + m.choreo + m.vh * 1.5) renderScene(sceneS, clamp((y - m.sceneTop - m.choreo) / m.vh), t);
  if (y > m.tagTop - m.vh * 1.5 && y < m.tagTop + m.tagChoreo + m.vh * 1.5) renderTagline(y, now);
  renderPanels(y);
  if (y > m.panels.at(-2)?.top - m.vh) checkStuck();
}

/* ---------- header menu ---------- */
function setMenu(open) {
  els.menu.hidden = !open;
  els.menuBtn.setAttribute("aria-expanded", String(open));
  body.classList.toggle("menu-open", open);
}
els.menuBtn.addEventListener("click", () => setMenu(els.menu.hidden));
els.menu.addEventListener("click", (e) => e.target.closest("a") && setMenu(false));
document.addEventListener("keydown", (e) => e.key === "Escape" && !els.menu.hidden && (setMenu(false), els.menuBtn.focus()));
document.addEventListener("click", (e) => !els.menu.hidden && !e.target.closest("#bar") && setMenu(false));

function goToFeed(focusSearch) {
  els.feed.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  if (!focusSearch) return;
  let done = false;
  const focus = () => { if (!done) { done = true; els.q.focus({ preventScroll: true }); } };
  addEventListener("scrollend", focus, { once: true });
  setTimeout(focus, reduce ? 0 : 1600);
}
$$("[data-focus-search]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); setMenu(false); goToFeed(true); }));

/* ---------- the fresher feed ---------- */
const PAGE = 24;
const state = { city: "", q: "", shown: PAGE, results: [] };
let JOBS = [], ALL = [], CITIES = [];

async function loadJobs() {
  for (const url of ["../data/jobs.json", "data/jobs.json", "/data/jobs.json"]) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch { /* try the next path */ }
  }
  throw new Error("data/jobs.json could not be loaded");
}

function highlight(text, q) {
  const needle = q.trim().split(/\s+/).join(" ").toLowerCase();
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return esc(text);
  return `${esc(text.slice(0, at))}<mark>${esc(text.slice(at, at + needle.length))}</mark>${esc(text.slice(at + needle.length))}`;
}

function rowHTML(j, i, batchIndex) {
  return `<li class="job" style="--i:${batchIndex}"><a href="${esc(cleanUrl(j.url))}" target="_blank" rel="noopener noreferrer">
    <span class="job-idx">${String(i + 1).padStart(3, "0")}</span>
    <span class="job-date"><time datetime="${esc(j.posted_on)}">${fmtDate(j.posted_on)}</time></span>
    <span class="job-title">${highlight(displayTitle(j.title), state.q)}</span>
    <span class="job-meta"><span class="job-company">${esc(j.company)}</span><span class="job-city">${esc(j.city)}</span></span>
    <span class="job-exp">${esc(j.experience)}</span>
    <span class="job-go" aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span>
  </a></li>`;
}

// The controls are "stuck" when the marker just above them has passed under the header
// while they themselves sit at their sticky offset (checked every frame, so fast jumps are caught).
const controls = $("#controls"), sentinel = $("#controls-sentinel");
let stuck = false;
function checkStuck() {
  const top = parseFloat(getComputedStyle(controls).top) || 0;
  const now = sentinel.getBoundingClientRect().top < top - 1 && Math.abs(controls.getBoundingClientRect().top - top) < 2;
  if (now !== stuck) controls.classList.toggle("is-stuck", (stuck = now));
}

const rowObserver = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); rowObserver.unobserve(e.target); }
}, { rootMargin: "0px 0px -5% 0px" });

function appendRows(from, to) {
  const html = state.results.slice(from, to).map((j, n) => rowHTML(j, from + n, n)).join("");
  els.list.insertAdjacentHTML("beforeend", html);
  $$(".job:not(.in)", els.list).forEach((li) => rowObserver.observe(li));
}

function buildChips() {
  const make = (city, label) => `<button class="chip" type="button" data-city="${esc(city)}" aria-pressed="false">${esc(label)} <span class="chip-n">0</span></button>`;
  els.chips.innerHTML = make("", "All cities") + CITIES.map((c) => make(c, c)).join("");
}

function render() {
  state.results = search(JOBS, { city: state.city || null, roleContains: state.q || null });
  state.shown = PAGE;

  const matching = state.q ? search(JOBS, { roleContains: state.q }) : ALL;
  const counts = Object.fromEntries(CITIES.map((c) => [c, 0]));
  for (const j of matching) counts[j.city] = (counts[j.city] || 0) + 1;
  for (const chip of $$(".chip", els.chips)) {
    const city = chip.dataset.city;
    const n = city ? counts[city] || 0 : matching.length;
    chip.setAttribute("aria-pressed", String(city === state.city));
    chip.classList.toggle("is-zero", n === 0);
    $(".chip-n", chip).textContent = n;
  }

  els.list.innerHTML = "";
  appendRows(0, state.shown);
  const n = state.results.length;
  els.meta.textContent = `${n} fresher ${n === 1 ? "job" : "jobs"}${state.city ? ` in ${state.city}` : ""}${state.q ? ` matching “${state.q}”` : ""} · newest first`;
  els.reset.hidden = !(state.city || state.q);
  els.empty.hidden = n > 0;
  updateMore();

  const params = new URLSearchParams();
  if (state.city) params.set("city", state.city);
  if (state.q) params.set("q", state.q);
  const qs = params.toString();
  history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`);
}

function updateMore() {
  const left = state.results.length - state.shown;
  els.more.hidden = left <= 0;
  els.more.firstChild.textContent = `Show ${Math.min(left, PAGE)} more `;
}

function resetFilters() {
  state.city = "";
  state.q = "";
  els.q.value = "";
  els.clear.hidden = true;
  render();
}

let typing = 0;
els.q.addEventListener("input", () => {
  els.clear.hidden = !els.q.value;
  clearTimeout(typing);
  typing = setTimeout(() => { state.q = els.q.value.trim(); render(); }, 140);
});
els.q.addEventListener("keydown", (e) => e.key === "Escape" && els.q.value && (e.preventDefault(), resetFilters()));
els.clear.addEventListener("click", () => { els.q.value = ""; els.clear.hidden = true; state.q = ""; render(); els.q.focus(); });
els.chips.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  state.city = chip.dataset.city === state.city ? "" : chip.dataset.city;
  render();
});
els.reset.addEventListener("click", resetFilters);
$("[data-reset]").addEventListener("click", resetFilters);
els.more.addEventListener("click", () => {
  const from = state.shown;
  state.shown += PAGE;
  appendRows(from, state.shown);
  updateMore();
});

/* ---------- put real jobs into the room ---------- */
const PALETTES = [
  ["#8eb2ff", "#dbed64", "#000"], ["#dbed64", "#000", "#f1f0ee"], ["#000", "#8eb2ff", "#f1f0ee"],
  ["#f1f0ee", "#8eb2ff", "#000"], ["#ffb59e", "#000", "#f1f0ee"], ["#dbed64", "#8eb2ff", "#000"],
];
const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

function fillRoom(feed) {
  // Image cards get short titles so they fit; "Senior" posts are left out of the showcase.
  const pool = feed.filter((j) => !/senior/i.test(j.title));
  const used = new Set(), titles = new Set(), cities = new Set();
  const take = (ok) => {
    const fresh = (x) => !used.has(x.id) && ok(x);
    const j = pool.find((x) => fresh(x) && !titles.has(x.title.toLowerCase()) && !cities.has(x.city))
      || pool.find(fresh) || feed.find((x) => !used.has(x.id));
    if (!j) return null;
    used.add(j.id);
    titles.add(j.title.toLowerCase());
    cities.add(j.city);
    return j;
  };
  const short = (j) => displayTitle(j.title).length <= 16;
  const picks = [take(short), take(short), take(() => true), take(() => true)];

  $$("[data-job-slot]").forEach((btn) => {
    const j = picks[Number(btn.dataset.jobSlot)];
    if (!j) return;
    btn.dataset.jobId = j.id;
    btn.setAttribute("aria-label", `Show ${displayTitle(j.title)} at ${j.company}, ${j.city} in the feed`);
  });
  [[CARDS.B, picks[0]], [CARDS.F, picks[1]]].forEach(([card, j]) => {
    if (!j) return;
    $('[data-f="title"]', card.el).textContent = displayTitle(j.title);
    $('[data-f="city"]', card.el).textContent = `${j.city} · ${fmtDate(j.posted_on)}`;
    const h = hash(j.company);
    const [a, b, c] = PALETTES[h % PALETTES.length];
    const art = $(".art", card.el);
    art.style.cssText = `--a:${a};--b:${b};--c:${c};--x:${10 + (h % 40)}%;--y:${-10 + ((h >> 3) % 35)}%`;
    $(".art-mono", card.el).textContent = j.company.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  });
  if (picks[2]) $('[data-f="note"]', CARDS.E.el).textContent = `Applied for ${displayTitle(picks[2].title)} at ${picks[2].company}. Interview on Friday…`;
  if (picks[3]) $('[data-f="pitch"]', CARDS.G.el).textContent = `${picks[3].company}: ${displayTitle(picks[3].title)}, ${picks[3].city}. 0–1 yrs is fine.`;
}

$$("[data-job-slot]").forEach((btn) => btn.addEventListener("click", () => {
  const j = JOBS.find((x) => x.id === btn.dataset.jobId);
  if (!j) return goToFeed(false);
  state.q = displayTitle(j.title).toLowerCase();
  state.city = normalizeCity(j.city);
  els.q.value = state.q;
  els.clear.hidden = false;
  render();
  goToFeed(false);
}));

/* ---------- start ---------- */
measure();
requestAnimationFrame(frame);
addEventListener("resize", () => requestAnimationFrame(measure));
document.fonts?.ready.then(measure);
new ResizeObserver(() => measure()).observe(document.body);

loadJobs()
  .then((jobs) => {
    JOBS = jobs;
    ALL = search(JOBS);
    CITIES = [...new Set(ALL.map((j) => j.city))].sort();
    statTotal = ALL.length;
    $("#stat-cities").textContent = `${CITIES.length} cities`;
    $("#stat-date").textContent = ALL[0] ? `Updated ${fmtDate(ALL[0].posted_on, true)}` : "";
    fillRoom(ALL);
    buildChips();

    const params = new URLSearchParams(location.search);
    const city = params.get("city");
    if (city && city.trim()) state.city = normalizeCity(city);
    state.q = (params.get("q") || "").trim();
    els.q.value = state.q;
    els.clear.hidden = !state.q;
    render();
    measure();
    if (state.city || state.q) els.feed.scrollIntoView();
  })
  .catch(() => {
    els.meta.textContent = "Couldn’t load data/jobs.json. Serve the repo folder over HTTP (for example: python -m http.server) and open /web/.";
  });
