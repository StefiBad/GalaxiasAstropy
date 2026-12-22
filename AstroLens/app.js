const canvas = document.getElementById('space-canvas');
const ctx = canvas.getContext('2d');
const readout = document.getElementById('scale-readout');
const btnExtraMenu = document.getElementById('btn-extra-menu');
const extraMenu = document.getElementById('extra-menu');
const arrowSpeedControl = document.getElementById('arrow-speed-control');
const arrowSpeedRange = document.getElementById('arrow-speed-range');
const arrowSpeedValue = document.getElementById('arrow-speed-value');
const btnClearTrails = document.getElementById('btn-clear-trails');
const epochDisplay = document.getElementById('epoch-display');
const epochInput = document.getElementById('epoch-input');
const btnEpochGo = document.getElementById('btn-epoch-go');
const btnEpochNow = document.getElementById('btn-epoch-now');
const timeReadout = document.getElementById('time-readout');
const btnPause = document.getElementById('btn-time-pause');
const btnSlower = document.getElementById('btn-time-slower');
const btnFaster = document.getElementById('btn-time-faster');

const KM_FALLBACK = 149597870.7;
const MS_PER_DAY = 86400000;
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const ARROW_SPEED_STORAGE_KEY = 'astrolens_arrow_pan_px_s';
const bodies = typeof CELESTIAL_BODIES !== 'undefined' ? [...CELESTIAL_BODIES] : [];

const TIME_SCALES = [
  1,
  60,
  3600,
  86400,
  86400 * 2,
  86400 * 7,
  86400 * 14,
  86400 * 30
];

const INITIAL_CAMERA = {
  x: 1.0,
  y: 0,
  z: 0,
  pxPerAU: 180,
  yaw: 0,
  pitch: 1.15
};

const camera = {
  x: INITIAL_CAMERA.x,
  y: INITIAL_CAMERA.y,
  z: INITIAL_CAMERA.z,
  pxPerAU: INITIAL_CAMERA.pxPerAU,
  minPxPerAU: 0.05,
  maxPxPerAU: 5000000,
  yaw: INITIAL_CAMERA.yaw,
  pitch: INITIAL_CAMERA.pitch,
  maxPitch: Math.PI / 2 - 0.03,
  arrowPanSpeedPxPerSec: 420,
  basis: {
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    forward: { x: 0, y: 0, z: 1 }
  }
};

const sim = {
  running: true,
  scaleIndex: 4,
  simSecondsPerRealSecond: 86400 * 2,
  minSubstepSec: 120,
  maxSubstepSec: 1800,
  accumulatorSec: 0,
  trailMaxPoints: 320,
  trailSampleEverySec: 3600 * 6,
  trailTimerSec: 0,
  trails: new Map(),
  epochIso: null,
  sourceMode: 'Local'
};

const pointers = new Map();
const pressedKeys = new Set();
const textureCache = new Map();
let lastPinchDist = null;
let width = 0;
let height = 0;
let lastFrameTime = performance.now();

// Calcula el producto escalar entre dos vectores 3D.
function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

// Actualiza la matriz de rotación 3x3 y los tres vectores ortonormales de la cámara según yaw y pitch.
function updateCameraBasis() {
  const cy = Math.cos(camera.yaw);
  const sy = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);

  // Matriz R = Rx(pitch) * Ry(yaw) proyectada sobre los ejes base del mundo.
  camera.basis.right = { x: cy, y: 0, z: -sy };
  camera.basis.up = { x: sy * sp, y: cp, z: cy * sp };
  camera.basis.forward = { x: sy * cp, y: -sp, z: cy * cp };
}

// Desplaza el punto objetivo de la cámara en el plano de pantalla (right/up).
function panCameraByScreenPixels(dxPx, dyPx) {
  const scale = 1 / camera.pxPerAU;
  const r = camera.basis.right;
  const u = camera.basis.up;
  camera.x += (-dxPx * r.x + dyPx * u.x) * scale;
  camera.y += (-dxPx * r.y + dyPx * u.y) * scale;
  camera.z += (-dxPx * r.z + dyPx * u.z) * scale;
}

// Detecta si la app corre en un entorno de PC (pantalla ancha y puntero fino).
function isDesktopEnvironment() {
  return window.matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)').matches;
}

