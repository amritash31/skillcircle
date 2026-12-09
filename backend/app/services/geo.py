"""Distance helpers.

PostGIS is not required. Nearby search uses a cheap bounding-box prefilter (uses the
lat/lng index) followed by an exact Haversine distance computed in SQL.

PRIVACY: precise coordinates are stored only for the owner's own use. Other members only
ever see (a) a rounded distance label and (b) the centre of a ~2 km grid cell for map pins.
"""
import math

from sqlalchemy import ColumnElement, func

EARTH_RADIUS_KM = 6371.0088
GRID_DEGREES = 0.02  # ~2.2 km north-south


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi, dlmb = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def haversine_sql(lat: float, lng: float, lat_col, lng_col) -> ColumnElement[float]:
    """SQL expression: distance in km from (lat, lng) to the row's coordinates."""
    dphi = func.radians(lat_col - lat) / 2
    dlmb = func.radians(lng_col - lng) / 2
    a = func.power(func.sin(dphi), 2) + math.cos(math.radians(lat)) * func.cos(func.radians(lat_col)) * func.power(func.sin(dlmb), 2)
    return 2 * EARTH_RADIUS_KM * func.asin(func.least(1.0, func.sqrt(a)))


def bounding_box(lat: float, lng: float, radius_km: float) -> tuple[float, float, float, float | None, float | None]:
    """(min_lat, max_lat, min_lng, max_lng) — lng bounds are None when the box wraps a pole/antimeridian."""
    dlat = radius_km / 111.32
    min_lat, max_lat = max(-90.0, lat - dlat), min(90.0, lat + dlat)
    if max_lat >= 90 or min_lat <= -90:
        return min_lat, max_lat, None, None  # type: ignore[return-value]
    dlng = radius_km / (111.32 * max(math.cos(math.radians(lat)), 0.01))
    min_lng, max_lng = lng - dlng, lng + dlng
    if min_lng < -180 or max_lng > 180:
        return min_lat, max_lat, None, None  # type: ignore[return-value]
    return min_lat, max_lat, min_lng, max_lng


def distance_label(km: float | None) -> str | None:
    """Deliberately coarse so it can't be used to triangulate someone."""
    if km is None:
        return None
    if km < 2:
        return "Less than 2 km away"
    if km < 10:
        return f"About {round(km)} km away"
    if km < 100:
        return f"About {int(round(km / 5) * 5)} km away"
    return "More than 100 km away"


def approx_coords(lat: float, lng: float) -> tuple[float, float]:
    """Centre of the ~2 km grid cell containing the point."""
    clat = (math.floor(lat / GRID_DEGREES) + 0.5) * GRID_DEGREES
    clng = (math.floor(lng / GRID_DEGREES) + 0.5) * GRID_DEGREES
    return round(clat, 4), round(clng, 4)
