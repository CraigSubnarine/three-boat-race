// The PlayStation 2 picture: the scene is drawn at about 480 lines, then gets bloom, sun glare, a smear of the last
// frame, warmer colours and a fine dither, and the browser stretches it softly over the screen.
import * as THREE from 'three';

const LINES = 480, SHARP = 900; // pixels along the screen's short side

export function createPicture(renderer) {
  const target = (depth, samples = 0) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, samples });
  const frame = target(true, 4), bloomA = target(false), bloomB = target(false);
  let now = target(false), last = target(false), fresh = true;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), room = new THREE.Scene();
  quad.frustumCulled = false;
  room.add(quad);
  const pass = (uniforms, code) => new THREE.ShaderMaterial({
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 vUv;\n${code}`,
  });
  // Speed blur: the picture streaks outwards from the middle, more towards the edges, so the boat and the way ahead stay sharp.
  const smear = pass({ uNow: null, uLast: null, uKeep: 0, uRush: 0 }, `uniform sampler2D uNow, uLast; uniform float uKeep, uRush;
    void main() {
      vec2 out_ = vUv - vec2(0.5, 0.52);
      float reach = uRush * 0.17 * smoothstep(0.10, 0.62, length(out_ * vec2(1.0, 0.85)));
      float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) * 0.8;
      vec3 c = vec3(0.0);
      for (int i = 0; i < 10; i++) c += min(texture2D(uNow, vUv - out_ * reach * (float(i) + grain) / 10.0).rgb, 4.0);
      gl_FragColor = vec4(mix(c / 10.0, texture2D(uLast, vUv).rgb, uKeep), 1.0);
    }`);
  const blur = pass({ uMap: null, uStep: new THREE.Vector2(), uCut: 0 }, `uniform sampler2D uMap; uniform vec2 uStep; uniform float uCut;
    void main() { vec3 c = vec3(0.0); float t = 0.0;
      for (int i = -5; i <= 5; i++) { float w = exp(-float(i * i) / 11.0); c += max(texture2D(uMap, vUv + uStep * float(i)).rgb - uCut, 0.0) * w; t += w; }
      gl_FragColor = vec4(c / t, 1.0); }`);
  const final = pass({ uMap: null, uBloom: null, uSun: new THREE.Vector3(), uSize: new THREE.Vector2(), uTime: 0, uSat: 0.84, uGlow: 0.95 }, `uniform float uSat, uGlow; uniform sampler2D uMap, uBloom; uniform vec3 uSun; uniform vec2 uSize; uniform float uTime;
    float ring(vec2 p, vec2 c, float r) { return smoothstep(r, r * 0.86, length(p - c)) * (0.35 + 0.65 * smoothstep(r * 0.5, r, length(p - c))); }
    void main() {
      vec3 c = texture2D(uMap, vUv).rgb + texture2D(uBloom, vUv).rgb * uGlow;
      // Lens flare: only when the sun itself is in shot and not behind a palm or a hill.
      vec2 a = vec2(uSize.x / uSize.y, 1.0), s = uSun.xy * a, p = vUv * a, mid = a * 0.5;
      if (uSun.z > 0.0 && uSun.x > 0.0 && uSun.x < 1.0 && uSun.y > 0.0 && uSun.y < 1.0) {
        float seen = 0.0;
        for (int i = 0; i < 5; i++) seen += smoothstep(0.75, 0.95, texture2D(uMap, uSun.xy + vec2(cos(float(i) * 1.26), sin(float(i) * 1.26)) * 0.006).b) * 0.2;
        vec2 to = mid - s, q = p - s;
        float d = length(q), rays = 0.7 + 0.3 * sin(atan(q.y, q.x) * 9.0) * sin(atan(q.y, q.x) * 5.0 + 1.0);
        c += seen * (vec3(1.0, 0.85, 0.55) * (0.045 / (d + 0.05)) * rays * smoothstep(0.9, 0.0, d)
          + vec3(0.25, 0.5, 0.3) * ring(p, s + to * 0.7, 0.035) * 0.25 + vec3(0.6, 0.35, 0.15) * ring(p, s + to * 1.25, 0.06) * 0.18
          + vec3(0.2, 0.35, 0.6) * ring(p, s + to * 1.6, 0.025) * 0.35 + vec3(0.35, 0.25, 0.5) * ring(p, s + to * 2.0, 0.1) * 0.13);
      }
      c = c / (1.0 + max(c - 0.7, 0.0) * 0.55); // roll off the highlights instead of clipping them
      c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, uSat);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
      #include <colorspace_fragment>
      // The grit: harder contrast, cold green shadows against dirty warm highlights, and moving film grain.
      vec3 v = clamp(gl_FragColor.rgb, 0.0, 1.0);
      v = mix(v, v * v * (3.0 - 2.0 * v), 0.4);
      float lum = dot(v, vec3(0.3, 0.59, 0.11));
      v *= mix(vec3(0.90, 1.02, 0.98), vec3(1.07, 1.0, 0.87), smoothstep(0.1, 0.75, lum));
      vec2 gp = floor(gl_FragCoord.xy) + floor(fract(uTime * 7.3) * 24.0) * vec2(37.0, 17.0);
      float grain = fract(sin(dot(mod(gp, 512.0), vec2(12.99, 78.23))) * 43758.5) - 0.5;
      gl_FragColor.rgb = v + grain * 0.075 * (1.0 - lum * 0.6);
      gl_FragColor.rgb *= 1.0 - 0.34 * pow(length(vUv - 0.5) * 1.35, 3.0);
      ivec2 g = ivec2(gl_FragCoord.xy) & 3; // a 4x4 dither, like a 16-bit frame buffer
      int m = (g.x ^ g.y) * 4 + g.x * 2 + (g.y & 1);
      gl_FragColor.rgb += (float(m & 15) / 15.0 - 0.5) / 64.0;
    }`);
  const run = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(room, camera); };

  let cut = 0.72;
  return {
    target: frame,
    look({ sat = 0.84, glow = 0.95, cut: from = 0.72 } = {}) { final.uniforms.uSat.value = sat; final.uniforms.uGlow.value = glow; cut = from; },
    resize(w, h, sharp) {
      const k = Math.min(sharp ? devicePixelRatio : 99, (sharp ? SHARP : LINES) / Math.min(w, h)), W = Math.round(w * k), H = Math.round(h * k);
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      for (const t of [frame, now, last]) t.setSize(W, H);
      for (const t of [bloomA, bloomB]) t.setSize(W >> 2, H >> 2);
      final.uniforms.uSize.value.set(W, H);
      fresh = true;
    },
    draw(scene, view, dt, sun, rush) {
      renderer.setRenderTarget(frame);
      renderer.render(scene, view);
      Object.assign(smear.uniforms.uNow, { value: frame.texture });
      smear.uniforms.uLast.value = last.texture;
      smear.uniforms.uKeep.value = fresh || !dt ? 0 : (0.15 + rush * 0.2) ** (dt * 60); // the same smear at any frame rate
      smear.uniforms.uRush.value = rush;
      fresh = false;
      run(smear, now);
      blur.uniforms.uMap.value = now.texture; blur.uniforms.uCut.value = cut; blur.uniforms.uStep.value.set(1 / bloomA.width, 0);
      run(blur, bloomA);
      blur.uniforms.uMap.value = bloomA.texture; blur.uniforms.uCut.value = 0; blur.uniforms.uStep.value.set(0, 1 / bloomA.height);
      run(blur, bloomB);
      final.uniforms.uMap.value = now.texture; final.uniforms.uBloom.value = bloomB.texture; final.uniforms.uSun.value.set(sun.x, sun.y, sun.on);
      final.uniforms.uTime.value = (final.uniforms.uTime.value + dt) % 60;
      run(final, null);
      [now, last] = [last, now];
    },
  };
}
