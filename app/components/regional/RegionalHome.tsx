"use client";

import dynamic from "next/dynamic";
import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { lineColor, lineText, LINE_COLORS } from "../../../lib/transit/lines";
import styles from "./regional.module.css";
import LiveTrainPanel, { type LiveVehicle } from "./LiveTrainPanel";
import {
  featuredVehicles,
  vehicleForDeparture,
} from "../../../lib/client/live-trains";
import { createRefreshLoop } from "../../../lib/client/refresh-loop";
import { requestJSON } from "../../../lib/client/request.js";
import {
  readStationCatalog,
  readRailCatalog,
  readRegionalBoard,
  readSubwayMap,
} from "../../../lib/client/regional-data.js";

const RailScene = dynamic(() => import("./RailScene"), {
  ssr: false,
  loading: () => (
    <div className={styles.sceneLoading}>
      <span className={styles.loadingTrack} />
      <span>Building your view of New York…</span>
    </div>
  ),
});
type System = "subway" | "lirr" | "mnr";
type Station = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  routes?: string[];
};
type RailCatalog = {
  systems: Record<
    "lirr" | "mnr",
    {
      stations: Station[];
      routes: { id: string; name: string; color: string }[];
    }
  >;
};
type Vehicle = LiveVehicle;
type Departure = {
  tripId: string;
  startDate?: string;
  startTime?: string;
  trainNumber?: string;
  mode?: string;
  routeId: string;
  routeName: string;
  destination: string;
  stationId: string;
  time: number;
  departure?: number;
  track?: string;
  delaySeconds?: number;
};
type Board = {
  system: System;
  stationId: string;
  direction?: "N" | "S";
  status: string;
  sourceTimestamp: number | null;
  fetchedAt: number;
  ageSeconds: number | null;
  departures: Departure[];
  vehicles: Vehicle[];
  error?: string | null;
};
type SubwayMapBoard = {
  system: "subway";
  vehicles: Vehicle[];
  mapStatus: "live" | "partial" | "unavailable";
  mapSourceTimestamp: number | null;
  mapMissingFeeds: string[];
};
const NO_VEHICLES: Vehicle[] = [];
type Saved = { system: System; id: string; name: string };
const SYSTEMS: {
  id: System;
  name: string;
  short: string;
  accent: string;
  label: string;
}[] = [
  {
    id: "subway",
    name: "NYC Subway",
    short: "Subway",
    accent: "#edb940",
    label: "Across the five boroughs",
  },
  {
    id: "lirr",
    name: "Long Island Rail Road",
    short: "LIRR",
    accent: "#68a8d8",
    label: "From the city to the island",
  },
  {
    id: "mnr",
    name: "Metro-North Railroad",
    short: "Metro-North",
    accent: "#ed8b70",
    label: "North of the city. Closer than you think.",
  },
];
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\bstreet\b/g, "st")
    .replace(/\bsquare\b/g, "sq")
    .replace(/\bavenue\b/g, "av")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const clock = (s: number) =>
  new Date(s * 1000).toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });
const STORE = "streetcode-regional-stations-v1";
const insideCity = (s?: { lat: number; lon: number }) =>
  !s || (s.lon >= -74.26 && s.lon <= -73.70 && s.lat >= 40.49 && s.lat <= 40.93);
