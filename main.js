import * as THREE from 'three';
import { MindARThree } from 'https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-three.prod.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// ---------------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------------
const MODELS = {
  pbr: 'assets/base_basic_pbr.glb',      // Modelo con materiales realistas (PBR)
  shaded: 'assets/base_basic_shaded.glb', // Modelo más ligero (sombreado básico)
};
const DEFAULT_MODEL = 'pbr';
const TARGET_HEIGHT = 0.78; // Altura del modelo expresada como fracción del ancho del marcador

// ---------------------------------------------------------------------------
// Referencias al DOM
// ---------------------------------------------------------------------------
const el = {
  container: document.getElementById('container'),
  intro: document.getElementById('intro'),
  startBtn: document.getElementById('startBtn'),
  loading: document.getElementById('loading'),
  loadingText: document.getElementById('loadingText'),
  logoOverlay: document.getElementById('logoOverlay'),
  status: document.getElementById('status'),
  controls: document.getElementById('controls'),
  btnPbr: document.getElementById('btnPbr'),
  btnShaded: document.getElementById('btnShaded'),
  error: document.getElementById('error'),
  errorText: document.getElementById('errorText'),
  retryBtn: document.getElementById('retryBtn'),
};

// ---------------------------------------------------------------------------
// Cargador de GLTF con decodificador Draco (necesario porque los .glb están
// comprimidos con KHR_draco_mesh_compression)
// ---------------------------------------------------------------------------
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.150.1/examples/jsm/libs/draco/');
dracoLoader.setDecoderConfig({ type: 'wasm' });

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
const models = {};           // { pbr: Object3D, shaded: Object3D }
let activeModel = DEFAULT_MODEL;
let mindarThree = null;
let anchor = null;

// Centra el modelo en el origen y lo escala para que su altura quede fija.
// El modelo original está apoyado en Y = 0 (según el bounding box del archivo).
function fitModel(root) {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = TARGET_HEIGHT / size.y;
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.visible = false;
  return root;
}

async function loadModel(key, url) {
  const gltf = await gltfLoader.loadAsync(url);
  const root = fitModel(gltf.scene);
  models[key] = root;
  anchor.group.add(root);
  refreshControls();
  return root;
}

function setActiveModel(key) {
  activeModel = key;
  for (const k of Object.keys(models)) {
    if (models[k]) models[k].visible = k === key;
  }
  el.btnPbr.classList.toggle('active', key === 'pbr');
  el.btnShaded.classList.toggle('active', key === 'shaded');
}

function refreshControls() {
  el.btnPbr.disabled = !models.pbr;
  el.btnShaded.disabled = !models.shaded;
}

// Iluminación tipo estudio para que el material PBR luzca bien
function addLights(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.1);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(1.5, 3, 2);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xffffff, 1.0);
  rim.position.set(-2, 1.5, -1.5);
  scene.add(rim);
}

function setStatus(msg) {
  el.status.textContent = msg;
}

// ---------------------------------------------------------------------------
// Inicio de la experiencia
// ---------------------------------------------------------------------------
async function start() {
  el.intro.classList.add('hidden');
  el.error.classList.add('hidden');
  el.loading.classList.remove('hidden');
  el.loadingText.textContent = 'Iniciando cámara y cargando modelo…';

  try {
    mindarThree = new MindARThree({
      container: el.container,
      imageTargetSrc: 'targets/marcador.mind',
      maxTrack: 1,
      uiLoading: 'no',
      uiScanning: 'no',
      uiError: 'no',
    });

    anchor = mindarThree.addAnchor(0);
    anchor.onTargetFound = () => setStatus('Modelo activo ✓');
    anchor.onTargetLost = () => setStatus('Buscando marcador…');

    addLights(mindarThree.scene);

    // En paralelo: arranca la cámara + tracking y carga el modelo por defecto
    await Promise.all([
      mindarThree.start(),
      loadModel(DEFAULT_MODEL, MODELS[DEFAULT_MODEL]),
    ]);

    setActiveModel(DEFAULT_MODEL);

    const { renderer, scene, camera } = mindarThree;
    renderer.setAnimationLoop(() => renderer.render(scene, camera));

    el.loading.classList.add('hidden');
    el.logoOverlay.classList.remove('hidden');
    el.status.classList.remove('hidden');
    el.controls.classList.remove('hidden');

    // Precarga el modelo alterno en segundo plano para que el cambio sea instantáneo
    const other = DEFAULT_MODEL === 'pbr' ? 'shaded' : 'pbr';
    loadModel(other, MODELS[other]).catch((err) => {
      console.warn('No se pudo precargar el modelo alterno:', err);
    });
  } catch (err) {
    console.error(err);
    el.loading.classList.add('hidden');
    el.errorText.textContent = err && err.message
      ? err.message
      : 'Revisa que permitiste el acceso a la cámara y que abres el sitio por HTTPS.';
    el.error.classList.remove('hidden');
  }
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
el.startBtn.addEventListener('click', start);
el.retryBtn.addEventListener('click', () => location.reload());

el.btnPbr.addEventListener('click', () => {
  if (models.pbr) setActiveModel('pbr');
});
el.btnShaded.addEventListener('click', () => {
  if (models.shaded) setActiveModel('shaded');
});