// Sincroniza la visibilidad del control de velocidad de flechas según el dispositivo.
function syncDesktopControls() {
  const isDesktop = isDesktopEnvironment();
  arrowSpeedControl.hidden = !isDesktop;
  if (!isDesktop) {
    pressedKeys.delete('ArrowLeft');
    pressedKeys.delete('ArrowRight');
    pressedKeys.delete('ArrowUp');
    pressedKeys.delete('ArrowDown');
  }
}

// Abre o cierra el menú desplegable de acciones extra en la esquina superior derecha.
function setExtraMenuOpen(open) {
  extraMenu.hidden = !open;
  btnExtraMenu.setAttribute('aria-expanded', String(open));
}

// Carga la velocidad guardada para las flechas de cámara desde localStorage.
function loadArrowPanSpeed() {
  try {
    const raw = localStorage.getItem(ARROW_SPEED_STORAGE_KEY);
    if (!raw) return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const min = Number(arrowSpeedRange.min) || 120;
    const max = Number(arrowSpeedRange.max) || 1600;
    setArrowPanSpeed(Math.min(max, Math.max(min, parsed)));
  } catch (_) {}
}

// Actualiza la velocidad de desplazamiento con flechas y su etiqueta en el menú.
function setArrowPanSpeed(pxPerSec) {
  camera.arrowPanSpeedPxPerSec = pxPerSec;
  arrowSpeedRange.value = String(pxPerSec);
  arrowSpeedValue.textContent = `${pxPerSec} px/s`;
  try {
    localStorage.setItem(ARROW_SPEED_STORAGE_KEY, String(pxPerSec));
  } catch (_) {}
}

// Reinicia las estelas de todos los cuerpos conservando sus posiciones actuales.
function clearTrails() {
  bodies.forEach((b) => {
    sim.trails.set(b.id, [{ ...b.positionAU }]);
  });
  sim.trailTimerSec = 0;
  render();
}

// Resuelve la URL base del API sin tocar el código fuente.
function getApiBase() {
  if (typeof window.ASTRO_API_BASE === 'string' && window.ASTRO_API_BASE.trim()) {
    return window.ASTRO_API_BASE.trim().replace(/\/+$/, '');
  }
  try {
    const saved = localStorage.getItem('astro_api_base');
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  } catch (_) {}
  return '';
}

// Formatea una tasa de segundos simulados por segundo real en una unidad legible.
function formatDurationPerSec(sec) {
  if (sec === 0) return '0 s/s';
  if (sec < 60) return `${sec} s/s`;
  if (sec < 3600) return `${(sec / 60).toFixed(sec % 60 === 0 ? 0 : 1)} min/s`;
  if (sec < 86400) return `${(sec / 3600).toFixed(sec % 3600 === 0 ? 0 : 1)} h/s`;
  const days = sec / 86400;
  return `${Number.isInteger(days) ? days : days.toFixed(1)} d/s`;
}

// Convierte una fecha ISO a formato compatible con input datetime-local.
function toDatetimeLocalValue(isoStr) {
  if (!isoStr) return '';
  const clean = isoStr.replace(' ', 'T').slice(0, 19);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(clean) ? clean : '';
}

