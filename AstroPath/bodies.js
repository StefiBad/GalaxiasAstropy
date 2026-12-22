// Constantes físicas
const KM_PER_AU = 149597870.7;
const G_KM3_KG_S2 = 6.67430e-20;
const AU_PER_KM = 1 / KM_PER_AU;

// Base de datos de cuerpos 3D (posición en UA, velocidad en km/s)
const CELESTIAL_BODIES = [
  {
    id: 'earth',
    name: 'Tierra',
    massKg: 5.97219e24,
    radiusKm: 6371.0,
    radiusAU: 6371.0 / KM_PER_AU,
    positionAU: { x: 0, y: 0, z: 0 },
    velocityKmS: { x: 0, y: -0.0124, z: 0 },
    colorFallback: '#3b82f6',
    textureUrl: './assets/earth_2k.jpg',
    rotationY: 0
  },
  {
    id: 'moon',
    name: 'Luna',
    massKg: 7.347673e22,
    radiusKm: 1737.4,
    radiusAU: 1737.4 / KM_PER_AU,
    positionAU: { x: 384400 / KM_PER_AU, y: 0, z: 0 },
    velocityKmS: { x: 0, y: 1.01, z: 0 },
    colorFallback: '#9ca3af',
    textureUrl: './assets/moon_2k.jpg',
    rotationY: 0
  }
];