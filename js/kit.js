// Modelling kit: builds detailed merged models from parts, one shared smart material, and a voxeliser.
import * as THREE from 'three';
import { clamp } from './util.js';

// live environment values shared by every material, so shaders compile once per session
export const ENV = { uNight: { value: 0 }, uSnow: { value: 0 }, uWet: { value: 0 }, uT: { value: 0 }, uCloud: { value: 0 }, uVox: { value: 0 }, uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uHalf: { value: 8.5 }, uTunR: { value: new THREE.Vector2(1e6, 1e6) }, uCut: { value: new THREE.Vector4() }, uRoof: { value: 0 }, uRain: { value: 0 } };
// smooth noise comes from a small table instead of being worked out for every pixel: the same look for a fraction of the work
export const NZ = { value: (() => { const n = 256, d = new Uint16Array(n * n); let s = 7; for (let i = 0; i < d.length; i++) { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; const r = Math.imul(s ^ s >>> 12, 0x297a2d39); d[i] = THREE.DataUtils.toHalfFloat(((r ^ r >>> 15) >>> 0) / 4294967296); } const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; t.userData.shared = true; return t; })() };
export const NOISE = `uniform highp sampler2D uNz;float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float vn(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return texture2D(uNz,(i+f+.5)/256.).r;}
float cloud(vec2 p,float t){return smoothstep(.46,.72,vn(p*.011+t*vec2(.022,.009))*.68+vn(p*.031+t*vec2(.03,.02))*.32);}
`;
// give a material extra shader code under a stable cache key
export function patch(mat, key, uniforms, edit) {
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, uniforms, { uNz: NZ }); edit(sh); };
  mat.customProgramCacheKey = () => key;
  mat.userData.shared = true;
  return mat;
}
export const swap = (src, pairs) => { for (const [a, b] of pairs) { if (!src.includes(a)) throw new Error('shader hook missing: ' + a); src = src.replace(a, b); } return src; };

export const PLAIN = 0, GLASSWALL = 1, TILES = 2, METAL = 3, NEON = 4, WOOD = 5, WINDOWS = 6, GLASS = 7, CONCRETE = 8, SOLAR = 9, FABRIC = 10, LAMP = 11, FACADE = 12, ROOF = 13, ROOFLAMP = 14, RAIL = 15;

