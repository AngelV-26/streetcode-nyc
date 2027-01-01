#!/usr/bin/env python3
"""Build the regional-rail catalogue from official MTA static GTFS archives.

Only descriptive metadata and rail geometry are bundled. Departures always come
from GTFS-Realtime; this file is never used to invent live trains. Run this when
MTA publishes a new timetable. Uses Python's verified TLS defaults.
"""
import argparse
import csv
import datetime as dt
import io
import json
import math
from pathlib import Path
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    'lirr': ('Long Island Rail Road', 'https://rrgtfsfeeds.s3.amazonaws.com/gtfslirr.zip'),
    'mnr': ('Metro-North Railroad', 'https://rrgtfsfeeds.s3.amazonaws.com/gtfsmnr.zip'),
}

def rows(archive, name):
    if name not in archive.namelist():
        return []
    return list(csv.DictReader(io.StringIO(archive.read(name).decode('utf-8-sig'))))

def simplify(points, tolerance=0.00012):
    """Douglas-Peucker in degrees, display geometry only (roughly 10 m)."""
    if len(points) < 3:
        return points
    ax, ay = points[0]; bx, by = points[-1]
    dx, dy = bx-ax, by-ay
    denom = dx*dx + dy*dy
    farthest, index = 0, 0
    for i, (x, y) in enumerate(points[1:-1], 1):
        u = max(0, min(1, ((x-ax)*dx + (y-ay)*dy) / denom)) if denom else 0
        distance = math.hypot(x-ax-u*dx, y-ay-u*dy)
        if distance > farthest:
            farthest, index = distance, i
    if farthest <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:index+1], tolerance)[:-1] + simplify(points[index:], tolerance)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--archives', type=Path, help='Directory with lirr.zip and mnr.zip; otherwise download official archives')
    args = parser.parse_args()
    public = {'generatedAt': dt.datetime.now(dt.timezone.utc).isoformat(), 'sources': {key: value[1] for key, value in SOURCES.items()}, 'systems': {}}
    private = {'systems': {}}
    for system, (name, url) in SOURCES.items():
        content = (args.archives / (system+'.zip')).read_bytes() if args.archives else urllib.request.urlopen(url, timeout=45).read()
        archive = zipfile.ZipFile(io.BytesIO(content))
        stops = rows(archive, 'stops.txt'); routes = rows(archive, 'routes.txt'); trips = rows(archive, 'trips.txt')
        route_ids = {r['route_id'] for r in routes if r['route_type'] == '2'}
        station_routes = {s['stop_id']: set() for s in stops}
        trip_routes = {t['trip_id']: t['route_id'] for t in trips}
        for st in rows(archive, 'stop_times.txt'):
            route = trip_routes.get(st['trip_id'])
            if route in route_ids and st['stop_id'] in station_routes:
                station_routes[st['stop_id']].add(route)
        stations = [{'id': s['stop_id'], 'name': s['stop_name'], 'lat': float(s['stop_lat']), 'lon': float(s['stop_lon']), 'routes': sorted(station_routes[s['stop_id']]), 'url': s.get('stop_url',''), 'wheelchairBoarding': s.get('wheelchair_boarding') == '1'} for s in stops if s.get('stop_lat') and s.get('stop_lon') and s.get('location_type','0') in ('','0','1')]
        shapes = {}
        for p in rows(archive, 'shapes.txt'):
            shapes.setdefault(p['shape_id'], []).append((int(p['shape_pt_sequence']), float(p['shape_pt_lon']), float(p['shape_pt_lat'])))
        shape_routes = {}
        for t in trips:
            if t['route_id'] in route_ids and t.get('shape_id'):
                shape_routes.setdefault(t['shape_id'], set()).add(t['route_id'])
        public_shapes = []
        seen = set()
        for shape_id, values in sorted(shapes.items()):
            if shape_id not in shape_routes:
                continue
            coordinates = simplify([[round(x,6),round(y,6)] for _,x,y in sorted(values)])
            if len(coordinates)<2:
                continue
            # Reverse-direction shapes with identical points do not need two meshes.
            for route in sorted(shape_routes[shape_id]):
                key = (route, tuple(tuple(p) for p in coordinates))
                reverse = (route, tuple(reversed(key[1])))
                if key in seen or reverse in seen:
                    continue
                seen.add(key)
                public_shapes.append({'id': shape_id, 'routeId': route, 'coordinates': coordinates})
        info = rows(archive, 'feed_info.txt')
        public['systems'][system] = {'name': name, 'stations': sorted(stations,key=lambda x:x['name']), 'routes': [{'id': r['route_id'], 'name': r.get('route_long_name') or r.get('route_short_name'), 'color': '#'+r.get('route_color','747474'), 'textColor': '#'+r.get('route_text_color','FFFFFF')} for r in routes if r['route_id'] in route_ids], 'shapes': public_shapes, 'feedVersion': info[0].get('feed_version') if info else None, 'coverageNote': 'Port Jervis and Pascack Valley are supplied by NJ TRANSIT and are not included.' if system == 'mnr' else 'LIRR stations and branches from the official static GTFS feed.'}
        private['systems'][system] = {'trips': {t['trip_id']: {'routeId': t['route_id'], 'destination': t.get('trip_headsign',''), 'trainNumber': t.get('trip_short_name','')} for t in trips if t['route_id'] in route_ids}}
        print(system,len(stations),'stations;',len(public_shapes),'display shapes;',len(private['systems'][system]['trips']),'trip descriptions')
    (ROOT/'public/rail-data.json').write_text(json.dumps(public, separators=(',',':'))+'\n')
    (ROOT/'lib/rail/trip-data.json').write_text(json.dumps(private, separators=(',',':'))+'\n')

if __name__ == '__main__':
    main()
