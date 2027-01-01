import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

/*
  TextBouquet — first implementation
  All visible particles are multilingual “I love you” phrases rendered from a text atlas.
  The scene is intentionally built in stages:
  1) one flower head, 2) wrapper, 3) six more flower heads,
  4) stems/leaves/ribbon, 5) soft breathing glow.
*/

const canvas = document.querySelector("#scene");
const hint = document.querySelector("#hint");
const replayButton = document.querySelector("#replay");

const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.set(0, 0, 13);

const lovePhrases = [
  "I LOVE YOU", "TE AMO", "JE T’AIME", "ICH LIEBE DICH",
  "TI AMO", "EU TE AMO", "愛してる", "사랑해",
  "我爱你", "我愛你", "मैं तुमसे प्यार करता हूँ", "मैं तुमसे प्यार करती हूँ",
  "Я ТЕБЯ ЛЮБЛЮ", "Я КОХАЮ ТЕБЕ", "أحبك", "אני אוהב אותך",
  "Σ’ ΑΓΑΠΩ", "SENI SEVIYORUM", "ฉันรักคุณ", "TÔI YÊU BẠN",
  "AKU CINTA KAMU", "MAHAL KITA", "NAKU PENDANI", "MOHABAT HAI",
  "MI AMOR", "VOLIM TE", "LUBIM TA", "KALA KITA",
  "NDOU TALA", "AISHITERU", "SARANGHAEYO", "ILY",
  "I LOVE YOU", "TE QUIERO", "JE T’AIME", "愛してる"
];
const glyphs = lovePhrases;
const COUNT = 14500;
const atlasSize = 512;
const cell = 64;
const atlas = document.createElement("canvas");
atlas.width = atlas.height = atlasSize;
const ctx = atlas.getContext("2d");
ctx.clearRect(0, 0, atlasSize, atlasSize);
ctx.textAlign = "center";
ctx.textBaseline = "middle";
glyphs.forEach((phrase, i) => {
  const x = (i % 8) * cell + cell / 2;
  const y = Math.floor(i / 8) * cell + cell / 2 + 1;
  // Fit each translation inside its own tiny text-particle tile.
  let fontSize = phrase.length > 17 ? 8 : phrase.length > 12 ? 10 : 13;
  ctx.font = `bold ${fontSize}px Georgia, serif`;
  ctx.shadowColor = "#ff9bce";
  ctx.shadowBlur = 7;
  ctx.fillStyle = "#fff0f8";
  ctx.fillText(phrase, x, y, cell - 5);
});
const atlasTexture = new THREE.CanvasTexture(atlas);
atlasTexture.colorSpace = THREE.SRGBColorSpace;
atlasTexture.minFilter = THREE.LinearFilter;
atlasTexture.magFilter = THREE.LinearFilter;

const vertexShader = `
attribute float aGlyph;
attribute float aSize;
attribute float aPhase;
attribute vec3 aDrift;
attribute vec3 aColor;
uniform float uTime;
uniform float uProgress;
uniform float uBreath;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float stage = smoothstep(aPhase - 0.08, aPhase + 0.08, uProgress);
  vec3 wander = aDrift * (0.10 + 0.07 * sin(uTime * 0.65 + aPhase * 8.0));
  wander += vec3(
    sin(uTime * 0.55 + aPhase * 17.0),
    cos(uTime * 0.47 + aPhase * 13.0),
    sin(uTime * 0.38 + aPhase * 9.0)
  ) * 0.045;
  vec3 pos = mix(wander * 4.0, position, stage);
  pos += stage * aDrift * (0.025 + 0.025 * sin(uTime + aPhase * 20.0));
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * (300.0 / max(1.0, -mv.z));
  gl_PointSize *= (1.0 + uBreath * 0.12);
  vUv = vec2(mod(aGlyph, 8.0), floor(aGlyph / 8.0));
  vColor = aColor * (1.0 + uBreath * 0.42);
  vAlpha = mix(0.0, 0.92, stage);
}`;
const fragmentShader = `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 local = gl_PointCoord;
  vec2 uv = (vUv + local) / 8.0;
  vec4 tex = texture2D(uAtlas, uv);
  if (tex.a < 0.08) discard;
  gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
}`;

const positions = new Float32Array(COUNT * 3);
const drifts = new Float32Array(COUNT * 3);
const colors = new Float32Array(COUNT * 3);
const sizes = new Float32Array(COUNT);
const phases = new Float32Array(COUNT);
const glyphIds = new Float32Array(COUNT); // selects a different language phrase per particle

const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function addPoint(i, p, color, size, phase) {
  positions[i*3] = p.x; positions[i*3+1] = p.y; positions[i*3+2] = p.z;
  drifts[i*3] = rand(-1,1); drifts[i*3+1] = rand(-1,1); drifts[i*3+2] = rand(-1,1);
  colors[i*3] = color.r; colors[i*3+1] = color.g; colors[i*3+2] = color.b;
  sizes[i] = size; phases[i] = phase;
  glyphIds[i] = Math.floor(Math.random() * glyphs.length);
}

function rosePoint(cx, cy, cz, scale, n) {
  // Layered rose-petal surface, sampled from a rippling polar bloom.
  const layer = Math.random();
  const theta = rand(0, Math.PI * 2);
  const petal = 0.66 + 0.34 * Math.cos(5 * theta + layer * 2.4);
  const radius = scale * Math.sqrt(Math.random()) * petal;
  const depth = (Math.random() - .5) * scale * .55;
  return new THREE.Vector3(
    cx + Math.cos(theta) * radius,
    cy + Math.sin(theta) * radius * .78,
    cz + depth + Math.sin(theta * 3) * .06
  );
}

