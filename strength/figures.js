// Looping demonstrations. Each move is a function of u (0 = start, 1 = far end) giving joint positions;
// knees and elbows are solved so arms and legs never stretch and planted feet stay planted.
(function () {
  var UA = 44, FA = 46, TH = 56, SH = 56, TO = 80, C = 140; // C = counter top
  function rad(d) { return d * Math.PI / 180; }
  function mix(a, b, u) { return a + (b - a) * u; }
  function up(hip, deg) { return [hip[0] + TO * Math.sin(rad(deg)), hip[1] - TO * Math.cos(rad(deg))]; }
  // Middle joint between a and b; side picks which way it bends.
  function joint(a, b, l1, l2, side) {
    var dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01) || 0.01;
    var k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)) * side;
    var L = Math.hypot(dx, dy) || 0.01; dx /= L; dy /= L;
    return [a[0] + dx * k - dy * h, a[1] + dy * k + dx * h];
  }
  var M = {
    chair: { ms: 5200, prop: 'chair', pose: function (u) {
      var lean = Math.min(1, u / 0.35), rise = Math.max(0, (u - 0.3) / 0.7); rise = rise * rise * (3 - 2 * rise);
      var hip = [mix(172, 218, rise), mix(204, 148.6, rise)], a = mix(mix(4, 34, lean), 2, rise), s = up(hip, a);
      var h = [s[0] + 26, s[1] + 26];
      return { hip: hip, a: a, near: h, far: [h[0] - 6, h[1] + 8], fn: [226, 260], ff: [234, 260] };
    } },
    pushup: { ms: 4600, prop: 'counter', pose: function (u) {
      var t = mix(60, 47, u), f = [130, 256], c = Math.cos(rad(t)), n = Math.sin(rad(t));
      return { hip: [f[0] + 111.9 * c, f[1] - 111.9 * n], a: 90 - t, near: [301, C - 4], far: [307, C - 4], fn: f, ff: [136, 256], toe: 12 };
    } },
    row: { ms: 4200, prop: 'counter', w: 1, pose: function (u) {
      var hip = [170, 159], a = 58;
      return { hip: hip, a: a, near: [mix(240, 196, u), mix(208, 166, u)], far: [303, C - 4], fn: [148, 260], ff: [200, 260] };
    } },
    hinge: { ms: 5000, w: 2, pose: function (u) {
      var hip = [mix(202, 166, u), mix(149, 163, u)], a = mix(2, 60, u), s = up(hip, a);
      return { hip: hip, a: a, near: [mix(s[0] + 8, s[0] - 14, u), s[1] + mix(86, 84, u)], far: [mix(s[0] + 15, s[0] - 6, u), s[1] + mix(84, 82, u)], fn: [202, 260], ff: [210, 260] };
    } },
    heel: { ms: 3800, prop: 'counter2', pose: function (u) {
      var y = 17 * u, x = 7 * u;
      return { hip: [204 + x, 148.4 - y], a: 2, near: [254, C - 4], far: [260, C - 4], fn: [203 + x, 260 - y], ff: [210 + x, 260 - y], toes: [[227, 266], [234, 266]] };
    } },
    oneleg: { ms: 6500, prop: 'counter2', pose: function (u) {
      u = Math.min(1, u * 1.8);
      return { hip: [204, 148.4], a: 1, near: [250, C - 18], far: [257, C - 18], fn: [204, 260], ff: [mix(212, 208, u), mix(260, 226, u)] };
    } }
  };
  function line(p, w, c) {
    return '<polyline points="' + p.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') +
      '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  function dumbbell(p) {
    return line([[p[0] - 11, p[1]], [p[0] + 11, p[1]]], 5, '#39434a') + line([[p[0] - 12, p[1] - 6], [p[0] - 12, p[1] + 6]], 8, '#39434a') +
      line([[p[0] + 12, p[1] - 6], [p[0] + 12, p[1] + 6]], 8, '#39434a');
  }
  function draw(name, u) {
    var m = M[name], p = m.pose(u), s = up(p.hip, p.a), out = '';
    out += '<rect x="-300" y="268" width="1100" height="32" fill="#e9e4d6"/>';
    if (m.prop === 'chair') out += line([[128, 268], [128, 128]], 9, '#a9825a') + line([[128, 224], [196, 224], [196, 268]], 9, '#a9825a');
    if (m.prop === 'counter') out += '<rect x="292" y="140" width="500" height="10" fill="#8d7355"/><rect x="302" y="150" width="490" height="118" fill="#d9c9ae"/>';
    if (m.prop === 'counter2') out += '<rect x="244" y="140" width="550" height="10" fill="#8d7355"/><rect x="258" y="150" width="536" height="118" fill="#d9c9ae"/>';
    function leg(f, toe, col, shoe) {
      var k = joint(p.hip, f, TH, SH, -1), t = toe || (p.toe ? [f[0] + 14, 265] : [f[0] + 21, f[1] + 5]);
      return line([p.hip, k, f], 19, col) + line([f, t], 11, shoe);
    }
    function arm(h, col) { return line([s, joint(s, h, UA, FA, 1), h], 13, col); }
    var ts = p.toes || [];
    out += arm(p.far, '#c79a7c') + (m.w === 2 ? dumbbell(p.far) : '');
    out += leg(p.ff, ts[1], '#7089a0', '#8a8f94');
    out += leg(p.fn, ts[0], '#3f5f7d', '#4a4f55');
    out += line([p.hip, s], 32, '#1f6f63');
    var hd = [s[0] + 34 * Math.sin(rad(p.a * 0.9 + 4)), s[1] - 34 * Math.cos(rad(p.a * 0.9 + 4))];
    out += line([s, hd], 12, '#e2b493') + '<circle cx="' + hd[0].toFixed(1) + '" cy="' + hd[1].toFixed(1) + '" r="18" fill="#e2b493"/>';
    out += '<g transform="translate(' + hd[0].toFixed(1) + ' ' + hd[1].toFixed(1) + ') rotate(' + (p.a * 0.9).toFixed(1) + ')"><path d="M13 -13 A18 18 0 1 0 -9 16 Q-7 -4 13 -13Z" fill="#b9bcc0"/></g>';
    out += arm(p.near, '#e2b493') + (m.w ? dumbbell(p.near) : '');
    return out;
  }
  var raf = 0;
  window.Figures = {
    draw: draw, names: Object.keys(M),
    stop: function () { cancelAnimationFrame(raf); },
    // Tap toggles pause. Holds briefly at each end so the two positions are easy to see.
    play: function (box, name) {
      cancelAnimationFrame(raf);
      if (!M[name]) { box.hidden = true; return; }
      box.innerHTML = '<svg viewBox="40 -8 380 308" aria-hidden="true"></svg><span>Tap to pause</span>';
      var svg = box.firstChild, lab = box.lastChild, t = 0, last = 0, paused = false;
      function u() { var x = t % M[name].ms / M[name].ms, v = x < 0.5 ? x * 2 : 2 - x * 2; v = Math.max(0, Math.min(1, (v - 0.12) / 0.76)); return v * v * (3 - 2 * v); }
      function step(now) { if (last) t += Math.min(100, now - last); last = now; svg.innerHTML = draw(name, u()); if (!paused) raf = requestAnimationFrame(step); }
      box.onclick = function () { paused = !paused; lab.textContent = paused ? 'Tap to play' : 'Tap to pause'; cancelAnimationFrame(raf); if (!paused) { last = 0; raf = requestAnimationFrame(step); } };
      raf = requestAnimationFrame(step);
    }
  };
})();
