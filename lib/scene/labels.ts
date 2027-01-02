import * as THREE from "three";

/** Small, bounded canvas labels; no remote fonts or image downloads in WebGL. */
function labelTexture(title: string, subtitle?: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = subtitle ? 192 : 120;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#14292d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#f3c43d";
  context.fillRect(0, 0, 12, canvas.height);
  context.fillStyle = "#f6f1e4";
  let fontSize = subtitle ? 44 : 45;
  context.font = `600 ${fontSize}px "IBM Plex Sans", Arial, sans-serif`;
  while (context.measureText(title).width > 704 && fontSize > 23) {
    fontSize -= 1;
    context.font = `600 ${fontSize}px "IBM Plex Sans", Arial, sans-serif`;
  }
  context.textBaseline = "middle";
  context.fillText(title, 36, subtitle ? 71 : 60, 704);
  if (subtitle) {
    context.font = '500 27px "IBM Plex Mono", monospace';
    context.fillStyle = "#b8c9c8";
    context.fillText(subtitle, 36, 134, 704);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

export function makeStationLabel(name: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 168;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#14292d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#f3c43d";
  context.fillRect(0, 0, 10, canvas.height);
  context.fillStyle = "#f6f1e4";
  context.textBaseline = "middle";
  // Two lines preserve readable station names on a narrow phone screen.
  let lines: string[] = [];
  let fontSize = 44;
  do {
    context.font = `600 ${fontSize}px "IBM Plex Sans", Arial, sans-serif`;
    lines = [""];
    for (const word of name.trim().split(/\s+/)) {
      const index = lines.length - 1;
      const candidate = lines[index] ? `${lines[index]} ${word}` : word;
      if (lines[index] && context.measureText(candidate).width > 568) lines.push(word);
      else lines[index] = candidate;
    }
    if (lines.length <= 2 || fontSize <= 30) break;
    fontSize -= 2;
  } while (true);
  if (lines.length > 2) lines = [lines[0], lines.slice(1).join(" ")];
  lines.forEach((text, index) => context.fillText(text, 36, lines.length === 1 ? 84 : 58 + index * 52, 568));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, depthWrite: false, depthTest: false, transparent: true }),
  );
  sprite.scale.set(18, 18 * canvas.height / canvas.width, 1);
  sprite.center.set(0.5, 0.5);
  sprite.renderOrder = 100;
  sprite.userData.labelAspect = canvas.height / canvas.width;
  return sprite;
}

export function makeModelPlaque() {
  const map = labelTexture("STREETCODE NYC");
  if (!map) return null;
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(15, 2.34),
    new THREE.MeshStandardMaterial({ map, roughness: 0.75, metalness: 0.08 }),
  );
  // Inset on the platform surface, not floating in the scene.
  plaque.position.set(-24, -1.5, 10.01);
  return plaque;
}

/** Geographic context stays on the map surface instead of covering controls. */
export function makePlaceLabel(name: string, water = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 80;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.font = '600 32px "IBM Plex Sans", Arial, sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = water ? "#d6e5de" : "#243c3d";
  context.fillText(name, 256, 40, 490);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(37, 5.8), new THREE.MeshBasicMaterial({map: texture, transparent: true, depthWrite: false}));
  label.rotation.x = -Math.PI / 2;
  label.position.y = water ? .1 : 1.23;
  return label;
}