function wrapperPoint() {
  // Open, tapered bouquet-paper shell around the flowers.
  const t = Math.random();
  const angle = rand(0, Math.PI * 2);
  const y = 0.2 - t * 3.1;
  const radius = 0.45 + t * 1.55;
  return new THREE.Vector3(Math.cos(angle)*radius, y, Math.sin(angle)*radius*.35);
}

function stemPoint() {
  const t = Math.random();
  const x = rand(-.55, .55) * (1 - t * .45);
  return new THREE.Vector3(x, -1.15 - t * 3.05, rand(-.15,.15));
}

function leafPoint() {
  const side = Math.random() < .5 ? -1 : 1;
  const t = rand(0, 1);
  const y = -1.8 - t * 2.0;
  const x = side * (0.25 + t * 1.05);
  const along = rand(-.45,.45);
  return new THREE.Vector3(x + along, y + Math.abs(along)*.28, rand(-.12,.12));
}

function ribbonPoint() {
  const t = rand(0, Math.PI * 2);
  const loop = Math.random() < .55;
  if (loop) {
    const side = Math.random() < .5 ? -1 : 1;
    return new THREE.Vector3(side*.52 + .58*Math.cos(t), -3.55 + .42*Math.sin(t), .35);
  }
  return new THREE.Vector3(rand(-.12,.12), -3.9 - Math.random()*.85, .4);
}

const roseCenters = [
  [-1.30, 2.25, .05], [0, 2.65, .18], [1.30, 2.25, .05],
  [-1.75, 1.25, -.05], [-.55, 1.55, .22], [.65, 1.55, .22], [1.75, 1.25, -.05]
];

const pinks = [
  new THREE.Color("#ff9dcc"), new THREE.Color("#f8b2d4"),
  new THREE.Color("#f47eb8"), new THREE.Color("#ffd0e5")
];
const greens = [new THREE.Color("#83bd8c"), new THREE.Color("#a5d19a"), new THREE.Color("#4d9b72")];
const silver = new THREE.Color("#d9cbdc");

let cursor = 0;
function fill(count, fn, colorFn, size, phase) {
  for (let j=0; j<count && cursor<COUNT; j++, cursor++) {
    addPoint(cursor, fn(), colorFn(), rand(size*.9,size*1.35), phase);
  }
}

// Initial single flower head only.
fill(2100, () => rosePoint(0, 2.45, .1, .82, 0), () => pick(pinks), 4.1, .05);
// Wrapper gradually forms around the first flower.
fill(3300, wrapperPoint, () => silver, 3.5, .30);
// Six additional flowers appear in the open upper part of the wrapper.
for (let f=1; f<roseCenters.length; f++) {
  const [x,y,z] = roseCenters[f];
  fill(850, () => rosePoint(x,y,z,.66, f), () => pick(pinks), 3.8, .48 + f*.045);
}
// Stems, leaves and ribbon appear as the bouquet fills out.
fill(1700, stemPoint, () => pick(greens), 3.0, .78);
fill(700, leafPoint, () => pick(greens), 3.2, .82);
fill(550, ribbonPoint, () => silver, 3.2, .90);
// Remaining particles are decorative drifting text around the bouquet.
while (cursor < COUNT) {
  const a = rand(0, Math.PI*2), r = rand(3.2,5.2);
  const p = new THREE.Vector3(Math.cos(a)*r, rand(-3.8,4.2), rand(-1.8,1.8));
  addPoint(cursor++, p, new THREE.Color("#d9a9c6"), rand(1.2,2.0), rand(.12,.95));
}

const geometry = new THREE.BufferGeometry();
geometry.setAttribute("position", new THREE.BufferAttribute(positions,3));
geometry.setAttribute("aDrift", new THREE.BufferAttribute(drifts,3));
geometry.setAttribute("aColor", new THREE.BufferAttribute(colors,3));
geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes,1));
geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases,1));
geometry.setAttribute("aGlyph", new THREE.BufferAttribute(glyphIds,1));

const uniforms = {
  uAtlas: { value: atlasTexture },
  uTime: { value: 0 },
  uProgress: { value: 0 },
  uBreath: { value: 0 }
};
const material = new THREE.ShaderMaterial({
  uniforms, vertexShader, fragmentShader, transparent: true,
  depthWrite: false, blending: THREE.AdditiveBlending
});
const particles = new THREE.Points(geometry, material);
scene.add(particles);

let start = performance.now();
let pausedAt = 0;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w,h,false);
  camera.aspect = w/h;
  camera.position.z = w/h < .7 ? 16.5 : 13;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

function animate(now) {
  requestAnimationFrame(animate);
  const elapsed = (now - start) / 1000;
  uniforms.uTime.value = elapsed;
  // Timed growth: first bloom, wrapper, then the rest of the bouquet.
  const progress = Math.min(1, elapsed / 22);
  uniforms.uProgress.value = progress;
  const breathe = elapsed > 22 ? (0.5 + 0.5*Math.sin((elapsed-22)*1.55)) : 0;
  uniforms.uBreath.value = breathe;
  if (elapsed < 3.2) hint.textContent = "one little flower…";
  else if (elapsed < 9) hint.textContent = "wrapping it in love…";
  else if (elapsed < 22) hint.textContent = "more flowers, just for you…";
  else hint.textContent = "made with love, just for you";
  renderer.render(scene,camera);
}
requestAnimationFrame(animate);

replayButton.addEventListener("click", () => {
  start = performance.now();
  hint.style.opacity = "1";
});
