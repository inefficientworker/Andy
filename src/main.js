import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { NaidanCharacter } from './naidan.js';
import { AndyAudio } from './audio.js';

function createContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, size * 0.06, cx, cx, size * 0.48);
  grad.addColorStop(0.0, 'rgba(95, 72, 35, 0.30)');
  grad.addColorStop(0.45, 'rgba(95, 72, 35, 0.14)');
  grad.addColorStop(0.78, 'rgba(95, 72, 35, 0.03)');
  grad.addColorStop(1.0, 'rgba(95, 72, 35, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const canvas = document.getElementById('scene');

// Renderer (avoid powerPreference: 'high-performance' which can fail on Linux/Wayland ANGLE Vulkan)
function createRenderer(targetCanvas) {
  const attempts = [
    { canvas: targetCanvas, antialias: true },
    { canvas: targetCanvas, antialias: false },
  ];
  let lastError = null;
  for (const options of attempts) {
    try {
      return new THREE.WebGLRenderer(options);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

const renderer = createRenderer(canvas);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Scene (clean studio soft-white matching the reference photo)
const scene = new THREE.Scene();
scene.background = new THREE.Color('#f6f6f7');

// Studio soft IBL reflections (makes the glossy green eyes and matte yellow skin shine)
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTexture;
scene.environmentIntensity = 0.55;
pmremGenerator.dispose();

// Camera
const camera = new THREE.PerspectiveCamera(
  34,
  window.innerWidth / window.innerHeight,
  0.1,
  50
);
camera.position.set(0, 1.45, 5.35);

// OrbitControls (smooth 360° orbit + zoom, never clips under floor)
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.12, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enablePan = false;
controls.minDistance = 2.6;
controls.maxDistance = 9.5;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minPolarAngle = 0.12;
controls.update();

// Studio 3-point lighting
const hemiLight = new THREE.HemisphereLight('#ffffff', '#e6cf9e', 0.65);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight('#fff8eb', 1.25);
keyLight.position.set(-2.4, 4.8, 3.8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 14;
const d = 2.6;
keyLight.shadow.camera.left = -d;
keyLight.shadow.camera.right = d;
keyLight.shadow.camera.top = d;
keyLight.shadow.camera.bottom = -d;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.radius = 8;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight('#f2f6ff', 0.45);
fillLight.position.set(3.4, 2.2, 2.6);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight('#fff3d4', 0.40);
rimLight.position.set(0.4, 3.2, -3.8);
scene.add(rimLight);

// Soft ground shadow catcher
const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(16, 16),
  new THREE.ShadowMaterial({ opacity: 0.06 })
);
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = 0;
shadowFloor.receiveShadow = true;
scene.add(shadowFloor);

// Soft contact shadow directly under the Naidan (scales & fades smoothly when jumping)
const contactShadowMat = new THREE.MeshBasicMaterial({
  map: createContactShadowTexture(),
  transparent: true,
  depthWrite: false,
  opacity: 0.9,
});
const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), contactShadowMat);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = 0.002;
scene.add(contactShadow);

// Character & Audio
const naidan = new NaidanCharacter();
scene.add(naidan.root);

const andyAudio = new AndyAudio(`${import.meta.env.BASE_URL}andy.mp3`);

// Raycasting & spring-charge vs orbit interaction
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let isChargingPointer = false;
let isChargingKey = false;
let isOrbiting = false;

function updatePointerNDC(event) {
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

function isHittingNaidan() {
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(naidan.hitTargets, false);
  return hits.length > 0;
}

function startSpringCharge() {
  andyAudio.preload();
  naidan.startCharge();
  andyAudio.startCharge();
}

function releaseSpringCharge() {
  if (!isChargingPointer && !isChargingKey) return;
  isChargingPointer = false;
  isChargingKey = false;
  controls.enabled = true;
  naidan.releaseCharge();
  andyAudio.releaseCharge();
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  updatePointerNDC(e);
  andyAudio.preload();

  if (isHittingNaidan()) {
    // Press directly on Naidan: lock camera orbit and start spring-charge immediately!
    isChargingPointer = true;
    controls.enabled = false;
    startSpringCharge();
  } else {
    isOrbiting = true;
    canvas.classList.add('dragging');
  }
});

canvas.addEventListener('pointermove', (e) => {
  updatePointerNDC(e);
  naidan.setPointerNDC(pointerNDC.x, pointerNDC.y);

  if (isChargingPointer || isOrbiting) return;

  if (isHittingNaidan()) {
    canvas.classList.add('hover-character');
  } else {
    canvas.classList.remove('hover-character');
  }
});

window.addEventListener('pointerup', () => {
  isOrbiting = false;
  canvas.classList.remove('dragging');
  if (isChargingPointer) {
    releaseSpringCharge();
  }
});

window.addEventListener('pointercancel', () => {
  isOrbiting = false;
  canvas.classList.remove('dragging');
  if (isChargingPointer) {
    releaseSpringCharge();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space') return;
  e.preventDefault();
  if (e.repeat || isChargingKey || isChargingPointer) return;
  isChargingKey = true;
  startSpringCharge();
});

window.addEventListener('keyup', (e) => {
  if (e.code !== 'Space') return;
  e.preventDefault();
  if (isChargingKey) {
    releaseSpringCharge();
  }
});

window.addEventListener('blur', () => {
  isOrbiting = false;
  canvas.classList.remove('dragging');
  releaseSpringCharge();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Main animation loop
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (naidan.isCharging) {
    andyAudio.setChargeProgress(naidan.charge);
  }
  const voiceLevel = andyAudio.getLevel();
  const jumpY = naidan.update(dt, voiceLevel);

  // Sync contact shadow with jump height
  const heightFactor = Math.max(0, 1 - jumpY * 0.28);
  const shadowScale = 1 + jumpY * 0.22;
  contactShadow.scale.set(shadowScale, shadowScale, 1);
  contactShadowMat.opacity = 0.88 * heightFactor;

  controls.update();
  renderer.render(scene, camera);
}

animate();
