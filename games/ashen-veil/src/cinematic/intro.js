import * as THREE from 'three';

const SHOTS = [
  {
    duration: 3.4,
    from: { pos: [16.5, 13.8, 52.5], look: [0, 2.4, 22] },
    to: { pos: [11.2, 9.4, 46.8], look: [0, 2.1, 18] },
    kicker: 'Osthold',
    line: 'Fortăreața de sub cenușă.',
  },
  {
    duration: 3.6,
    from: { pos: [-9.4, 4.8, 31.5], look: [0.2, 1.7, 37.6] },
    to: { pos: [-5.6, 3.4, 34.2], look: [0, 1.55, 38] },
    kicker: 'Sigiliul',
    line: 'Piatra de sub curte a crăpat. Blight-ul urcă spre pod.',
  },
  {
    duration: 3.8,
    from: { pos: [4.6, 2.35, 42.4], look: [-0.2, 1.48, 37.7] },
    to: { pos: [2.4, 1.95, 41.1], look: [0.15, 1.52, 37.8] },
    kicker: 'Echipa',
    line: 'Kaelen, Seraphina și Vex pornesc spre Malakor.',
  },
  {
    duration: 3.2,
    from: { pos: [0.4, 4.4, 48.8], look: [0, 1.85, 30] },
    to: { pos: [0.15, 3.15, 46.1], look: [0, 1.58, 35] },
    kicker: 'Ashen Veil',
    line: 'Expediția începe.',
    title: true,
  },
];

function easeInOut(t) {
  return t * t * (3 - 2 * t);
}

function copyShotPoint(target, point) {
  target.set(point[0], point[1], point[2]);
}

export class IntroCinematic {
  constructor(camera) {
    this.camera = camera;
    this.root = document.getElementById('intro-cinematic');
    this.kickerEl = document.getElementById('intro-kicker');
    this.lineEl = document.getElementById('intro-line');
    this.titleEl = document.getElementById('intro-title');
    this.skipBtn = document.getElementById('btn-skip-intro');
    this.playing = false;
    this.elapsed = 0;
    this.onDone = null;
    this._pos = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._fromPos = new THREE.Vector3();
    this._toPos = new THREE.Vector3();
    this._fromLook = new THREE.Vector3();
    this._toLook = new THREE.Vector3();

    if (this.skipBtn) {
      this.skipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.skip();
      });
    }
    if (this.root) {
      this.root.addEventListener('click', () => this.skip());
    }
  }

  isPlaying() {
    return this.playing;
  }

  start(onDone) {
    this.playing = true;
    this.elapsed = 0;
    this.onDone = onDone;
    if (this.root) this.root.classList.remove('hidden');
    document.body.classList.add('intro-active');
    this._applyShot(0, 0);
  }

  skip() {
    if (!this.playing) return;
    this._finish();
  }

  update(dt) {
    if (!this.playing) return;
    this.elapsed += dt;
    let time = this.elapsed;
    for (let i = 0; i < SHOTS.length; i++) {
      const shot = SHOTS[i];
      if (time <= shot.duration) {
        this._applyShot(i, time / shot.duration);
        return;
      }
      time -= shot.duration;
    }
    this._finish();
  }

  updateTitleCamera(now) {
    const t = now * 0.00012;
    const radius = 11.5;
    this.camera.position.set(
      Math.sin(t) * radius,
      4.6 + Math.sin(t * 1.7) * 0.35,
      38 + Math.cos(t) * radius
    );
    this.camera.lookAt(0, 1.55, 37.6);
  }

  _applyShot(index, rawT) {
    const shot = SHOTS[index];
    const t = easeInOut(THREE.MathUtils.clamp(rawT, 0, 1));
    copyShotPoint(this._fromPos, shot.from.pos);
    copyShotPoint(this._toPos, shot.to.pos);
    copyShotPoint(this._fromLook, shot.from.look);
    copyShotPoint(this._toLook, shot.to.look);
    this._pos.lerpVectors(this._fromPos, this._toPos, t);
    this._look.lerpVectors(this._fromLook, this._toLook, t);
    this.camera.position.copy(this._pos);
    this.camera.lookAt(this._look);

    if (this.kickerEl) this.kickerEl.textContent = shot.kicker;
    if (this.lineEl) this.lineEl.textContent = shot.line;
    if (this.titleEl) this.titleEl.classList.toggle('visible', Boolean(shot.title));
    if (this.root) {
      this.root.classList.toggle('shot-title', Boolean(shot.title));
      const fadeIn = Math.min(1, rawT / 0.18);
      const fadeOut = Math.min(1, (1 - rawT) / 0.16);
      this.root.style.setProperty('--caption-opacity', String(Math.min(fadeIn, fadeOut)));
    }
  }

  _finish() {
    this.playing = false;
    if (this.root) {
      this.root.classList.add('hidden');
      this.root.classList.remove('shot-title');
    }
    document.body.classList.remove('intro-active');
    const done = this.onDone;
    this.onDone = null;
    if (done) done();
  }
}