// Parsea una fecha introducida por el usuario a milisegundos UTC.
function parseEpochMs(epochIso) {
  if (!epochIso) return Date.now();
  const normalized = epochIso.includes('T') && !/[Z+-]\d{0,2}:?\d{0,2}$/.test(epochIso)
    ? `${epochIso}Z`
    : epochIso;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

// Genera posiciones y velocidades aproximadas (Sol, Tierra, Luna) para cuando el API no responde.
function buildKeplerFallback(epochIso) {
  const ms = parseEpochMs(epochIso);
  if (ms === null) return null;

  const days = (ms - J2000_MS) / MS_PER_DAY;
  const kmPerAU = typeof KM_PER_AU !== 'undefined' ? KM_PER_AU : KM_FALLBACK;

  const earthMeanMotion = (2 * Math.PI) / 365.256363;
  const earthAngle = earthMeanMotion * days;
  const earthR = 1.0;
  const earthSpeedKmS = 29.784;

  const earthPos = {
    x: earthR * Math.cos(earthAngle),
    y: earthR * Math.sin(earthAngle),
    z: 0
  };
  const earthVel = {
    x: -earthSpeedKmS * Math.sin(earthAngle),
    y: earthSpeedKmS * Math.cos(earthAngle),
    z: 0
  };

  const moonMeanMotion = (2 * Math.PI) / 27.321661;
  const moonAngle = moonMeanMotion * days;
  const moonR = 384400 / kmPerAU;
  const moonSpeedKmS = 1.022;
  const incRad = (5.145 * Math.PI) / 180;

  const moonPos = {
    x: earthPos.x + moonR * Math.cos(moonAngle),
    y: earthPos.y + moonR * Math.sin(moonAngle) * Math.cos(incRad),
    z: moonR * Math.sin(moonAngle) * Math.sin(incRad)
  };
  const moonVel = {
    x: earthVel.x - moonSpeedKmS * Math.sin(moonAngle),
    y: earthVel.y + moonSpeedKmS * Math.cos(moonAngle) * Math.cos(incRad),
    z: moonSpeedKmS * Math.cos(moonAngle) * Math.sin(incRad)
  };

  return {
    epoch_iso: new Date(ms).toISOString().replace('T', ' ').slice(0, 19),
    bodies: [
      {
        id: 'sun',
        name: 'Sol',
        massKg: 1.98847e30,
        radiusKm: 696340.0,
        radiusAU: 696340.0 / kmPerAU,
        positionAU: { x: 0, y: 0, z: 0 },
        velocityKmS: { x: 0, y: 0, z: 0 },
        colorFallback: '#f59e0b',
        textureUrl: './assets/sun_2k.jpg',
        rotationY: 0
      },
      {
        id: 'earth',
        name: 'Tierra',
        massKg: 5.97219e24,
        radiusKm: 6371.0,
        radiusAU: 6371.0 / kmPerAU,
        positionAU: earthPos,
        velocityKmS: earthVel,
        colorFallback: '#3b82f6',
        textureUrl: './assets/earth_2k.jpg',
        rotationY: 0
      },
      {
        id: 'moon',
        name: 'Luna',
        massKg: 7.347673e22,
        radiusKm: 1737.4,
        radiusAU: 1737.4 / kmPerAU,
        positionAU: moonPos,
        velocityKmS: moonVel,
        colorFallback: '#9ca3af',
        textureUrl: './assets/moon_2k.jpg',
        rotationY: 0
      }
    ]
  };
}

// Refresca la etiqueta de época activa y sincroniza el selector de fecha si no está enfocado.
function updateEpochHUD(message, isError = false) {
  epochDisplay.classList.toggle('is-error', isError);
  if (message) {
    epochDisplay.textContent = message;
    return;
  }
  if (sim.epochIso) {
    epochDisplay.textContent = `${sim.sourceMode}: ${sim.epochIso.slice(0, 19)} UTC`;
    if (document.activeElement !== epochInput) {
      const localVal = toDatetimeLocalValue(sim.epochIso);
      if (localVal) epochInput.value = localVal;
    }
  } else {
    epochDisplay.textContent = 'Época: base local (bodies.js)';
  }
}

// Actualiza el texto y el estado visual de pausa/límites en la barra temporal.
function updateTimeHUD() {
  const rate = sim.running ? sim.simSecondsPerRealSecond : 0;
  const factorText = rate.toLocaleString('es-ES');
  if (!sim.running) {
    timeReadout.textContent = 'PAUSA · 0 s/s (0×)';
    timeReadout.classList.add('is-paused');
    btnPause.textContent = 'Seguir';
    btnPause.classList.add('is-active');
  } else {
    timeReadout.textContent = `${formatDurationPerSec(rate)} (${factorText}×)`;
    timeReadout.classList.remove('is-paused');
    btnPause.textContent = 'Pausa';
    btnPause.classList.remove('is-active');
  }
  btnSlower.disabled = sim.scaleIndex === 0;
  btnFaster.disabled = sim.scaleIndex === TIME_SCALES.length - 1;
}

// Cambia el índice de escala temporal, reinicia el acumulador y refresca el HUD.
function setTimeScaleIndex(nextIndex) {
  sim.scaleIndex = Math.max(0, Math.min(TIME_SCALES.length - 1, nextIndex));
  sim.simSecondsPerRealSecond = TIME_SCALES[sim.scaleIndex];
  sim.accumulatorSec = 0;
  updateTimeHUD();
}

// Centra la cámara en el punto medio Tierra-Luna y restablece el ángulo y zoom iniciales.
function centerCameraOnEarthMoon() {
  const earth = bodies.find((b) => b.id === 'earth');
  const moon = bodies.find((b) => b.id === 'moon');
  if (earth && moon) {
    camera.x = (earth.positionAU.x + moon.positionAU.x) * 0.5;
    camera.y = (earth.positionAU.y + moon.positionAU.y) * 0.5;
    camera.z = (earth.positionAU.z + moon.positionAU.z) * 0.5;
  } else if (earth) {
    camera.x = earth.positionAU.x;
    camera.y = earth.positionAU.y;
    camera.z = earth.positionAU.z;
  }
  camera.pxPerAU = INITIAL_CAMERA.pxPerAU;
  camera.yaw = INITIAL_CAMERA.yaw;
  camera.pitch = INITIAL_CAMERA.pitch;
  updateCameraBasis();
}

// Normaliza posiciones, velocidades y aceleraciones iniciales y crea las estelas de cada cuerpo.
function initPhysicsState() {
  sim.trails.clear();
  bodies.forEach((b) => {
    b.positionAU = {
      x: b.positionAU?.x ?? 0,
      y: b.positionAU?.y ?? 0,
      z: b.positionAU?.z ?? 0
    };
    b.velocityKmS = {
      x: b.velocityKmS?.x ?? 0,
      y: b.velocityKmS?.y ?? 0,
      z: b.velocityKmS?.z ?? 0
    };
    b.accelKmS2 = { x: 0, y: 0, z: 0 };
    sim.trails.set(b.id, [{ ...b.positionAU }]);
  });
  computeAccelerations();
}

// Aplica un conjunto de efemérides ya cargado al estado del simulador y redibuja.
function applyEphemerisData(data, modeLabel) {
  if (!data || !Array.isArray(data.bodies) || data.bodies.length === 0) return false;
  bodies.splice(0, bodies.length, ...data.bodies);
  sim.epochIso = data.epoch_iso ?? null;
  sim.sourceMode = modeLabel;
  initPhysicsState();
  centerCameraOnEarthMoon();
  preloadTextures();
  updateEpochHUD();
  render();
  return true;
}

// Carga efemérides desde una URL JSON y, si falla, mantiene el respaldo de bodies.js.
async function loadEphemeris(url = './ephemeris.json', modeLabel = 'Snapshot') {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return applyEphemerisData(data, modeLabel);
  } catch (err) {
    console.warn(`Respaldo local en ${url}: ${err.message}`);
    return false;
  }
}

