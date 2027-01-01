import railData from '../../public/rail-data.json' with { type: 'json' };
import tripData from './trip-data.json' with { type: 'json' };

export const railSystems = railData.systems;
export const railCatalog = Object.fromEntries(Object.entries(railSystems).map(([system, data]) => {
  const trips = new Map(Object.entries(tripData.systems[system].trips));
  const stations = new Map(data.stations.map(station => [station.id,station]));
  const stationIdsByName = new Map();
  for (const station of stations.values()) {
    const previous = stationIdsByName.get(station.name) || [];
    stationIdsByName.set(station.name,[...previous,station.id]);
  }
  const byNumber = new Map(), ambiguous = new Set();
  for (const trip of trips.values()) {
    if (!trip.trainNumber) continue;
    const previous = byNumber.get(trip.trainNumber);
    if (previous && (previous.routeId !== trip.routeId || previous.destination !== trip.destination)) ambiguous.add(trip.trainNumber);
    else byNumber.set(trip.trainNumber,trip);
  }
  for (const number of ambiguous) byNumber.delete(number);
  return [system, {
    stations,stationIdsByName,
    routes:new Map(data.routes.map(route => [route.id,route])),trips,byNumber,
  }];
}));
export function knownRailSystem(system) { return Object.hasOwn(railSystems,system); }
export function knownRailStation(system, station) { return knownRailSystem(system) && railCatalog[system].stations.has(station); }
