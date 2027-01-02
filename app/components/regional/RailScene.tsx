"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  cityBounds,
  isOnTable,
  makeCity,
  makeTable,
  toWorld,
  type MapData,
  type RailMapData,
} from "@/lib/scene/city";
import { makeTrack, makeTrain, trainColors } from "@/lib/scene/train";
import { makeMapFleet } from "@/lib/scene/fleet.js";
import { boundedFleet, displayPose, vehicleExpiry, vehiclePose } from "@/lib/scene/motion.js";
import { lineColor } from "@/lib/transit/lines";
import { makeStationLabel, makeModelPlaque, makePlaceLabel } from "@/lib/scene/labels";
import {
  cameraEasingStep,
  createRenderQualityMonitor,
  sceneShadowSize,
} from "@/lib/scene/quality.js";
import {
  createFrameLoop,
  createTapTracker,
  scenePixelRatio,
} from "@/lib/scene/interaction.js";

export type RailSystem = "subway" | "lirr" | "mnr";
export type SceneStation = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  routes?: string[];
};
export type SceneVehicle = {
  id: string;
  lat: number;
  lon: number;
  bearing?: number;
  timestamp?: number;
  routeId?: string;
  positionSource: "reported" | "estimated";
  motion?: { path: number[][]; departureTime: number; arrivalTime: number; expiresAt: number };
};
type Props = {
  system: RailSystem;
  view: "city" | "train";
  paused?: boolean;
  selectedStation?: SceneStation | null;
  selectedVehicleId?: string | null;
  stations?: SceneStation[];
  vehicles?: SceneVehicle[];
  onStationSelect?: (id: string) => void;
  onVehicleSelect?: (id: string) => void;
  onFollowEnd?: (reason: "gesture" | "unavailable" | "off-table") => void;
  resetToken?: number;
  routeFilter?: string;
  onReady?: (ready: boolean) => void;
};
type Runtime = {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  city: THREE.Group;
  stage: THREE.Group;
  trains: Record<RailSystem, THREE.Group>;
  markers: THREE.Group;
  vehicles: THREE.Group;
  selected: THREE.Group;
  routeGroups?: Record<string, THREE.Group>;
  setMapAnnotations?: (enabled: boolean) => void;
  setTrainCutaway?: (
    focus: THREE.Vector3 | null,
    camera?: THREE.Vector3,
  ) => void;
  cameraGoal: THREE.Vector3;
  targetGoal: THREE.Vector3;
  transitioning: boolean;
  transitionStartedAt: number;
  visibleVehicles: SceneVehicle[];
  visibleStations: SceneStation[];
  dirty: boolean;
  followedId: string | null;
  cancelledFollowId: string | null;
  userMoved: boolean;
  invalidate: (shadows?: boolean) => void;
  motionActive: boolean;
  updateVehiclePositions: (now: number, animate?: boolean) => boolean;
  displayedVehiclePoses: Map<string, ReturnType<typeof vehiclePose>>;
  selectedTrainModel: THREE.Group | null;
  selectedStationLabel: THREE.Sprite | null;
  refreshFleetMembership: () => void;
  pendingFleetRefresh: boolean;
};

function disposeTree(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    // Instance matrices/colors have GPU buffers of their own. Disposing only
    // the shared geometry leaks these when station markers are replaced.
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material)
      for (const material of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material])
        materials.add(material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => {
    const map = (material as THREE.MeshStandardMaterial | THREE.SpriteMaterial)
      .map;
    if (map) textures.add(map);
    material.dispose();
  });
  textures.forEach((texture) => texture.dispose());
}

function setView(
  runtime: Runtime,
  view: Props["view"],
  system: RailSystem,
  immediate = false,
) {
  runtime.renderer.domElement.setAttribute(
    "aria-label",
    view === "city"
      ? "Interactive three-dimensional New York rail model. Use two fingers on touchscreens, drag with a mouse, or use arrow keys to explore. Tap a station or a live train. Subway movement is estimated between stops."
      : `Interactive three-dimensional ${system === "subway" ? "NYC subway" : system === "lirr" ? "Long Island Rail Road" : "Metro-North"} train model. Use two fingers on touchscreens, drag with a mouse, or use arrow keys to explore. This is an illustrated fleet model, not a live train position.`,
  );
  runtime.setTrainCutaway?.(null);
  runtime.setMapAnnotations?.(view === "city");
  runtime.followedId = null;
  runtime.cancelledFollowId = null;
  runtime.city.visible = view === "city";
  runtime.stage.visible = view === "train";
  runtime.markers.visible = view === "city";
  runtime.vehicles.visible = view === "city";
  runtime.selected.visible = view === "city";
  for (const key of Object.keys(runtime.trains) as RailSystem[])
    runtime.trains[key].visible = key === system;
  if (runtime.routeGroups)
    for (const [key, group] of Object.entries(runtime.routeGroups))
      group.visible = key === system;
  const narrow = runtime.camera.aspect < 0.95;
  runtime.cameraGoal.set(
    ...((view === "city"
      ? narrow
        ? [144, 190, 195]
        : [123, 150, 175]
      : narrow
        ? [67, 37, 59]
        : [50.04, 26.64, 45.92]) as [number, number, number]),
  );
  runtime.targetGoal.set(
    view === "city" ? 0 : 3,
    view === "city" ? 0 : 2,
    view === "city" ? 4 : 0,
  );
  // Preserve the composition's width on narrow phones rather than cropping
  // the ends of the physical table when the vertical field of view is fixed.
  if (narrow) {
    const fit = Math.min(1.65, 0.95 / Math.max(runtime.camera.aspect, 0.35));
    runtime.cameraGoal
      .sub(runtime.targetGoal)
      .multiplyScalar(fit)
      .add(runtime.targetGoal);
  }
  runtime.controls.minDistance = view === "city" ? 18 : 18;
  runtime.controls.maxDistance = Math.max(
    view === "city" ? 1050 : 140,
    runtime.cameraGoal.distanceTo(runtime.targetGoal) * 1.2,
  );
  runtime.transitioning = !immediate;
  runtime.pendingFleetRefresh = !immediate;
  runtime.transitionStartedAt = performance.now();
  runtime.userMoved = false;
  runtime.dirty = true;
  if (immediate) {
    runtime.camera.position.copy(runtime.cameraGoal);
    runtime.controls.target.copy(runtime.targetGoal);
    runtime.controls.update();
  }
  if (immediate) runtime.refreshFleetMembership();
  runtime.invalidate(true);
}

