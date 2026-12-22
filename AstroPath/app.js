const canvas = document.getElementById('space-canvas');
const ctx = canvas.getContext('2d');
const readout = document.getElementById('scale-readout');
const timeReadout = document.getElementById('time-readout');
const btnPause = document.getElementById('btn-time-pause');
const btnSlower = document.getElementById('btn-time-slower');
const btnFaster = document.getElementById('btn-time-faster');

const KM_FALLBACK = 149597870.7;
const bodies = typeof CELESTIAL_BODIES !== 'undefined' ? CELESTIAL_BODIES : [];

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

const camera = {
  x: 0.00128,
  y: 0,
  z: 0,
  pxPerAU: 110000,
  minPxPerAU: 0.5,
  maxPxPerAU: 5000000
};

const sim = {
  running: true,
  scaleIndex: 4,
  simSecondsPerRealSecond: 86400 * 2,
  fixedSubstepSec: 120,
  accumulatorSec: 0,
  trailMaxPoints: 240,
  trailSampleEverySec: 3600 * 3,
  trailTimerSec: 0,
  trails: new Map()
};

const pointers = new Map();
const pressedKeys = new Set();
const textureCache = new Map();
let lastPinchDist = null;
let width = 0;
let height = 0;
let lastFrameTime = performance.now();

function formatDurationPerSec(sec) {
  if (sec === 0) return '0 s/s';
  if (sec < 60) return `${sec} s/s`;
  if (sec < 3600) return `${(sec / 60).toFixed(sec % 60 === 0 ? 0 : 1)} min/s`;
  if (sec < 86400) return `${(sec / 3600).toFixed(sec % 3600 === 0 ? 0 : 1)} h/s`;
  const days = sec / 86400;
  return `${Number.isInteger(days) ? days : days.toFixed(1)} d/s`;
}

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
  btnSlower.disabled = !sim.running && sim.scaleIndex === 0 ? false : sim.scaleIndex === 0;
  btnFaster.disabled = sim.scaleIndex === TIME_SCALES.length - 1;
}

function setTimeScaleIndex(nextIndex) {
  sim.scaleIndex = Math.max(0, Math.min(TIME_SCALES.length - 1, nextIndex));
  sim.simSecondsPerRealSecond = TIME_SCALES[sim.scaleIndex];
  sim.accumulatorSec = 0;
  updateTimeHUD();
}

