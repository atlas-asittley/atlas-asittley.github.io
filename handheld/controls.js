/*
 * Touch controls, to Drew's design (2026-12-02):
 *  - bottom-left: floating thumb pad. Where the thumb lands becomes the centre;
 *    sliding away from it presses that direction (8-way). If the thumb drifts
 *    further than LEASH from the centre, the centre follows it, so reversing
 *    direction never needs a long slide back.
 *  - bottom-right: upper half = A, lower half = B. Sliding between them switches.
 *  - Start / Select: small pills in the strip under the screen (placement provisional).
 * Every pointer is tracked on its own, so both thumbs work at once, and the
 * page blocks every browser gesture (zoom, scroll, long-press menu).
 */
"use strict";

(function () {
  const S = {
    dead: 12,       // px the thumb must move before any direction counts
    leash: 40,      // px; beyond this the centre follows the thumb
    diag: 0.38,     // axis share needed to count (0.38 ~ 45-degree diagonal sectors)
    buzz: true,     // short vibration on each press
  };
  try { Object.assign(S, JSON.parse(localStorage.getItem('handheld-settings') || '{}')); } catch (e) {}

  const $ = (s) => document.querySelector(s);
  const pad = $('#pad'), padZone = $('#padzone'), aZone = $('#azone'), bZone = $('#bzone');
  const ring = $('#ring'), knob = $('#knob');
  const arrows = { up: $('#ar-up'), down: $('#ar-down'), left: $('#ar-left'), right: $('#ar-right') };

  const buzz = (ms) => { if (S.buzz && navigator.vibrate) navigator.vibrate(ms); };

  // Current state of each Game Boy button, so we only call the emulator on changes.
  const held = { up: 0, down: 0, left: 0, right: 0, a: 0, b: 0, start: 0, select: 0 };
  function set(name, on) {
    on = on ? 1 : 0;
    if (held[name] === on) return;
    held[name] = on;
    Emu.setButton(name, on);
    if (arrows[name]) arrows[name].classList.toggle('on', !!on);
    if (name === 'a') aZone.classList.toggle('on', !!on);
    if (name === 'b') bZone.classList.toggle('on', !!on);
  }

  // pointerId -> { kind: 'pad' | 'btn', ... }
  const ptrs = new Map();

  function padUpdate(p, x, y) {
    let dx = x - p.ax, dy = y - p.ay;
    let dist = Math.hypot(dx, dy);
    if (dist > S.leash) {            // drag the centre along behind the thumb
      const k = (dist - S.leash) / dist;
      p.ax += dx * k; p.ay += dy * k;
      dx = x - p.ax; dy = y - p.ay; dist = S.leash;
    }
    let dir = { up: 0, down: 0, left: 0, right: 0 };
    if (dist > S.dead) {
      const ux = dx / dist, uy = dy / dist;
      if (ux > S.diag) dir.right = 1;
      if (ux < -S.diag) dir.left = 1;
      if (uy > S.diag) dir.down = 1;
      if (uy < -S.diag) dir.up = 1;
    }
    const key = (dir.up ? 'U' : '') + (dir.down ? 'D' : '') + (dir.left ? 'L' : '') + (dir.right ? 'R' : '');
    if (key !== p.key) { if (key) buzz(8); p.key = key; }
    for (const k in dir) set(k, dir[k]);
    drawPad(p, dx, dy);
  }

  function drawPad(p, dx, dy) {
    const r = pad.getBoundingClientRect();
    ring.style.transform = `translate(${p.ax - r.left}px, ${p.ay - r.top}px)`;
    knob.style.transform = `translate(${p.ax - r.left + dx}px, ${p.ay - r.top + dy}px)`;
  }

  function btnFor(y) {
    const r = aZone.getBoundingClientRect();
    return y < r.bottom ? 'a' : 'b';
  }

  function down(e) {
    e.preventDefault();
    Emu.unlockAudio();
    const t = e.target.closest('[data-zone]');
    if (!t) return;
    const zone = t.dataset.zone;
    if (zone === 'pad') {
      // one thumb on the pad at a time; a second touch there replaces the first
      for (const [id, p] of ptrs) if (p.kind === 'pad') ptrs.delete(id);
      const p = { kind: 'pad', ax: e.clientX, ay: e.clientY, key: '' };
      ptrs.set(e.pointerId, p);
      pad.classList.add('active');
      padUpdate(p, e.clientX, e.clientY);
    } else if (zone === 'ab') {
      const b = btnFor(e.clientY);
      ptrs.set(e.pointerId, { kind: 'btn', btn: b });
      set(b, 1); buzz(12);
    } else {          // start / select pills
      ptrs.set(e.pointerId, { kind: 'pill', btn: zone });
      set(zone, 1); buzz(12);
      t.classList.add('on');
    }
    try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function move(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    if (p.kind === 'pad') padUpdate(p, e.clientX, e.clientY);
    else if (p.kind === 'btn') {
      const b = btnFor(e.clientY);
      if (b !== p.btn) { if (!otherHolds(e.pointerId, p.btn)) set(p.btn, 0); p.btn = b; set(b, 1); buzz(12); }
    }
  }

  function otherHolds(exceptId, btn) {
    for (const [id, p] of ptrs) if (id !== exceptId && p.btn === btn) return true;
    return false;
  }

  function up(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    ptrs.delete(e.pointerId);
    if (p.kind === 'pad') {
      ['up', 'down', 'left', 'right'].forEach((k) => set(k, 0));
      pad.classList.remove('active');
    } else {
      if (!otherHolds(e.pointerId, p.btn)) set(p.btn, 0);
      if (p.kind === 'pill') document.querySelector(`[data-zone="${p.btn}"]`).classList.remove('on');
    }
  }

  const ctl = $('#controls');
  [ctl, $('#strip')].forEach((el) => {
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  });

  // Kill every browser gesture: pinch-zoom, double-tap zoom, pull-to-refresh, long-press menu.
  const stop = (e) => { if (!e.target.closest('a') && !(e.type === 'touchmove' && e.target.closest('#start-overlay'))) e.preventDefault(); };
  ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'dblclick'].forEach((ev) =>
    document.addEventListener(ev, stop, { passive: false }));
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // Keyboard, for testing on a computer.
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
                 KeyX: 'a', KeyZ: 'b', Enter: 'start', ShiftRight: 'select', Tab: 'select' };
  addEventListener('keydown', (e) => { if (KEYS[e.code]) { e.preventDefault(); Emu.unlockAudio(); set(KEYS[e.code], 1); } });
  addEventListener('keyup', (e) => { if (KEYS[e.code]) { e.preventDefault(); set(KEYS[e.code], 0); } });

  // Release everything if the page loses focus mid-press.
  addEventListener('blur', () => { ptrs.clear(); for (const k in held) set(k, 0); pad.classList.remove('active'); });
})();