// Solicita al backend de Astropy una fecha y, si no está disponible, usa respaldo kepleriano.
async function loadEpochFromApi(epochIso) {
  updateEpochHUD('Consultando Astropy...');
  const base = getApiBase();
  const query = epochIso ? `?epoch=${encodeURIComponent(epochIso)}` : '';
  const ok = await loadEphemeris(`${base}/api/ephemeris${query}`, 'Astropy');
  if (ok) return true;

  const fallback = buildKeplerFallback(epochIso);
  if (fallback) {
    applyEphemerisData(fallback, 'Kepler (sin API)');
    return false;
  }
  updateEpochHUD('Fecha inválida', true);
  return false;
}

// Calcula las aceleraciones gravitatorias mutuas entre todos los pares de cuerpos.
function computeAccelerations() {
  const gConst = typeof G_KM3_KG_S2 !== 'undefined' ? G_KM3_KG_S2 : 6.67430e-20;
  const kmPerAU = typeof KM_PER_AU !== 'undefined' ? KM_PER_AU : KM_FALLBACK;

  for (let i = 0; i < bodies.length; i++) {
    bodies[i].accelKmS2.x = 0;
    bodies[i].accelKmS2.y = 0;
    bodies[i].accelKmS2.z = 0;
  }

  for (let i = 0; i < bodies.length; i++) {
    const bi = bodies[i];
    const xi = bi.positionAU.x * kmPerAU;
    const yi = bi.positionAU.y * kmPerAU;
    const zi = bi.positionAU.z * kmPerAU;

    for (let j = i + 1; j < bodies.length; j++) {
      const bj = bodies[j];
      const dx = bj.positionAU.x * kmPerAU - xi;
      const dy = bj.positionAU.y * kmPerAU - yi;
      const dz = bj.positionAU.z * kmPerAU - zi;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq === 0) continue;

      const invDist = 1 / Math.sqrt(distSq);
      const invDist3 = invDist * invDist * invDist;

      const fi = gConst * bj.massKg * invDist3;
      const fj = gConst * bi.massKg * invDist3;

      bi.accelKmS2.x += dx * fi;
      bi.accelKmS2.y += dy * fi;
      bi.accelKmS2.z += dz * fi;

      bj.accelKmS2.x -= dx * fj;
      bj.accelKmS2.y -= dy * fj;
      bj.accelKmS2.z -= dz * fj;
    }
  }
}

