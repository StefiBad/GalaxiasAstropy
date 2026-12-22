import json
from astropy.time import Time
from astropy.coordinates import get_body_barycentric_posvel
import astropy.units as u

t = Time.now()
bodies_meta = [
    ("sun", "Sol", 1.98847e30, 696340.0, "#f59e0b", "./assets/sun_2k.jpg"),
    ("earth", "Tierra", 5.97219e24, 6371.0, "#3b82f6", "./assets/earth_2k.jpg"),
    ("moon", "Luna", 7.347673e22, 1737.4, "#9ca3af", "./assets/moon_2k.jpg"),
]

KM_PER_AU = 149597870.7
output = {"epoch_iso": t.iso, "bodies": []}

for body_id, name, mass_kg, radius_km, color, tex in bodies_meta:
    pos, vel = get_body_barycentric_posvel(body_id, t)
    output["bodies"].append({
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

with open("ephemeris.json", "w", encoding="utf-8") as f:
    json.dump(output, f, indent=2, ensure_ascii=False)