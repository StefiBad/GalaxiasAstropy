# GalaxiasAstropy

Una pequeña investigación (***Sobre la mente del universo***) basada en la naturaleza del universo y profundización acerca de algunos de sus misterios.
Se basa en un repositorio de herramientas y visualizaciones astronómicas basadas en simulación física en el navegador y efemérides de alta precisión con **Astropy**.

---

## AstroLens

**AstroLens** es una aplicación web interactiva diseñada para calcular, visualizar y explorar distancias astronómicas, proporciones reales y dinámica gravitatoria de **3 cuerpos (Sol, Tierra y Luna)** en un entorno unificado para móvil y escritorio.

### Características destacadas

* **Paridad visual y funcional móvil/escritorio:** Interfaz *mobile-first* encuadrada en un contenedor centrado (`430px`) en pantallas grandes para evitar deformaciones de diseño y mantener los mismos gestos y controles en ambos entornos.
* **Escala física real en 3D:** Coordenadas cartesianas `(x, y, z)` en Unidades Astronómicas (**UA**), radios reales en UA y conversión automática del indicador superior entre **UA** y **km** según el nivel de zoom.
* **Simulación gravitatoria N-cuerpos:** Integrador numérico **Velocity Verlet** con sub-pasos adaptables acotados para mantener estable la órbita del sistema Sol–Tierra–Luna y estelas orbitales en tiempo real.
* **Texturas realistas con respaldo automático:** Carga de mapas equirrectangulares locales (`sun_2k.jpg`, `earth_2k.jpg`, `moon_2k.jpg`) con sombreado esférico, resplandor solar y color de respaldo (`colorFallback`) si falta alguna textura.
* **Control temporal preciso:** Barra dedicada para pausar/reanudar el tiempo (`0 s/s` / `0×`) y ajustar la velocidad de simulación desde tiempo real (`1×`) hasta `30 d/s` (`2.592.000×`), mostrando tanto la tasa legible como el multiplicador exacto.
* **Selector de fecha y efemérides reales con Astropy:**
  * Modo dinámico en vivo mediante `server.py` (endpoint `/api/ephemeris?epoch=...`).
  * Modo *snapshot* estático mediante `ephemeris.json` generado con `generate_ephemeris.py`.
  * Respaldo kepleriano automático en el navegador (`Kepler (sin API)`) si el servidor Python no está disponible, permitiendo seguir cambiando de fecha sin errores.
* **Controles unificados (táctil, ratón y teclado):**
  * **Móvil / Táctil:** Arrastrar con 1 dedo para mover la cámara y pellizcar con 2 dedos para hacer zoom.
  * **Ordenador / Ratón:** Arrastrar con clic y usar la rueda para hacer zoom.
  * **Teclado (estilo Roblox):** Flechas (`←` `↑` `→` `↓`) para desplazar la cámara y teclas `I` / `O` para acercar y alejar el zoom de forma continua.

---

### Estructura del proyecto

```text
AstroLens/
├── index.html              # Estructura del visor, marco móvil y HUD
├── styles.css              # Estilos mobile-first y contenedor centrado en escritorio
├── bodies.js               # Constantes físicas y base de datos base (Sol, Tierra, Luna)
├── app.js                  # Motor de cámara, renderizado en canvas, física y controles
├── generate_ephemeris.py   # Script para generar un snapshot estático (ephemeris.json)
├── server.py               # Micro-servidor HTTP con Astropy para efemérides en vivo
└── assets/
    ├── sun_2k.jpg          # Textura equirrectangular del Sol (2:1)
    ├── earth_2k.jpg        # Textura equirrectangular de la Tierra (2:1)
    └── moon_2k.jpg         # Textura equirrectangular de la Luna (2:1)
```

---

### Instalación

#### 1. Requisitos previos
* Un navegador web moderno (Chrome, Firefox, Edge o Safari).
* **Python 3.10+** (necesario para servir archivos en local y para usar Astropy).
* Librería **Astropy** (opcional si solo quieres usar el modo estático con respaldo kepleriano, obligatoria para efemérides reales):

```bash
pip install astropy
```

#### 2. Descargar o clonar el repositorio
```bash
git clone <https://github.com/StefiBad/GalaxiasAstropy>
cd GalaxiasAstropy/AstroLens
```

#### 3. Añadir las texturas en `assets/`
Asegúrate de crear la carpeta `assets/` dentro de `AstroLens/` y guardar los tres mapas en proyección equirrectangular (`2:1`) con estos nombres exactos:
* `assets/sun_2k.jpg`
* `assets/earth_2k.jpg`
* `assets/moon_2k.jpg`

---

### Uso

Puedes ejecutar **AstroLens** de dos formas según necesites efemérides reales en vivo o un despliegue estático:

#### Opción A: Modo dinámico con Astropy en vivo (Recomendado en local)
Inicia el micro-servidor que entrega tanto la web como el endpoint `/api/ephemeris`:

```bash
cd AstroLens
python3 server.py
```

Abre en tu navegador:
* **Ordenador:** `http://localhost:8000`
* **Móvil (misma red Wi-Fi):** `http://<IP-LOCAL-DEL-PC>:8000`

Desde la barra superior de fechas puedes elegir cualquier fecha y hora UTC, pulsar **Ir** para consultar Astropy en tiempo real, o **Hoy** para volver al instante actual.

#### Opción B: Modo estático (Snapshot o GitHub Pages)
1. *(Opcional)* Genera un snapshot con la fecha actual usando Astropy:
   ```bash
   python3 generate_ephemeris.py
   ```
   Esto creará `ephemeris.json` en la carpeta `AstroLens/`.
2. Sirve los archivos con un servidor estático:
   ```bash
   python3 -m http.server 8000
   ```
3. Abre `http://localhost:8000`. La app cargará `ephemeris.json` si existe; si cambias de fecha manualmente en este modo sin `server.py`, usará automáticamente el respaldo kepleriano integrado.

---

### Controles rápidos

| Acción | Móvil / Táctil | Ordenador / Teclado |
| :--- | :--- | :--- |
| **Mover cámara** | Arrastrar con 1 dedo | Arrastrar con ratón o flechas `←` `↑` `→` `↓` |
| **Hacer zoom** | Pellizco con 2 dedos / botones `-` y `+` | Rueda del ratón, teclas `I` (acercar) / `O` (alejar) o botones `-` y `+` |
| **Centrar en Tierra–Luna** | Botón `Centrar` | Botón `Centrar` |
| **Control de tiempo** | Botones `Pausa`, `-` y `+` | Botones `Pausa`, `-` y `+` |
| **Cambiar fecha** | Selector de fecha + `Ir` / `Hoy` | Selector de fecha + `Ir` / `Hoy` (o tecla `Enter`) |

### Notas técnicas
* Si en algún entorno necesitas apuntar el frontend a otra URL de backend de Astropy sin modificar el código fuente, puedes configurarlo desde la consola del navegador:
  ```js
  localStorage.setItem('astro_api_base', 'http://127.0.0.1:8000');
  ```
* Para volver al comportamiento por defecto (mismo origen), ejecuta:
  ```js
  localStorage.removeItem('astro_api_base');
  ```