// Avanza posiciones y velocidades un paso dtSec con Velocity Verlet y registra estelas.
function stepVelocityVerlet(dtSec) {
  const kmPerAU = typeof KM_PER_AU !== 'undefined' ? KM_PER_AU : KM_FALLBACK;
  const halfDt = 0.5 * dtSec;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const vxHalf = b.velocityKmS.x + b.accelKmS2.x * halfDt;
    const vyHalf = b.velocityKmS.y + b.accelKmS2.y * halfDt;
    const vzHalf = b.velocityKmS.z + b.accelKmS2.z * halfDt;

    b.positionAU.x += (vxHalf * dtSec) / kmPerAU;
    b.positionAU.y += (vyHalf * dtSec) / kmPerAU;
    b.positionAU.z += (vzHalf * dtSec) / kmPerAU;

    b.velocityKmS.x = vxHalf;
    b.velocityKmS.y = vyHalf;
    b.velocityKmS.z = vzHalf;
  }

  computeAccelerations();

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    b.velocityKmS.x += b.accelKmS2.x * halfDt;
    b.velocityKmS.y += b.accelKmS2.y * halfDt;
    b.velocityKmS.z += b.accelKmS2.z * halfDt;
  }

  sim.trailTimerSec += dtSec;
  if (sim.trailTimerSec >= sim.trailSampleEverySec) {
    sim.trailTimerSec = 0;
    bodies.forEach((b) => {
      const trail = sim.trails.get(b.id);
      if (!trail) return;
      trail.push({ ...b.positionAU });
      if (trail.length > sim.trailMaxPoints) trail.shift();
    });
  }
}

// Acumula el tiempo simulado del fotograma y ejecuta sub-pasos físicos acotados.
function advanceSimulation(realDeltaSec) {
  if (!sim.running || bodies.length < 2) return;
  const clampedReal = Math.min(realDeltaSec, 0.1);
  const frameSimSec = clampedReal * sim.simSecondsPerRealSecond;
  sim.accumulatorSec += frameSimSec;

  const desiredSubstep = Math.min(
    sim.maxSubstepSec,
    Math.max(sim.minSubstepSec, sim.simSecondsPerRealSecond / 180)
  );

  let steps = 0;
  const maxStepsPerFrame = 800;
  while (sim.accumulatorSec >= desiredSubstep && steps < maxStepsPerFrame) {
    stepVelocityVerlet(desiredSubstep);
    sim.accumulatorSec -= desiredSubstep;
    steps++;
  }
}

// Desplaza y hace zoom continuo en la cámara según las flechas y las teclas I/O pulsadas.
function updateKeyboardCamera(realDeltaSec) {
  const clampedReal = Math.min(realDeltaSec, 0.1);
  const panSpeedPxPerSec = camera.arrowPanSpeedPxPerSec;
  let dxPx = 0;
  let dyPx = 0;

  if (pressedKeys.has('ArrowLeft')) dxPx += panSpeedPxPerSec * clampedReal;
  if (pressedKeys.has('ArrowRight')) dxPx -= panSpeedPxPerSec * clampedReal;
  if (pressedKeys.has('ArrowUp')) dyPx += panSpeedPxPerSec * clampedReal;
  if (pressedKeys.has('ArrowDown')) dyPx -= panSpeedPxPerSec * clampedReal;

  if (dxPx !== 0 || dyPx !== 0) {
    panCameraByScreenPixels(dxPx, dyPx);
  }

  const zoomRatePerSec = 2.4;
  let zoomFactor = 1;
  if (pressedKeys.has('KeyI')) zoomFactor *= Math.exp(zoomRatePerSec * clampedReal);
  if (pressedKeys.has('KeyO')) zoomFactor *= Math.exp(-zoomRatePerSec * clampedReal);

  if (zoomFactor !== 1) {
    camera.pxPerAU = clampZoom(camera.pxPerAU * zoomFactor);
  }
}