const archFrag = `
int m=int(vMt+.5);vec3 nL=normalize(vLn);float aR=.82,aM=0.;vec3 aE=vec3(0.);bool flatUp=abs(nL.y)>.9;
vec3 T=flatUp?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),nL));vec2 q=flatUp?vLp.xz:vec2(dot(vLp,T),vLp.y);
if(uVox>.5){if(m==1||m==6||m==2||m==5||m==8||m==9||m==12)m=0;}
if(m==13)m=uVox>.5?0:8;
if(m==14)m=4;
if(m==15)m=3;
if((m==1||m==6)&&abs(nL.y)<.5){
  vec2 cs=m==1?vec2(2.1,3.1):vec2(2.7,3.),lo=m==1?vec2(.045,.08):vec2(.25,.26),hi=m==1?vec2(.955,.95):vec2(.75,.8);
  vec2 g=q/cs,id=floor(g),f=fract(g),aw=fwidth(g)+1e-4;vec2 e=smoothstep(lo-aw,lo+aw,f)*(1.-smoothstep(hi-aw,hi+aw,f));
  float far=smoothstep(.3,.8,max(aw.x,aw.y)),win=mix(e.x*e.y,(hi.x-lo.x)*(hi.y-lo.y),far);
  float r=h2(id+floor(vSeed*97.)*3.+floor(nL.xz*5.)),lit=step(.52-uNight*.12,r);
  vec3 V=normalize(vLv);vec3 rd=vec3(-dot(V,T)/cs.x,-V.y/cs.y,max(dot(V,nL),.06)/3.4);vec3 ro=vec3(f,0.);
  vec3 tt=(step(vec3(0.),rd)-ro)/(rd+vec3(1e-5));float tm=min(tt.x,min(tt.y,tt.z));vec3 hp=ro+rd*tm;
  vec3 wc=mix(vec3(.95,.72,.45),mix(vec3(.6,.78,1.),vec3(1.,.55,.75),step(.82,fract(r*31.))),step(.6,fract(r*17.)));
  float sh=tm==tt.y?(rd.y>0.?1.5:.35):tm==tt.z?.75:.55;sh*=mix(1.,.45,step(hp.y,.34)*step(.35,fract(hp.x*2.7+r*9.)));
  vec3 room=wc*sh*(1.1-hp.z*.35);room=mix(room,wc*.7,far);
  vec3 glass=m==1?mix(vec3(.05,.11,.16),vColor.rgb*.5,.35):vec3(.05,.07,.09);
  if(m==6){vec2 lo2=lo-.045,hi2=hi+.045;vec2 e2=smoothstep(lo2-aw,lo2+aw,f)*(1.-smoothstep(hi2-aw,hi2+aw,f));diffuseColor.rgb=mix(diffuseColor.rgb*(.92+.16*vn(q*1.3)),vec3(.93,.92,.88),e2.x*e2.y*(1.-far));
    float cross1=max(smoothstep(.02+aw.x,.02,abs(f.x-.5)),smoothstep(.015+aw.y,.015,abs(f.y-.56)));win*=1.-cross1*.9*(1.-far);}
  diffuseColor.rgb=mix(diffuseColor.rgb,glass+room*lit*.18,win);aR=mix(.7,.07,win);aM=win*(m==1?.62:.25);aE=room*lit*win*(.06+uNight*(m==1?1.25:1.6));
}
else if(m==12&&abs(nL.y)<.5){
  vec2 cs=vec2(2.75,3.1),g=q/cs-vec2(0.,.5),id=floor(g),f=fract(g),aw=fwidth(g)+1e-4;float far=smoothstep(.3,.75,max(aw.x,aw.y)),ax=abs(f.x-.5);
  float win=smoothstep(.17+aw.x,.17,ax)*smoothstep(.1-aw.y,.1,f.y)*(1.-smoothstep(.8-aw.y,.8,f.y+max(0.,ax-.05)*.5)),r=h2(id+floor(vSeed*97.)*3.+floor(nL.xz*5.)),lit=step(.56-uNight*.12,r);
  vec3 wall=diffuseColor.rgb*(.93+.12*vn(q*1.1));wall*=1.-.13*smoothstep(.028+aw.y,.028,f.y);float fr=smoothstep(.205+aw.x,.205,ax)*step(.07,f.y)*step(f.y,.85);wall=mix(wall,vec3(.93,.91,.85),fr*(1.-far));
  float open1=step(.18,fract(r*7.3)),sh=smoothstep(.2-aw.x,.2,ax)*(1.-smoothstep(.355-aw.x,.355,ax))*smoothstep(.1-aw.y,.1,f.y)*(1.-smoothstep(.8-aw.y,.8,f.y));float sp=fract(vSeed*7.7);
  vec3 sc=sp<.3?vec3(.10,.22,.16):sp<.5?vec3(.16,.27,.38):sp<.68?vec3(.52,.55,.55):sp<.84?vec3(.30,.20,.13):vec3(.62,.66,.60);sc*=.8+.35*step(.45,fract(f.y*13.))*(1.-far)+.1*far;
  vec3 room=mix(vec3(1.,.74,.42),vec3(1.,.9,.7),fract(r*17.));vec3 gl=mix(vec3(.05,.075,.095),vec3(.2,.29,.36),smoothstep(.2,.8,f.y)*.6);gl=mix(gl,vec3(.82,.8,.74),smoothstep(.075+aw.x,.075,ax-.1)*step(.1,ax)*.35*(1.-far));
  float bar=max(smoothstep(.012+aw.x,.012,ax),smoothstep(.014+aw.y,.014,abs(f.y-.62)))*(1.-far);
  vec3 c0=mix(wall,sc,sh*mix(1.,.55,far)*.96);float shut=(1.-open1)*(1.-uNight*.4);c0=mix(c0,gl,win);c0=mix(c0,vec3(.9,.88,.82),win*bar*.9);c0=mix(c0,sc*1.05,win*shut*(1.-far*.5));
  float rail=step(.07,f.y)*(1.-smoothstep(.36-aw.y,.36,f.y))*smoothstep(.4+aw.x,.4,ax),ir=max(smoothstep(.14,.2,abs(fract(f.x*19.)-.5)-.24),max(step(.335,f.y),step(f.y,.09)));c0=mix(c0,vec3(.05,.055,.06),rail*mix(ir,.35,smoothstep(.02,.05,aw.x))*(1.-far)*step(.5,fract(sp*3.+id.y*.5)));
  float w2=win*(1.-shut)*(1.-bar);diffuseColor.rgb=c0;aR=mix(.82,.08,w2);aM=w2*.3;aE=room*lit*w2*(.03+uNight*1.5);
}
else if(m==2){float s=q.y*2.4,row=floor(s);vec2 w=vec2(fract(q.x*2.1+.5*mod(row,2.)),fract(s));float fw=smoothstep(.5,.1,fwidth(s));diffuseColor.rgb*=mix(1.,(.62+.38*w.y)*(.82+.18*sin(w.x*3.14))*(.8+.35*h2(vec2(floor(q.x*2.1+.5*mod(row,2.)),row))),fw);aR=.72;}
else if(m==3){aM=.88;aR=.3+.15*vn(q*2.);}
else if(m==4){aE=diffuseColor.rgb*(.55+uNight*3.2);aR=.4;}
else if(m==5){float s=(abs(nL.y)>.5?q.x:q.y)*3.1;float l=fract(s);diffuseColor.rgb*=(.74+.3*h2(vec2(floor(s),3.)))*(.86+.24*vn(vec2(q.x*7.,s*2.)+floor(s)*9.))*mix(1.,.6,smoothstep(.1,.0,l)*smoothstep(.6,.2,fwidth(s)));aR=.75;}
else if(m==7){aM=.7;aR=.04;}
else if(m==8){vec2 g=abs(fract(q/vec2(3.6,2.4))-.5);float w=max(fwidth(q.x),fwidth(q.y));diffuseColor.rgb*=(.84+.24*vn(q*.6))*(1.-.28*smoothstep(.488,.497,max(g.x,g.y))*smoothstep(.5,.1,w));aR=.86;}
else if(m==9){vec2 g=abs(fract(q*vec2(1.,1.5))-.5);diffuseColor.rgb=mix(vec3(.02,.05,.16),vec3(.5,.56,.62),smoothstep(.455,.475,max(g.x,g.y)));aR=.12;aM=.5;}
else if(m==10){diffuseColor.rgb*=.9+.18*vn(q*3.);aR=.95;}
else if(m==11){aE=diffuseColor.rgb*(.04+uNight*7.);aR=.3;}
else diffuseColor.rgb*=.9+.18*vn(vLp.xz*1.7+vLp.y*1.3);
if(m!=4&&m!=11){float up=smoothstep(.35,.75,normalize(vWn).y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9,.94,1.),up*uSnow*.92);aR=mix(aR,aR*.45,uWet*up);diffuseColor.rgb*=1.-uWet*.18*up;}
`;
const std = o => new THREE.MeshStandardMaterial(o);
// buildings between the camera and your car dissolve, and tunnel roofs lift off when seen from above
const cutFrag = `#include <clipping_planes_fragment>
{float d0=h2(floor(gl_FragCoord.xy)*.731+.37);if(vMt>12.5&&vMt<14.5&&d0<uRoof)discard;if(vMt>14.5&&uVox<.5){float bx=fract(dot(vLp,abs(vLn.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.))*1.9),fw=fwidth(vLp.x+vLp.z)*1.9;if(fw<.35?abs(bx-.5)>.075+fw*.4:d0>.24)discard;}if(uCut.w>0.){vec3 a=uCut.xyz-cameraPosition,b=vWq-cameraPosition;float t=dot(b,a)/dot(a,a),l=length(b-a*t);if(t>.02&&t<.985&&vWq.y>uCut.y+1.2&&d0<smoothstep(uCut.w,uCut.w*.72,l))discard;}}`;
// corners that are exactly alike are stored, and worked on, only once
export function weld(g) {
  if (g.index || g.userData.welded || g.isInstancedBufferGeometry) return g; g.userData.welded = 1; const names = Object.keys(g.attributes), A = names.map(n => g.attributes[n]); if (A.some(a => a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array))) return g;
  const n = A[0].count, W = A.map(a => new Int32Array(a.array.buffer, a.array.byteOffset, n * a.itemSize)), Z = A.map(a => a.itemSize); let cap = 1; while (cap < n * 2) cap <<= 1; const T = new Int32Array(cap).fill(-1), keep = new Int32Array(n), ix = new Uint32Array(n); let m = 0;
  for (let i = 0; i < n; i++) { let h = 17; for (let a = 0; a < W.length; a++) for (let k = 0, z = Z[a], o = i * z; k < z; k++) h = Math.imul(h ^ W[a][o + k], 0x5bd1e995) ^ h >>> 15; h = (h ^ h >>> 13) & cap - 1;
    find: for (;;) { const j = T[h]; if (j < 0) { T[h] = m; keep[m] = i; ix[i] = m++; break; } const o = keep[j]; for (let a = 0; a < W.length; a++) for (let k = 0, z = Z[a]; k < z; k++) if (W[a][o * z + k] !== W[a][i * z + k]) { h = h + 1 & cap - 1; continue find; } ix[i] = j; break; } }
  if (m > n * 0.9) return g; names.forEach((nm, a) => { const z = Z[a], s = A[a].array, d = new Float32Array(m * z); for (let i = 0; i < m; i++) for (let k = 0; k < z; k++) d[i * z + k] = s[keep[i] * z + k]; g.setAttribute(nm, new THREE.BufferAttribute(d, z)); }); g.setIndex(new THREE.BufferAttribute(m < 65536 ? Uint16Array.from(ix) : ix, 1)); return g;
}
// Packing: many different objects drawn in one go. Each corner knows which object it belongs to, and a small table holds
// where every object stands, so the materials work exactly as they do for ordinary copies.
const PACK = { uPack: { value: null } }, packHead = `#define USE_INSTANCING
#define instanceMatrix gIM
attribute float oid;uniform highp sampler2D uPack;mat4 gIM;
`, packBody = `void main() {
  {int k=int(oid+.5)*4;gIM=mat4(texelFetch(uPack,ivec2(k%1024,k/1024),0),texelFetch(uPack,ivec2(k%1024+1,k/1024),0),texelFetch(uPack,ivec2(k%1024+2,k/1024),0),texelFetch(uPack,ivec2(k%1024+3,k/1024),0));}`;