function Icon({
  name,
  size = 20,
}: {
  name:
    | "train"
    | "search"
    | "bookmark"
    | "refresh"
    | "pause"
    | "play"
    | "cube"
    | "map"
    | "close"
    | "check"
    | "share";
  size?: number;
}) {
  const paths: Record<string, ReactNode> = {
    train: (
      <>
        <rect x="5" y="3" width="14" height="15" rx="4" />
        <path d="M5 11h14M12 3v8M7 22l3-4m7 4-3-4M8 15h1m6 0h1" />
      </>
    ),
    search: (
      <>
        <circle cx="10" cy="10" r="6" />
        <path d="m15 15 6 6" />
      </>
    ),
    bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6" />
      </>
    ),
    pause: <path d="M8 5v14M16 5v14" />,
    play: <path d="m8 4 12 8-12 8z" />,
    cube: (
      <>
        <path d="m12 2 10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10" />
      </>
    ),
    map: (
      <>
        <path d="m2 5 6-3 8 3 6-3v17l-6 3-8-3-6 3zM8 2v17M16 5v17" />
      </>
    ),
    close: <path d="m5 5 14 14M19 5 5 19" />,
    check: <path d="m4 12 5 5L20 6" />,
    share: (
      <>
        <path d="M12 15V2m-5 5 5-5 5 5M5 12v9h14v-9" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
class SceneBoundary extends Component<
  { children: ReactNode; onReady: (ready: boolean) => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onReady(false);
  }
  render() {
    return this.state.failed ? (
      <div className={styles.sceneLoading}>
        <Icon name="map" size={36} />
        <strong>The 3D view couldn’t load on this device.</strong>
        <span>You can still search every station and check departures.</span>
        <button onClick={() => this.setState({ failed: false })}>
          Try the view again
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
function Brand() {
  return (
    <Link href="/" className={styles.brand} aria-label="StreetCode NYC home">
      <span className={styles.brandMark}>
        <svg viewBox="0 0 48 42" aria-hidden="true">
          <text
            x="24"
            y="27"
            textAnchor="middle"
            fontFamily="Arial, sans-serif"
            fontWeight="900"
            fontSize="18"
            letterSpacing="-1"
          >
            NYC
          </text>
          <path
            d="M9 33h30"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      </span>
      <span>
        StreetCode<span className={styles.brandCity}>NEW YORK CITY</span>
      </span>
    </Link>
  );
}

export default function RegionalHome() {
  const [system, setSystem] = useState<System>("subway");
  const [subway, setSubway] = useState<Station[]>([]);
  const [catalog, setCatalog] = useState<RailCatalog | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [selected, setSelected] = useState("631");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [direction, setDirection] = useState("N");
  const [board, setBoard] = useState<Board | null>(null);
  const [subwayMap, setSubwayMap] = useState<SubwayMapBoard | null>(null);
  const [mapError, setMapError] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [updatesPaused, setUpdatesPaused] = useState(false);
  const [view, setView] = useState<"city" | "train">("city");
  const [sceneReady, setSceneReady] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [savedOpen, setSavedOpen] = useState(false);
  const [activeResult, setActiveResult] = useState(0);
  const savedTriggerRef = useRef<HTMLButtonElement>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const savedRef = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  const updatesPausedRef = useRef(false);
  const [following, setFollowing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [mapLine, setMapLine] = useState("all");
  const [motionPaused, setMotionPaused] = useState(false);
  const [online, setOnline] = useState(true);
  const searchRef = useRef<HTMLDivElement>(null);
  const current = SYSTEMS.find((s) => s.id === system)!;
  const stations =
    system === "subway" ? subway : catalog?.systems[system]?.stations || [];
  const station = stations.find((s) => s.id === selected);
  const results = useMemo(() => {
    const q = normalize(query);
    return stations
      .filter(
        (s) =>
          !q ||
          normalize(s.name).includes(q) ||
          s.id.toLowerCase() === q ||
          (s.routes || []).some((r) => r.toLowerCase() === q),
      )
      .slice(0, 35);
  }, [stations, query]);
  const activeSaved = saved.some(
    (s) => s.id === selected && s.system === system,
  );
  const age =
    board?.sourceTimestamp && now
      ? Math.max(0, Math.floor(now / 1000) - board.sourceTimestamp)
      : null;
  const boardMatchesSelection =
    !!board &&
    board.system === system &&
    board.stationId === selected &&
    (system !== "subway" || board.direction === direction);
  // Selection changes render before the request effect sets busy. A missing
  // response is still loading, not evidence of a stale MTA feed. Paused and
  // failed requests retain their manual refresh path instead of a spinner.
  const awaitingFirstBoard = online && !error && !boardMatchesSelection && (busy || !updatesPaused);
  const fresh =
    boardMatchesSelection &&
    !error &&
    (board!.status === "live" || board!.status === "partial") &&
    age !== null &&
    age <= (system === "subway" ? 90 : 120) &&
    board!.sourceTimestamp! <= now / 1000 + 30;
  const departures = fresh
    ? board!.departures
        .filter((d) => (d.departure || d.time) >= now / 1000)
        .slice(0, showAll ? 30 : 3)
    : [];
  // Stable membership keeps the 15-second clock from rebuilding unchanged GPU markers.
  const sourceVehicles = system === "subway"
    ? subwayMap?.vehicles || NO_VEHICLES
    : board?.system === system && board.stationId === selected ? board.vehicles : NO_VEHICLES;
  const vehicleWindow = !(system === "subway" ? mapError : error)
    ? sourceVehicles
        .map((v) =>
          v.timestamp &&
          now / 1000 - v.timestamp <= (v.positionSource === "estimated" ? 90 : 120) &&
          (!v.motion || now / 1000 <= v.motion.expiresAt) &&
          v.timestamp <= now / 1000 + 30
            ? "1"
            : "0",
        )
        .join("")
    : "";
  const vehicles = useMemo(
    () => sourceVehicles.filter((_, i) => vehicleWindow[i] === "1"),
    [sourceVehicles, vehicleWindow],
  );
  const sceneVehicles = useMemo(() => vehicles.filter(v => insideCity(v) &&
    (system !== "subway" || mapLine === "all" || v.routeId === mapLine)), [vehicles, system, mapLine]);
  const selectVehicle = useCallback((id: string) => {
    setFollowing(id);
    setView("city");
  }, []);
  const stopFollowing = useCallback(() => setFollowing(null), []);
  const followed = vehicles.find((v) => v.id === following);
  const featured = featuredVehicles(
    system === "subway" && mapLine !== "all" ? sceneVehicles : vehicles,
    selected,
    now / 1000,
  ) as Vehicle[];
  updatesPausedRef.current = updatesPaused;
  const sceneStations = useMemo(() => stations.filter(s => insideCity(s) &&
    (system !== "subway" || mapLine === "all" || s.routes?.includes(mapLine))), [stations, system, mapLine]);

  useEffect(() => {
    const ctl = new AbortController();
    Promise.all([
      requestJSON("/stations.json", { signal: ctl.signal })
        .then(readStationCatalog)
        .then((value) => {
          if (!ctl.signal.aborted) setSubway(value);
        }),
      requestJSON("/rail-data.json", { signal: ctl.signal })
        .then(readRailCatalog)
        .then((value) => {
          if (!ctl.signal.aborted) setCatalog(value);
        }),
    ]).catch((e) => {
      if (e.name !== "AbortError")
        setCatalogError(
          "The station list couldn’t load. Reload the page to try again.",
        );
    });
    try {
      const value = JSON.parse(localStorage.getItem(STORE) || "[]");
      if (Array.isArray(value))
        setSaved(
          value
            .filter(
              (s) =>
                s &&
                ["subway", "lirr", "mnr"].includes(s.system) &&
                typeof s.id === "string" &&
                typeof s.name === "string",
            )
            .slice(0, 30),
        );
    } catch {
      /* Saved stations are optional; never prevent the page loading. */
    }
    const p = new URLSearchParams(location.search);
    if (
      ["subway", "lirr", "mnr"].includes(p.get("system") || "") &&
      p.get("station")
    ) {
      setSystem(p.get("system") as System);
      setSelected(p.get("station")!);
    } else if (p.get("station")) setSelected(p.get("station")!);
    if (p.get("direction") === "S") setDirection("S");
    if (p.get("view") === "train") setView("train");
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15000);
    const connection = () => setOnline(navigator.onLine);
    connection();
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    return () => {
      ctl.abort();
      clearInterval(timer);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, []);
  useEffect(() => {
    if (!stations.length || stations.some((s) => s.id === selected)) return;
    const fallback =
      stations.find((s) =>
        system === "lirr"
          ? /Penn Station/i.test(s.name)
          : /Grand Central/i.test(s.name),
      ) || stations[0];
    setSelected(fallback.id);
  }, [stations, selected, system]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node))
        setSearchOpen(false);
      if (savedRef.current && !savedRef.current.contains(e.target as Node))
        setSavedOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (savedRef.current?.contains(document.activeElement))
          savedTriggerRef.current?.focus();
        setSavedOpen(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    if (!station) return;
    const ctl = new AbortController();

    setBoard(null);
    setError("");
    setBusy(true);
    setFollowing(null);
    async function load() {
      if (ctl.signal.aborted) return;
      setBusy(true);
      try {
        const url =
          system === "subway"
            ? `/api/region-subway?station=${encodeURIComponent(selected)}&direction=${direction}`
            : `/api/rail?system=${system}&station=${encodeURIComponent(selected)}`;
        const payload = readRegionalBoard(
          await requestJSON(url, { signal: ctl.signal, cache: "no-store" }),
          { system, stationId: selected, direction },
        );
        if (!ctl.signal.aborted) {
          setBoard(payload);
          setError("");
          setNow(Date.now());
        }
      } catch (e) {
        if (!ctl.signal.aborted)
          setError(
            e instanceof Error
              ? e.message
              : "Couldn’t reach the departure board.",
          );
      } finally {
        if (!ctl.signal.aborted) setBusy(false);
      }
    }
    const loop = createRefreshLoop({
      run: load,
      canRun: (force: boolean) =>
        !document.hidden &&
        navigator.onLine &&
        (force || !updatesPausedRef.current),
      onIdle: () => setBusy(false),
    });
    const wake = () => {
      setNow(Date.now());
      void loop.request();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("offline", wake);
    void loop.request({ force: true });
    return () => {
      loop.stop();
      ctl.abort();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", wake);
    };
  }, [selected, system, direction, refresh, !!station]);
  // Keep the all-network map independent from fast, selected-station arrivals.
  useEffect(() => {
    if (system !== "subway") return;
    const ctl = new AbortController();
    async function loadMap() {
      try {
        const payload = readSubwayMap(await requestJSON("/api/region-subway?map=only", {
          signal: ctl.signal, cache: "no-store",
        }));
        if (!ctl.signal.aborted) { setSubwayMap(payload); setMapError(""); setNow(Date.now()); }
      } catch (error) {
        if (!ctl.signal.aborted) setMapError(error instanceof Error ? error.message : "Live map temporarily unavailable.");
      }
    }
    const loop = createRefreshLoop({ run: loadMap,
      canRun: (force: boolean) => !document.hidden && navigator.onLine && (force || !updatesPausedRef.current),
    });
    const wake = () => { void loop.request(); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    void loop.request({ force: true });
    return () => { ctl.abort(); loop.stop();
      document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }, [system, refresh]);
  function chooseSystem(next: System) {
    if (next === system) return;
    setSystem(next);
    setMapLine("all");
    setQuery("");
    setSearchOpen(false);
    setShowAll(false);
    setFollowing(null);
    setBoard(null);
    setError("");
    setResetToken((t) => t + 1);
    const list =
      next === "subway" ? subway : catalog?.systems[next]?.stations || [];
    const target =
      list.find((s) =>
        next === "lirr"
          ? /Penn Station/i.test(s.name)
          : /Grand Central/i.test(s.name),
      ) || list[0];
    if (target) setSelected(target.id);
  }
  const chooseStation = useCallback((id: string) => {
    setSelected(id);
    setMapLine("all");
    if (id !== selectedRef.current) setBoard(null);
    setError("");
    setQuery("");
    setSearchOpen(false);
    setShowAll(false);
    setMessage("");
    setFollowing(null);
  }, []);
  function saveStation() {
    if (!station) return;
    const next = activeSaved
      ? saved.filter((s) => !(s.id === selected && s.system === system))
      : [...saved, { system, id: selected, name: station.name }].slice(-30);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
      setSaved(next);
      setMessage(
        activeSaved
          ? "Removed from your stops."
          : "Saved on this device. It’s here when you need it.",
      );
    } catch {
      setMessage("This browser can’t save stops right now.");
    }
  }
  async function share() {
    const url = new URL(location.origin);
    url.searchParams.set("system", system);
    url.searchParams.set("station", selected);
    if (system === "subway") url.searchParams.set("direction", direction);
    try {
      await navigator.clipboard.writeText(url.href);
      setMessage("Station link copied. Send it to your travel buddy.");
    } catch {
      setMessage(url.href);
    }
  }
  const showTrain = (s: System) => {
    chooseSystem(s);
    setView("train");
    setFollowing(null);
    document
      .getElementById("rail-table")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const routeColor = (route: string) =>
    system === "subway" ? lineColor(route) : current.accent;
  const minuteLabel = (time: number) =>
    Math.max(0, Math.ceil((time - now / 1000) / 60));
  return (
    <div
      className={styles.root}
      style={{ "--system-accent": current.accent } as React.CSSProperties}
    >
      <a className={styles.skip} href="#departure-board">
        Skip to departures
      </a>
      <header className={styles.header}>
        <Brand />
        <nav className={styles.navigation} aria-label="Main navigation">
          <a href="#rail-table" aria-current="page">
            The rail table
          </a>
          <Link href="/subway#planner">Plan a subway trip</Link>
          <Link href="/commutes">My commutes</Link>
        </nav>
        <div ref={savedRef} className={styles.savedControl}>
          <button
            ref={savedTriggerRef}
            className={styles.savedButton}
            onClick={() => setSavedOpen(!savedOpen)}
            aria-expanded={savedOpen}
          >
            <Icon name="bookmark" />
            <span>Your stops{saved.length ? ` (${saved.length})` : ""}</span>
          </button>
          {savedOpen && (
            <div className={styles.savedPanel}>
              <div>
                <strong>Your regular stops</strong>
                <button
                  onClick={() => {
                    setSavedOpen(false);
                    savedTriggerRef.current?.focus();
                  }}
                  aria-label="Close saved stops"
                >
                  <Icon name="close" />
                </button>
              </div>
              {saved.length ? (
                saved.map((s) => (
                  <button
                    key={`${s.system}:${s.id}`}
                    onClick={() => {
                      setSystem(s.system);
                      chooseStation(s.id);
                      setSavedOpen(false);
                      savedTriggerRef.current?.focus();
                    }}
                  >
                    <span>{s.name}</span>
                    <small>
                      {SYSTEMS.find((x) => x.id === s.system)?.short}
                    </small>
                  </button>
                ))
              ) : (
                <p>
                  Save a station below. Your everyday places will be waiting
                  right here.
                </p>
              )}
              <Link href="/commutes">Saved subway commutes & alerts</Link>
            </div>
          )}
        </div>
      </header>
      <main className={styles.main}>
        <section className={styles.intro}>
          <div>
            <p className={styles.overline}>YOUR CITY. YOUR NEXT CONNECTION.</p>
            <h1>
              NEW YORK,
              <br />
              <span>IN MOTION.</span>
            </h1>
          </div>
          <div className={styles.introSide}>
            <div className={styles.cityTime}>
              <span className={styles.smallSignal} />
              <span>NEW YORK</span>
              <time>{now ? clock(now / 1000) : "—"} ET</time>
            </div>
            <h2>See the train. Make your move.</h2>
            <p>
              Your next train, before you leave.
              <br /> Tap the map. Check your next stop.
            </p>
            <div className={styles.regionKey}>
              <span>
                <i style={{ background: "#e7b541" }} />
                Subway
              </span>
              <span>
                <i style={{ background: "#68a8d8" }} />
                Long Island
              </span>
              <span>
                <i style={{ background: "#ed8b70" }} />
                Metro-North
              </span>
            </div>
          </div>
        </section>
        <section
          id="rail-table"
          className={styles.experience}
          aria-label="Interactive regional rail table"
        >
          <div className={styles.experienceHeader}>
            <div
              className={styles.systemTabs}
              role="group"
              aria-label="Choose a rail system"
            >
              {SYSTEMS.map((s) => (
                <button
                  aria-pressed={system === s.id}
                  key={s.id}
                  onClick={() => chooseSystem(s.id)}
                  className={system === s.id ? styles.activeTab : ""}
                >
                  <span
                    className={styles.systemLine}
                    style={{ background: s.accent }}
                  />
                  <span>{s.short}</span>
                </button>
              ))}
            </div>
            <span className={styles.tableCaption}>
              THE RAIL TABLE <span>01 / NYC</span>
            </span>
          </div>
          <div className={styles.experienceBody}>
            <div className={styles.stageColumn}>
              <div className={styles.mapToolbar}>
                <div>
                  <strong>Explore your next connection</strong>
                  <span>Tap a station for arrivals, or a train for its next stops.</span>
                </div>
                <div className={styles.mapToolbarControls}>
                  {system === "subway" && <label>
                    <span>Show on map</span>
                    <select aria-label="Subway line on map" value={mapLine} onChange={e => {
                      setMapLine(e.target.value); setFollowing(null);
                    }}>
                      <option value="all">All subway lines</option>
                      {Object.keys(LINE_COLORS).filter(line => !["S", "SIR"].includes(line)).map(line =>
                        <option key={line} value={line}>{line} line</option>)}
                    </select>
                  </label>}
                  <button aria-pressed={motionPaused} onClick={() => setMotionPaused(value => !value)}>
                    <Icon name={motionPaused ? "play" : "pause"} />
                    {motionPaused ? "Resume motion" : "Pause motion"}
                  </button>
                </div>
              </div>
              <div className={styles.sceneWrap}>
                <SceneBoundary onReady={setSceneReady}>
                  <RailScene
                    system={system}
                    routeFilter={system === "subway" ? mapLine : "all"}
                    view={view}
                    paused={motionPaused || updatesPaused}
                    selectedStation={insideCity(station) &&
                      (system !== "subway" || mapLine === "all" || station?.routes?.includes(mapLine))
                      ? station : null}
                    stations={sceneStations}
                    vehicles={sceneVehicles}
                    onStationSelect={chooseStation}
                    onVehicleSelect={selectVehicle}
                    selectedVehicleId={following}
                    onFollowEnd={stopFollowing}
                    resetToken={resetToken}
                    onReady={setSceneReady}
                  />
                </SceneBoundary>
                <div className={`${styles.sceneTitle} ${view === "city" ? styles.compactMapTitle : ""}`}>
                  <span>
                    {view === "city"
                      ? "STREETCODE / NYC"
                      : "THE EVERYDAY EXTRAORDINARY"}
                  </span>
                  <h3>
                    {view === "city"
                      ? "The city, at your fingertips."
                      : system === "subway"
                        ? "The city’s workhorse."
                        : system === "lirr"
                          ? "Your island connection."
                          : "Northbound, together."}
                  </h3>
                </div>
                <div className={styles.sceneActions}>
                  <button
                    title="Reset camera"
                    aria-label="Reset camera"
                    disabled={!sceneReady}
                    onClick={() => {
                      setFollowing(null);
                      setResetToken((x) => x + 1);
                    }}
                  >
                    <Icon name="refresh" />
                  </button>
                </div>
                <div
                  className={`${styles.sceneAnnotation} ${view === "city" ? styles.cityAnnotation : ""}`}
                >
                  <span className={styles.annotationRule} />
                  <strong>
                    {view === "city"
                      ? "TRACKS & STATIONS ACROSS NYC"
                      : current.name.toUpperCase()}
                  </strong>
                  <span>
                    {view === "city"
                      ? "Mapped tracks · illustrated city · tap to explore"
                      : following
                        ? "Illustrated equipment · linked to the selected live trip below."
                        : "An original 3D interpretation. Choose a live train below to see its next stops."}
                  </span>
                </div>
                <div className={styles.viewTools}>
                  <div role="group" aria-label="Scene view">
                    <button
                      aria-pressed={view === "city"}
                      disabled={!sceneReady}
                      onClick={() => {
                        setView("city");
                        setFollowing(null);
                      }}
                    >
                      <Icon name="map" />
                      <span>Live map</span>
                    </button>
                    <button
                      aria-pressed={view === "train"}
                      disabled={!sceneReady}
                      onClick={() => {
                        setView("train");
                      }}
                    >
                      <Icon name="cube" />
                      <span>Train model</span>
                    </button>
                  </div>
                  <span className={styles.dragHint}>
                    {view === "city"
                      ? "Drag to explore"
                      : "Drag model to inspect"}
                    <br />
                    {view === "city" ? "Tap a station" : "Scroll to zoom"}
                  </span>
                </div>
              </div>
              <div className={styles.sceneFootnote}>
                <span>
                  <span className={styles.signalMark} />
                  {view === "city"
                    ? system === "subway"
                      ? sceneVehicles.length
                        ? `${sceneVehicles.length} fresh train estimates in feed · not GPS`
                        : "Waiting for fresh train estimates · stations remain clickable"
                      : fresh
                        ? `${sceneVehicles.length} on this city view · ${vehicles.length} fresh positions across the network`
                        : "Live train locations currently unavailable"
                    : "Model study · drag to inspect the details"}
                </span>
                <div className={styles.sceneFootnoteActions}>
                  {sceneVehicles.length > 0 && (
                    <button
                      onClick={() => {
                        setView("city");
                        setFollowing(sceneVehicles[0].id);
                      }}
                    >
                      Follow a train
                    </button>
                  )}
                  <span className={styles.touchHint}>
                    One finger to scroll. Two to explore.
                  </span>
                  <a href="#about-the-view">About this view</a>
                </div>
              </div>
              {system === "subway" && (mapError || subwayMap?.mapStatus === "partial") && (
                <p className={styles.mapNotice} role="status">
                  {mapError ? "Live train estimates are temporarily unavailable. Station search and arrivals still work."
                    : "Some MTA feeds are delayed. The map shows only trains with recent information."}
                </p>
              )}
              {following && (
                <LiveTrainPanel
                  vehicle={followed}
                  now={now}
                  inCity={!!followed && insideCity(followed)}
                  onClose={stopFollowing}
                  onStation={chooseStation}
                  onInspect={() => setView("train")}
                />
              )}
              {(
                <section
                  className={styles.liveFleet}
                  aria-label="Live trains"
                >
                  <div className={styles.fleetHeading}>
                    <div>
                      <p className={styles.overline}>FOLLOW YOUR CONNECTION</p>
                      <h3>Trains near your journey</h3>
                    </div>
                    <span>{system === "subway" ? "Estimated positions · official predictions" : "Official reported positions"}</span>
                  </div>
                  {featured.length ? (
                    <div className={styles.fleetList}>
                      {featured.map((v) => {
                        const next = (v.upcomingStops || []).find(
                          (s) =>
                            s.time >= now / 1000 &&
                            now / 1000 - s.predictionTimestamp <= 120 &&
                            s.predictionTimestamp <= now / 1000 + 30,
                        );
                        return (
                          <button
                            key={v.id}
                            onClick={() => selectVehicle(v.id)}
                            aria-pressed={following === v.id}
                          >
                            <span className={system === "subway" ? styles.routeBullet : styles.fleetNumber} style={system === "subway" ? { background: lineColor(v.routeId || ""), color: lineText(v.routeId || "") } : undefined}>
                              {system === "subway" ? v.routeId : v.trainNumber || "Train"}
                            </span>
                            <span>
                              <strong>
                                {v.destination ||
                                  v.routeName ||
                                  "Destination not reported"}
                              </strong>
                              <small>
                                {next
                                  ? `${next.event === "arrival" ? "Arrives" : "Departs"} ${next.stationName} · ${clock(next.time)}`
                                  : "Upcoming stops not reported"}
                              </small>
                            </span>
                            <span aria-hidden="true">↗</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className={styles.fleetEmpty}>
                      {fresh
                        ? "No fresh train locations in this feed right now. Station predictions may still be available."
                        : "Live trains will appear here when a fresh MTA feed arrives."}
                    </p>
                  )}
                  <p className={styles.fleetNote}>
                    {system === "subway"
                      ? "Subway movement is an estimate along mapped tracks, using recent stop predictions. Estimates stop when the data expires."
                      : "Railroad locations are recent MTA reports. We do not invent movement between those reports."}
                  </p>
                </section>
              )}
            </div>
            <aside
              id="departure-board"
              className={styles.board}
              aria-label="Station departures"
            >
              <div className={styles.boardEyebrow}>
                <Icon name="train" />
                <span>YOUR NEXT CONNECTION</span>
              </div>
              <h2>
                Where are you
                <br /> heading from?
              </h2>
              <div ref={searchRef} className={styles.stationSearch}>
                <label htmlFor="regional-station">
                  Find a {system === "subway" ? "subway" : "railroad"} station
                </label>
                <div className={styles.searchInput}>
                  <Icon name="search" />
                  <input
                    id="regional-station"
                    value={query}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-activedescendant={
                      searchOpen && results[activeResult]
                        ? `station-option-${activeResult}`
                        : undefined
                    }
                    onFocus={() => {
                      setSearchOpen(true);
                      setActiveResult(0);
                    }}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveResult(0);
                      setSearchOpen(true);
                    }}
                    placeholder={
                      system === "subway"
                        ? "Station or subway line"
                        : system === "lirr"
                          ? "Penn, Jamaica, Montauk…"
                          : "Grand Central, Stamford…"
                    }
                    autoComplete="off"
                    aria-expanded={searchOpen}
                    aria-controls="station-options"
                    onKeyDown={(e) => {
                      if (e.key === "Escape" || e.key === "Tab")
                        setSearchOpen(false);
                      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        setSearchOpen(true);
                        const next = Math.max(
                          0,
                          Math.min(
                            results.length - 1,
                            activeResult + (e.key === "ArrowDown" ? 1 : -1),
                          ),
                        );
                        setActiveResult(next);
                        document
                          .getElementById(`station-option-${next}`)
                          ?.scrollIntoView({ block: "nearest" });
                      }
                      if (
                        e.key === "Enter" &&
                        searchOpen &&
                        results[activeResult]
                      ) {
                        e.preventDefault();
                        chooseStation(results[activeResult].id);
                      }
                    }}
                  />
                </div>
                {searchOpen && (
                  <div
                    id="station-options"
                    role="listbox"
                    aria-label="Stations"
                    className={styles.searchResults}
                  >
                    {results.length ? (
                      results.map((s, index) => (
                        <button
                          id={`station-option-${index}`}
                          role="option"
                          aria-selected={activeResult === index}
                          tabIndex={-1}
                          onPointerDown={(e) => e.preventDefault()}
                          key={s.id}
                          onClick={() => chooseStation(s.id)}
                        >
                          <strong>{s.name}</strong>
                          {system === "subway" && (
                            <span>{s.routes?.join(" · ")}</span>
                          )}
                        </button>
                      ))
                    ) : (
                      <p>No stations found. Try a shorter name.</p>
                    )}
                  </div>
                )}
              </div>
              {catalogError && <p className={styles.notice}>{catalogError}</p>}
              <div className={styles.stationHeading}>
                <div>
                  <p>{current.short} departures</p>
                  <h3>{station?.name || "Loading stations…"}</h3>
                </div>
                <button
                  className={styles.bookmark}
                  onClick={saveStation}
                  disabled={!station}
                  aria-label={
                    activeSaved ? "Unsave this station" : "Save this station"
                  }
                  aria-pressed={activeSaved}
                >
                  <Icon name={activeSaved ? "check" : "bookmark"} />
                </button>
              </div>
              {system === "subway" && (
                <div
                  className={styles.direction}
                  role="group"
                  aria-label="Platform direction"
                >
                  <button
                    aria-pressed={direction === "N"}
                    onClick={() => {
                      setDirection("N");
                      if (direction !== "N") { setBoard(null); setError(""); }
                    }}
                  >
                    Northbound
                  </button>
                  <button
                    aria-pressed={direction === "S"}
                    onClick={() => {
                      setDirection("S");
                      if (direction !== "S") { setBoard(null); setError(""); }
                    }}
                  >
                    Southbound
                  </button>
                </div>
              )}
              {station && !insideCity(station) && (
                <p className={styles.outsideNote}>
                  This station is beyond the city model. Its departure board is
                  still right here.
                </p>
              )}
              <div className={styles.departureLabels}>
                <span>TRAIN / DESTINATION</span>
                <span>IN</span>
              </div>
              <div className={styles.departures} aria-busy={online && (busy || awaitingFirstBoard)}>
                {departures.map((d, i) => (
                  <div
                    className={styles.departure}
                    key={`${d.tripId}:${d.time}:${i}`}
                  >
                    <span
                      className={
                        system === "subway"
                          ? styles.routeBullet
                          : styles.railBullet
                      }
                      style={{
                        background: routeColor(d.routeId),
                        color: system === "subway" ? lineText(d.routeId) : "#182526",
                      }}
                    >
                      {system === "subway" ? (
                        d.routeId
                      ) : (
                        <Icon name="train" size={20} />
                      )}
                    </span>
                    <div>
                      <strong>
                        {d.destination ||
                          d.routeName ||
                          "Check train destination"}
                      </strong>
                      <span>
                        {system === "subway"
                          ? `Line ${d.routeId}`
                          : d.mode === "replacement-bus"
                            ? `Replacement bus${d.trainNumber ? ` ${d.trainNumber}` : ""}`
                            : d.trainNumber
                              ? `Train ${d.trainNumber}`
                              : d.routeName}
                        {d.track ? ` · Track ${d.track}` : ""} ·{" "}
                        {clock(d.departure || d.time)}
                      </span>
                      {vehicleForDeparture(d, vehicles) && (
                          <button
                            className={styles.trackDeparture}
                            onClick={() => {
                              const vehicle = vehicleForDeparture(d, vehicles);
                              if (vehicle) {
                                selectVehicle(vehicle.id);
                                document
                                  .getElementById("rail-table")
                                  ?.scrollIntoView({
                                    behavior: window.matchMedia(
                                      "(prefers-reduced-motion: reduce)",
                                    ).matches
                                      ? "instant"
                                      : "smooth",
                                    block: "start",
                                  });
                              }
                            }}
                          >
                            View this train <span aria-hidden="true">↗</span>
                          </button>
                        )}
                      {d.delaySeconds && d.delaySeconds >= 60 ? (
                        <em>
                          Reported delay: {Math.round(d.delaySeconds / 60)} min
                        </em>
                      ) : null}
                    </div>
                    <div className={styles.countdown}>
                      <strong>
                        {minuteLabel(d.departure || d.time) || "Due"}
                      </strong>
                      {minuteLabel(d.departure || d.time) > 0 && (
                        <span>min</span>
                      )}
                    </div>
                  </div>
                ))}
                {!departures.length && (
                  <div className={styles.emptyBoard}>
                    {awaitingFirstBoard ? (
                      <>
                        <span className={styles.boardLoader} />
                        <strong>Checking your next trains…</strong>
                        <p>Connecting to official MTA predictions.</p>
                      </>
                    ) : (
                      <>
                        <Icon name="train" size={30} />
                        <strong>
                          {!online
                            ? "You’re offline."
                            : error
                              ? "We couldn’t reach MTA predictions."
                            : updatesPaused && !boardMatchesSelection
                              ? "Updates are paused."
                            : fresh
                              ? "No upcoming predictions."
                              : "Let’s check again in a moment."}
                        </strong>
                        <p>
                          {!online
                            ? "Reconnect to see current departures."
                            : error
                              ? "Your station is still selected. Try checking departures again in a moment."
                            : updatesPaused && !boardMatchesSelection
                              ? "Resume updates or check departures when you’re ready."
                            : fresh
                              ? "There may be no service in this prediction window. Check the official timetable before traveling."
                              : "The MTA feed isn’t fresh enough to show a reliable countdown. Your station is still selected."}
                        </p>
                        <button
                          onClick={() => setRefresh((x) => x + 1)}
                          disabled={busy}
                        >
                          {busy ? "Checking…" : "Check departures"}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
              {fresh && board?.status === "partial" && (
                <p className={styles.notice} role="status">
                  Some subway lines could not refresh. These are the fresh
                  predictions we received.
                </p>
              )}
              {fresh && board!.departures.length > 3 && (
                <button
                  className={styles.moreDepartures}
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll ? "Show fewer trains" : "More departures"}
                </button>
              )}
              <div className={styles.boardStatus}>
                <span
                  className={
                    fresh &&
                    board?.status !== "partial" &&
                    !updatesPaused &&
                    online
                      ? styles.liveDot
                      : styles.waitDot
                  }
                />
                <span>
                  {!online
                    ? "Offline"
                    : awaitingFirstBoard
                      ? "Checking MTA predictions…"
                    : updatesPaused
                      ? "Updates paused"
                      : fresh
                        ? board?.status === "partial"
                          ? "Partial MTA predictions"
                          : "Official MTA predictions"
                        : "Waiting for fresh MTA data"}
                </span>
                <button
                  onClick={() => setRefresh((x) => x + 1)}
                  aria-label="Refresh departures"
                  disabled={busy}
                >
                  <Icon name="refresh" size={17} />
                </button>
              </div>
              <div className={styles.boardBottom}>
                <span>
                  {fresh && board?.sourceTimestamp
                    ? `Feed ${clock(board.sourceTimestamp)} ET`
                    : "Auto-refresh every 30 seconds"}
                </span>
                <button
                  onClick={() => {
                    setUpdatesPaused(!updatesPaused);
                    if (updatesPaused) setRefresh((x) => x + 1);
                  }}
                >
                  {updatesPaused ? "Resume updates" : "Pause updates"}
                </button>
              </div>
              <div className={styles.boardLinks}>
                {system === "subway" ? (
                  <Link
                    className={styles.planLink}
                    href={`/subway?station=${encodeURIComponent(selected)}&direction=${direction}#planner`}
                  >
                    Plan a subway trip
                  </Link>
                ) : (
                  <a
                    className={styles.planLink}
                    href="https://www.mta.info/schedules"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Official railroad timetables
                  </a>
                )}
                <button
                  onClick={share}
                  disabled={!station}
                  aria-label="Copy station link"
                >
                  <Icon name="share" />
                </button>
              </div>
              <p className={styles.feedback} role="status">
                {message ||
                  "Check platform signs before boarding. Predictions can change."}
              </p>
            </aside>
          </div>
        </section>
        <section
          className={styles.connections}
          aria-labelledby="connection-heading"
        >
          <div className={styles.connectionIntro}>
            <p className={styles.overline}>
              THE CITY DOESN’T END AT THE TURNSTILE
            </p>
            <h2 id="connection-heading">
              BEYOND
              <br />
              YOUR USUAL STOP.
            </h2>
            <p>
              From a familiar subway platform to the ride home on the railroad.
              Pick a network, find your station, and make your next move.
            </p>
            <Link href="/commutes">
              Make room for your everyday commute <span>+</span>
            </Link>
          </div>
          <div className={styles.networkRows}>
            {SYSTEMS.map((s, i) => (
              <button key={s.id} onClick={() => showTrain(s.id)}>
                <span className={styles.networkNumber}>0{i + 1}</span>
                <span
                  className={styles.networkStripe}
                  style={{ background: s.accent }}
                />
                <span>
                  <strong>{s.name}</strong>
                  <span>{s.label}</span>
                </span>
                <Icon name="cube" size={25} />
              </button>
            ))}
            <p>
              Explore original 3D train studies. The models illustrate each
              network; they don’t identify a specific train’s equipment.
            </p>
          </div>
        </section>
        <section id="about-the-view" className={styles.about}>
          <div>
            <p className={styles.overline}>
              BUILT FOR CURIOSITY. GROUNDED IN REAL DATA.
            </p>
            <h2>
              A clearer view.
              <br />
              An honest one, too.
            </h2>
          </div>
          <div className={styles.aboutDetails}>
            <details>
              <summary>What’s live, and what’s illustrated?</summary>
              <p>
                Departure predictions come from official MTA feeds and refresh
                every 30 seconds while this page is visible. Railroad train
                markers use recent reported coordinates; older positions are
                hidden. Subway positions are estimates along mapped track shapes
                between fresh stop predictions, or anchors at a reported stop;
                they are not underground GPS. Estimates expire rather than keep
                moving without evidence. The city is an original illustrated 3D
                model, with approximate buildings and shorelines. Train model
                studies are visual demonstrations, not live locations. Reported
                train markers are enlarged for clarity; following a marker uses
                its last reported coordinate, not a continuous GPS stream.
              </p>
            </details>
            <details>
              <summary>Can I plan a trip across all three systems?</summary>
              <p>
                You can check subway, LIRR and Metro-North departures here. The
                full trip planner currently covers the subway. It does not
                calculate a combined subway-and-railroad itinerary. For a
                railroad journey, use the official timetable and allow time for
                your transfer.
              </p>
            </details>
            <details>
              <summary>Will it work on my phone?</summary>
              <p>
                Yes. Search and departures work independently of the 3D view.
                Scroll the page with one finger; use two fingers to explore the
                model. Tap a station to choose it. Lower-powered devices get a
                lighter scene; if 3D isn’t available, the departure board
                remains usable. Save stops on this device and add StreetCode to
                your Home Screen for a quick return.
              </p>
            </details>
            <details>
              <summary>What about alerts and saved commutes?</summary>
              <p>
                Your saved subway commutes and official alert checks are
                available under My commutes. Background push notifications need
                the server’s notification service to be configured and your
                permission. Railroad commute notifications are not included in
                this release. Metro-North data here excludes NJ TRANSIT’s Port
                Jervis and Pascack Valley services.
              </p>
            </details>
          </div>
        </section>
      </main>
      <nav className={styles.mobileNav} aria-label="Quick navigation">
        <a href="#rail-table">
          <Icon name="map" size={18} />
          Explore
        </a>
        <a href="#departure-board">
          <Icon name="train" size={18} />
          Departures
        </a>
        <Link href="/commutes">
          <Icon name="bookmark" size={18} />
          My commute
        </Link>
      </nav>
      <footer className={styles.footer}>
        <Brand />
        <p>
          Made for the way New York moves.
          <br />
          An independent group project. Not affiliated with the MTA.
        </p>
        <div>
          <a
            href="https://www.mta.info/developers"
            target="_blank"
            rel="noreferrer"
          >
            Data & sources
          </a>
          <Link href="/algorithms">How routing works</Link>
          <a
            href="https://github.com/AMV9978/streetcode-nyc"
            target="_blank"
            rel="noreferrer"
          >
            The project
          </a>
        </div>
        <span className={styles.footerCode}>NYC / SC—2.4.1</span>
      </footer>
    </div>
  );
}
