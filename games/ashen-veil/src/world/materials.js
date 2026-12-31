import * as THREE from 'three';

const glowTexCache = new Map();

function configureMap(tex, repeat, colorSpace = null) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  if (colorSpace) tex.colorSpace = colorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function heightCanvasToNormal(heightCanvas, strength = 2.6) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const sample = (x, y) => {
    const sx = (x + w) % w;
    const sy = (y + h) % h;
    return src[(sy * w + sx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * w + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function heightCanvasToRoughness(heightCanvas, low = 0.42, high = 0.94) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < src.length; i += 4) {
    const t = src[i] / 255;
    const rough = high - t * (high - low);
    const v = Math.round(rough * 255);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function getGlowTexture(colorHex = '#ffaa44') {
  if (glowTexCache.has(colorHex)) return glowTexCache.get(colorHex);

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0.0, `rgba(255,255,255,0.95)`);
  grad.addColorStop(0.22, `rgba(${r},${g},${b},0.75)`);
  grad.addColorStop(0.55, `rgba(${r},${g},${b},0.22)`);
  grad.addColorStop(1.0, `rgba(${r},${g},${b},0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  glowTexCache.set(colorHex, tex);
  return tex;
}

export function createGlowSprite(colorHex = '#ffaa44', scale = 2.0, opacity = 0.78) {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(colorHex),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  return sprite;
}

export function createMetalArmorMaterial({
  base = '#556072',
  highlight = '#8c99ad',
  crevice = '#1c2028',
  metalness = 0.78,
  roughness = 0.32,
  emissive = 0x000000,
  emissiveIntensity = 0.0,
} = {}) {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cCtx = colCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // Vertical metallic sheen gradient
  const grad = cCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, highlight);
  grad.addColorStop(0.45, base);
  grad.addColorStop(1, crevice);
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Plate seams & rivets
  cCtx.strokeStyle = crevice;
  cCtx.lineWidth = 3;
  bCtx.strokeStyle = '#303030';
  bCtx.lineWidth = 4;
  for (const y of [64, 128, 192]) {
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(size, y);
    cCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();
  }

  // Subtle brushed metal scratches
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 8 + Math.random() * 28;
    cCtx.strokeStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    cCtx.lineWidth = 1;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + len, y + (Math.random() - 0.5) * 6);
    cCtx.stroke();
  }

  const map = configureMap(new THREE.CanvasTexture(colCanvas), null, THREE.SRGBColorSpace);
  const normalMap = configureMap(new THREE.CanvasTexture(heightCanvasToNormal(bumpCanvas, 1.8)), null);
  const roughnessMap = configureMap(new THREE.CanvasTexture(heightCanvasToRoughness(bumpCanvas, 0.22, 0.58)), null);

  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap,
    metalness,
    roughness,
    emissive,
    emissiveIntensity,
    envMapIntensity: 1.25,
  });
}

export function createFabricMaterial({
  base = '#243a66',
  fold = '#131f38',
  trim = '#d4ae62',
  roughness = 0.72,
  metalness = 0.1,
  withBorder = true,
} = {}) {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, fold);
  grad.addColorStop(0.25, base);
  grad.addColorStop(0.5, fold);
  grad.addColorStop(0.75, base);
  grad.addColorStop(1, fold);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine cloth weave
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillRect(x, 0, 1, size);
  }

  if (withBorder) {
    ctx.fillStyle = trim;
    ctx.fillRect(0, size - 22, size, 10);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, size - 24, size, 2);
  }

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d');
  hCtx.fillStyle = '#6a6a6a';
  hCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#9a9a9a';
  for (let y = 0; y < size; y += 4) hCtx.fillRect(0, y, size, 1);
  for (let x = 0; x < size; x += 4) hCtx.fillRect(x, 0, 1, size);

  const map = configureMap(new THREE.CanvasTexture(colCanvas), null, THREE.SRGBColorSpace);
  const normalMap = configureMap(new THREE.CanvasTexture(heightCanvasToNormal(heightCanvas, 1.15)), null);
  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    roughness,
    metalness,
    envMapIntensity: 0.72,
  });
}

export function createDragonScaleMaterial() {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const eCtx = emCanvas.getContext('2d');

  ctx.fillStyle = '#1b1113';
  ctx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const r = 18;
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 10; col++) {
      const cx = col * 28 + (row % 2) * 14;
      const cy = row * 18;

      // Glowing ember vein under scale edge
      eCtx.strokeStyle = (row + col) % 3 === 0 ? '#ff5414' : '#701808';
      eCtx.lineWidth = 2;
      eCtx.beginPath();
      eCtx.arc(cx, cy, r, 0.1 * Math.PI, 0.9 * Math.PI);
      eCtx.stroke();

      // Scale plate
      const g = ctx.createRadialGradient(cx, cy - 4, 2, cx, cy, r);
      g.addColorStop(0, '#4a292d');
      g.addColorStop(0.7, '#27171a');
      g.addColorStop(1, '#120a0c');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d');
  hCtx.drawImage(colCanvas, 0, 0);

  const map = configureMap(new THREE.CanvasTexture(colCanvas), [2, 2], THREE.SRGBColorSpace);
  const emissiveMap = configureMap(new THREE.CanvasTexture(emCanvas), [2, 2], THREE.SRGBColorSpace);
  const normalMap = configureMap(new THREE.CanvasTexture(heightCanvasToNormal(heightCanvas, 2.8)), [2, 2]);

  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    emissiveMap,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.7,
    roughness: 0.38,
    metalness: 0.42,
    envMapIntensity: 1.1,
  });
}

export function createStonePBRTextures(baseHex, lineHex, accentHex, repeat = [4, 4]) {
  const size = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  ctx.fillStyle = lineHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#3a3a3a';
  bCtx.fillRect(0, 0, size, size);

  // Irregular courtyard cobbles instead of a perfect square grid
  const stones = [];
  let y = -8;
  let row = 0;
  while (y < size + 12) {
    const rowH = 34 + ((row * 17) % 18);
    let x = -((row % 2) * 22) - 10;
    while (x < size + 16) {
      const w = 28 + ((row * 13 + Math.floor(x)) % 26);
      const h = rowH - 4 - ((Math.floor(x) + row) % 7);
      stones.push({ x, y, w, h, row });
      x += w + 5;
    }
    y += rowH;
    row += 1;
  }

  for (const stone of stones) {
    const jitterX = ((stone.row * 9 + stone.x) % 5) - 2;
    const jitterY = ((stone.x * 3) % 4) - 1.5;
    const sx = stone.x + jitterX;
    const sy = stone.y + jitterY;
    ctx.fillStyle = baseHex;
    ctx.beginPath();
    ctx.moveTo(sx + 4, sy);
    ctx.lineTo(sx + stone.w - 3, sy + 2);
    ctx.lineTo(sx + stone.w, sy + stone.h - 4);
    ctx.lineTo(sx + 3, sy + stone.h);
    ctx.closePath();
    ctx.fill();

    const shade = ((stone.row + stone.x) % 5) - 2;
    ctx.fillStyle = shade > 0 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)';
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    bCtx.fillStyle = '#b0b0b0';
    bCtx.beginPath();
    bCtx.moveTo(sx + 4, sy);
    bCtx.lineTo(sx + stone.w - 3, sy + 2);
    bCtx.lineTo(sx + stone.w, sy + stone.h - 4);
    bCtx.lineTo(sx + 3, sy + stone.h);
    bCtx.closePath();
    bCtx.fill();
  }

  // Cracks, moss/ash & stone grain
  for (let i = 0; i < 3200; i++) {
    const px = Math.random() * size;
    const py = Math.random() * size;
    const w = 2 + Math.random() * 6;
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = Math.random() * 0.14;
    ctx.fillRect(px, py, w, w);

    bCtx.fillStyle = Math.random() > 0.5 ? '#b4b4b4' : '#656565';
    bCtx.globalAlpha = 0.25;
    bCtx.fillRect(px, py, 2, 2);
  }
  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  const map = configureMap(new THREE.CanvasTexture(colCanvas), repeat, THREE.SRGBColorSpace);
  const bumpMap = configureMap(new THREE.CanvasTexture(bumpCanvas), repeat);
  const normalMap = configureMap(new THREE.CanvasTexture(heightCanvasToNormal(bumpCanvas, 3.4)), repeat);
  const roughnessMap = configureMap(new THREE.CanvasTexture(heightCanvasToRoughness(bumpCanvas, 0.48, 0.96)), repeat);

  return { map, bumpMap, normalMap, roughnessMap };
}

export function createEnvironmentMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x070b14);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(24, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x15243f, side: THREE.BackSide })
  );
  envScene.add(sky);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(22, 24),
    new THREE.MeshBasicMaterial({ color: 0x1a1410, side: THREE.DoubleSide })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -6;
  envScene.add(ground);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xe7f0ff })
  );
  moon.position.set(-10, 12, -8);
  envScene.add(moon);

  const moonGlow = new THREE.Mesh(
    new THREE.SphereGeometry(4.6, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.18 })
  );
  moonGlow.position.copy(moon.position);
  envScene.add(moonGlow);

  const torch = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 7),
    new THREE.MeshBasicMaterial({ color: 0xff8a3a, side: THREE.DoubleSide })
  );
  torch.position.set(12, 3.2, 10);
  torch.lookAt(0, 0, 0);
  envScene.add(torch);

  const lyrium = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 6),
    new THREE.MeshBasicMaterial({ color: 0x4fd5ff, side: THREE.DoubleSide })
  );
  lyrium.position.set(-12, 4.4, -10);
  lyrium.lookAt(0, 0, 0);
  envScene.add(lyrium);

  const rim = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 8),
    new THREE.MeshBasicMaterial({ color: 0x9bb8f5, side: THREE.DoubleSide })
  );
  rim.position.set(0, 15, 2);
  rim.lookAt(0, 0, 0);
  envScene.add(rim);

  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  return envRT.texture;
}