const packed = src => { const i = src.indexOf('void main() {'); return packHead + src.slice(0, i) + packBody + src.slice(i + 13); };
const arch = (cut, pack) => patch(std({ vertexColors: true, side: THREE.DoubleSide }), (cut ? 'archcut' : 'arch') + (pack ? 'P' : ''), pack ? { ...ENV, ...PACK } : ENV, sh => {
  sh.vertexShader = (cut ? 'varying vec3 vWq;\n' : '') + 'attribute float mt;varying float vMt,vSeed;varying vec3 vLp,vLn,vLv,vWn;\n' + swap(sh.vertexShader, [['#include <begin_vertex>', `#include <begin_vertex>
    mat4 IM=modelMatrix;
    #ifdef USE_INSTANCING
    IM=modelMatrix*instanceMatrix;
    #endif
    vMt=mt;vLp=position;vLn=normal;vWn=mat3(IM)*normal;vec3 wq=(IM*vec4(position,1.)).xyz;${cut ? 'vWq=wq;' : ''}vec3 tc=cameraPosition-wq;vLv=vec3(dot(tc,IM[0].xyz),dot(tc,IM[1].xyz),dot(tc,IM[2].xyz));vSeed=fract(IM[3].x*.137+IM[3].z*.0713);`]]);
  sh.fragmentShader = 'uniform float uNight,uSnow,uWet,uVox;varying float vMt,vSeed;varying vec3 vLp,vLn,vLv,vWn;\n' + NOISE + swap(sh.fragmentShader, [
    ...(cut ? [['#include <clipping_planes_fragment>', cutFrag]] : []),
    ['#include <color_fragment>', '#include <color_fragment>' + archFrag], ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=aR;'],
    ['#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=aM;'], ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=aE;']]); if (pack) sh.vertexShader = packed(sh.vertexShader);
  if (cut) sh.fragmentShader =  'uniform vec4 uCut;uniform float uRoof;varying vec3 vWq;\n' + sh.fragmentShader;
});
export const ARCH = arch(false), ARCHC = arch(true);
const PARCH = arch(false, true), PARCHC = arch(true, true), packDepth = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), 'depthP', PACK, sh => { sh.vertexShader = packed(sh.vertexShader); });
// joins sets of just a few copies into one drawing per neighbourhood. meshes: InstancedMesh with the building materials
export function pack(meshes, cell = 130) {
  const groups = new Map(), M = [], c = new THREE.Color(), m4 = new THREE.Matrix4(), v = new THREE.Vector3(), out = []; let id = 0;
  for (const m of meshes) { const g = m.geometry, at = g.attributes; if (!at.color || !at.mt || at.color.itemSize !== 3 || at.position.isInterleavedBufferAttribute) continue; const R = g.boundingSphere.radius + g.boundingSphere.center.length() * 0.5, size = R * 1.15 < 7 ? 0 : 1;
    for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, m4); const e = m4.elements, key = [m.material === ARCHC, m.castShadow, size, m.parent.uuid, Math.floor(e[12] / cell), Math.floor(e[14] / cell)].join(); let q = groups.get(key); if (!q) groups.set(key, q = { cut: m.material === ARCHC, cast: m.castShadow, parent: m.parent, small: !size, r: 0, l: [], nv: 0, ni: 0 }); if (m.instanceColor) m.getColorAt(i, c); else c.setRGB(1, 1, 1); q.l.push({ g, id, c: c.clone(), m: m4.clone() }); q.nv += at.position.count; q.ni += g.index ? g.index.count : at.position.count; q.r = Math.max(q.r, R * m4.getMaxScaleOnAxis()); M.push(...e); id++; }
    m.removeFromParent(); m.dispose(); }
  if (!id) return out; const rows = Math.ceil(id * 4 / 1024), d = new Float32Array(rows * 4096); d.set(M); const t = PACK.uPack.value = new THREE.DataTexture(d, 1024, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; t.userData.shared = true; out.table = t;
  for (const q of groups.values()) {
    const P = new Float32Array(q.nv * 3), N = new Float32Array(q.nv * 3), C = new Float32Array(q.nv * 3), K = new Float32Array(q.nv), O = new Float32Array(q.nv), I = new Uint32Array(q.ni), box = new THREE.Box3(); let a = 0, b = 0;
    for (const { g, id: o, c: k, m } of q.l) { const at = g.attributes, n = at.position.count, ix = g.index?.array, ni = ix ? g.index.count : n; P.set(at.position.array.subarray(0, n * 3), a * 3); N.set(at.normal.array.subarray(0, n * 3), a * 3); for (let i = 0; i < n; i++) { C[(a + i) * 3] = at.color.getX(i) * k.r; C[(a + i) * 3 + 1] = at.color.getY(i) * k.g; C[(a + i) * 3 + 2] = at.color.getZ(i) * k.b; K[a + i] = at.mt.getX(i); } O.fill(o, a, a + n); for (let i = 0; i < ni; i++) I[b + i] = (ix ? ix[i] : i) + a; const s = g.boundingSphere, w = s.radius * m.getMaxScaleOnAxis(); v.copy(s.center).applyMatrix4(m); box.expandByPoint(v.clone().addScalar(w)); box.expandByPoint(v.clone().addScalar(-w)); a += n; b += ni; }
    const g = new THREE.BufferGeometry(); for (const [n, arr, z] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['mt', K, 1], ['oid', O, 1]]) g.setAttribute(n, new THREE.BufferAttribute(arr, z)); g.setIndex(new THREE.BufferAttribute(q.nv < 65536 ? Uint16Array.from(I) : I, 1)); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, q.cut ? PARCHC : PARCH); m.customDepthMaterial = packDepth; m.castShadow = q.cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.packR = q.small ? q.r * 1.15 : 0; q.parent.add(m); out.push(m);
  }
  return out;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z), C = new THREE.Color();
