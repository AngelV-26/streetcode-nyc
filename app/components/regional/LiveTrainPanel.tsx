"use client";

import styles from "./regional.module.css";

export type TrainStop = {
  stationId: string;
  stationName: string;
  time: number;
  event: "arrival" | "departure";
  track?: string;
  delaySeconds?: number;
  terminal?: boolean;
  predictionTimestamp: number;
};
export type LiveVehicle = {
  id: string;
  trainNumber?: string;
  tripId?: string;
  startDate?: string;
  startTime?: string;
  routeId?: string;
  routeName?: string;
  destination?: string;
  lat: number;
  lon: number;
  bearing?: number;
  timestamp?: number;
  timestampSource?: string;
  positionSource: "reported" | "estimated";
  positionLabel?: "Estimated between stops" | "At reported stop";
  motion?: {
    path: [number, number][];
    departureTime: number;
    arrivalTime: number;
    expiresAt: number;
  };
  upcomingStops?: TrainStop[];
};
const clock = (value: number) =>
  new Date(value * 1000).toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });

/** The selected vehicle is already freshness-filtered by the parent board. */
export default function LiveTrainPanel({
  vehicle,
  now,
  inCity,
  onClose,
  onStation,
  onInspect,
}: {
  vehicle?: LiveVehicle;
  now: number;
  inCity: boolean;
  onClose: () => void;
  onStation: (id: string) => void;
  onInspect: () => void;
}) {
  const stops = (vehicle?.upcomingStops || [])
    .filter(
      (s) =>
        s.time >= now / 1000 &&
        s.predictionTimestamp <= now / 1000 + 30 &&
        now / 1000 - s.predictionTimestamp <= 120,
    )
    .slice(0, 4);
  return (
    <section className={styles.trainPanel} aria-label="Selected train details">
      <div className={styles.trainPanelHeading}>
        <div>
          <p className={styles.overline}>YOUR TRAIN, IN VIEW</p>
          <h3>
            {vehicle
              ? vehicle.positionSource === "estimated"
                ? `${vehicle.routeId || "Subway"} train`
                : `Train ${vehicle.trainNumber || vehicle.id}`
              : "Waiting for a new location"}
          </h3>
        </div>
        <button onClick={onClose} aria-label="Close train details">
          Close <span aria-hidden="true">×</span>
        </button>
      </div>
      {vehicle ? (
        <>
          <div className={styles.trainDestination}>
            <span>
              To{" "}
              {vehicle.destination ||
                vehicle.routeName ||
                "destination not reported"}
            </span>
            <button onClick={onInspect}>
              Inspect 3D model <span aria-hidden="true">↗</span>
            </button>
          </div>
          <p className={styles.trainPosition}>
            {vehicle.positionSource === "estimated"
              ? `${vehicle.positionLabel || "Estimated position"} · not GPS`
              : inCity
              ? "Reported position on the city model"
              : "Reported position outside the city model"}
            {vehicle.timestamp ? ` · ${clock(vehicle.timestamp)} ET` : ""}
          </p>
          {stops.length ? (
            <ol className={styles.stopTimeline}>
              {stops.map((stop, index) => (
                <li key={`${stop.stationId}:${stop.time}`}>
                  <span className={styles.timelineDot} aria-hidden="true" />
                  <div>
                    <small>
                      {index === 0
                        ? "Next prediction"
                        : stop.terminal
                          ? "Final stop"
                          : "Then"}{" "}
                      · {stop.event === "arrival" ? "Arrives" : "Departs"}
                    </small>
                    <button onClick={() => onStation(stop.stationId)}>
                      {stop.stationName}
                      <span aria-hidden="true"> ↗</span>
                    </button>
                    {stop.track && (
                      <span>Track {stop.track} · check station signs</span>
                    )}
                  </div>
                  <time dateTime={new Date(stop.time * 1000).toISOString()}>
                    <strong>
                      {Math.max(0, Math.ceil((stop.time - now / 1000) / 60)) ||
                        "Due"}
                    </strong>
                    <span>
                      {stop.time - now / 1000 > 0 ? "min · " : ""}
                      {clock(stop.time)}
                    </span>
                  </time>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.trainNoPrediction}>
              MTA has a recent location for this train, but no fresh
              upcoming-stop predictions matched it. We’ll check again
              automatically.
            </p>
          )}
          <p className={styles.trainDisclaimer}>
            {vehicle.positionSource === "estimated" &&
              "Movement follows recent MTA stop predictions and mapped tracks. It stops when that estimate expires. "}
            Official predictions, refreshed every 30 seconds. The 3D model
            represents the network’s train style; MTA does not identify the
            exact equipment here.
          </p>
        </>
      ) : (
        <p className={styles.trainNoPrediction}>
          This train’s last report is too old to keep showing a live position.
          Choose another train below, or wait for the next update.
        </p>
      )}
    </section>
  );
}
