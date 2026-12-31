import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const MODEL_URLS = {
  xbot: [
    'assets/models/Xbot.glb',
    'https://threejs.org/examples/models/gltf/Xbot.glb',
  ],
  michelle: [
    'assets/models/Michelle.glb',
    'https://threejs.org/examples/models/gltf/Michelle.glb',
  ],
  soldier: [
    'assets/models/Soldier.glb',
    'https://threejs.org/examples/models/gltf/Soldier.glb',
  ],
};

const cache = {
  xbot: null,
  michelle: null,
  soldier: null,
  michelleClips: null,
};

let loadPromise = null;

function loadFirstAvailable(loader, urls) {
  return new Promise((resolve) => {
    const tryNext = (index) => {
      if (index >= urls.length) {
        resolve(null);
        return;
      }
      loader.load(
        urls[index],
        (gltf) => resolve(gltf),
        undefined,
        () => tryNext(index + 1)
      );
    };
    tryNext(0);
  });
}

export function preloadCharacterAssets() {
  if (loadPromise) return loadPromise;
  const loader = new GLTFLoader();
  loadPromise = Promise.all([
    loadFirstAvailable(loader, MODEL_URLS.xbot),
    loadFirstAvailable(loader, MODEL_URLS.michelle),
    loadFirstAvailable(loader, MODEL_URLS.soldier),
  ]).then(([xbot, michelle, soldier]) => {
    cache.xbot = xbot;
    cache.michelle = michelle;
    cache.soldier = soldier;
    cache.michelleClips = retargetXbotClipsToMichelle(xbot, michelle);
    if (!soldier) {
      console.warn('Soldier.glb could not be loaded; falling back to Xbot rigs.');
    }
    if (!xbot && !soldier) {
      console.warn('Humanoid GLBs could not be loaded; using sculpted fallback rigs.');
    }
    return cache;
  });
  return loadPromise;
}

function findSkinnedMesh(root) {
  let mesh = null;
  root.traverse((obj) => {
    if (!mesh && obj.isSkinnedMesh) mesh = obj;
  });
  return mesh;
}

function rotationOnlyClips(clips) {
  return clips.map((clip) => {
    const tracks = clip.tracks.filter((track) => track.name.endsWith('.quaternion'));
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  });
}

function retargetXbotClipsToMichelle(xbotGltf, michelleGltf) {
  if (!xbotGltf || !michelleGltf) return null;

  const sourceRoot = SkeletonUtils.clone(xbotGltf.scene);
  const targetRoot = SkeletonUtils.clone(michelleGltf.scene);
  const sourceSkin = findSkinnedMesh(sourceRoot);
  const targetSkin = findSkinnedMesh(targetRoot);
  if (!sourceSkin || !targetSkin) return null;

  const holder = new THREE.Group();
  holder.add(sourceRoot, targetRoot);
  holder.updateMatrixWorld(true);

  const sourceNames = new Set(sourceSkin.skeleton.bones.map((bone) => bone.name));
  const names = {};
  for (const bone of targetSkin.skeleton.bones) {
    if (sourceNames.has(bone.name)) names[bone.name] = bone.name;
  }

  const options = {
    hip: 'mixamorigHips',
    names,
    preserveBonePositions: true,
    fps: 24,
    hipInfluence: new THREE.Vector3(0, 1, 0),
  };

  const wanted = new Set(['idle', 'walk', 'run']);
  const sourceClips = (xbotGltf.animations || []).filter((clip) =>
    wanted.has(clip.name.toLowerCase())
  );
  const clipsToBake = sourceClips.length ? sourceClips : xbotGltf.animations || [];

  try {
    return clipsToBake.map((clip) => {
      const retargeted = SkeletonUtils.retargetClip(targetSkin, sourceSkin, clip, options);
      const tracks = retargeted.tracks.map((track) => {
        const renamed = track.clone();
        renamed.name = renamed.name.replace(/^\.bones\[([^\]]+)\]\./, '$1.');
        return renamed;
      });
      return new THREE.AnimationClip(clip.name, retargeted.duration, tracks);
    });
  } catch (err) {
    console.warn('Michelle retarget failed, using rotation-only Mixamo clips.', err);
    return rotationOnlyClips(xbotGltf.animations || []);
  }
}

function cloneFrom(gltf, animations, source) {
  if (!gltf) return null;
  return {
    model: SkeletonUtils.clone(gltf.scene),
    animations: animations || gltf.animations || [],
    source,
  };
}

export function cloneRiggedHuman(kind = 'xbot') {
  if (kind === 'michelle' && cache.michelle) {
    const animations = cache.michelleClips?.length
      ? cache.michelleClips
      : rotationOnlyClips(cache.xbot?.animations || cache.michelle.animations || []);
    return cloneFrom(cache.michelle, animations, 'michelle');
  }
  if (kind === 'soldier' && cache.soldier) {
    return cloneFrom(cache.soldier, cache.soldier.animations, 'soldier');
  }
  if (cache.soldier && kind !== 'xbot') {
    return cloneFrom(cache.soldier, cache.soldier.animations, 'soldier');
  }
  return cloneFrom(cache.xbot, cache.xbot?.animations, 'xbot');
}

export function findBone(model, shortName) {
  const variants = [
    shortName,
    `mixamorig${shortName}`,
    `mixamorig:${shortName}`,
  ];
  for (const name of variants) {
    const bone = model.getObjectByName(name);
    if (bone) return bone;
  }
  let found = null;
  model.traverse((obj) => {
    if (found || !obj.name) return;
    if (obj.name.endsWith(shortName) || obj.name.endsWith(`:${shortName}`)) {
      found = obj;
    }
  });
  return found;
}
