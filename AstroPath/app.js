// Estado base
const canvas = document.getElementById('space-canvas');
const ctx = canvas.getContext('2d');
const readout = document.getElementById('scale-readout');
const KM_FALLBACK = 149597870.7;
const bodies = typeof CELESTIAL_BODIES !== 'undefined' ? CELESTIAL_BODIES : [];

const camera = {
  x: 0.00128,
  y: 0,
  z: 0,
  pxPerAU: 110000,
  minPxPerAU: 0.5,
  maxPxPerAU: 5000000
};

// Simulación física
const sim = {
  running: true,
  simSecondsPerRealSecond: 86400 * 2, // 2 días por segundo real
  fixedSubstepSec: 120,
  accumulatorSec: 0,
  trailMaxPoints: 240,
  trailSampleEverySec: 3600 * 3,
  trailTimerSec: 0,
  trails: new Map()
};

const pointers = new Map();
const textureCache = new Map();
let lastPinchDist = null;
let width = 0;
let height = 0;
let lastFrameTime = performance.now();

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

  // 1) Media actualización de velocidad + actualización de posición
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

  // 2) Nueva aceleración en las posiciones actualizadas
  computeAccelerations();

  // 3) Completar velocidad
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

  let steps = 0;
  const maxStepsPerFrame = 400;
  while (sim.accumulatorSec >= sim.fixedSubstepSec && steps < maxStepsPerFrame) {
    stepVelocityVerlet(sim.fixedSubstepSec);
    sim.accumulatorSec -= sim.fixedSubstepSec;
    steps++;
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

  // Sombreado esférico básico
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

  // Eje de referencia
  const origin = project3DToScreen({ x: 0, y: 0, z: 0 });
  ctx.strokeStyle = '#1b2742';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, origin.y);
  ctx.lineTo(width, origin.y);
  ctx.stroke();

  drawTrails();

  // Ordenar por profundidad Z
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
initPhysicsState();
preloadTextures();
resize();
requestAnimationFrame(loop);