const _p = V(0, 0, 0), _n = V(0, 0, 0), _nm = new THREE.Matrix3();
export function chamfer(w, h, d, b) { // box with bevelled edges: 44 triangles that catch the light
  const H = [w / 2, h / 2, d / 2], pos = []; b = Math.min(b, w / 2.2, h / 2.2, d / 2.2);
  const pt = (s, a) => s.map((v, i) => v * (H[i] - (i === a ? 0 : b)));
  const tri = (a, c, e) => { const u = V(...c).sub(V(...a)), v = V(...e).sub(V(...a)), n = u.cross(v), m = [(a[0] + c[0] + e[0]) / 3, (a[1] + c[1] + e[1]) / 3, (a[2] + c[2] + e[2]) / 3]; n.dot(V(...m)) > 0 ? pos.push(...a, ...c, ...e) : pos.push(...a, ...e, ...c); };
  const quad = (a, c, e, f) => { tri(a, c, e); tri(a, e, f); };
  for (let a = 0; a < 3; a++) { const [i, j] = [(a + 1) % 3, (a + 2) % 3]; for (const s of [-1, 1]) { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const t = [0, 0, 0]; t[a] = s; t[i] = u; t[j] = v; return pt(t, a); }); quad(...q);
    for (const u of [-1, 1]) { const mk = (v, ax) => { const t = [0, 0, 0]; t[a] = s; t[i] = u; t[j] = v; return pt(t, ax); }; quad(mk(-1, a), mk(1, a), mk(1, i), mk(-1, i)); } } }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(pt([x, y, z], 0), pt([x, y, z], 1), pt([x, y, z], 2));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