function initPhysicsState() {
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

function advanceSimulation(realDeltaSec) {
  if (!sim.running || bodies.length < 2) return;
  const clampedReal = Math.min(realDeltaSec, 0.1);
  sim.accumulatorSec += clampedReal * sim.simSecondsPerRealSecond;

  const dynamicSubstep = Math.max(
    sim.fixedSubstepSec,
    sim.simSecondsPerRealSecond / 120
  );
  let steps = 0;
  const maxStepsPerFrame = 400;
  while (sim.accumulatorSec >= dynamicSubstep && steps < maxStepsPerFrame) {
    stepVelocityVerlet(dynamicSubstep);
    sim.accumulatorSec -= dynamicSubstep;
    steps++;
  }
}

function updateKeyboardCamera(realDeltaSec) {
  const clampedReal = Math.min(realDeltaSec, 0.1);
  const panSpeedPxPerSec = 420;
  let dxPx = 0;
  let dyPx = 0;

  if (pressedKeys.has('ArrowLeft')) dxPx -= panSpeedPxPerSec * clampedReal;
  if (pressedKeys.has('ArrowRight')) dxPx += panSpeedPxPerSec * clampedReal;
  if (pressedKeys.has('ArrowUp')) dyPx -= panSpeedPxPerSec * clampedReal;
  if (pressedKeys.has('ArrowDown')) dyPx += panSpeedPxPerSec * clampedReal;

  if (dxPx !== 0 || dyPx !== 0) {
    camera.x += dxPx / camera.pxPerAU;
    camera.y -= dyPx / camera.pxPerAU;
  }

  const zoomRatePerSec = 2.4;
  let zoomFactor = 1;
  if (pressedKeys.has('KeyI')) zoomFactor *= Math.exp(zoomRatePerSec * clampedReal);
  if (pressedKeys.has('KeyO')) zoomFactor *= Math.exp(-zoomRatePerSec * clampedReal);

  if (zoomFactor !== 1) {
    camera.pxPerAU = clampZoom(camera.pxPerAU * zoomFactor);
  }
}

function preloadTextures() {
  bodies.forEach((body) => {
    if (!body.textureUrl) return;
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

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  width = rect.width;
  height = rect.height;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render();
}

function project3DToScreen(pos) {
  const rx = pos.x - camera.x;
  const ry = pos.y - camera.y;
  const rz = pos.z - camera.z;
  return {
    x: width / 2 + rx * camera.pxPerAU,
    y: height / 2 - ry * camera.pxPerAU,
    depth: rz
  };
}

function clampZoom(val) {
  return Math.min(camera.maxPxPerAU, Math.max(camera.minPxPerAU, val));
}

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

function drawTrails() {
  bodies.forEach((body) => {
    const trail = sim.trails.get(body.id);
    if (!trail || trail.length < 2) return;

    ctx.save();
    ctx.strokeStyle = body.id === 'moon' ? 'rgba(156, 163, 175, 0.35)' : 'rgba(59, 130, 246, 0.25)';
    ctx.lineWidth = 1.25;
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

function drawTexturedSphere(body, screenPos, radiusPx) {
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

  ctx.restore();
}

function render() {
  if (!width || !height) return;
  ctx.clearRect(0, 0, width, height);

  const origin = project3DToScreen({ x: 0, y: 0, z: 0 });
  ctx.strokeStyle = '#1b2742';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, origin.y);
  ctx.lineTo(width, origin.y);
  ctx.stroke();

  drawTrails();

  const sorted = [...bodies].sort((a, b) => a.positionAU.z - b.positionAU.z);

  sorted.forEach((body) => {
    const p = project3DToScreen(body.positionAU);
    const rawRadiusPx = body.radiusAU * camera.pxPerAU;
    const radiusPx = Math.max(2.5, rawRadiusPx);

    drawTexturedSphere(body, p, radiusPx);

    ctx.fillStyle = '#9db2d8';
    ctx.font = '11px system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(body.name, p.x, p.y + radiusPx + 14);
  });

  formatReadout();
}

function loop(now) {
  const realDeltaSec = (now - lastFrameTime) / 1000;
  lastFrameTime = now;
  updateKeyboardCamera(realDeltaSec);
  advanceSimulation(realDeltaSec);
  render();
  requestAnimationFrame(loop);
}

function getPinchDistance() {
  const pts = Array.from(pointers.values());
  const dx = pts[0].x - pts[1].x;
  const dy = pts[0].y - pts[1].y;
  return Math.hypot(dx, dy);
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

window.addEventListener('keydown', (e) => {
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

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    lastPinchDist = getPinchDistance();
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  const curr = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, curr);

  if (pointers.size === 1) {
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    camera.x -= dx / camera.pxPerAU;
    camera.y += dy / camera.pxPerAU;
  } else if (pointers.size === 2) {
    const dist = getPinchDistance();
    if (lastPinchDist) {
      const factor = dist / lastPinchDist;
      camera.pxPerAU = clampZoom(camera.pxPerAU * factor);
    }
    lastPinchDist = dist;
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) lastPinchDist = null;
}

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
  camera.x = 0.00128;
  camera.y = 0;
  camera.z = 0;
  camera.pxPerAU = 110000;
});

window.addEventListener('resize', resize);
updateTimeHUD();
initPhysicsState();
preloadTextures();
resize();
requestAnimationFrame(loop);