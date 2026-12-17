/* 3D Kumluca — harf magnet editörü için yalnızca ÖNİZLEME (2B çokgenler).
   3MF üretimi bu dosyada yok; o kod yalnızca yöneticilere açık. */
(function () {
  'use strict';
  const C = window.ClipperLib;
  const BASE = (document.currentScript && document.currentScript.src) || new URL('lib/onizleme.js', location.href).href;
  const FONT_FILES = ['nunito-%-900', 'pacifico-%-400', 'rubik-%-800', 'baloo-2-%-800', 'dancing-script-%-700',
    'lobster-%-400', 'bebas-neue-%-400', 'righteous-%-400', 'bangers-%-400', 'kaushan-script-%-400', 'playfair-display-%-800'];
  const cache = {};
  let M = null;

  async function manifold() {
    if (M) return M;
    const mod = await import(new URL('manifold.js', BASE).href);
    M = await mod.default();
    M.setup();
    return M;
  }
  async function loadFont(i) {
    if (cache[i]) return cache[i];
    const get = async sub => {
      const r = await fetch('fonts/' + FONT_FILES[i].replace('%', sub) + '-normal.woff');
      if (!r.ok) throw new Error('Font yüklenemedi');
      return opentype.parse(await r.arrayBuffer());
    };
    const own = await Promise.all([get('latin'), get('latin-ext')]);
    // eksik Türkçe harf olursa Nunito'dan tamamlanır
    cache[i] = i === 0 ? own : own.concat(await loadFont(0));
    return cache[i];
  }

  // Yazı → çokgen (font birimi SIZE, y yukarı)
  const SIZE = 1000;
  function textPaths(fonts, text) {
    const paths = [];
    let x = 0, prev = null, prevFont = null;
    for (const ch of String(text).normalize('NFC')) {
      const f = fonts.find(ft => ft.charToGlyphIndex(ch) > 0) || fonts[0];
      const g = f.charToGlyph(ch);
      if (prev && prevFont === f && f.getKerningValue) x += f.getKerningValue(prev, g) * SIZE / f.unitsPerEm;
      let cur = null, sx = 0, sy = 0, px = 0, py = 0;
      const push = (X, Y) => cur.push({ X: Math.round(X * 10), Y: Math.round(-Y * 10) });
      for (const c of g.getPath(x, 0, SIZE).commands) {
        if (c.type === 'M') { if (cur && cur.length > 2) paths.push(cur); cur = []; push(c.x, c.y); sx = px = c.x; sy = py = c.y; }
        else if (c.type === 'L') { push(c.x, c.y); px = c.x; py = c.y; }
        else if (c.type === 'Q') { for (let t = 1; t <= 10; t++) { const u = t / 10, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, d = u * u; push(a * px + b * c.x1 + d * c.x, a * py + b * c.y1 + d * c.y); } px = c.x; py = c.y; }
        else if (c.type === 'C') { for (let t = 1; t <= 12; t++) { const u = t / 12, a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, d = 3 * (1 - u) * u * u, e = u ** 3; push(a * px + b * c.x1 + d * c.x2 + e * c.x, a * py + b * c.y1 + d * c.y2 + e * c.y); } px = c.x; py = c.y; }
        else if (c.type === 'Z') { if (cur && cur.length > 2) paths.push(cur); cur = null; px = sx; py = sy; }
      }
      if (cur && cur.length > 2) paths.push(cur);
      x += g.advanceWidth * SIZE / f.unitsPerEm;
      prev = g; prevFont = f;
    }
    // birleşim (NonZero); çıkışta dış konturlar pozitif, delikler negatif yönlü
    const cl = new C.Clipper();
    cl.AddPaths(paths, C.PolyType.ptSubject, true);
    const out = new C.Paths();
    cl.Execute(C.ClipType.ctUnion, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return C.Clipper.CleanPolygons(out, 2);
  }
  async function ctx(tz) {
    const W0 = await manifold(), CS = W0.CrossSection;
    const fi = tz.font != null && tz.font !== '' && !isNaN(+tz.font) ? +tz.font : 0;
    const circle = (r, x = 0, y = 0, n = 96) => CS.circle(r, n).translate([x, y]);
    const rrect = (w, h, r, x = 0, y = 0) => r > 0 ? CS.square([Math.max(w - 2 * r, 0.01), Math.max(h - 2 * r, 0.01)], true).offset(r, 'Round', 2, 48).translate([x, y]) : CS.square([w, h], true).translate([x, y]);
    const poly = pts => { let A = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; A += p[0] * q[1] - q[0] * p[1]; } return new CS([A < 0 ? pts.slice().reverse() : pts]); };
    const heart = (w, x = 0, y = 0) => { const pts = []; for (let i = 0; i < 120; i++) { const t = i / 120 * Math.PI * 2; pts.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]); } const k = w / 32; return poly(pts.map(([a, b]) => [a * k + x, b * k + y + 1.5 * k])); };
    const star = (R, x = 0, y = 0, r = 0.47) => { const pts = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? R * r : R; pts.push([x + q * Math.cos(a), y + q * Math.sin(a)]); } return poly(pts); };
    async function text(str, h, w, f = fi) {
      const raw = textPaths(await loadFont(f), str || ' ');
      if (!raw.length) return null;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; raw.forEach(r => r.forEach(p => { x0 = Math.min(x0, p.X); x1 = Math.max(x1, p.X); y0 = Math.min(y0, p.Y); y1 = Math.max(y1, p.Y); }));
      const k = Math.min(h / (y1 - y0), w / (x1 - x0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      return new CS(raw.map(r => r.map(p => [(p.X - cx) * k, (p.Y - cy) * k])));
    }
    return { CS, circle, rrect, poly, heart, star, text };
  }
  const HM_COLS = [['Turuncu', '#ff7a1a'], ['Kırmızı', '#d7262e'], ['Sarı', '#ffcc1f'], ['Yeşil', '#2e9d5b'], ['Turkuaz', '#14a6a0'], ['Mavi', '#1b3fd6'], ['Açık mavi', '#7fb2ff'], ['Mor', '#7a3fd1'], ['Pembe', '#e8338a'], ['Beyaz', '#f4f4f0'], ['Gri', '#9aa0aa'], ['Siyah', '#22252b'], ['Altın', '#c9a24a'], ['Kahverengi', '#6b3b24']];
  function hmKit(C) {
    const { CS, circle, rrect, poly, heart, star } = C;
    const ell = (rx, ry, x = 0, y = 0, rot = 0) => CS.circle(1, 64).scale([rx, ry]).rotate(rot).translate([x, y]);
    const U = a => a.filter(Boolean).reduce((p, q) => p ? p.add(q) : q, null);
    const line = (pts, w) => U(pts.slice(1).map((p, i) => CS.hull([circle(w / 2, pts[i][0], pts[i][1], 20), circle(w / 2, p[0], p[1], 20)])));
    const wave = (x0, y0, x1, y1, amp, n = 3, w = 1.4) => { const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([x0 + (x1 - x0) * t + amp * Math.sin(t * Math.PI * n), y0 + (y1 - y0) * t]); } return line(pts, w); };
    return { ell, U, line, wave, circle, rrect, poly, heart, star, CS };
  }
  const HM_ST = {
    balon: ['Balon', K => { const b = (x, y, r) => K.U([K.ell(r * 0.82, r, x, y), K.poly([[x - 2, y - r - 2.6], [x + 2, y - r - 2.6], [x, y - r + 1]])]); return K.U([b(-5, 7, 7.5), b(6, 2, 6.5), K.wave(-5, -1.5, -1, -15, 1.6), K.wave(6, -6, 1, -15, 1.4)]); }],
    ucak: ['Uçak', K => K.U([K.rrect(30, 7, 3.5, 0, 0), K.poly([[-3, 2], [4, 2], [-2, 13], [-6, 13]]), K.poly([[-3, -2], [4, -2], [-2, -13], [-6, -13]]), K.poly([[-15, 1], [-10, 1], [-13, 9], [-16, 9]]), K.rrect(2.2, 12, 1.1, 16, 0)])],
    araba: ['Araba', K => K.U([K.rrect(32, 9, 3, 0, -1), K.poly([[-9, 3], [8, 3], [5, 11], [-6, 11]])]).subtract(K.U([K.poly([[-6.5, 4.5], [-0.8, 4.5], [-0.8, 9.6], [-4.8, 9.6]]), K.poly([[0.8, 4.5], [6, 4.5], [3.8, 9.6], [0.8, 9.6]])])).add(K.U([K.circle(4.6, -9, -6, 40), K.circle(4.6, 9, -6, 40)])).subtract(K.U([K.circle(1.6, -9, -6, 24), K.circle(1.6, 9, -6, 24)]))],
    kiraz: ['Kiraz', K => K.U([K.circle(7, -6, -7, 48), K.circle(7, 7, -5, 48), K.line([[-6, -1], [-1, 8], [3, 13]], 1.6), K.line([[7, 1], [4, 8], [3, 13]], 1.6), K.ell(7, 3.2, 9, 12, 20)])],
    fiyonk: ['Fiyonk', K => K.U([K.ell(9, 6, -8, 2, 20).subtract(K.ell(4, 2.4, -8.5, 2.5, 20)), K.ell(9, 6, 8, 2, -20).subtract(K.ell(4, 2.4, 8.5, 2.5, -20)), K.circle(4, 0, 1, 32), K.poly([[-2, -1], [-9, -13], [-4, -12], [0, -2]]), K.poly([[2, -1], [9, -13], [4, -12], [0, -2]])])],
    kalp: ['Kalp', K => K.heart(30)],
    yildiz: ['Yıldız', K => K.star(15, 0, 0, 0.5).offset(1.2, 'Round', 2, 16)],
    cicek: ['Çiçek', K => K.U([0, 1, 2, 3, 4].map(i => K.circle(6.2, 8 * Math.cos(i * 1.2566 + 1.57), 8 * Math.sin(i * 1.2566 + 1.57), 40))).subtract(K.circle(5, 0, 0, 40)).add(K.circle(3.6, 0, 0, 32))],
    tac: ['Taç', K => K.U([K.poly([[-14, -8], [14, -8], [15, 6], [7, -1], [0, 9], [-7, -1], [-15, 6]]), K.circle(2.4, -15, 7, 20), K.circle(2.4, 15, 7, 20), K.circle(2.6, 0, 11, 20)]).subtract(K.U([K.circle(1.6, -6, -4.4, 20), K.circle(1.6, 0, -4.4, 20), K.circle(1.6, 6, -4.4, 20)]))],
    kelebek: ['Kelebek', K => K.U([K.ell(8, 6.4, -8, 5, 25), K.ell(8, 6.4, 8, 5, -25), K.ell(5.4, 4.4, -6, -6, -20), K.ell(5.4, 4.4, 6, -6, 20), K.rrect(3.2, 20, 1.6, 0, 0), K.line([[-0.6, 9], [-4, 14]], 1.1), K.line([[0.6, 9], [4, 14]], 1.1)]).subtract(K.U([K.ell(3, 2.2, -9, 6, 25), K.ell(3, 2.2, 9, 6, -25)]))],
  };
  async function hmGeo(tz) {
    const C = await ctx(tz), K = hmKit(C), { CS } = C;
    const Hh = Math.max(60, Math.min(160, +tz.boy || 100));
    const ch = [...String(tz.harf || 'M').trim()][0] || 'M';
    let letter = await C.text(ch.toLocaleUpperCase('tr-TR'), Hh, Hh * 1.3, tz.hf != null ? +tz.hf : 2);
    const nm = String(tz.yazi || '').trim();
    const ns = +tz.ns || 1, nx = +tz.nx || 0, ny = tz.ny != null ? +tz.ny : -Hh * 0.18;
    let name = nm ? await C.text(nm, Hh * 0.3 * ns, Hh * 1.25 * ns, tz.font != null ? +tz.font : 1) : null;
    if (name) name = name.translate([nx, ny]);
    const els = (tz.el || []).filter(e => HM_ST[e.k]).slice(0, 12).map(e => { const s = (+e.s || 30) / 30; let cs = HM_ST[e.k][1](K).scale([s, s]); if (e.r) cs = cs.rotate(+e.r); return { ...e, cs: cs.translate([+e.x || 0, +e.y || 0]) }; });
    const base = K.U([letter, name && name.offset(2.4, 'Round', 2, 24), ...els.map(e => e.cs.offset(2.2, 'Round', 2, 24))]);
    return { C, K, Hh, letter, name, els, base };
  }
  // önizleme için 2B çokgenler
  async function hmLayers(tz) {
    const g = await hmGeo(tz), P = cs => cs ? cs.toPolygons() : [];
    const islands = g.base.decompose().length;
    const b = g.base.bounds();
    return { base: P(g.base), letter: P(g.letter), name: P(g.name), els: g.els.map(e => ({ k: e.k, c: e.c, polys: P(e.cs) })), islands, w: b.max[0] - b.min[0], h: b.max[1] - b.min[1], bounds: b };
  }
  async function hmSticker(k) { const C = await ctx({}); return HM_ST[k] ? HM_ST[k][1](hmKit(C)).toPolygons() : []; }
  window.Onizleme = { harf: { layers: hmLayers, sticker: hmSticker, list: Object.entries(HM_ST).map(([k, v]) => [k, v[0]]), cols: HM_COLS } };
})();