// Precarga en caché las texturas de los cuerpos que aún no se han descargado.
function preloadTextures() {
  bodies.forEach((body) => {
    if (!body.textureUrl || textureCache.has(body.id)) return;
    const img = new Image();
    img.onload = () => {
      textureCache.set(body.id, img);
      render();
    };
    img.onerror = () => {
      console.warn(`No se pudo cargar la textura de ${body.name}: ${body.textureUrl}`);
    };
    img.src = body.textureUrl;
  });
}

// Ajusta el tamaño interno del canvas al DPR de la pantalla y redibuja.
function resize() {
  syncDesktopControls();
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  width = rect.width;
  height = rect.height;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render();
}

// Proyecta un vector 3D en UA usando la matriz/base ortonormal de la cámara.
function project3DToScreen(pos) {
  const rel = {
    x: pos.x - camera.x,
    y: pos.y - camera.y,
    z: pos.z - camera.z
  };
  const camX = dot3(rel, camera.basis.right);
  const camY = dot3(rel, camera.basis.up);
  const camZ = dot3(rel, camera.basis.forward);
  return {
    x: width / 2 + camX * camera.pxPerAU,
    y: height / 2 - camY * camera.pxPerAU,
    depth: camZ
  };
}

// Limita el nivel de zoom dentro del rango permitido por la cámara.
function clampZoom(val) {
  return Math.min(camera.maxPxPerAU, Math.max(camera.minPxPerAU, val));
}

// Actualiza el indicador superior con el ancho visible en UA o km.
function formatReadout() {
  const kmPerAU = typeof KM_PER_AU !== 'undefined' ? KM_PER_AU : KM_FALLBACK;
  const visibleAU = width / camera.pxPerAU;
  const visibleKm = visibleAU * kmPerAU;
  if (visibleAU >= 0.1) {
    readout.textContent = `Ancho: ${visibleAU.toFixed(2)} UA`;
  } else if (visibleKm >= 1000) {
    readout.textContent = `Ancho: ${Math.round(visibleKm).toLocaleString('es-ES')} km`;
  } else {
    readout.textContent = `Ancho: ${visibleKm.toFixed(1)} km`;
  }
}

// Devuelve el color RGBA de estela asignado a cada cuerpo celeste.
function getTrailColor(id) {
  if (id === 'sun') return 'rgba(245, 158, 11, 0.25)';
  if (id === 'moon') return 'rgba(156, 163, 175, 0.35)';
  return 'rgba(59, 130, 246, 0.30)';
}

