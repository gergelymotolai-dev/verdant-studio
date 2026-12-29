/* Draws verdant-studio.ico, the icon of the Windows program: the seedling from the top bar of the page, drawn anew for each size so that it stays sharp when it is small. The one of 64 pixels goes into
 * start.html, too.
 *
 *     node windows/icon.js          (needs Playwright like the tests; preview.png shows all sizes when a folder is given: node windows/icon.js FOLDER)  */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

/* one picture of n × n pixels. Everything is set on whole pixels: the plate, its gold ground line, and the stem, which is an even number of pixels wide where the middle lies between two */
function svg(n) {
  const small = n <= 24, r = Math.max(2, Math.round(n * 0.17)), gold = Math.max(small ? 2 : 3, Math.round(n * 0.075)), u = n / 24;
  const stem = n < 32 ? 2 : Math.max(2, Math.round(n * 0.075 / 2) * 2), mid = n / 2, base = n - gold;
  const leaf = (x, y, w, h, flip) => {   // from the stem up and out, round below and pointed at the tip
    const s = flip ? -1 : 1;
    return `M${x} ${y}C${x} ${y - h * 0.62} ${x + s * w * 0.4} ${y - h} ${x + s * w} ${y - h}C${x + s * w} ${y - h * 0.4} ${x + s * w * 0.58} ${y} ${x} ${y}Z`;
  };
  const right = leaf(mid, Math.round(12.4 * u), 8.1 * u, 8.6 * u), left = leaf(mid, Math.round(16 * u), 7.1 * u, 6.8 * u, true);
  const a = mid - stem / 2, z = mid + stem / 2, stalk = n < 32 ? `M${a} ${Math.round(11 * u)}H${z}V${base}H${a}Z`   // it runs out between the leaves
    : `M${a} ${base}V${15.2 * u}C${a} ${13.6 * u} ${mid - stem * 0.2} ${12.6 * u} ${mid} ${11.9 * u}C${z} ${12.4 * u} ${z} ${13.6 * u} ${z} ${14.6 * u}V${base}Z`;
  const veins = n >= 48 ? `<g fill="none" stroke="#1B5633" stroke-opacity=".38" stroke-linecap="round" stroke-width="${n * 0.012}"><path d="M${mid + 1.1 * u} ${11.3 * u}Q${mid + 3.6 * u} ${8.6 * u} ${mid + 6 * u} ${6 * u}"/><path d="M${mid - 1 * u} ${15.1 * u}Q${mid - 3 * u} ${13 * u} ${mid - 5.2 * u} ${10.9 * u}"/></g>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${n} ${n}"><defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2C7B4C"/><stop offset="1" stop-color="#174A2C"/></linearGradient>
    <linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="${small ? '#FFFFFF' : '#DCEEDD'}"/></linearGradient>
    <clipPath id="c"><rect width="${n}" height="${n}" rx="${r}"/></clipPath></defs>
    <g clip-path="url(#c)"><rect width="${n}" height="${n}" fill="url(#g)"/><rect y="${base}" width="${n}" height="${gold}" fill="#FFCE00"/>
    <path d="${stalk}" fill="${small ? '#FFFFFF' : '#EAF4E8'}"/><path d="${right}" fill="url(#l)"/><path d="${left}" fill="url(#l)"/>${veins}</g></svg>`;
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ deviceScaleFactor: 1 });
  const pics = [];
  for (const n of SIZES) {
    const out = await p.evaluate(async ([src, n]) => {
      const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(src); await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = n;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, n, n);
      return { rgba: Array.from(g.getImageData(0, 0, n, n).data), png: c.toDataURL('image/png').split(',')[1] };
    }, [svg(n), n]);
    pics.push({ n, rgba: Buffer.from(out.rgba), png: Buffer.from(out.png, 'base64') });
  }
  /* up to 64 pixels as plain bitmaps, which every part of Windows reads; the big ones as PNG */
  const bodies = pics.map(({ n, rgba, png }) => {
    if (n > 64) return png;
    const row = Math.ceil(n / 32) * 4, h = Buffer.alloc(40), px = Buffer.alloc(n * n * 4), mask = Buffer.alloc(row * n);
    h.writeUInt32LE(40, 0); h.writeInt32LE(n, 4); h.writeInt32LE(n * 2, 8); h.writeUInt16LE(1, 12); h.writeUInt16LE(32, 14); h.writeUInt32LE(px.length + mask.length, 20);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const s = (y * n + x) * 4, d = ((n - 1 - y) * n + x) * 4;
      px[d] = rgba[s + 2]; px[d + 1] = rgba[s + 1]; px[d + 2] = rgba[s]; px[d + 3] = rgba[s + 3];
      if (rgba[s + 3] < 128) mask[(n - 1 - y) * row + (x >> 3)] |= 128 >> (x & 7);
    }
    return Buffer.concat([h, px, mask]);
  });
  const head = Buffer.alloc(6 + 16 * pics.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pics.length, 4);
  let at = head.length;
  pics.forEach(({ n }, i) => {
    const o = 6 + 16 * i;
    head[o] = n & 255; head[o + 1] = n & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(bodies[i].length, o + 8); head.writeUInt32LE(at, o + 12);
    at += bodies[i].length;
  });
  fs.writeFileSync(path.join(__dirname, 'verdant-studio.ico'), Buffer.concat([head, ...bodies]));
  const start = path.join(__dirname, 'start.html'); fs.writeFileSync(start, fs.readFileSync(start, 'utf8').replace(/<svg[^]*<\/svg>/, svg(64).replace(/(\.\d{3})\d+/g, '$1').replace(/>\s+</g, '><')));
  console.log(`verdant-studio.ico: ${at.toLocaleString()} bytes, ${SIZES.join(', ')} pixels`);
  if (process.argv[2]) {   // all sizes on a light and a dark ground, the small ones once more in large
    const im = (q, k = 1) => `<img src="data:image/png;base64,${q.png.toString('base64')}" style="width:${q.n * k}px;image-rendering:pixelated;margin:8px">`;
    await p.setViewportSize({ width: 1180, height: 760 });
    await p.setContent(['#F3F3F3', '#202020'].map((c) => `<div style="background:${c};padding:8px;display:flex;align-items:end">${pics.map((q) => im(q)).join('')}</div>`).join('') + `<div style="display:flex;align-items:end">${pics.slice(0, 6).map((q) => im(q, Math.floor(200 / q.n))).join('')}</div>`);
    await p.screenshot({ path: path.join(process.argv[2], 'preview.png') });
  }
  await b.close();
})();