export class Kit {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.mt = []; this.st = [new THREE.Matrix4()]; }
  at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1, fn) { // run fn in a moved frame
    const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? V(...s) : V(s, s, s));
    this.st.push(this.st[this.st.length - 1].clone().multiply(m)); fn(this); this.st.pop(); return this;
  }
  geo(g, color, mt = 0, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, flat = false) {
    if (g.index) g = g.toNonIndexed(); if (flat) g.computeVertexNormals();
    this.at(x, y, z, ry, rx, rz, 1, () => {
      const M = this.st[this.st.length - 1], P = g.attributes.position, N = g.attributes.normal; _nm.getNormalMatrix(M);
      for (let i = 0; i < P.count; i++) {
        _p.fromBufferAttribute(P, i); const c = typeof color === 'function' ? color(_p) : color; C.set(c);
        _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); _p.applyMatrix4(M);
        this.pos.push(_p.x, _p.y, _p.z); this.nor.push(_n.x, _n.y, _n.z); this.col.push(C.r, C.g, C.b); this.mt.push(mt);
      }
    });
    return this;
  }
  // boxes sit on y (their base), centred in x and z
  box(w, h, d, x, y, z, c, mt = 0, o = {}) { return this.geo(o.b === 0 || mt === GLASSWALL || mt === WINDOWS || mt === FACADE ? new THREE.BoxGeometry(w, h, d) : chamfer(w, h, d, o.b ?? 0.08), c, mt, x, y + h / 2, z, o.ry, o.rx, o.rz); }
  cyl(r1, r2, h, x, y, z, c, mt = 0, seg = 18, o = {}) { return this.geo(new THREE.CylinderGeometry(r2, r1, h, seg, 1, !!o.open), c, mt, x, y + h / 2, z, o.ry, o.rx, o.rz, o.flat); }
  dome(r, x, y, z, c, mt = 0, k = 1, part = 0.5) { const [a, b] = r < 0.45 ? [7, 3] : r < 1 ? [10, 4] : r < 2.5 ? [16, 7] : [22, 10], g = new THREE.SphereGeometry(r, a, b, 0, Math.PI * 2, 0, Math.PI * part); g.scale(1, k, 1); return this.geo(g, c, mt, x, y, z); }
  lathe(pts, x, y, z, c, mt = 0, seg = 26, o = {}) { return this.geo(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), c, mt, x, y, z, o.ry, 0, 0, o.flat); }
  ext(pts, h, x, y, z, c, mt = 0, o = {}) { // plan outline pushed upwards
    const s = Array.isArray(pts) ? new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))) : pts, b = o.b || 0;
    const g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: o.cs || 10 }); g.rotateX(-Math.PI / 2); g.translate(0, b, 0);
    return this.geo(g, c, mt, x, y, z, o.ry, o.rx, o.rz);
  }
  rod(a, b, r, c, mt = METAL, seg = 6) {
    const va = V(...a), vb = V(...b), d = vb.clone().sub(va), g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1);
    g.applyMatrix4(new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); return this.geo(g, c, mt);
  }
  tube(pts, r, c, mt = METAL, seg = 20, rs = 7, closed = false) { return this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), closed), seg, r, rs, closed), c, mt); }
  quad(a, b, c, d, col, mt = 0) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); return this.geo(g, col, mt); }
  gable(w, d, h, x, y, z, c, wall, o = {}) { // pitched roof along z with eaves, ridge and gable ends
    const ov = o.ov ?? 0.6, t = 0.22, hw = w / 2, hd = d / 2 + ov, sl = h / hw, ex = hw + ov, ey = -ov * sl;
    return this.at(x, y, z, o.ry || 0, 0, 0, 1, () => {
      for (const s of [-1, 1]) {
        this.quad([s * ex, ey, -hd], [0, h, -hd], [0, h, hd], [s * ex, ey, hd], c, TILES); this.quad([s * ex, ey - t, -hd], [s * ex, ey, -hd], [s * ex, ey, hd], [s * ex, ey - t, hd], '#e9e4da');
        for (const k of [-1, 1]) { this.quad([s * ex, ey - t, k * hd], [0, h - t, k * hd], [0, h, k * hd], [s * ex, ey, k * hd], '#e9e4da'); this.quad([s * hw, 0, k * d / 2], [0, h - 0.05, k * d / 2], [0, 0, k * d / 2], [s * hw, 0, k * d / 2], wall, o.wm ?? 0); }
      }
      this.rod([0, h + 0.05, -hd], [0, h + 0.05, hd], 0.14, c, 0);
    });
  }
  // curved roof with lifted corners; profile is [halfWidth, y] from eave to top
  sweepRoof(prof, lift, x, y, z, c, mt = TILES, asp = 1) {
    const N = 8; return this.at(x, y, z, 0, 0, 0, 1, () => {
      const pt = (k, side, u) => { const [r, h] = prof[k], a = side * Math.PI / 2, px = u * r, pz = r, up = lift * Math.pow(Math.abs(u), 3) * (r / prof[0][0]) ** 2; return [(px * Math.cos(a) + pz * Math.sin(a)) * asp, h + up, -px * Math.sin(a) + pz * Math.cos(a)]; };
      for (let k = 0; k < prof.length - 1; k++) for (let s = 0; s < 4; s++) for (let i = 0; i < N; i++) { const u = i / N * 2 - 1, v = (i + 1) / N * 2 - 1; this.quad(pt(k, s, u), pt(k, s, v), pt(k + 1, s, v), pt(k + 1, s, u), c, mt); }
    });
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('color', this.col, 3); f('mt', this.mt, 1); g.userData.shared = true; this.pos = this.nor = this.col = this.mt = null; return g;
  }
}