function focusStation(runtime: Runtime, station: SceneStation, immediate = false) {
  if (!isOnTable(station.lon, station.lat)) return;
  const target = toWorld(station.lon, station.lat);
  const offset = new THREE.Vector3(22, 38, 34);
  if (runtime.camera.aspect < .95) offset.multiplyScalar(1.3);
  runtime.targetGoal.copy(target);
  runtime.cameraGoal.copy(target).add(offset);
  runtime.transitioning = !immediate;
  runtime.pendingFleetRefresh = !immediate;
  runtime.transitionStartedAt = performance.now();
  runtime.setTrainCutaway?.(target, runtime.cameraGoal);
  if (immediate) {
    runtime.camera.position.copy(runtime.cameraGoal);
    runtime.controls.target.copy(target);
    runtime.controls.update();
  }
  if (immediate) runtime.refreshFleetMembership();
  runtime.invalidate(true);
}

function focusVehicle(runtime: Runtime, vehicle: SceneVehicle) {
  const now = Date.now() / 1000;
  const pose = runtime.displayedVehiclePoses.get(vehicle.id) || vehiclePose(vehicle, now);
  if (!pose.visible || now >= vehicleExpiry(vehicle)) return;
  const target = toWorld(pose.lon, pose.lat);
  target.y = 2.5;
  const continuing = runtime.followedId === vehicle.id;
  const offset = continuing
    ? runtime.cameraGoal.clone().sub(runtime.targetGoal)
    : new THREE.Vector3(20, 30, 27);
  if (runtime.camera.aspect < 0.95 && !continuing) offset.multiplyScalar(1.3);
  runtime.followedId = vehicle.id;
  runtime.selected.visible = false;
  runtime.userMoved = false;
  runtime.targetGoal.copy(target);
  runtime.cameraGoal.copy(target).add(offset);
  runtime.transitioning = true;
  runtime.transitionStartedAt = performance.now();
  runtime.dirty = true;
  runtime.setTrainCutaway?.(target, runtime.cameraGoal);
  runtime.invalidate(true);
}

