// What the driver sees: a steering wheel with a live display and gloves. Only shown in the immersive camera.
import * as THREE from 'three';
import { clamp } from './util.js';

const tint = (g, hex) => { if (g.index) g = g.toNonIndexed(); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const merge = l => { const g = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3]]) { const a = []; for (const q of l) a.push(...q.attributes[k].array); g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); } return g; };
export class Cockpit {
  constructor() {
    const g = this.group = new THREE.Group(), w = this.wheel = new THREE.Group(), L = [], put = (geo, hex, x, y, z, rx = 0, ry = 0, rz = 0, s = [1, 1, 1]) => { geo.scale(...s); geo.rotateZ(rz); geo.rotateX(rx); geo.rotateY(ry); geo.translate(x, y, z); L.push(tint(geo, hex)); };
    const plate = new THREE.Shape([[-0.082, 0.05], [-0.05, 0.062], [0.05, 0.062], [0.082, 0.05], [0.092, 0.01], [0.074, -0.05], [0.035, -0.066], [-0.035, -0.066], [-0.074, -0.05], [-0.092, 0.01]].map(p => new THREE.Vector2(...p)));
    put(new THREE.ExtrudeGeometry(plate, { depth: 0.016, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }), '#15171b', 0, 0, -0.008);
    for (const s of [-1, 1]) {
      put(new THREE.CapsuleGeometry(0.0155, 0.072, 5, 12), '#1c1e22', s * 0.108, -0.004, 0, 0, 0, s * 0.1); // grips
      put(new THREE.CapsuleGeometry(0.026, 0.034, 5, 12), '#d8231c', s * 0.112, -0.002, -0.006, 0.2, 0, s * 0.22, [1, 1, 1.15]); // gloves
      for (let i = 0; i < 4; i++) put(new THREE.CapsuleGeometry(0.0088, 0.024, 4, 8), i % 2 ? '#e6e6e6' : '#d8231c', s * 0.103, 0.024 - i * 0.0165, 0.018, 0, s * 0.5, Math.PI / 2);
      put(new THREE.CapsuleGeometry(0.0095, 0.026, 4, 8), '#e6e6e6', s * 0.084, 0.03, -0.018, 0, 0, s * 0.95); // thumbs
      put(new THREE.CylinderGeometry(0.03, 0.041, 0.12, 14), '#1a3a8c', s * 0.128, -0.052, -0.052, 1.15, s * -0.35, 0); // cuffs
      put(new THREE.BoxGeometry(0.036, 0.05, 0.004), '#c9ced4', s * 0.066, 0.012, 0.03, 0, s * 0.2, 0); // shift paddles
    }
    const B = [['#e8332a', -0.062, 0.036], ['#1fb35a', 0.062, 0.036], ['#ffd21f', -0.066, 0.012], ['#2f86ff', 0.066, 0.012], ['#ff8a1f', -0.058, -0.012], ['#f2f2f2', 0.058, -0.012]]; for (const [c, x, y] of B) put(new THREE.CylinderGeometry(0.0062, 0.0062, 0.007, 12), c, x, y, -0.014, Math.PI / 2);
    for (const [x, c] of [[-0.036, '#b04dff'], [0, '#22c7d8'], [0.036, '#ff4fa3']]) { put(new THREE.CylinderGeometry(0.0125, 0.0125, 0.009, 18), '#0c0d10', x, -0.043, -0.015, Math.PI / 2); put(new THREE.BoxGeometry(0.003, 0.011, 0.002), c, x, -0.04, -0.0205); }
    const m = this.mesh = new THREE.Mesh(merge(L), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 })); m.frustumCulled = false; w.add(m);
    const cv = this.cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; this.g2 = cv.getContext('2d'); this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.086, 0.054), new THREE.MeshBasicMaterial({ map: this.tex })); s.rotation.y = Math.PI; s.position.set(0, 0.018, -0.0135); s.frustumCulled = false; w.add(s);
    w.position.set(0, 0.742, 0.365); w.rotation.order = 'YXZ'; w.rotation.x = 0.42; g.add(w); g.visible = false; this.was = '';
  }
  update(c, steer, kmh) {
    this.wheel.rotation.z = (this.a = (this.a || 0) + (steer * 1.75 - (this.a || 0)) * 0.35);
    const lit = Math.round(clamp((c.rpm - 0.5) / 0.48, 0, 1) * 12), key = [lit, Math.round(kmh), c.gear, Math.round(c.energy * 30), c.boosting].join(); if (key === this.was) return; this.was = key;
    const g = this.g2; g.fillStyle = '#05070a'; g.fillRect(0, 0, 256, 160); for (let i = 0; i < 12; i++) { g.fillStyle = i < lit ? i < 5 ? '#23e05a' : i < 9 ? '#ff3a2a' : '#5a7dff' : '#1c2026'; g.beginPath(); g.arc(17 + i * 20.2, 15, 7.5, 0, 7); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = '900 92px "Anybody",system-ui,sans-serif'; g.fillText(c.speed < 0.5 ? 'N' : c.gear, 128, 88); g.font = '800 34px "Anybody",system-ui,sans-serif'; g.fillText(Math.round(kmh), 48, 70); g.fillStyle = '#8c96a3'; g.font = '600 17px system-ui,sans-serif'; g.fillText('km/h', 48, 97); g.fillText('boost', 208, 97); g.fillStyle = c.boosting ? '#ffd21f' : '#22e0ff'; g.font = '800 34px "Anybody",system-ui,sans-serif'; g.fillText(Math.round(c.energy * 100), 208, 70); g.fillRect(12, 138, 232 * clamp(c.energy, 0, 1), 12); this.tex.needsUpdate = true;
  }
}
