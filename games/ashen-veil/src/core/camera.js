import * as THREE from 'three';

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function dampAngle(current, target, lambda, dt) {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

const MODE_KEY = 'ashenVeil_cameraMode';

export class TacticalCamera {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.target = new THREE.Vector3(0, 1.52, 38);
    this.lookTarget = new THREE.Vector3(0, 1.52, 38);
    this.panOffset = new THREE.Vector3(0, 0, 0);
    this.smoothPos = new THREE.Vector3(0, 2.6, 42.4);

    this.yaw = 0;
    this.targetYaw = 0;
    this.pitch = 0.24;
    this.targetPitch = 0.24;
    this.distance = 3.28;
    this.targetDistance = 3.28;
    this.collisionDistance = 3.28;
    this.minDistance = 2.2;
    this.maxDistance = 6.1;
    this.shoulder = 0.78;

    this.mode = this._readStoredMode();
    this.eyeHeight = 1.62;
    this.fovThird = 54;
    this.fovFirst = 72;
    this.camera.fov = this.fovThird;
    this.camera.near = 0.12;
    this.camera.updateProjectionMatrix();

    this.shake = 0;
    this.shakeTime = 0;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.snap = true;
    this.orbitLock = 0;
    this.pointerLocked = false;
    this.orbitOnRight = false;

    this.raycaster = new THREE.Raycaster();
    this._origin = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._desiredTarget = new THREE.Vector3();
    this._desiredLook = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._lookDir = new THREE.Vector3();

    this._bindEvents();
  }

  _readStoredMode() {
    try {
      return localStorage.getItem(MODE_KEY) === 'first' ? 'first' : 'third';
    } catch (_) {
      return 'third';
    }
  }

  _storeMode() {
    try {
      localStorage.setItem(MODE_KEY, this.mode);
    } catch (_) {
      // Ignore private-mode storage failures.
    }
  }

  isFirstPerson() {
    return this.mode === 'first';
  }

  setMode(mode) {
    this.mode = mode === 'first' ? 'first' : 'third';
    this._storeMode();
    this.snap = true;
    if (this.mode === 'first') {
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch, -1.15, 1.05);
    } else {
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch, 0.1, 0.7);
      this.pitch = this.targetPitch;
    }
  }

  toggleMode() {
    this.setMode(this.mode === 'first' ? 'third' : 'first');
    return this.mode;
  }

  _bindEvents() {
    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousedown', (e) => {
      if (e.button === 1 || (this.orbitOnRight && e.button === 2)) {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.pointerLocked) {
        this.lookByDelta(e.movementX || 0, e.movementY || 0);
        return;
      }
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.lookByDelta(dx, dy);
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
      this.dragging = false;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 1 || e.button === 2) {
        this.dragging = false;
      }
    });

    this.domElement.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.mode === 'first' && !this.orbitOnRight) return;
      this.targetDistance = THREE.MathUtils.clamp(
        this.targetDistance + e.deltaY * 0.0048,
        this.minDistance,
        this.maxDistance
      );
    }, { passive: false });
  }

  lookByDelta(dx, dy) {
    if (!dx && !dy) return;
    const first = this.mode === 'first' && !this.orbitOnRight;
    this.targetYaw -= dx * (first ? 0.0041 : 0.0036);
    if (first) {
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0032, -1.15, 1.05);
    } else {
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0028, 0.1, 0.7);
    }
    this.orbitLock = 0.85;
  }

  requestPointerLock() {
    if (document.pointerLockElement === this.domElement) return;
    if (this.domElement.tabIndex < 0) this.domElement.tabIndex = 0;
    this.domElement.focus({ preventScroll: true });
    const lock = this.domElement.requestPointerLock;
    if (!lock) return;
    try {
      const result = lock.call(this.domElement);
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (_err) {
      // Pointer lock can be denied by the browser or the host surface.
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  addShake(amount) {
    const scale = this.mode === 'first' && !this.orbitOnRight ? 0.72 : 1;
    this.shake = Math.min(0.85, this.shake + amount * 0.55 * scale);
  }

  resetToHero(heroPos, heroYaw = 0) {
    this.panOffset.set(0, 0, 0);
    this.yaw = heroYaw;
    this.targetYaw = heroYaw;
    if (this.mode === 'first') {
      this.pitch = 0;
      this.targetPitch = 0;
    } else {
      this.pitch = 0.24;
      this.targetPitch = 0.24;
      this.distance = 3.28;
      this.targetDistance = 3.28;
      this.collisionDistance = 3.28;
    }
    this.target.set(heroPos.x, this.mode === 'first' ? this.eyeHeight : 1.48, heroPos.z);
    this.lookTarget.copy(this.target);
    this.snap = true;
    this.orbitLock = 0;
  }

  snapToHero(heroPos) {
    this.panOffset.set(0, 0, 0);
    this.target.set(heroPos.x, this.mode === 'first' ? this.eyeHeight : 1.48, heroPos.z);
    this.lookTarget.copy(this.target);
    this.snap = true;
  }

  panByInput(inputX, inputZ, dt) {
    const speed = 16 * dt;
    this.getForwardXZ();
    this.getRightXZ();
    this.panOffset.addScaledVector(this._right, inputX * speed);
    this.panOffset.addScaledVector(this._fwd, -inputZ * speed);
    this.panOffset.x = THREE.MathUtils.clamp(this.panOffset.x, -26, 26);
    this.panOffset.z = THREE.MathUtils.clamp(this.panOffset.z, -26, 26);
  }

  getForwardXZ() {
    return this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  getRightXZ() {
    return this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  _resolveCollision(origin, desiredPos, blockers) {
    if (!blockers || blockers.length === 0) return desiredPos.distanceTo(origin);
    this._dir.copy(desiredPos).sub(origin);
    const fullDist = this._dir.length();
    if (fullDist < 0.001) return fullDist;
    this._dir.multiplyScalar(1 / fullDist);
    this.raycaster.set(origin, this._dir);
    this.raycaster.far = fullDist;
    const hits = this.raycaster.intersectObjects(blockers, false);
    if (!hits.length) return fullDist;
    return Math.max(1.55, hits[0].distance - 0.34);
  }

  _applyShake(dt) {
    this._camPos.copy(this.smoothPos);
    if (this.shake > 0.004) {
      this.shakeTime += dt * 28;
      this._camPos.x += Math.sin(this.shakeTime * 1.7) * this.shake * 0.12;
      this._camPos.y += Math.cos(this.shakeTime * 2.1) * this.shake * 0.06;
      this._camPos.z += Math.sin(this.shakeTime * 1.3) * this.shake * 0.1;
      this.shake = Math.max(0, this.shake - dt * 4.2);
    }
    this.camera.position.copy(this._camPos);
  }

  _updateFov(isPaused, dt) {
    const want = !isPaused && this.mode === 'first' ? this.fovFirst : this.fovThird;
    if (Math.abs(this.camera.fov - want) < 0.05) {
      this.camera.fov = want;
    } else {
      this.camera.fov = damp(this.camera.fov, want, 9, dt);
    }
    this.camera.updateProjectionMatrix();
  }

  _updateFirstPerson(heroPos, dt, follow) {
    this.yaw = this.snap ? this.targetYaw : dampAngle(this.yaw, this.targetYaw, 22, dt);
    this.pitch = this.snap ? this.targetPitch : damp(this.pitch, this.targetPitch, 20, dt);

    const eyeY = follow.eyeHeight || this.eyeHeight;
    this._desiredPos.set(heroPos.x, heroPos.y + eyeY, heroPos.z);
    this.getForwardXZ();
    this._desiredPos.addScaledVector(this._fwd, 0.12);

    if (this.snap) {
      this.smoothPos.copy(this._desiredPos);
      this.snap = false;
    } else {
      this.smoothPos.x = damp(this.smoothPos.x, this._desiredPos.x, 18, dt);
      this.smoothPos.y = damp(this.smoothPos.y, this._desiredPos.y, 16, dt);
      this.smoothPos.z = damp(this.smoothPos.z, this._desiredPos.z, 18, dt);
    }

    this._applyShake(dt);
    this._lookDir.set(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      -Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    this.lookTarget.copy(this._camPos).add(this._lookDir);
    this.camera.lookAt(this.lookTarget);
  }

  update(heroPos, isPaused, rawDt, follow = {}) {
    const dt = Math.max(0.0001, rawDt);
    this.orbitLock = Math.max(0, this.orbitLock - dt);
    this.orbitOnRight = Boolean(isPaused);
    this._updateFov(isPaused, dt);

    const firstActive = !isPaused && this.mode === 'first';
    const wantNear = firstActive ? 0.07 : 0.12;
    if (this.camera.near !== wantNear) {
      this.camera.near = wantNear;
      this.camera.updateProjectionMatrix();
    }

    if (firstActive) {
      this._updateFirstPerson(heroPos, dt, follow);
      return;
    }

    if (!isPaused) {
      this.panOffset.lerp(this._origin.set(0, 0, 0), 1 - Math.exp(-7.5 * dt));
    }

    this.yaw = this.snap ? this.targetYaw : dampAngle(this.yaw, this.targetYaw, 16, dt);
    this.pitch = this.snap ? this.targetPitch : damp(this.pitch, this.targetPitch, 14, dt);
    this.distance = this.snap ? this.targetDistance : damp(this.distance, this.targetDistance, 10, dt);

    const actionPitch = this.pitch;
    const actionDist = this.distance;
    const pitch = isPaused ? 0.78 : actionPitch;
    const dist = isPaused ? Math.max(actionDist, 13.8) : actionDist;
    const shoulder = isPaused ? 0 : this.shoulder;
    const lookHeight = isPaused ? 1.2 : 1.56;

    this._desiredTarget.set(
      heroPos.x + this.panOffset.x,
      lookHeight,
      heroPos.z + this.panOffset.z
    );

    const followLambda = this.snap ? 40 : isPaused ? 5.2 : 12;
    this.target.x = damp(this.target.x, this._desiredTarget.x, followLambda, dt);
    this.target.y = damp(this.target.y, this._desiredTarget.y, followLambda, dt);
    this.target.z = damp(this.target.z, this._desiredTarget.z, followLambda, dt);

    this.getForwardXZ();
    this.getRightXZ();
    const lookAhead = isPaused ? 0 : (follow.moving ? 0.42 : 0.28);
    this._desiredLook.copy(this.target)
      .addScaledVector(this._fwd, lookAhead)
      .addScaledVector(this._right, isPaused ? 0 : -shoulder * 0.22);

    this.lookTarget.x = damp(this.lookTarget.x, this._desiredLook.x, followLambda, dt);
    this.lookTarget.y = damp(this.lookTarget.y, this._desiredLook.y, followLambda, dt);
    this.lookTarget.z = damp(this.lookTarget.z, this._desiredLook.z, followLambda, dt);

    const horizDist = dist * Math.cos(pitch);
    const vertDist = dist * Math.sin(pitch);
    this._desiredPos.set(
      this.target.x + Math.sin(this.yaw) * horizDist + this._right.x * shoulder,
      Math.max(1.18, this.target.y + vertDist),
      this.target.z + Math.cos(this.yaw) * horizDist + this._right.z * shoulder
    );

    this._origin.set(this.target.x, this.target.y, this.target.z);
    const allowed = isPaused ? dist : this._resolveCollision(this._origin, this._desiredPos, follow.blockers);
    this.collisionDistance = this.snap
      ? allowed
      : damp(this.collisionDistance, allowed, allowed < this.collisionDistance ? 16 : 6.5, dt);

    if (!isPaused && this.collisionDistance < dist - 0.04) {
      const pull = this.collisionDistance / Math.max(0.001, dist);
      this._desiredPos.lerpVectors(this._origin, this._desiredPos, pull);
      this._desiredPos.y = Math.max(this._desiredPos.y + (1 - pull) * 0.85, 1.28);
    }

    if (this.snap) {
      this.smoothPos.copy(this._desiredPos);
      this.snap = false;
    } else {
      const posLambda = isPaused ? 5.2 : 13;
      this.smoothPos.x = damp(this.smoothPos.x, this._desiredPos.x, posLambda, dt);
      this.smoothPos.y = damp(this.smoothPos.y, this._desiredPos.y, posLambda, dt);
      this.smoothPos.z = damp(this.smoothPos.z, this._desiredPos.z, posLambda, dt);
    }

    this._applyShake(dt);
    this.camera.lookAt(this.lookTarget);
  }
}
