# GalaxiasAstropy

Una pequeña investigación (***Sobre la mente del universo***) basada en la naturaleza del universo y profundización acerca de algunos de sus misterios.
Se basa en un repositorio de herramientas y visualizaciones astronómicas basadas en simulación física en el navegador y efemérides de alta precisión con **Astropy**.

---

## AstroLens

**AstroLens** es una aplicación web interactiva diseñada para calcular, visualizar y explorar distancias astronómicas, proporciones reales y dinámica gravitatoria de **3 cuerpos (Sol, Tierra y Luna)** en un entorno unificado para móvil y escritorio.

### Características destacadas

* **Despliegue reproducible sin dependencias en el host:** Empaquetado mediante `Dockerfile` y `docker-compose.yml` para que el usuario no tenga que instalar Python ni `astropy` en su equipo (las dependencias se resuelven una sola vez dentro del contenedor).
* **Paridad visual y funcional móvil/escritorio:** Interfaz *mobile-first* encuadrada en un contenedor centrado en pantallas pequeñas y adaptable a pantalla completa en escritorio, manteniendo los mismos gestos y controles en ambos entornos.
* **Escala física real en 3D con álgebra lineal:** Coordenadas cartesianas `(x, y, z)` en Unidades Astronómicas (**UA**), matriz de rotación $3 \times 3$ con vectores base ortonormales (`right`, `up`, `forward`), gizmo orientativo `X/Y/Z` en la esquina inferior derecha y conversión automática del indicador superior entre **UA** y **km**.
* **Simulación gravitatoria N-cuerpos:** Integrador numérico **Velocity Verlet** con sub-pasos adaptables acotados para mantener estable la órbita del sistema Sol–Tierra–Luna y estelas orbitales en tiempo real (con opción de limpiarlas desde el menú `⋯`).
* **Texturas realistas con respaldo automático:** Carga de mapas equirrectangulares locales (`sun_2k.jpg`, `earth_2k.jpg`, `moon_2k.jpg`) con sombreado esférico, resplandor solar y color de respaldo (`colorFallback`) si falta alguna textura.
* **Control temporal preciso:** Barra dedicada para pausar/reanudar el tiempo (`0 s/s` / `0×`) y ajustar la velocidad de simulación desde tiempo real (`1×`) hasta `30 d/s` (`2.592.000×`), mostrando tanto la tasa legible como el multiplicador exacto.
* **Selector de fecha y cadena de respaldo resiliente:**
  * Modo dinámico en vivo mediante `server.py` (endpoint `/api/ephemeris?epoch=...`).
  * Modo *snapshot* estático mediante `ephemeris.json` generado con `generate_ephemeris.py`.
  * Respaldo kepleriano automático en el navegador (`Kepler (sin API)`) si el servidor Python no está disponible, permitiendo seguir cambiando de fecha sin errores.
* **Controles unificados (táctil, ratón y teclado):**
  * **Móvil / Táctil:** Deslizar con 1 dedo para rotar la cámara 3D y pellizcar con 2 dedos para hacer zoom.
  * **Ordenador / Ratón:** Clic derecho + arrastrar para rotar en 3D, clic izquierdo + arrastrar para desplazar el objetivo y rueda para hacer zoom.
  * **Teclado:** Flechas (`←` `↑` `→` `↓`) para desplazar la cámara (con deslizador de velocidad en el menú `⋯` exclusivo para PC) y teclas `I` / `O` para acercar y alejar el zoom de forma continua.

---

### Estructura del proyecto

```text
AstroLens/
├── Dockerfile              # Imagen base con Python + Astropy y servidor en el puerto 8000
├── docker-compose.yml      # Orquestación local del contenedor (opcional)
├── requirements.txt        # Dependencias Python empaquetadas en la imagen
├── .dockerignore           # Exclusiones para mantener builds limpios y ligeros
├── index.html              # Estructura del visor, marco adaptable y HUD
├── styles.css              # Estilos mobile-first, vista completa en PC y menú extra
├── bodies.js               # Constantes físicas y base de datos base (Sol, Tierra, Luna)
├── app.js                  # Motor 3D (vectores/matrices), física Verlet, API y controles
├── generate_ephemeris.py   # Script para generar un snapshot estático (ephemeris.json)
├── server.py               # Micro-servidor HTTP con Astropy para efemérides en vivo
└── assets/
    ├── sun_2k.jpg          # Textura equirrectangular del Sol (2:1)
    ├── earth_2k.jpg        # Textura equirrectangular de la Tierra (2:1)
    └── moon_2k.jpg         # Textura equirrectangular de la Luna (2:1)
```

---

### Instalación y despliegue

#### 1. Clonar el repositorio

```bash
git clone https://github.com/StefiBad/GalaxiasAstropy
cd GalaxiasAstropy/AstroLens
```

#### 2. Verificar las texturas en `assets/`

Asegúrate de que existan los tres mapas en proyección equirrectangular (`2:1`) dentro de `AstroLens/assets/`:
* `assets/sun_2k.jpg`
* `assets/earth_2k.jpg`
* `assets/moon_2k.jpg`

#### 3. Opción recomendada: Docker (sin instalar Python ni Astropy en tu PC)

Solo necesitas **Docker** (y Docker Compose). Todo el entorno de Python y `astropy` se construye e aísla dentro del contenedor:

```bash
docker compose up -d --build
```

*(Alternativa sin Compose: `docker build -t astrolens . && docker run -d -p 8000:8000 --name astrolens astrolens`.)*

* **Ordenador:** `http://localhost:8000`
* **Móvil o tablet (misma red Wi-Fi):** `http://<IP-LOCAL-DEL-PC>:8000`

> **Nota sobre `docker-compose.yml`:** si aún no has generado `ephemeris.json`, omite o comenta el montaje de volumen `./ephemeris.json:/app/ephemeris.json:ro` para evitar que Docker cree un directorio vacío con ese nombre.

#### 4. Opción alternativa: Ejecución nativa (solo si prefieres no usar Docker)

* **Requisitos:** navegador moderno, **Python 3.10+** y `pip install astropy` (opcional si solo usas el respaldo kepleriano).
* **Servidor en vivo:** `python3 server.py`
* **Modo estático / snapshot:** `python3 generate_ephemeris.py` (opcional) y `python3 -m http.server 8000`.

---

### Uso

1. Abre **AstroLens** en tu navegador (`localhost:8000` o la IP local en la misma red).
2. Observa la etiqueta de época (`Astropy`, `Snapshot` o `Kepler (sin API)`) para saber el origen de las coordenadas.
3. Escribe o selecciona una fecha/hora en el selector superior y pulsa **Ir** (o **Hoy** para volver al instante actual).
4. Combina rotación 3D, zoom y control temporal para inspeccionar la mecánica orbital.

---

### Controles rápidos

| Acción | Móvil / Táctil | Ordenador / Teclado |
| :--- | :--- | :--- |
| **Rotar cámara 3D** | Deslizar con 1 dedo | Clic derecho + arrastrar |
| **Desplazar objetivo** | Botón `Centrar` / menú `⋯` | Clic izquierdo + arrastrar o flechas `←` `↑` `→` `↓` |
| **Hacer zoom** | Pellizco con 2 dedos / botones `-` y `+` | Rueda del ratón, teclas `I` (acercar) / `O` (alejar) o botones `-` y `+` |
| **Velocidad de flechas** | No disponible (oculto en móvil) | Menú `⋯` → `Velocidad flechas` (solo PC) |
| **Limpiar estelas** | Menú `⋯` → `Limpiar estelas` | Menú `⋯` → `Limpiar estelas` |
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