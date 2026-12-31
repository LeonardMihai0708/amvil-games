import * as THREE from 'three';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    texelSize: { value: new THREE.Vector2(1, 1) },
    vignette: { value: 0.34 },
    contrast: { value: 1.08 },
    saturation: { value: 1.12 },
    bloomStrength: { value: 0.42 },
    exposure: { value: 1.22 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 texelSize;
    uniform float vignette;
    uniform float contrast;
    uniform float saturation;
    uniform float bloomStrength;
    uniform float exposure;
    varying vec2 vUv;

    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      vec3 bloom = vec3(0.0);
      for (int i = -2; i <= 2; i++) {
        for (int j = -2; j <= 2; j++) {
          vec3 s = texture2D(tDiffuse, vUv + vec2(float(i), float(j)) * texelSize * 2.4).rgb;
          float lum = max(max(s.r, s.g), s.b);
          bloom += s * smoothstep(0.72, 1.35, lum);
        }
      }
      bloom /= 25.0;
      color += bloom * bloomStrength;
      color *= exposure;
      color = aces(color);
      color = (color - 0.5) * contrast + 0.5;
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, saturation);
      vec2 uv = vUv * (1.0 - vUv.yx);
      float vig = clamp(pow(uv.x * uv.y * 18.0, vignette), 0.0, 1.0);
      color *= mix(0.68, 1.0, vig);
      color = pow(max(color, 0.0), vec3(1.0 / 2.2));
      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

export function createPostFX(renderer, scene, camera) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
  });
  target.texture.colorSpace = THREE.LinearSRGBColorSpace;

  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(GradeShader.uniforms),
    vertexShader: GradeShader.vertexShader,
    fragmentShader: GradeShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const api = {
    setSize(width, height) {
      const pr = renderer.getPixelRatio();
      const w = Math.max(1, Math.floor(width * pr));
      const h = Math.max(1, Math.floor(height * pr));
      target.setSize(w, h);
      material.uniforms.texelSize.value.set(1 / w, 1 / h);
    },
    setLook({ vignette, bloomStrength } = {}) {
      if (vignette !== undefined) material.uniforms.vignette.value = vignette;
      if (bloomStrength !== undefined) material.uniforms.bloomStrength.value = bloomStrength;
    },
    render() {
      const prevTone = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      material.uniforms.tDiffuse.value = target.texture;
      material.uniforms.exposure.value = prevTone === THREE.NoToneMapping ? 1.22 : renderer.toneMappingExposure;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.render(quadScene, quadCamera);
      renderer.toneMapping = prevTone;
    },
  };

  api.setSize(window.innerWidth, window.innerHeight);
  return api;
}