/** Bounded, disposable WebGL scene. Arrival controls remain usable if WebGL fails. */
export default function RailScene(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const runtime = useRef<Runtime | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [retry, setRetry] = useState(0);
  const retryButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (failed && document.activeElement === runtime.current?.renderer.domElement)
      retryButton.current?.focus();
  }, [failed]);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    setFailed(false);
    setLoading(true);
    setMapUnavailable(false);
    latest.current.onReady?.(false);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "low-power",
      });
    } catch {
      setFailed(true);
      setLoading(false);
      latest.current.onReady?.(false);
      return;
    }
    let reducedQuality = false;
    const qualityMonitor = createRenderQualityMonitor();
    renderer.setPixelRatio(
      scenePixelRatio(
        container.clientWidth,
        container.clientHeight,
        window.devicePixelRatio,
        renderer.capabilities.maxTextureSize,
      ),
    );
    renderer.setSize(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.32;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Camera movement does not change shadows. Refresh them only when geometry
    // or the shadow target's dimensions change.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.domElement.style.cssText =
      "display:block;width:100%;height:100%;touch-action:pan-y";
    renderer.domElement.setAttribute(
      "aria-label",
      "Interactive three-dimensional New York rail model. Use two fingers on touchscreens, drag with a mouse, or use arrow keys to explore. Tap a station or a live train. Subway movement is estimated between stops.",
    );
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.tabIndex = 0;
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc6d4cd);
    scene.fog = new THREE.Fog(0xc6d4cd, 650, 1600);
    const camera = new THREE.PerspectiveCamera(
      40,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      2000,
    );
    const controls = new OrbitControls(camera, renderer.domElement);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    controls.enableDamping = !reduced.matches;
    controls.dampingFactor = 0.07;
    controls.enablePan = true;
    controls.screenSpacePanning = false;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minPolarAngle = 0.12;
    controls.rotateSpeed = 0.5;
    controls.zoomSpeed = 0.8;
    // One finger scrolls the page; deliberate two-finger interaction manipulates the table.
    controls.touches.ONE = null;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    renderer.domElement.style.touchAction = "pan-y";
    const hemi = new THREE.HemisphereLight(0xe6f2ef, 0x9b8e70, 2.3);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffedcc, 3.9);
    sun.position.set(-75, 160, 70);
    sun.castShadow = true;
    const initialShadowSize = sceneShadowSize(container.clientWidth, false);
    sun.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    Object.assign(sun.shadow.camera, {
      left: -140,
      right: 140,
      top: 140,
      bottom: -140,
      near: 1,
      far: 410,
    });
    sun.shadow.normalBias = 0.09;
    sun.shadow.bias = -0.00015;
    scene.add(sun);
    const applyRenderBudget = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      const ratio = Math.min(
        reducedQuality ? 1 : Infinity,
        scenePixelRatio(
          width,
          height,
          window.devicePixelRatio,
          renderer.capabilities.maxTextureSize,
        ),
      );
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      const shadowSize = sceneShadowSize(width, reducedQuality);
      if (sun.shadow.mapSize.x !== shadowSize) {
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
        sun.shadow.mapPass?.dispose();
        sun.shadow.mapPass = null;
        sun.shadow.mapSize.set(shadowSize, shadowSize);
        renderer.shadowMap.needsUpdate = true;
      }
    };
    const fill = new THREE.DirectionalLight(0xcce1ed, 0.8);
    fill.position.set(100, 50, -80);
    scene.add(fill);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      new THREE.MeshStandardMaterial({ color: 0xbbc9c2, roughness: 0.94 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -5.7;
    floor.receiveShadow = true;
    scene.add(floor);
    const city = new THREE.Group();
    city.add(makeTable());
    scene.add(city);
    const stage = new THREE.Group();
    scene.add(stage);
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(78, 2.6, 20),
      new THREE.MeshStandardMaterial({ color: 0xcfc9b5, roughness: 0.88 }),
    );
    podium.position.y = -1.5;
    podium.castShadow = true;
    podium.receiveShadow = true;
    stage.add(podium);
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(78.2, 0.12, 20.2),
      new THREE.MeshStandardMaterial({
        color: 0x9f8758,
        metalness: 0.65,
        roughness: 0.4,
      }),
    );
    trim.position.y = -2.4;
    stage.add(trim);
    const plaque = makeModelPlaque();
    if (plaque) stage.add(plaque);
    const track = makeTrack(75);
    stage.add(track);
    const trains = {
      subway: makeTrain("subway"),
      lirr: makeTrain("lirr"),
      mnr: makeTrain("mnr"),
    };
    for (const train of Object.values(trains)) {
      train.position.y = 0.23;
      stage.add(train);
    }
    // Platform tiles and edge are modeled rather than painted onto a flat image.
    const platformMat = new THREE.MeshStandardMaterial({
      color: 0xe5dec8,
      roughness: 0.91,
    });
    const tile = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.8, 0.22, 3.4),
      platformMat,
      25,
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 25; i++) {
      dummy.position.set(-36 + i * 3, -0.02, 5.5);
      dummy.updateMatrix();
      tile.setMatrixAt(i, dummy.matrix);
    }
    tile.receiveShadow = true;
    stage.add(tile);
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(75, 0.04, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xdfb53a, roughness: 0.85 }),
    );
    edge.position.set(0, 0.12, 3.8);
    stage.add(edge);
    const markers = new THREE.Group(),
      vehicles = new THREE.Group(),
      selected = new THREE.Group();
    scene.add(markers, vehicles, selected);
    const rt: Runtime = {
      renderer,
      camera,
      controls,
      city,
      stage,
      trains,
      markers,
      vehicles,
      selected,
      cameraGoal: new THREE.Vector3(),
      targetGoal: new THREE.Vector3(),
      transitioning: false,
      transitionStartedAt: 0,
      visibleVehicles: [],
      visibleStations: [],
      dirty: true,
      followedId: null,
      cancelledFollowId: null,
      userMoved: false,
      invalidate: () => {},
      motionActive: false,
      updateVehiclePositions: () => false,
      selectedTrainModel: null,
      selectedStationLabel: null,
      displayedVehiclePoses: new Map(),
      refreshFleetMembership: () => {},
      pendingFleetRefresh: false,
    };
    runtime.current = rt;
    setView(rt, latest.current.view, latest.current.system, true);
    let stopped = false,
      lastFrame = 0,
      visible = true,
      background: THREE.Group | null = null;
    let contextLost = false;
    const abort = new AbortController();
    let assetsTimedOut = false;
    const assetTimeout = window.setTimeout(() => {
      assetsTimedOut = true;
      abort.abort();
    }, 20_000);
    const assetSignal = abort.signal;
    Promise.all([
      fetch("/subway-map.json", { signal: assetSignal }).then((r) => {
        if (!r.ok) throw Error("Map data unavailable");
        return r.json() as Promise<MapData>;
      }),
      fetch("/rail-data.json", { signal: assetSignal })
        .then((r) => (r.ok ? (r.json() as Promise<RailMapData>) : null))
        .catch(() => null),
    ])
      .then(([data, rail]) => {
        if (stopped || contextLost) return;
        const built = makeCity(data, rail);
        city.add(built.group);
        const places: [string, number, number, boolean][] = [
          ["MANHATTAN", -73.977, 40.809, false],
          ["BROOKLYN", -73.969, 40.63, false],
          ["QUEENS", -73.792, 40.745, false],
          ["THE BRONX", -73.866, 40.886, false],
          ["STATEN ISLAND", -74.153, 40.575, false],
          ["HUDSON RIVER", -74.022, 40.79, true],
          ["UPPER NEW YORK BAY", -74.063, 40.659, true],
        ];
        for (const [name, lon, lat, water] of places) {
          const label = makePlaceLabel(name, water);
          if (!label) continue;
          const point = toWorld(lon, lat);
          label.position.x = point.x;
          label.position.z = point.z;
          built.group.add(label);
        }
        rt.routeGroups = built.routeGroups;
        for (const group of built.routeGroups.subway.children)
          group.visible = !latest.current.routeFilter || latest.current.routeFilter === "all" || group.userData.routeId === latest.current.routeFilter;
        rt.setTrainCutaway = built.setTrainCutaway;
        rt.setMapAnnotations = built.setMapAnnotations;
        rt.setMapAnnotations(latest.current.view === "city");
        // A distant miniature skyline keeps the inspection view grounded in New York.
        background = built.group.clone();
        background.position.set(-4, -2.5, -62);
        background.scale.setScalar(0.45);
        background.rotation.y = 0.16;
        stage.add(background);
        // Late geometry must reflect the active system even when the rider has
        // already moved the camera and a full view reset would be disruptive.
        for (const [system, routes] of Object.entries(built.routeGroups))
          routes.visible = system === latest.current.system;
        if (!rt.userMoved && !rt.followedId) {
          setView(rt, latest.current.view, latest.current.system, true);
          if (latest.current.view === "city" && latest.current.selectedStation)
            focusStation(rt, latest.current.selectedStation, true);
        } else rt.invalidate(true);
        const followed = latest.current.vehicles?.find(
          (vehicle) =>
            vehicle.id === latest.current.selectedVehicleId &&
            Date.now() / 1000 < vehicleExpiry(vehicle) &&
            isOnTable(vehicle.lon, vehicle.lat),
        );
        if (
          followed &&
          latest.current.view === "city" &&
          rt.cancelledFollowId !== followed.id
        )
          focusVehicle(rt, followed);
        setLoading(false);
        latest.current.onReady?.(true);
      })
      .catch((error) => {
        if (stopped || contextLost || (error?.name === "AbortError" && !assetsTimedOut))
          return;
        setLoading(false);
        setMapUnavailable(true);
        latest.current.onReady?.(true);
      })
      .finally(() => window.clearTimeout(assetTimeout));
    const observer = new ResizeObserver(() => {
      const width = container.clientWidth,
        height = container.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      applyRenderBudget();
      // Refit an untouched view after orientation/layout changes, while keeping
      // a rider's deliberate zoom/rotation and an active follow camera intact.
      if (!rt.userMoved && !rt.followedId) {
        setView(rt, latest.current.view, latest.current.system, true);
        if (latest.current.view === "city" && latest.current.selectedStation)
          focusStation(rt, latest.current.selectedStation, true);
      }
      rt.invalidate();
    });
    observer.observe(container);
    const intersection = new IntersectionObserver(
      (entries) => {
        const nextVisible = entries[0]?.isIntersecting ?? true;
        const reappeared = nextVisible && !visible;
        visible = nextVisible;
        if (reappeared) rt.invalidate();
        else if (!visible) loop.cancel();
      },
      { rootMargin: "100px" },
    );
    intersection.observe(container);
    // Browsers may discard a canvas's composited image in a background tab.
    // An otherwise still city must redraw when the rider comes back.
    const visibilityChanged = () => {
      if (!document.hidden) rt.invalidate();
      else loop.cancel();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    const stopFollowing = () => {
      rt.transitioning = false;
      rt.userMoved = true;
      if (rt.followedId) {
        rt.cancelledFollowId = rt.followedId;
        rt.followedId = null;
        rt.setTrainCutaway?.(null);
        rt.invalidate(true);
        rt.selected.visible = latest.current.view === "city";
        latest.current.onFollowEnd?.("gesture");
      }
    };
    const start = () => {
      rt.transitioning = false;
    };
    controls.addEventListener("start", start);
    const controlsEnded = () => {
      if (!stopped && !contextLost && latest.current.view === "city")
        rt.refreshFleetMembership();
    };
    controls.addEventListener("end", controlsEnded);
    const controlsChanged = () => rt.invalidate();
    controls.addEventListener("change", controlsChanged);
    const pointer = createTapTracker();
    const down = (event: PointerEvent) => {
      pointer.down(event);
    };
    const move = (event: PointerEvent) => {
      if (pointer.move(event)) stopFollowing();
    };
    const cancel = (event: PointerEvent) => pointer.cancel(event);
    const blur = () => pointer.clear();
    const wheel = () => stopFollowing();
    const up = (event: PointerEvent) => {
      const tapped = pointer.up(event);
      if (latest.current.view !== "city" || !tapped || contextLost) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      camera.updateMatrixWorld();
      // Station dots can be only a few pixels wide at city scale. Use a fixed
      // touch tolerance, while still choosing the closest visible station.
      const candidates: {
        kind: "station" | "vehicle";
        id: string;
        point: THREE.Vector3;
        screen: THREE.Vector3;
        distance: number;
      }[] = [];
      const addCandidate = (
        kind: "station" | "vehicle",
        id: string,
        point: THREE.Vector3,
      ) => {
        const screen = point.clone().project(camera);
        if (screen.z < -1 || screen.z > 1) return;
        const x = rect.left + ((screen.x + 1) * rect.width) / 2;
        const y = rect.top + ((1 - screen.y) * rect.height) / 2;
        const distance = Math.hypot(x - event.clientX, y - event.clientY);
        if (distance <= (tapped.touch ? 20 : 12))
          candidates.push({ kind, id, point, screen, distance });
      };
      for (const station of rt.visibleStations) {
        const point = toWorld(station.lon, station.lat);
        point.y = 1.48;
        addCandidate("station", station.id, point);
      }
      for (const vehicle of rt.visibleVehicles) {
        const pose = rt.displayedVehiclePoses.get(vehicle.id);
        if (!pose?.visible || Date.now() / 1000 >= vehicleExpiry(vehicle)) continue;
        const point = toWorld(pose.lon, pose.lat);
        point.y = 2;
        addCandidate("vehicle", vehicle.id, point);
      }
      candidates.sort((a, b) => a.distance - b.distance);
      for (const candidate of candidates.slice(0, 1)) {
        // Geographic map symbols stay selectable even where illustrated
        // buildings overlap them. No expensive per-building hit test on taps.
        if (candidate.kind === "station")
          latest.current.onStationSelect?.(candidate.id);
        else latest.current.onVehicleSelect?.(candidate.id);
        return;
      }
    };
    const key = (event: KeyboardEvent) => {
      if (
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "-"].includes(
          event.key,
        )
      )
        return;
      event.preventDefault();
      stopFollowing();
      const offset = camera.position.clone().sub(controls.target);
      if (event.key === "+" || event.key === "-")
        offset.multiplyScalar(event.key === "+" ? 0.9 : 1.1);
      else {
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta +=
          event.key === "ArrowLeft"
            ? 0.12
            : event.key === "ArrowRight"
              ? -0.12
              : 0;
        spherical.phi = THREE.MathUtils.clamp(
          spherical.phi +
            (event.key === "ArrowUp"
              ? -0.1
              : event.key === "ArrowDown"
                ? 0.1
                : 0),
          0.12,
          Math.PI * 0.47,
        );
        offset.setFromSpherical(spherical);
      }
      offset.clampLength(controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      rt.refreshFleetMembership();
      rt.invalidate();
    };
    const lost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      renderer.domElement.tabIndex = -1;
      renderer.domElement.setAttribute("aria-hidden", "true");
      controls.enabled = false;
      loop.cancel();
      setFailed(true);
      setLoading(false);
      latest.current.onReady?.(false);
    };
    renderer.domElement.addEventListener("pointerdown", down);
    renderer.domElement.addEventListener("pointermove", move);
    renderer.domElement.addEventListener("pointerup", up);
    renderer.domElement.addEventListener("pointercancel", cancel);
    renderer.domElement.addEventListener("wheel", wheel, { passive: true });
    renderer.domElement.addEventListener("keydown", key);
    renderer.domElement.addEventListener("webglcontextlost", lost);
    window.addEventListener("blur", blur);
    const motionPreferenceChanged = () => {
      controls.enableDamping = !reduced.matches;
      rt.invalidate();
    };
    reduced.addEventListener("change", motionPreferenceChanged);
    let lastVehicleFrame = 0;
    const labelViewPosition = new THREE.Vector3();
    const render = (time: number) => {
      if (stopped || !visible || document.hidden || contextLost) return false;
      // The display train is parked. Rendering is driven by input, camera
      // travel and feed changes; an idle view spends no frames spinning wheels.
      const dt = Math.min((time - lastFrame) / 1000, 0.1);
      lastFrame = time;
      if (rt.transitioning) {
        const step = cameraEasingStep(
          dt,
          time - rt.transitionStartedAt,
          reduced.matches,
          reducedQuality,
        );
        camera.position.lerp(rt.cameraGoal, step);
        controls.target.lerp(rt.targetGoal, step);
        if (
          camera.position.distanceToSquared(rt.cameraGoal) < 0.04 &&
          controls.target.distanceToSquared(rt.targetGoal) < 0.04
        ) {
          camera.position.copy(rt.cameraGoal);
          controls.target.copy(rt.targetGoal);
          rt.transitioning = false;
          if (rt.pendingFleetRefresh) {
            rt.pendingFleetRefresh = false;
            rt.refreshFleetMembership();
          }
        }
      }
      const animateVehicles = rt.motionActive && latest.current.view === "city" && !latest.current.paused && !reduced.matches;
      if (animateVehicles && time - lastVehicleFrame >= (reducedQuality ? 66 : 33)) {
        rt.motionActive = rt.updateVehiclePositions(Date.now() / 1000);
        rt.dirty = true;
        lastVehicleFrame = time;
      }
      if (rt.selectedTrainModel) rt.selectedTrainModel.visible = camera.position.distanceTo(controls.target) < 105;
      const changed = controls.update();
      if (changed || rt.transitioning || rt.dirty) {
        try {
          if (rt.selectedStationLabel) {
            // A full-size label masks Manhattan at borough scale. Keep its
            // station pin and reveal the label automatically on zoom-in.
            rt.selectedStationLabel.visible = camera.position.distanceTo(controls.target) <= 220;
            // Center the annotation and keep its screen width legible at every
            // zoom, including narrow phones. No textures rebuild while moving.
            camera.updateMatrixWorld();
            labelViewPosition.copy(rt.selectedStationLabel.position).applyMatrix4(camera.matrixWorldInverse);
            const pixelsToWorld = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.abs(labelViewPosition.z) / Math.max(1, container.clientHeight);
            const labelWidth = Math.min(240, Math.max(120, container.clientWidth - 40)) * pixelsToWorld;
            rt.selectedStationLabel.scale.set(labelWidth, labelWidth * rt.selectedStationLabel.userData.labelAspect, 1);
          }
          const renderStarted = performance.now();
          renderer.render(scene, camera);
          const renderDuration = performance.now() - renderStarted;
          rt.dirty = false;
          if (qualityMonitor.observe(renderDuration)) {
            reducedQuality = true;
            controls.dampingFactor = 0.16;
            applyRenderBudget();
            rt.invalidate(true);
          }
        } catch {
          contextLost = true;
          renderer.domElement.tabIndex = -1;
          renderer.domElement.setAttribute("aria-hidden", "true");
          controls.enabled = false;
          setFailed(true);
          setLoading(false);
          latest.current.onReady?.(false);
          return false;
        }
      }
      return rt.transitioning || changed || rt.dirty || animateVehicles;
    };
    const loop = createFrameLoop({
      requestFrame: (callback) => requestAnimationFrame(callback),
      cancelFrame: (id) => cancelAnimationFrame(id),
      render,
    });
    rt.invalidate = (shadows = false) => {
      if (stopped || contextLost) return;
      rt.dirty = true;
      if (shadows) renderer.shadowMap.needsUpdate = true;
      if (visible && !document.hidden) loop.request();
    };
    rt.invalidate(true);
    return () => {
      stopped = true;
      abort.abort();
      window.clearTimeout(assetTimeout);
      loop.dispose();
      observer.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", visibilityChanged);
      controls.removeEventListener("start", start);
      controls.removeEventListener("end", controlsEnded);
      controls.removeEventListener("change", controlsChanged);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", down);
      renderer.domElement.removeEventListener("pointermove", move);
      renderer.domElement.removeEventListener("pointerup", up);
      renderer.domElement.removeEventListener("pointercancel", cancel);
      renderer.domElement.removeEventListener("wheel", wheel);
      renderer.domElement.removeEventListener("keydown", key);
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      window.removeEventListener("blur", blur);
      reduced.removeEventListener("change", motionPreferenceChanged);
      disposeTree(scene);
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      if (runtime.current === rt) runtime.current = null;
    };
  }, [retry]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    setView(rt, props.view, props.system);
    if (props.view === "city" && !props.selectedVehicleId && props.selectedStation)
      focusStation(rt, props.selectedStation);
  }, [props.view, props.system, props.resetToken, retry]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt?.routeGroups) return;
    for (const group of rt.routeGroups.subway.children)
      group.visible = !props.routeFilter || props.routeFilter === "all" || group.userData.routeId === props.routeFilter;
    rt.invalidate();
  }, [props.routeFilter]);
  useEffect(() => {
    runtime.current?.invalidate();
  }, [props.paused]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    disposeTree(rt.markers);
    rt.markers.clear();
    rt.invalidate(true);
    rt.visibleStations = (props.stations || []).filter(
      (s) =>
        Number.isFinite(s.lat) &&
        Number.isFinite(s.lon) &&
        isOnTable(s.lon, s.lat),
    );
    if (!rt.visibleStations.length) return;
    const markers = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.65, 0.65, 0.22, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.44,
      }),
      rt.visibleStations.length,
    );
    const transform = new THREE.Object3D();
    rt.visibleStations.forEach((station, i) => {
      const p = toWorld(station.lon, station.lat);
      transform.position.set(p.x, 1.48, p.z);
      transform.updateMatrix();
      markers.setMatrixAt(i, transform.matrix);
      markers.setColorAt(i, new THREE.Color(props.system === "subway" && station.routes?.[0] ? lineColor(station.routes[0]) : trainColors[props.system]));
    });
    markers.userData.kind = "station";
    markers.castShadow = true;
    rt.markers.add(markers);
  }, [props.stations, props.system, retry]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    disposeTree(rt.vehicles);
    rt.vehicles.clear();
    rt.invalidate(true);
    const visible = (props.vehicles || []).filter(
      (v) => Number.isFinite(v.lat) && Number.isFinite(v.lon) && isOnTable(v.lon, v.lat),
    );
    const center = { lon: rt.controls.target.x / 760 - 73.97, lat: 40.7525 - rt.controls.target.z / 1000 };
    rt.visibleVehicles = boundedFleet(visible, props.selectedVehicleId, center, 240);
    let unselected = rt.visibleVehicles.filter(v => v.id !== props.selectedVehicleId);
    const positions = unselected.map(v => ({id:v.id, x:0, z:0, bearing:v.bearing, visible:true, color:props.system === "subway" && v.routeId ? lineColor(v.routeId) : trainColors[props.system]}));
    const fleet = makeMapFleet(trainColors[props.system], positions);
    rt.vehicles.add(fleet);
    const chosen = rt.visibleVehicles.find(v => v.id === props.selectedVehicleId);
    let selectedRoot: THREE.Group | null = null;
    rt.selectedTrainModel = null;
    if (chosen) {
      selectedRoot = new THREE.Group();
      const train = makeTrain(props.system, 2, props.system === "subway" && chosen.routeId ? lineColor(chosen.routeId) : undefined);
      train.scale.setScalar(.12);
      train.position.y = 1.5;
      train.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = false; });
      selectedRoot.add(train);
      rt.selectedTrainModel = train;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.25, .1, 8, 32),
        new THREE.MeshBasicMaterial({color:0xe2b44f}),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 1.47;
      selectedRoot.add(ring);
      rt.vehicles.add(selectedRoot);
    }
    const nextPoint = new THREE.Vector3();
    const delta = new THREE.Vector3();
    let lastCutaway = 0;
    rt.displayedVehiclePoses.clear();
    rt.updateVehiclePositions = (now, animate = true) => {
      let moving = false;
      const poseFor = (vehicle: SceneVehicle) => {
        const live = vehiclePose(vehicle, now);
        const pose = displayPose(live, rt.displayedVehiclePoses.get(vehicle.id), animate);
        rt.displayedVehiclePoses.set(vehicle.id, pose);
        return pose;
      };
      unselected.forEach((v, i) => {
        const pose = poseFor(v);
        positions[i].x = (pose.lon + 73.97) * 760;
        positions[i].z = -(pose.lat - 40.7525) * 1000;
        positions[i].bearing = pose.bearing;
        positions[i].visible = pose.visible;
        moving ||= pose.moving;
      });
      fleet.userData.updatePositions?.(positions);
      if (chosen && selectedRoot) {
        const pose = poseFor(chosen);
        selectedRoot.visible = pose.visible;
        selectedRoot.position.set((pose.lon + 73.97) * 760, 0, -(pose.lat - 40.7525) * 1000);
        selectedRoot.rotation.y = Math.PI / 2 - pose.bearing * Math.PI / 180;
        moving ||= pose.moving;
        if (rt.followedId === chosen.id && pose.visible) {
          nextPoint.copy(selectedRoot.position).setY(2.5);
          delta.copy(nextPoint).sub(rt.targetGoal);
          rt.targetGoal.copy(nextPoint);
          rt.cameraGoal.add(delta);
          if (!rt.transitioning) { rt.camera.position.add(delta); rt.controls.target.add(delta); }
          if (now - lastCutaway > 1) { rt.setTrainCutaway?.(nextPoint, rt.cameraGoal); lastCutaway = now; }
        } else if (rt.followedId === chosen.id && !pose.visible) {
          rt.followedId = null;
          rt.cancelledFollowId = chosen.id;
          rt.setTrainCutaway?.(null);
          latest.current.onFollowEnd?.("unavailable");
        }
      }
      return moving;
    };
    rt.motionActive = rt.updateVehiclePositions(Date.now() / 1000);
    // A paused, reduced-motion or offscreen map does not run RAF forever just
    // to age data. One timer per next expiry hides stale symbols without moving
    // the remaining fleet; redraw waits until the scene is actually visible.
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleExpiry = () => {
      const now = Date.now() / 1000;
      const next = Math.min(Infinity, ...rt.visibleVehicles.map(vehicleExpiry).filter(expiry => expiry > now));
      if (!Number.isFinite(next)) return;
      expiryTimer = setTimeout(() => {
        rt.motionActive = rt.updateVehiclePositions(Date.now() / 1000, false);
        rt.invalidate();
        scheduleExpiry();
      }, Math.max(10, (next - now) * 1000 + 10));
    };
    rt.refreshFleetMembership = () => {
      const now = Date.now() / 1000;
      const center = { lon: rt.controls.target.x / 760 - 73.97, lat: 40.7525 - rt.controls.target.z / 1000 };
      const next = boundedFleet(visible.filter(v => now < vehicleExpiry(v)), props.selectedVehicleId, center, 240);
      if (next.length === rt.visibleVehicles.length && next.every((v, i) => v.id === rt.visibleVehicles[i].id)) return;
      // Re-center only after a completed gesture/camera move. The capped GPU
      // pool is reused; panning never rebuilds its geometry or materials.
      rt.visibleVehicles = next;
      unselected = next.filter(v => v.id !== props.selectedVehicleId);
      const retained = new Set(next.map(v => v.id));
      for (const id of rt.displayedVehiclePoses.keys())
        if (!retained.has(id)) rt.displayedVehiclePoses.delete(id);
      unselected.forEach((vehicle, i) => {
        const position = positions[i] || {id:vehicle.id,x:0,z:0,bearing:vehicle.bearing,visible:true,color:trainColors[props.system] as number|string};
        position.id = vehicle.id;
        position.color = props.system === "subway" && vehicle.routeId ? lineColor(vehicle.routeId) : trainColors[props.system];
        positions[i] = position;
      });
      positions.length = unselected.length;
      const animate = !latest.current.paused && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      rt.motionActive = rt.updateVehiclePositions(now, animate);
      if (expiryTimer !== undefined) clearTimeout(expiryTimer);
      scheduleExpiry();
      rt.invalidate();
    };
    scheduleExpiry();
    return () => {
      if (expiryTimer !== undefined) clearTimeout(expiryTimer);
      rt.refreshFleetMembership = () => {};
    };
  }, [props.vehicles, props.system, props.selectedVehicleId, retry]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    if (!props.selectedVehicleId) {
      rt.followedId = null;
      rt.cancelledFollowId = null;
      rt.setTrainCutaway?.(null);
      rt.selected.visible = props.view === "city";
      rt.invalidate(true);
      return;
    }
    if (props.view !== "city") {
      rt.followedId = null;
      rt.setTrainCutaway?.(null);
      rt.invalidate(true);
      return;
    }
    if (rt.cancelledFollowId === props.selectedVehicleId) return;
    const vehicle = props.vehicles?.find(
      (v) =>
        v.id === props.selectedVehicleId &&
        Date.now() / 1000 < vehicleExpiry(v) &&
        Number.isFinite(v.lat) &&
        Number.isFinite(v.lon),
    );
    if (!vehicle || !isOnTable(vehicle.lon, vehicle.lat)) {
      rt.followedId = null;
      rt.cancelledFollowId = props.selectedVehicleId;
      rt.setTrainCutaway?.(null);
      rt.invalidate(true);
      latest.current.onFollowEnd?.(vehicle ? "off-table" : "unavailable");
      return;
    }
    focusVehicle(rt, vehicle);
  }, [
    props.selectedVehicleId,
    props.vehicles,
    props.view,
    props.system,
    retry,
  ]);
  useEffect(() => {
    const rt = runtime.current;
    if (!rt) return;
    disposeTree(rt.selected);
    rt.selected.clear();
    rt.selectedStationLabel = null;
    rt.invalidate(true);
    const station = props.selectedStation;
    if (!station || !isOnTable(station.lon, station.lat)) return;
    const p = toWorld(station.lon, station.lat);
    if (latest.current.view === "city" && !latest.current.selectedVehicleId) {
      focusStation(rt, station);
    }
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 3, 10),
      new THREE.MeshStandardMaterial({
        color: 0xd8a635,
        metalness: 0.3,
        roughness: 0.35,
      }),
    );
    pin.position.set(p.x, 2.9, p.z);
    pin.castShadow = true;
    rt.selected.add(pin);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 16, 10),
      new THREE.MeshStandardMaterial({
        color: 0xf2c14b,
        metalness: 0.2,
        roughness: 0.3,
      }),
    );
    head.position.set(p.x, 4.4, p.z);
    head.castShadow = true;
    rt.selected.add(head);
    const label = makeStationLabel(station.name);
    if (label) {
      label.position.set(p.x, 7, p.z);
      rt.selectedStationLabel = label;
      rt.selected.add(label);
    }
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.7, 0.15, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0xf4d991, roughness: 0.4 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.x, 1.63, p.z);
    rt.selected.add(ring);
  }, [props.selectedStation, retry]);
  const mapControl = (action: "in" | "out" | "north" | "overview") => {
    const rt = runtime.current;
    if (!rt) return;
    rt.userMoved = true;
    rt.transitioning = false;
    if (rt.followedId) {
      rt.cancelledFollowId = rt.followedId;
      rt.followedId = null;
      rt.setTrainCutaway?.(null);
      latest.current.onFollowEnd?.("gesture");
    }
    const offset = rt.camera.position.clone().sub(rt.controls.target);
    if (action === "in" || action === "out") {
      offset.multiplyScalar(action === "in" ? .72 : 1.38).clampLength(rt.controls.minDistance, rt.controls.maxDistance);
      rt.cameraGoal.copy(rt.controls.target).add(offset);
      rt.targetGoal.copy(rt.controls.target);
    } else if (action === "north") {
      const distance = offset.length();
      rt.cameraGoal.copy(rt.controls.target).add(new THREE.Vector3(0, distance * .82, distance * .57));
      rt.targetGoal.copy(rt.controls.target);
    } else {
      const center = toWorld((cityBounds.west + cityBounds.east) / 2, (cityBounds.south + cityBounds.north) / 2);
      center.y = 0;
      const fit = Math.max(1, .95 / Math.max(rt.camera.aspect, .35));
      rt.targetGoal.copy(center);
      rt.cameraGoal.copy(center).add(new THREE.Vector3(0, 620 * fit, 420 * fit));
      rt.controls.maxDistance = Math.max(1050, rt.cameraGoal.distanceTo(center) * 1.1);
    }
    rt.transitioning = true;
    rt.pendingFleetRefresh = true;
    rt.transitionStartedAt = performance.now();
    rt.invalidate(true);
  };
  return (
    <div
      ref={host}
      className="rail-scene"
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 350,
        overflow: "hidden",
        background: "#c6d4cd",
      }}
    >
      {!failed && props.view === "city" && (
        <div className="rail-map-controls" role="group" aria-label="Map controls" style={{position:"absolute",zIndex:2,right:12,bottom:76,display:"flex",gap:1,background:"#1b3037",border:"1px solid #50666a",borderRadius:6,overflow:"hidden",boxShadow:"0 3px 10px #10202733"}}>
          {([["in", "+", "Zoom in"], ["out", "−", "Zoom out"], ["north", "N ↑", "Face north"], ["overview", "NYC", "Show all five boroughs"]] as const).map(([action, title, label]) => <button key={action} type="button" aria-label={label} title={label} onClick={() => mapControl(action)} style={{minWidth:44,minHeight:44,padding:"0 12px",background:"#f2eddf",color:"#17313b",border:0,fontSize:action === "in" || action === "out" ? 25 : 13,fontWeight:700,cursor:"pointer"}}>{title}</button>)}
        </div>
      )}
      {loading && !failed && (
        <div
          role="status"
          style={{
            position: "absolute",
            left: 24,
            right: 24,
            bottom: 132,
            zIndex: 4,
            padding: "10px 14px",
            background: "#f0eadb",
            color: "#203334",
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          Building your city view…
        </div>
      )}
      {mapUnavailable && !failed && (
        <div
          role="status"
          style={{
            position: "absolute",
            left: 24,
            bottom: 132,
            right: 24,
            zIndex: 4,
            padding: "10px 14px",
            background: "#f0eadb",
            color: "#203334",
            fontSize: 14,
          }}
        >
          The city geometry could not load. Train models and live departure
          lists are still available.
        </div>
      )}
      {failed && (
        <div
          role="status"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 5,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: 24,
            color: "#243c3d",
            background: "#d3ddd3",
            textAlign: "center",
          }}
        >
          <strong style={{ fontSize: 24, marginTop: "auto" }}>Your trains are still here.</strong>
          <p style={{ maxWidth: 370, fontSize: 16, lineHeight: 1.5 }}>
            This device could not display the 3D map. Station search and live
            arrivals still work outside the map.
          </p>
          <button
            ref={retryButton}
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            style={{
              padding: "12px 18px",
              background: "#243c3d",
              color: "#fff",
              border: 0,
              fontSize: 16,
              cursor: "pointer",
              marginBottom: "auto",
              flexShrink: 0,
            }}
          >
            Reload 3D view
          </button>
        </div>
      )}
    </div>
  );
}
