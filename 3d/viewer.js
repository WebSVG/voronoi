// Our layer around three.js: it shows one shape and turns it. The rest of the page gives plain lists of numbers.
import * as T from 'three';
import { OrbitControls } from './three/OrbitControls.js';
import { RoomEnvironment } from './three/RoomEnvironment.js';

const SIZE = 100; // every shape is drawn at this size, so light and shadow fit both a ring and a door
const FROM = { start: [-0.95, 0.72], front: [-Math.PI / 2, 0.05], side: [0, 0.05], top: [-Math.PI / 2, Math.PI / 2 - 0.001] };

/** canvas; returns { show, colours, plain, dark, hand, zoom, look, draw, size, time } */
export const makeViewer = (canvas) => {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }), scene = new T.Scene(), cam = new T.PerspectiveCamera(27, 1, 5, 2000); cam.up.set(0, 0, 1);
  r.toneMapping = T.NeutralToneMapping; r.shadowMap.enabled = true; r.shadowMap.autoUpdate = false;
  const air = new T.PMREMGenerator(r), room = new RoomEnvironment(); scene.environment = air.fromScene(room, 0.04).texture; scene.environmentRotation.set(Math.PI / 2, 0, 0); scene.environmentIntensity = 0.55; room.dispose(); air.dispose();
  const sun = new T.DirectionalLight('#ffffff', 2.4); sun.position.set(-110, -80, 190); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 20, far: 420 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.2; sun.shadow.radius = 4; scene.add(sun);
  const ground = new T.Mesh(new T.PlaneGeometry(2000, 2000), new T.ShadowMaterial({ opacity: 0.22 })); ground.receiveShadow = true; scene.add(ground);
  const tinted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), grey = new T.MeshStandardMaterial({ color: '#b4b9bd', roughness: 0.8 });
  const body = new T.Mesh(new T.BufferGeometry(), tinted); body.castShadow = body.receiveShadow = true; body.visible = false; scene.add(body); // drawn without a shape, three.js would pick flat shading for good
  const turn = new OrbitControls(cam, canvas); turn.enableDamping = false; turn.minDistance = 25; turn.maxDistance = 1200; turn.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.PAN };
  let asked = false, from = 'start', box = new T.Box3(), touched = false;
  const now = () => r.render(scene, cam), draw = () => { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; now(); }); };
  turn.addEventListener('change', draw); turn.addEventListener('start', () => { touched = true; });

  // the distance from which the whole shape is in view
  const look = (name = from) => {
    from = name; touched = false; const [az, el] = Array.isArray(name) ? name : FROM[name], dir = new T.Vector3(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)), mid = box.getCenter(new T.Vector3());
    const side = new T.Vector3(-Math.sin(az), Math.cos(az), 0), up = new T.Vector3().crossVectors(dir, side), ty = Math.tan(T.MathUtils.degToRad(cam.fov / 2)), tx = ty * cam.aspect; let far = 1;
    for (let k = 0; k < 8; k++) { const p = new T.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).sub(mid); far = Math.max(far, p.dot(dir) + Math.max(Math.abs(p.dot(side)) / tx, Math.abs(p.dot(up)) / ty)); }
    turn.target.copy(mid); cam.position.copy(mid).addScaledVector(dir, far * 1.12); turn.update(); draw();
  };
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (touched) now(); else { look(); now(); } };
  return {
    look, draw, size,
    /** what dragging does: 'turn' or 'move'. The other one is on the right button, and two fingers always zoom and move */
    hand(what) { const m = what === 'move'; turn.mouseButtons.LEFT = m ? T.MOUSE.PAN : T.MOUSE.ROTATE; turn.mouseButtons.RIGHT = m ? T.MOUSE.ROTATE : T.MOUSE.PAN; turn.touches.ONE = m ? T.TOUCH.PAN : T.TOUCH.ROTATE; },
    zoom(k) { touched = true; const to = cam.position.clone().sub(turn.target); cam.position.copy(turn.target).addScaledVector(to, Math.min(1200, Math.max(25, to.length() / k)) / to.length()); turn.update(); draw(); },
    /** pos: x, y, z of each point in mm; nor: its direction, 4 bytes; col: its linear red, green and blue; idx: 3 points for each triangle */
    show({ pos, nor, col, idx, size: mm }) {
      const g = new T.BufferGeometry(), k = SIZE / Math.max(mm.w, mm.h);
      g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 4, true)); g.setIndex(new T.BufferAttribute(idx, 1)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeBoundingBox(); g.computeBoundingSphere();
      body.geometry.dispose(); body.geometry = g; body.visible = true; body.scale.setScalar(k); box = g.boundingBox.clone(); box.min.multiplyScalar(k); box.max.multiplyScalar(k); ground.position.z = -0.02; r.shadowMap.needsUpdate = true;
      if (touched) draw(); else look();
      const b = g.boundingBox; return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    },
    colours(col) { body.geometry.setAttribute('color', new T.BufferAttribute(col, 3)); draw(); },
    plain(on) { body.material = on ? grey : tinted; draw(); },
    dark(on) { ground.material.opacity = on ? 0.45 : 0.2; draw(); },
    /** a small picture of what is shown, on nothing */
    picture() { now(); return canvas.toDataURL('image/webp', 0.86); },
    /** ms for one picture, measured until the graphics card is done */
    time() { const g = r.getContext(), px = new Uint8Array(4), one = () => { now(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }; for (let i = 0; i < 5; i++) one(); const a = performance.now(); for (let i = 0; i < 20; i++) one(); return (performance.now() - a) / 20; }
  };
};