// ---------------------------------------------------------------- voxeliser
const vhash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 / 3 | 0); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function voxelize(src, size, o = {}) {
  let g = src.index ? src.toNonIndexed() : src;
  const P = g.attributes.position.array, N = g.attributes.normal.array, K = g.attributes.color?.array, M = g.attributes.mt?.array, U = g.attributes.uv?.array;
  g.computeBoundingBox(); const b = g.boundingBox; let x0 = b.min.x - size * 1.5, y0 = b.min.y - size * (o.ground ? 0.5 : 1.5), z0 = b.min.z - size * 1.5; if (o.snap) { x0 = Math.floor(x0 / size) * size; y0 = Math.floor(y0 / size) * size; z0 = Math.floor(z0 / size) * size; }
  const nx = Math.ceil((b.max.x - x0) / size) + 2, ny = Math.ceil((b.max.y - y0) / size) + 2, nz = Math.ceil((b.max.z - z0) / size) + 2, n = nx * ny * nz;
  if (n > 6e6) return src;
  const id = new Int32Array(n), R = [0], G = [0], B = [0], T = [0], ct = [0], UV = [0, 0], st = size * 0.6;
  for (let t = 0; t < P.length; t += 9) {
    const ux = P[t + 3] - P[t], uy = P[t + 4] - P[t + 1], uz = P[t + 5] - P[t + 2], vx = P[t + 6] - P[t], vy = P[t + 7] - P[t + 1], vz = P[t + 8] - P[t + 2];
    const s = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / st)), v = t / 3, mt = M ? M[v] : 0;
    const hx = Math.abs(N[t]) > Math.abs(N[t + 2]);
    for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++) {
      const a = (i + 0.02) / (s + 0.06), c = (j + 0.02) / (s + 0.06), x = P[t] + ux * a + vx * c - N[t] * size * 0.2, y = P[t + 1] + uy * a + vy * c - N[t + 1] * size * 0.2, z = P[t + 2] + uz * a + vz * c - N[t + 2] * size * 0.2;
      const k = Math.floor((x - x0) / size) + nx * (Math.floor((y - y0) / size) + ny * Math.floor((z - z0) / size));
      let q = id[k]; if (!q) { q = id[k] = R.length; R.push(0); G.push(0); B.push(0); T.push(mt); ct.push(0); UV.push(U ? U[v * 2] : 0, U ? U[v * 2 + 1] : 0); }
      let r = 0.7, gg = 0.7, bb = 0.7; if (K) { r = K[t]; gg = K[t + 1]; bb = K[t + 2]; }
      if ((mt === GLASSWALL || mt === WINDOWS || mt === FACADE) && Math.abs(N[t + 1]) < 0.5) { const w = hx ? z : x, cx = mt === 1 ? 2.1 : 2.7, fu = w / cx - Math.floor(w / cx), fv = y / 3.05 - Math.floor(y / 3.05); if (fu > 0.22 && fu < 0.82 && fv > 0.25 && fv < 0.85) { const l = vhash(Math.floor(w / cx), Math.floor(y / 3.05), hx ? 5 : 9) > 0.5; r = l ? 1 : 0.12; gg = l ? 0.78 : 0.25; bb = l ? 0.4 : 0.36; T[q] = l ? LAMP : GLASS; } }
      R[q] += r; G[q] += gg; B[q] += bb; ct[q]++;
    }
  }
  // flood the outside so only visible faces are kept
  const out = new Uint8Array(n), stack = [0]; out[0] = 1; const D = [1, -1, nx, -nx, nx * ny, -nx * ny];
  while (stack.length) { const k = stack.pop(), x = k % nx, y = Math.floor(k / nx) % ny, z = Math.floor(k / (nx * ny)); const ok = [x < nx - 1, x > 0, y < ny - 1, y > 0, z < nz - 1, z > 0]; for (let d = 0; d < 6; d++) if (ok[d]) { const e = k + D[d]; if (!out[e] && !id[e]) { out[e] = 1; stack.push(e); } } }
  const pos = [], nor = [], col = [], mt = [], uv = [], idx = [];
  const F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], Q = [[[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]], [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]];
  for (let k = 0; k < n; k++) {
    const q = id[k]; if (!q) continue; const x = k % nx, y = Math.floor(k / nx) % ny, z = Math.floor(k / (nx * ny)), j = 0.88 + vhash(x, y, z) * 0.2 * (o.jitter ?? 1), c = 1 / ct[q];
    for (let d = 0; d < 6; d++) {
      const e = k + D[d]; if (!out[e] || (o.ground && d === 3)) continue; const i0 = pos.length / 3;
      for (const [a, bb, cc] of Q[d]) { pos.push(x0 + (x + a) * size, y0 + (y + bb) * size, z0 + (z + cc) * size); nor.push(...F[d]); col.push(clamp(R[q] * c * j, 0, 4), clamp(G[q] * c * j, 0, 4), clamp(B[q] * c * j, 0, 4)); mt.push(T[q]); uv.push(UV[q * 2], UV[q * 2 + 1]); }
      idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
  }
  const r = new THREE.BufferGeometry(), f = (nm, a, s) => r.setAttribute(nm, new THREE.Float32BufferAttribute(a, s));
  f('position', pos, 3); f('normal', nor, 3); f('color', col, 3); f('mt', mt, 1); f('uv', uv, 2); r.setIndex(idx); r.userData.shared = true; return r;
}
