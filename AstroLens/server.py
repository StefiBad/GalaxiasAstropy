import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
from astropy.coordinates import get_body_barycentric_posvel
from astropy.time import Time
import astropy.units as u

KM_PER_AU = 149597870.7
BODIES_META = [
    ("sun", "Sol", 1.98847e30, 696340.0, "#f59e0b", "./assets/sun_2k.jpg"),
    ("earth", "Tierra", 5.97219e24, 6371.0, "#3b82f6", "./assets/earth_2k.jpg"),
    ("moon", "Luna", 7.347673e22, 1737.4, "#9ca3af", "./assets/moon_2k.jpg"),
]


def build_ephemeris(epoch_str: str | None) -> dict:
    t = Time(epoch_str) if epoch_str else Time.now()
    bodies = []
    for body_id, name, mass_kg, radius_km, color, tex in BODIES_META:
        pos, vel = get_body_barycentric_posvel(body_id, t)
        bodies.append({
            "id": body_id,
            "name": name,
            "massKg": mass_kg,
            "radiusKm": radius_km,
            "radiusAU": radius_km / KM_PER_AU,
            "positionAU": {
                "x": float(pos.x.to_value(u.au)),
                "y": float(pos.y.to_value(u.au)),
                "z": float(pos.z.to_value(u.au)),
            },
            "velocityKmS": {
                "x": float(vel.x.to_value(u.km / u.s)),
                "y": float(vel.y.to_value(u.km / u.s)),
                "z": float(vel.z.to_value(u.km / u.s)),
            },
            "colorFallback": color,
            "textureUrl": tex,
            "rotationY": 0,
        })
    return {"epoch_iso": t.iso, "bodies": bodies}


class AstroHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/ephemeris":
            params = parse_qs(parsed.query)
            epoch = params.get("epoch", [None])[0]
            try:
                payload = build_ephemeris(epoch)
            except Exception as exc:
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(exc)}).encode("utf-8"))
                return

            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        # Servir archivos estáticos desde AstroPath sin salir del directorio
        rel = parsed.path.lstrip("/") or "index.html"
        from pathlib import Path
        base = Path(__file__).resolve().parent
        target = (base / rel).resolve()
        if not str(target).startswith(str(base)) or not target.is_file():
            self.send_error(404)
            return

        mime_map = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
        }
        ctype = mime_map.get(target.suffix.lower(), "application/octet-stream")
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", 8000), AstroHandler)
    print("AstroPath + Astropy en http://0.0.0.0:8000")
    server.serve_forever()