// A 3MF file: a zip with one XML file that holds points, triangles, colours and the unit mm.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = (b) => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; return (c ^ -1) >>> 0; };
const join = (l) => { const o = new Uint8Array(l.reduce((s, b) => s + b.length, 0)); let at = 0; for (const b of l) { o.set(b, at); at += b.length; } return o; };
const squeeze = async (b) => { try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; } }; // an older browser writes a larger file
const zip = async (files) => {
  const text = new TextEncoder(), body = [], list = []; let at = 0;
  for (const [name, content] of files) {
    const n = text.encode(name), raw = text.encode(content), small = await squeeze(raw), data = small || raw, h = new DataView(new ArrayBuffer(26));
    [[0, 20], [4, small ? 8 : 0], [8, 0x21]].forEach(([k, v]) => h.setUint16(k, v, true)); [[10, crc(raw)], [14, data.length], [18, raw.length]].forEach(([k, v]) => h.setUint32(k, v, true)); h.setUint16(22, n.length, true);
    const head = new Uint8Array(h.buffer), end = new DataView(new ArrayBuffer(16)); end.setUint32(12, at, true);
    const one = [Uint8Array.of(80, 75, 3, 4), head, n, data]; body.push(...one); list.push(Uint8Array.of(80, 75, 1, 2, 20, 0), head, new Uint8Array(end.buffer, 2), n); at += one.reduce((s, b) => s + b.length, 0);
  }
  const dir = join(list), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dir.length, true); e.setUint32(16, at, true); return join([...body, dir, new Uint8Array(e.buffer)]);
};
/** one number for each place, because a shape has a point twice where it is sharp */
/** a binary STL file: 80 bytes of text, the number of triangles, then for each its direction and its corners */
export const makeStl = ({ pos, idx }) => {
  const n = idx.length / 3, b = new ArrayBuffer(84 + n * 50), v = new DataView(b); v.setUint32(80, n, true);
  for (let t = 0, at = 84; t < n; t++, at += 50) {
    const p = [0, 1, 2].map((k) => idx[t * 3 + k] * 3), e = [0, 1, 2].map((k) => pos[p[1] + k] - pos[p[0] + k]), f = [0, 1, 2].map((k) => pos[p[2] + k] - pos[p[0] + k]), q = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...q) || 1;
    for (let k = 0; k < 3; k++) { v.setFloat32(at + k * 4, q[k] / l, true); for (let c = 0; c < 3; c++) v.setFloat32(at + 12 + c * 12 + k * 4, pos[p[c] + k], true); }
  }
  return new Uint8Array(b);
};
export const weld = (pos) => { const at = new Map(), of = new Uint32Array(pos.length / 3), keep = []; for (let i = 0; i < of.length; i++) { const k = [0, 1, 2].map((e) => Math.round(pos[i * 3 + e] * 1e4)).join(); let n = at.get(k); if (n === undefined) { n = keep.length; at.set(k, n); keep.push(k); } of[i] = n; } return { of, keep }; };
const hex = (v) => Math.min(255, Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 51) * 5).toString(16).padStart(2, '0');
/** pos, idx: points and triangles. col: linear red, green and blue of each point. Returns the bytes */
export const make3mf = async ({ pos, idx, col }, title, welded = weld(pos)) => {
  const { of, keep } = welded, inks = new Map(), tris = [], points = keep.map((k) => { const [x, y, z] = k.split(',').map((v) => v / 1e4); return `<vertex x="${x}" y="${y}" z="${z}"/>`; });
  for (let t = 0; t < idx.length; t += 3) { const l = [idx[t], idx[t + 1], idx[t + 2]], [a, b, c] = l.map((i) => of[i]); if (a === b || b === c || a === c) continue; const ink = '#' + [0, 1, 2].map((k) => hex(l.reduce((s, i) => s + col[i * 3 + k], 0) / 3)).join('').toUpperCase(); if (!inks.has(ink)) inks.set(ink, inks.size); tris.push(`<triangle v1="${a}" v2="${b}" v3="${c}" pid="1" p1="${inks.get(ink)}"/>`); }
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02"><metadata name="Title">${title}</metadata><metadata name="Application">Voronoi editor</metadata><resources><m:colorgroup id="1">${[...inks.keys()].map((c) => `<m:color color="${c}"/>`).join('')}</m:colorgroup><object id="2" type="model" pid="1" pindex="0"><mesh><vertices>${points.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object></resources><build><item objectid="2"/></build></model>`;
  return zip([['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'], ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'], ['3D/3dmodel.model', model]]);
};