// Dibuja un indicador tridimensional de ejes X, Y, Z en la esquina inferior derecha.
function drawOrientationGizmo() {
  const boxSize = 68;
  const margin = 14;
  const cx = width - boxSize / 2 - margin;
  const cy = height - boxSize / 2 - margin;
  const axisLen = 22;

  const axes = [
    { dir: { x: 1, y: 0, z: 0 }, color: '#f87171', label: 'X' },
    { dir: { x: 0, y: 1, z: 0 }, color: '#4ade80', label: 'Y' },
    { dir: { x: 0, y: 0, z: 1 }, color: '#60a5fa', label: 'Z' }
  ].map((axis) => ({
    ...axis,
    sx: dot3(axis.dir, camera.basis.right),
    sy: dot3(axis.dir, camera.basis.up),
    depth: dot3(axis.dir, camera.basis.forward)
  }));

  axes.sort((a, b) => a.depth - b.depth);

  ctx.save();
  ctx.fillStyle = 'rgba(9, 13, 24, 0.72)';
  ctx.strokeStyle = 'rgba(42, 57, 94, 0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(cx - boxSize / 2, cy - boxSize / 2, boxSize, boxSize, 8);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 10px system-ui,sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  axes.forEach((axis) => {
    const ex = cx + axis.sx * axisLen;
    const ey = cy - axis.sy * axisLen;
    ctx.strokeStyle = axis.color;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.fillStyle = axis.color;
    ctx.fillText(axis.label, cx + axis.sx * (axisLen + 8), cy - axis.sy * (axisLen + 8));
  });

  ctx.fillStyle = '#e6ecf5';
  ctx.beginPath();
  ctx.arc(cx, cy, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Dibuja las trayectorias acumuladas de todos los cuerpos en pantalla.
function drawTrails() {
  bodies.forEach((body) => {
    const trail = sim.trails.get(body.id);
    if (!trail || trail.length < 2) return;

    ctx.save();
    ctx.strokeStyle = getTrailColor(body.id);
    ctx.lineWidth = body.id === 'sun' ? 1 : 1.25;
    ctx.beginPath();
    trail.forEach((pt, idx) => {
      const p = project3DToScreen(pt);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
  });
}

// Dibuja un cuerpo como esfera recortada con textura (o fallback) y sombreado/resplandor.
function drawTexturedSphere(body, screenPos, radiusPx) {
  if (body.id === 'sun') {
    const glow = ctx.createRadialGradient(
      screenPos.x,
      screenPos.y,
      radiusPx * 0.6,
      screenPos.x,
      screenPos.y,
      radiusPx * 1.9
    );
    glow.addColorStop(0, 'rgba(251, 191, 36, 0.32)');
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(screenPos.x, screenPos.y, radiusPx * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(screenPos.x, screenPos.y, radiusPx, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const img = textureCache.get(body.id);
  if (img) {
    const drawW = radiusPx * 2.4;
    const drawH = radiusPx * 2;
    ctx.drawImage(
      img,
      screenPos.x - drawW / 2,
      screenPos.y - drawH / 2,
      drawW,
      drawH
    );
  } else {
    ctx.fillStyle = body.colorFallback;
    ctx.fillRect(screenPos.x - radiusPx, screenPos.y - radiusPx, radiusPx * 2, radiusPx * 2);
  }

  if (body.id !== 'sun') {
    const grad = ctx.createRadialGradient(
      screenPos.x - radiusPx * 0.35,
      screenPos.y - radiusPx * 0.35,
      radiusPx * 0.1,
      screenPos.x,
      screenPos.y,
      radiusPx
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.18)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(screenPos.x - radiusPx, screenPos.y - radiusPx, radiusPx * 2, radiusPx * 2);
  }

  ctx.restore();
}

// Limpia el lienzo y dibuja las estelas, los cuerpos ordenados por profundidad, el gizmo 3D y la escala.
function render() {
  if (!width || !height) return;
  ctx.clearRect(0, 0, width, height);

  drawTrails();

  const projected = bodies.map((body) => ({
    body,
    screen: project3DToScreen(body.positionAU)
  }));
  projected.sort((a, b) => a.screen.depth - b.screen.depth);

  projected.forEach(({ body, screen }) => {
    const rawRadiusPx = body.radiusAU * camera.pxPerAU;
    const radiusPx = Math.max(2.5, rawRadiusPx);

    drawTexturedSphere(body, screen, radiusPx);

    ctx.fillStyle = '#9db2d8';
    ctx.font = '11px system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(body.name, screen.x, screen.y + radiusPx + 14);
  });

  drawOrientationGizmo();
  formatReadout();
}

// Bucle principal de animación: actualiza cámara, física y renderizado en cada fotograma.
function loop(now) {
  const realDeltaSec = (now - lastFrameTime) / 1000;
  lastFrameTime = now;
  updateKeyboardCamera(realDeltaSec);
  advanceSimulation(realDeltaSec);
  render();
  requestAnimationFrame(loop);
}

// Calcula la distancia euclídea entre los dos punteros activos durante un pellizco.
function getPinchDistance() {
  const pts = Array.from(pointers.values());
  const dx = pts[0].x - pts[1].x;
  const dy = pts[0].y - pts[1].y;
  return Math.hypot(dx, dy);
}

// Indica si el elemento enfocado acepta escritura de texto para no interceptar atajos.
function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

// Limpia un puntero al soltarse o cancelarse y resetea el estado del pellizco.
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) lastPinchDist = null;
}

// Inicializa la escena probando el API de Astropy, luego ephemeris.json y por último Kepler.
async function bootstrapEphemeris() {
  const apiOk = await loadEpochFromApi();
  if (apiOk) return;
  const snapOk = await loadEphemeris('./ephemeris.json', 'Snapshot');
  if (snapOk) return;
  const fallback = buildKeplerFallback();
  if (fallback) applyEphemerisData(fallback, 'Kepler (sin API)');
}

btnExtraMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  setExtraMenuOpen(extraMenu.hidden);
});

extraMenu.addEventListener('click', (e) => {
  e.stopPropagation();
});

document.addEventListener('click', () => {
  if (!extraMenu.hidden) setExtraMenuOpen(false);
});

arrowSpeedRange.addEventListener('input', () => {
  if (!isDesktopEnvironment()) return;
  setArrowPanSpeed(Number(arrowSpeedRange.value));
});

btnClearTrails.addEventListener('click', () => {
  clearTrails();
  setExtraMenuOpen(false);
});

btnEpochGo.addEventListener('click', () => {
  if (!epochInput.value) return;
  loadEpochFromApi(epochInput.value);
});

btnEpochNow.addEventListener('click', () => {
  loadEpochFromApi();
});

epochInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    btnEpochGo.click();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !extraMenu.hidden) {
    setExtraMenuOpen(false);
    return;
  }
  if (isTypingTarget(e.target)) return;
  const tracked = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyI', 'KeyO'];
  if (tracked.includes(e.code)) {
    e.preventDefault();
    pressedKeys.add(e.code);
  }
});

