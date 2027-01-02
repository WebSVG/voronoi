// Our layer around three.js: it shows one shape, turns it, and cuts it open. For the export it also draws the triangles or the borders of the faces. The rest of the page gives plain lists of numbers.
import * as T from 'three';
import { OrbitControls } from './three/OrbitControls.js';
import { RoomEnvironment } from './three/RoomEnvironment.js';

const SIZE = 100; // every shape is drawn at this size, so light and shadow fit both a ring and a door
const FROM = { start: [-0.95, 0.72], front: [-Math.PI / 2, 0.05], side: [0, 0.05], top: [-Math.PI / 2, Math.PI / 2 - 0.001] };

/** canvas; returns { show, frame, hold, at, back, eye, after, colours, dark, hand, zoom, look, draw, size, cut, picture, time } */
export const makeViewer = (canvas) => {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true }), scene = new T.Scene(), cam = new T.PerspectiveCamera(27, 1, 5, 2000); cam.up.set(0, 0, 1);
  r.toneMapping = T.NeutralToneMapping; r.shadowMap.enabled = true; r.shadowMap.autoUpdate = false;
  const air = new T.PMREMGenerator(r), room = new RoomEnvironment(); scene.environment = air.fromScene(room, 0.04).texture; scene.environmentRotation.set(Math.PI / 2, 0, 0); scene.environmentIntensity = 0.55; room.dispose(); air.dispose();
  const sun = new T.DirectionalLight('#ffffff', 2.4); sun.position.set(-110, -80, 190); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 20, far: 420 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.2; sun.shadow.radius = 4; scene.add(sun);
  const ground = new T.Mesh(new T.PlaneGeometry(2000, 2000), new T.ShadowMaterial({ opacity: 0.22 })); ground.receiveShadow = true; scene.add(ground);
  const tinted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), grey = new T.MeshStandardMaterial({ color: '#b4b9bd', roughness: 0.8 });
  const body = new T.Mesh(new T.BufferGeometry(), tinted); body.castShadow = body.receiveShadow = true; body.visible = false; scene.add(body); // drawn without a shape, three.js would pick flat shading for good
  // the cut: what lies behind the plane is not drawn. Where the plane runs through material, the insides seen and the outsides seen don't even out, and a flat cap is drawn there
  const plane = new T.Plane(new T.Vector3(-1, 0, 0), 0), only = (side, op) => { const m = new T.Mesh(body.geometry, new T.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: T.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: [plane] })); m.renderOrder = 1; return m; };
  const marks = [only(T.BackSide, T.IncrementWrapStencilOp), only(T.FrontSide, T.DecrementWrapStencilOp)], flat = new T.PlaneGeometry(1, 1);
  const cap = new T.Mesh(flat, new T.MeshStandardMaterial({ color: '#E0663C', roughness: 0.9, side: T.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: T.NotEqualStencilFunc, stencilFail: T.ReplaceStencilOp, stencilZFail: T.ReplaceStencilOp, stencilZPass: T.ReplaceStencilOp })); cap.renderOrder = 2; cap.onAfterRender = () => r.clearStencil();
  const shade = new T.Mesh(flat, new T.MeshBasicMaterial({ color: '#5b7686', transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false })), edge = new T.LineSegments(new T.EdgesGeometry(flat), new T.LineBasicMaterial({ color: '#5b7686' })); shade.renderOrder = 9; edge.renderOrder = 10; body.renderOrder = 3;
  const extra = [...marks, cap, shade, edge]; for (const m of extra) { m.visible = false; scene.add(m); } r.localClippingEnabled = true;
  // the export: how a file looks. lines: 'tri' every triangle, 'face' the borders of the faces
  const faced = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, flatShading: true }), greyed = new T.MeshStandardMaterial({ color: '#b4b9bd', roughness: 0.8, flatShading: true }), ink = new T.LineBasicMaterial({ color: '#0d2029', transparent: true, opacity: 0.9 });
  for (const m of [tinted, grey, faced, greyed]) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const wire = new T.Mesh(body.geometry, new T.MeshBasicMaterial({ color: '#0d2029', wireframe: true, transparent: true, opacity: 0.45 })), border = new T.LineSegments(new T.BufferGeometry(), ink); wire.visible = border.visible = false; scene.add(wire, border);
  // faces share no points with each other, so a side that belongs to one triangle only is the rim of a face
  const rims = (g) => { const i = g.index.array, n = g.attributes.position.count, seen = new Map(), key = (a, b) => Math.min(a, b) * n + Math.max(a, b); for (let t = 0; t < i.length; t += 3) for (let k = 0; k < 3; k++) { const a = i[t + k], b = i[t + (k + 1) % 3], q = key(a, b); if (seen.has(q)) seen.set(q, null); else seen.set(q, [a, b]); } const o = new T.BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setIndex([...seen.values()].filter(Boolean).flat()); return o; };
  const dress = (g, s) => { body.geometry = wire.geometry = g; body.material = s.grey ? (s.flat ? greyed : grey) : s.flat ? faced : tinted; wire.visible = s.lines === 'tri'; border.visible = s.lines === 'face'; if (border.visible) { g.userData.border ||= rims(g); border.geometry = g.userData.border; } };
  let cutAt = null, held = 0, after = null; // held: the scale stays, so that a size that grows is seen to grow
  const place = () => { for (const m of extra) m.visible = !!cutAt && !(cutAt.mid && (m === shade || m === edge)); for (const m of [tinted, grey]) { m.clippingPlanes = cutAt ? [plane] : null; m.clipShadows = true; m.side = cutAt ? T.DoubleSide : T.FrontSide; m.needsUpdate = true; } r.shadowMap.needsUpdate = true; if (!cutAt) return; const a = 'xyz'.indexOf(cutAt.axis), side = cutAt.side, lo = box.min.getComponent(a), hi = box.max.getComponent(a), at = cutAt.mid ? (cutAt.off || 0) * body.scale.x : lo + (hi - lo) * Math.min(0.999, Math.max(0.001, cutAt.at)), n = new T.Vector3().setComponent(a, side), mid = box.getCenter(new T.Vector3()).setComponent(a, at); plane.normal.copy(n); plane.constant = -side * at;
    const w = box.getSize(new T.Vector3()), [p, q] = a === 0 ? [w.y, w.z] : a === 1 ? [w.x, w.z] : [w.x, w.y]; for (const m of [cap, shade, edge]) { m.position.copy(mid); m.rotation.set(0, 0, 0); if (a === 0) m.quaternion.set(0.5, 0.5, 0.5, 0.5); /* its width along y, its height along z */ if (a === 1) m.rotation.x = Math.PI / 2; m.scale.set(p * 1.15, q * (a === 2 ? 1.15 : 1.08), 1); } for (const m of marks) { m.geometry = body.geometry; m.scale.copy(body.scale); } };
  const turn = new OrbitControls(cam, canvas); turn.enableDamping = false; turn.minDistance = 25; turn.maxDistance = 1200; turn.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.PAN };
  let asked = false, from = 'start', box = new T.Box3(), touched = false;
  const now = () => { r.render(scene, cam); after?.(); }, draw = () => { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; now(); }); };
  turn.addEventListener('change', draw); turn.addEventListener('start', () => { touched = true; });

  // a small box around a place of the surface for a close-up: half way up on the side that faces the viewer, or on top of a flat piece
  const piece = (az) => {
    const p = body.geometry.attributes.position, k = body.scale.x, mid = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3()), v = new T.Vector3(), best = new T.Vector3(), dx = Math.cos(az), dy = Math.sin(az), flat = s.z < 0.4 * Math.max(s.x, s.y); let far = -Infinity;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).multiplyScalar(k); if (!flat && Math.abs(v.z - mid.z) > s.z * 0.08) continue; const a = v.x - mid.x, b = v.y - mid.y, d = flat ? v.z - Math.hypot(a - dx * s.x * 0.2, b - dy * s.y * 0.2) : dx * a + dy * b; if (d > far) { far = d; best.copy(v); } }
    if (!flat) best.set(mid.x + dx * far, mid.y + dy * far, mid.z); const e = Math.max(s.x, s.y, s.z) * 0.085; return { flat, at: new T.Box3(best.clone().subScalar(e), best.clone().addScalar(e)) };
  };
  // the distance from which the whole shape is in view
  const look = (name = from) => {
    from = name; touched = false; const close = name === 'near' && body.visible, near = close && piece(-0.95), [az, el] = close ? [-0.95, near.flat ? 0.72 : 0.12] : Array.isArray(name) ? name : FROM[name] || FROM.start, box2 = close ? near.at : box; wire.material.opacity = close ? 0.42 : 0.16; const dir = new T.Vector3(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)), mid = box2.getCenter(new T.Vector3());
    const side = new T.Vector3(-Math.sin(az), Math.cos(az), 0), up = new T.Vector3().crossVectors(dir, side), ty = Math.tan(T.MathUtils.degToRad(cam.fov / 2)), tx = ty * cam.aspect; let far = 1;
    for (let k = 0; k < 8; k++) { const p = new T.Vector3(k & 1 ? box2.max.x : box2.min.x, k & 2 ? box2.max.y : box2.min.y, k & 4 ? box2.max.z : box2.min.z).sub(mid); far = Math.max(far, p.dot(dir) + Math.max(Math.abs(p.dot(side)) / tx, Math.abs(p.dot(up)) / ty)); }
    turn.target.copy(mid); cam.position.copy(mid).addScaledVector(dir, far * 1.12); turn.update(); draw();
  };
  // between mm and the screen, for a drawing on top of the picture
  const pt = new T.Vector3(), ray = new T.Raycaster(), upright = new T.Plane(new T.Vector3(0, 1, 0), 0), eye = () => { const v = cam.position.clone().sub(turn.target); return { az: Math.atan2(v.y, v.x), el: Math.atan2(v.z, Math.hypot(v.x, v.y)) }; };
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (touched) now(); else { look(); now(); } };
  return {
    look, draw, size,
    /** what dragging does: 'turn' or 'move'. The other one is on the right button, and two fingers always zoom and move */
    hand(what) { const m = what === 'move'; turn.mouseButtons.LEFT = m ? T.MOUSE.PAN : T.MOUSE.ROTATE; turn.mouseButtons.RIGHT = m ? T.MOUSE.ROTATE : T.MOUSE.PAN; turn.touches.ONE = m ? T.TOUCH.PAN : T.TOUCH.ROTATE; },
    zoom(k) { touched = true; const to = cam.position.clone().sub(turn.target); cam.position.copy(turn.target).addScaledVector(to, Math.min(1200, Math.max(25, to.length() / k)) / to.length()); turn.update(); draw(); },
    /** style: { grey, flat: every triangle for itself, lines: 'tri' or 'face' }. pos: x, y, z of each point in mm; nor: its direction, 4 bytes; col: its linear red, green and blue; idx: 3 points for each triangle */
    show({ pos, nor, col, idx, size: mm }, style = {}) {
      const g = new T.BufferGeometry(), k = held || SIZE / Math.max(mm.w, mm.h);
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 4, true)); g.setIndex(new T.BufferAttribute(idx, 1)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeBoundingBox(); g.computeBoundingSphere();
      body.geometry.userData.border?.dispose(); body.geometry.dispose(); dress(g, style); wire.scale.setScalar(k); border.scale.setScalar(k); body.visible = true; body.scale.setScalar(k); box = g.boundingBox.clone(); box.min.multiplyScalar(k); box.max.multiplyScalar(k); ground.position.z = -0.02; r.shadowMap.needsUpdate = true;
      place(); if (touched) draw(); else look();
      const b = g.boundingBox; return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    },
    /** called after every picture, in the same frame */
    after(f) { after = f; },
    /** frame([az, el], near, lift): look at the whole shape from there. Its scale then stays for the next ones. hold(0): the next one fits again */
    frame(way, near, lift) { const g = body.geometry.boundingBox, v = g.getSize(new T.Vector3()), k = held = SIZE / Math.max(v.x, v.y, v.z); for (const m of [body, wire, border]) m.scale.setScalar(k); box.copy(g); box.min.multiplyScalar(k); box.max.multiplyScalar(k); place(); look(way); this.zoom(near); turn.target.z += lift; cam.position.z += lift; turn.update(); },
    hold(k) { held = k; }, get span() { return SIZE / body.scale.x; },
    eye, at(x, y, z) { pt.set(x, y, z).multiplyScalar(body.scale.x).project(cam); return [(pt.x + 1) / 2 * canvas.clientWidth, (1 - pt.y) / 2 * canvas.clientHeight]; },
    /** a place on the screen as [x, z] in mm on the upright plane through the middle */
    back(x, y) { ray.setFromCamera({ x: x / canvas.clientWidth * 2 - 1, y: 1 - y / canvas.clientHeight * 2 }, cam); upright.constant = -(cutAt?.off || 0) * body.scale.x; return ray.ray.intersectPlane(upright, pt) ? [pt.x / body.scale.x, pt.z / body.scale.x] : null; },
    colours(col) { body.geometry.setAttribute('color', new T.BufferAttribute(col, 3)); draw(); },
    /** cut({ axis: 'x', at: 0..1, side: 1 or -1 }) or cut(null). mid: through the middle axis, without the sheet, or off mm beside it. Without a side, the upper part goes, or the half that faces you. Returns the side */
    cut(c) { if (c && !c.side) c = { ...c, side: c.axis === 'z' ? -1 : cam.position['xyz'.indexOf(c.axis) === 0 ? 'x' : c.axis] > turn.target[c.axis] ? -1 : 1 }; cutAt = c; place(); draw(); return c?.side; },
    dark(on) { ground.material.opacity = on ? 0.45 : 0.2; draw(); },
    /** a small picture of what is shown, on nothing */
    picture() { now(); return canvas.toDataURL('image/webp', 0.86); },
    /** ms for one picture, measured until the graphics card is done */
    time() { const g = r.getContext(), px = new Uint8Array(4), one = () => { now(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }; for (let i = 0; i < 5; i++) one(); const a = performance.now(); for (let i = 0; i < 20; i++) one(); return (performance.now() - a) / 20; }
  };
};