window.addEventListener('keyup', (e) => {
  pressedKeys.delete(e.code);
});

window.addEventListener('blur', () => {
  pressedKeys.clear();
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

canvas.addEventListener('pointerdown', (e) => {
  if (!extraMenu.hidden) setExtraMenuOpen(false);
  canvas.setPointerCapture(e.pointerId);
  const mode = e.pointerType === 'touch' || e.button === 2 ? 'rotate' : 'pan';
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, mode });
  if (pointers.size === 2) {
    lastPinchDist = getPinchDistance();
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  const curr = { x: e.clientX, y: e.clientY, mode: prev.mode };
  pointers.set(e.pointerId, curr);

  if (pointers.size === 1) {
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    if (curr.mode === 'rotate') {
      const rotSpeed = 0.0065;
      camera.yaw -= dx * rotSpeed;
      camera.pitch = Math.max(-camera.maxPitch, Math.min(camera.maxPitch, camera.pitch + dy * rotSpeed));
      updateCameraBasis();
    } else {
      panCameraByScreenPixels(dx, dy);
    }
  } else if (pointers.size === 2) {
    const dist = getPinchDistance();
    if (lastPinchDist) {
      const factor = dist / lastPinchDist;
      camera.pxPerAU = clampZoom(camera.pxPerAU * factor);
    }
    lastPinchDist = dist;
  }
});

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.18 : 0.85;
  camera.pxPerAU = clampZoom(camera.pxPerAU * factor);
}, { passive: false });

btnPause.addEventListener('click', () => {
  sim.running = !sim.running;
  updateTimeHUD();
});

btnSlower.addEventListener('click', () => {
  setTimeScaleIndex(sim.scaleIndex - 1);
});

btnFaster.addEventListener('click', () => {
  setTimeScaleIndex(sim.scaleIndex + 1);
});

document.getElementById('btn-zoom-in').addEventListener('click', () => {
  camera.pxPerAU = clampZoom(camera.pxPerAU * 1.5);
});

document.getElementById('btn-zoom-out').addEventListener('click', () => {
  camera.pxPerAU = clampZoom(camera.pxPerAU / 1.5);
});

document.getElementById('btn-reset').addEventListener('click', () => {
  centerCameraOnEarthMoon();
});

window.addEventListener('resize', resize);
updateCameraBasis();
loadArrowPanSpeed();
updateTimeHUD();
initPhysicsState();
preloadTextures();
resize();
bootstrapEphemeris();
requestAnimationFrame(loop);