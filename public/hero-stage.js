// Hero "Liquid Pearl" stage (loaded exclusively on page-home).
// True GPU ping-pong FBO 2D physical wave & viscous silk simulation:
//   - Isotropic 9-point Laplacian wave PDE (height + velocity) with absorbing border sponge layer
//   - Continuous capsule-segment cursor wake (zero discrete dot stamping at any pointer speed)
//   - Viscous silk advection trail stored alongside the wave field so folds physically part & relax
//   - Fixed-timestep (60 Hz) accumulator for identical silky physics on 60/120/144/240 Hz displays
//   - Click & "Awaken" smooth bell impulses that physically interfere with live hover wakes
//   - Optical refraction, subtle prismatic dispersion, and soft-shoulder porcelain-pastel lighting
// Falls back cleanly from WebGL2 RGBA16F -> WebGL1 half-float/float -> unsigned-byte FBO -> CSS.
const heroLab = document.querySelector("[data-glass-lab]");
const canvas = heroLab?.querySelector("[data-hero-canvas]");

if (heroLab && canvas) {
  const mascotImg = heroLab.querySelector("[data-hero-mascot-art]");
  const mascotBtn = heroLab.querySelector("[data-hero-remix]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Low-saturation velvety pastel quartet (sRGB 0..1), calibrated to avoid blown-out white glare.
  const BLUSH = [0.915, 0.705, 0.785];
  const SKY = [0.645, 0.785, 0.915];
  const MINT = [0.665, 0.835, 0.750];
  const LAVENDER = [0.755, 0.715, 0.905];
  const HARMONIES = [
    { id: "celadon", name: "Celadon Mist", colors: [MINT, SKY, LAVENDER, BLUSH] },
    { id: "cerulean", name: "Cerulean Veil", colors: [SKY, LAVENDER, BLUSH, MINT] },
    { id: "wisteria", name: "Wisteria Silk", colors: [LAVENDER, BLUSH, SKY, MINT] },
    { id: "blush", name: "Blush Pearl", colors: [BLUSH, LAVENDER, MINT, SKY] }
  ];
  let harmonyIdx = 0;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

  // Ping-pong physics pass: solves the isotropic 9-point 2D wave PDE (R=height, G=velocity)
  // and viscous silk advection trail (B=flowX, A=flowY), with capsule cursor wake + click drops.
  const simFragSource = (packedByte) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uState;
uniform vec2 uTexel;
uniform float uAspect;
uniform vec4 uSeg;       // xy = segA (uv), zw = segB (uv)
uniform vec4 uSegMeta;   // x = radius, y = waveStrength, z = flowX, w = flowY
uniform vec4 uDrop;      // xy = pos (uv), z = radius, w = amplitude

vec4 decodeState(vec4 s) {
${packedByte ? "  return (s - 0.5) * 4.0;" : "  return s;"}
}

vec4 encodeState(vec4 s) {
${packedByte ? "  return clamp(s * 0.25 + 0.5, 0.0, 1.0);" : "  return clamp(s, -2.5, 2.5);"}
}

// Exact distance from point p to line segment a..b in square-aspect space (prevents dotted trails).
float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float denom = dot(ba, ba);
  float h = denom > 1e-7 ? clamp(dot(pa, ba) / denom, 0.0, 1.0) : 0.0;
  return length(pa - ba * h);
}

void main() {
  vec4 cState = decodeState(texture2D(uState, vUv));
  float h = cState.r;
  float v = cState.g;
  vec2 flow = cState.ba;

  // Sample 8 neighbors for isotropic 9-point Laplacian (eliminates diamond grid bias).
  vec4 sN = decodeState(texture2D(uState, vUv + vec2(0.0, uTexel.y)));
  vec4 sS = decodeState(texture2D(uState, vUv - vec2(0.0, uTexel.y)));
  vec4 sE = decodeState(texture2D(uState, vUv + vec2(uTexel.x, 0.0)));
  vec4 sW = decodeState(texture2D(uState, vUv - vec2(uTexel.x, 0.0)));
  float hNE = decodeState(texture2D(uState, vUv + vec2(uTexel.x, uTexel.y))).r;
  float hNW = decodeState(texture2D(uState, vUv + vec2(-uTexel.x, uTexel.y))).r;
  float hSE = decodeState(texture2D(uState, vUv + vec2(uTexel.x, -uTexel.y))).r;
  float hSW = decodeState(texture2D(uState, vUv + vec2(-uTexel.x, -uTexel.y))).r;

  float lapH = (4.0 * (sN.r + sS.r + sE.r + sW.r) + (hNE + hNW + hSE + hSW) - 20.0 * h) / 6.0;
  float lapV = 0.25 * (sN.g + sS.g + sE.g + sW.g) - v;

  // Symplectic Euler integration at 120 Hz fixed substep for crisp, fluid wave speed across 60-240 Hz displays.
  float waveSpeedSq = 0.34;
  v += waveSpeedSq * lapH + 0.022 * lapV;

  // Absorbing boundary sponge layer (outer 12% smoothly bleeds energy so waves never bounce harshly).
  vec2 edge = min(vUv, 1.0 - vUv);
  float edgeDist = min(edge.x * uAspect, edge.y);
  float sponge = smoothstep(0.0, 0.12, edgeDist);
  float damping = mix(0.925, 0.991, sponge);
  v *= damping;
  h = (h + v) * mix(0.955, 0.9985, sponge);

  // Viscous silk advection field: gently diffuses and relaxes back to rest.
  vec2 avgFlow = 0.25 * (sN.ba + sS.ba + sE.ba + sW.ba);
  flow = mix(flow, avgFlow, 0.18) * mix(0.92, 0.982, sponge);

  // Continuous capsule pointer wake: smooth cosine bell along prev..curr pointer segment.
  vec2 pSq = vec2(vUv.x * uAspect, vUv.y);
  if (uSegMeta.y > 0.0001 || length(uSegMeta.zw) > 0.0001) {
    vec2 aSq = vec2(uSeg.x * uAspect, uSeg.y);
    vec2 bSq = vec2(uSeg.z * uAspect, uSeg.w);
    float d = sdSegment(pSq, aSq, bSq);
    float rad = max(uSegMeta.x, 0.005);
    if (d < rad) {
      float bell = 0.5 + 0.5 * cos(3.14159265 * d / rad);
      float smoothBell = bell * bell;
      // Inject gentle depression into velocity so a natural Kelvin wake radiates smoothly outward.
      v -= smoothBell * uSegMeta.y;
      flow += uSegMeta.zw * smoothBell;
    }
  }

  // Click / Awakening drop impulse: smooth raised-then-oscillating cosine bell.
  if (abs(uDrop.w) > 0.0001) {
    vec2 dSq = vec2(uDrop.x * uAspect, uDrop.y);
    float dd = length(pSq - dSq);
    float dr = max(uDrop.z, 0.005);
    if (dd < dr) {
      float bell = 0.5 + 0.5 * cos(3.14159265 * dd / dr);
      v += bell * bell * uDrop.w;
    }
  }

  // Soft clamp keeps even rapid multi-clicks stable and artifact-free.
  h = clamp(h, -1.6, 1.6);
  v = clamp(v, -1.2, 1.2);
  flow = clamp(flow, -1.2, 1.2);

  gl_FragColor = encodeState(vec4(h, v, flow.x, flow.y));
}
`;

  // Display pass: renders the porcelain-pastel liquid-silk field refracted & lit by the live FBO surface.
  const renderFragSource = (packedByte) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uState;
uniform vec2 uSimTexel;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uFocus;
uniform vec3 uPointer;
uniform float uScroll;
uniform float uPulse;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uColD;

vec4 decodeState(vec4 s) {
${packedByte ? "  return (s - 0.5) * 4.0;" : "  return s;"}
}

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(dot(hash2(i), f), dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y
  );
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.62;
  for (int i = 0; i < 2; i++) {
    v += a * noise(p);
    p = ROT * p * 1.88 + vec2(2.3, 7.1);
    a *= 0.44;
  }
  return v;
}

float hash1(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// Smooth architectural liquid-silk drapery height field.
float silkHeight(vec2 fp, vec2 q, vec2 r, float t) {
  vec2 sp = fp + 1.38 * r + 0.52 * q;
  float diag = sp.x * 1.75 - sp.y * 1.42;
  float crossD = sp.x * 0.95 + sp.y * 1.95;
  float foldA = sin(diag * 1.85 + sin(crossD * 0.95 - t * 0.14) * 1.35 + t * 0.12);
  float foldB = sin(diag * 3.10 - crossD * 0.65 - t * 0.09 + q.x * 2.1) * 0.48;
  float swell = fbm2(sp * 0.78 + vec2(t * 0.024, -t * 0.020)) * 0.82;
  return foldA * 0.56 + foldB * 0.42 + swell;
}

// Soft-shoulder highlight lift: adds pearlescent sheen without hard white clipping/overexposure.
vec3 softLift(vec3 base, vec3 target, float amount) {
  return base + (target - base) * clamp(amount, 0.0, 0.92);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = uTime;

  // Sample continuous physical liquid wave state + smooth wide-stencil gradients (zero stair-stepping).
  vec4 st = decodeState(texture2D(uState, uv));
  vec2 dStep = uSimTexel * 1.35;
  float hL = decodeState(texture2D(uState, uv - vec2(dStep.x, 0.0))).r;
  float hR = decodeState(texture2D(uState, uv + vec2(dStep.x, 0.0))).r;
  float hD = decodeState(texture2D(uState, uv - vec2(0.0, dStep.y))).r;
  float hU = decodeState(texture2D(uState, uv + vec2(0.0, dStep.y))).r;
  vec2 waveGrad = vec2(hR - hL, hU - hD);
  float waveSlope = length(waveGrad);
  vec2 silkFlow = st.ba;

  // Physical optical refraction + viscous silk drag + gentle global parallax follow.
  vec2 par = (uPointer.xy - 0.5) * vec2(0.075, 0.052) * uPointer.z;
  vec2 refractOff = waveGrad * 0.24 - silkFlow * 0.14;
  vec2 fp = (p + refractOff) * 0.92 + par + vec2(0.0, uScroll * 0.28);

  // Broad, sweeping domain-warped satin folds.
  vec2 q = vec2(
    fbm2(fp * 0.85 + vec2(0.0, t * 0.025)),
    fbm2(fp * 0.85 + vec2(5.2, 1.3) - vec2(t * 0.021, 0.0))
  );
  vec2 r = vec2(
    fbm2(fp * 0.88 + 1.55 * q + vec2(1.7, 9.2) + t * 0.028),
    fbm2(fp * 0.88 + 1.55 * q + vec2(8.3, 2.8) - t * 0.024)
  );
  float hSilk = silkHeight(fp, q, r, t);

  float eps = 0.014;
  float hx = silkHeight(fp + vec2(eps, 0.0), q, r, t);
  float hy = silkHeight(fp + vec2(0.0, eps), q, r, t);
  vec2 silkGrad = vec2(hx - hSilk, hy - hSilk) / eps;

  // Studio-composed chromatic atmosphere over soft warm porcelain (refracted by the physical wave).
  vec2 uvRef = clamp(uv + refractOff * vec2(0.28 / aspect, 0.28), 0.0, 1.0);
  vec3 porcelain = vec3(0.922, 0.906, 0.924);
  vec3 col = porcelain;

  float cornerBlush = exp(-dot((uvRef - vec2(0.14, 0.20)) * vec2(1.05, 1.15), (uvRef - vec2(0.14, 0.20)) * vec2(1.05, 1.15)) * 1.75);
  float cornerSky = exp(-dot((uvRef - vec2(0.84, 0.84)) * vec2(1.02, 1.15), (uvRef - vec2(0.84, 0.84)) * vec2(1.02, 1.15)) * 1.70);
  float cornerMint = exp(-dot((uvRef - vec2(0.42, 0.82)) * vec2(1.05, 1.18), (uvRef - vec2(0.42, 0.82)) * vec2(1.05, 1.18)) * 1.75);
  float cornerLav = exp(-dot((uvRef - vec2(0.84, 0.22)) * vec2(1.00, 1.12), (uvRef - vec2(0.84, 0.22)) * vec2(1.00, 1.12)) * 1.75);

  float flowA = smoothstep(-0.55, 0.65, q.x + 0.45 * hSilk);
  float flowB = smoothstep(-0.48, 0.62, r.x - 0.35 * hSilk);
  float flowC = smoothstep(-0.45, 0.65, q.y - 0.32 * r.x);
  float flowD = smoothstep(-0.25, 0.70, 0.50 * hSilk + 0.32 * length(r));

  col = mix(col, uColA, clamp(cornerMint * 0.50 + flowA * 0.40, 0.0, 0.78));
  col = mix(col, uColB, clamp(cornerSky * 0.52 + flowB * 0.38, 0.0, 0.78));
  col = mix(col, uColC, clamp(cornerLav * 0.50 + flowC * 0.36, 0.0, 0.76));
  col = mix(col, uColD, clamp(cornerBlush * 0.56 + flowD * 0.32, 0.0, 0.78));

  // Subtle liquid-glass prismatic dispersion along moving wave slopes (warm blush vs cool sky split).
  float dispShift = clamp(waveSlope * 1.4, 0.0, 1.0);
  vec3 prismCol = mix(uColD, uColB, 0.5 + 0.5 * clamp((waveGrad.x + waveGrad.y) * 2.8, -1.0, 1.0));
  col = mix(col, prismCol, dispShift * 0.24);

  // Unified 3D surface normal combining silk drapery + real-time physical wave heightfield.
  vec2 totalGrad = silkGrad * 0.45 + waveGrad * 3.1;
  vec3 n = normalize(vec3(-totalGrad, 1.0));
  vec2 lp = (uPointer.xy - 0.5) * uPointer.z;
  vec3 L = normalize(vec3(-0.34 + lp.x * 0.92, 0.56 + lp.y * 0.74, 0.74));
  vec3 L2 = normalize(vec3(0.58, -0.32, 0.74));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float rimDiff = clamp(dot(n, L2), 0.0, 1.0);
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  vec3 H2 = normalize(L2 + vec3(0.0, 0.0, 1.0));
  float specSilk = pow(max(dot(n, H), 0.0), 11.0);
  float specCrest = pow(max(dot(n, H), 0.0), 36.0);
  float specWave = pow(max(dot(normalize(vec3(-waveGrad * 3.4, 1.0)), H), 0.0), 28.0) * smoothstep(0.008, 0.18, waveSlope);
  float specBack = pow(max(dot(n, H2), 0.0), 20.0);
  float fresnel = pow(1.0 - clamp(n.z, 0.0, 1.0), 1.35);

  // Velvety tinted shadow valleys + pearlescent crests.
  vec3 troughTint = mix(vec3(0.842, 0.838, 0.906), mix(uColB, uColC, 0.55), 0.34);
  float shade = smoothstep(0.28, 0.92, diff);
  col = mix(col * troughTint, col * 1.015, shade);

  // Mother-of-pearl chromatic iridescence along curved silk & ripple ridges.
  vec3 pearlTint = mix(
    mix(uColB, uColD, 0.5 + 0.5 * sin(hSilk * 3.4 + st.r * 5.0 + q.x * 2.2 + t * 0.14)),
    mix(uColA, uColC, 0.5 + 0.5 * cos(hSilk * 2.9 - st.r * 4.2 - r.y * 2.1)),
    0.5
  );
  vec3 pearlPeak = mix(vec3(0.968, 0.958, 0.970), pearlTint, 0.24);
  col = mix(col, mix(pearlTint, pearlPeak, 0.36), fresnel * 0.36);

  // Controlled specular highlights via soft-shoulder lift (luminous pearl, zero overexposure).
  col = softLift(col, pearlPeak, specSilk * (0.20 + 0.08 * uPulse));
  col = softLift(col, vec3(0.978, 0.970, 0.978), specCrest * (0.34 + 0.14 * uPulse));
  col = softLift(col, vec3(0.985, 0.980, 0.988), specWave * 0.42);
  col = softLift(col, mix(uColD, pearlPeak, 0.55), specBack * 0.14);

  // Delicate luminous caustic filaments tracing silk ridges + physical ripple crests.
  float crestLine = exp(-pow(abs(hSilk - 0.35), 2.0) * 19.0) * (0.45 + 0.55 * fresnel);
  float crestLine2 = exp(-pow(abs(hSilk + 0.48), 2.0) * 23.0) * (0.4 + 0.6 * rimDiff);
  float waveCaustic = clamp(max(st.r, 0.0) * 0.42 + waveSlope * 0.55, 0.0, 0.45);
  col = softLift(col, vec3(0.976, 0.968, 0.976), crestLine * 0.20 + crestLine2 * 0.13);
  col = softLift(col, mix(vec3(0.982, 0.976, 0.986), pearlTint, 0.32), waveCaustic * 0.36);

  // Soft architectural sunlight shafts descending diagonally from upper right.
  vec2 src = vec2(aspect * 0.76, 1.38);
  vec2 dv = p - src;
  float ang = atan(dv.x, -dv.y);
  float rays = 0.62 * noise(vec2(ang * 5.2, t * 0.04)) + 0.38 * noise(vec2(ang * 11.5, 2.7 - t * 0.032));
  rays = smoothstep(0.08, 0.50, rays);
  float rayMask = smoothstep(1.80, 0.28, length(dv));
  col = softLift(col, vec3(0.975, 0.966, 0.972), rays * rayMask * 0.15);

  // Subtle pastel-tinted studio halo behind the mascot.
  vec2 fc = vec2(uFocus.x * aspect, uFocus.y);
  vec2 fdv = (p - fc) * vec2(1.0, 0.88);
  float fd2 = dot(fdv, fdv) / max(uFocus.z * uFocus.z, 0.0001);
  float glow = exp(-fd2 * 1.25);
  vec3 focusTint = mix(vec3(0.965, 0.955, 0.968), mix(uColA, uColD, 0.45), 0.28);
  col = softLift(col, focusTint, glow * (0.25 + 0.22 * uPulse));
  float halo = exp(-pow(sqrt(fd2) - 1.12, 2.0) * 6.5);
  col = softLift(col, mix(uColA, vec3(0.972, 0.966, 0.974), 0.45), halo * (0.10 + 0.18 * uPulse));

  // Soft glass-lens cursor glow gliding smoothly with the pointer.
  vec2 pdv = p - vec2(uPointer.x * aspect, uPointer.y);
  float pGlow = exp(-dot(pdv, pdv) * 6.5) * uPointer.z;
  col = softLift(col, mix(pearlPeak, uColD, 0.26), pGlow * 0.14);

  // Restrained outer vignette for studio framing and immersive depth.
  float vig = smoothstep(0.42, 1.34, length((uv - vec2(0.54, 0.52)) * vec2(1.12, 1.0)));
  col = mix(col, col * vec3(0.924, 0.916, 0.954), vig * 0.68);

  // Fine dither against 8-bit banding.
  col += (hash1(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 170.0;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  let gl = null;
  let isWebGL2 = false;
  let simProg = null;
  let renderProg = null;
  let simU = null;
  let renderU = null;
  let quadBuf = null;
  let simTargets = null; // [readTarget, writeTarget]
  let simFormat = null;
  let simW = 256;
  let simH = 160;
  let packedMode = false;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(log || "shader compile failed");
    }
    return shader;
  };

  const linkProgram = (vsSrc, fsSrc) => {
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "aPos");
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || "program link failed");
    }
    return prog;
  };

  const makeTarget = (w, h, fmt) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, w, h, 0, gl.RGBA, fmt.type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (!ok) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return null;
    }
    if (fmt.packed) gl.clearColor(0.5, 0.5, 0.5, 0.5);
    else gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  };

  const destroyTargets = () => {
    if (!gl || !simTargets) return;
    simTargets.forEach((t) => {
      if (t?.fbo) gl.deleteFramebuffer(t.fbo);
      if (t?.tex) gl.deleteTexture(t.tex);
    });
    simTargets = null;
  };

  const pickSimFormat = () => {
    const candidates = [];
    if (isWebGL2) {
      const extFloat = gl.getExtension("EXT_color_buffer_float");
      const extHalf = gl.getExtension("EXT_color_buffer_half_float");
      if (extFloat || extHalf) {
        candidates.push({ internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, filter: gl.LINEAR, packed: false, label: "rgba16f" });
      }
      if (extFloat) {
        const lin = gl.getExtension("OES_texture_float_linear");
        candidates.push({ internalFormat: gl.RGBA32F, type: gl.FLOAT, filter: lin ? gl.LINEAR : gl.NEAREST, packed: false, label: "rgba32f" });
      }
    } else {
      const extHalf = gl.getExtension("OES_texture_half_float");
      const extHalfLin = gl.getExtension("OES_texture_half_float_linear");
      gl.getExtension("WEBGL_color_buffer_half_float");
      if (extHalf) {
        candidates.push({ internalFormat: gl.RGBA, type: extHalf.HALF_FLOAT_OES, filter: extHalfLin ? gl.LINEAR : gl.NEAREST, packed: false, label: "half-float" });
      }
      const extFloat = gl.getExtension("OES_texture_float");
      const extFloatLin = gl.getExtension("OES_texture_float_linear");
      gl.getExtension("WEBGL_color_buffer_float");
      if (extFloat) {
        candidates.push({ internalFormat: gl.RGBA, type: gl.FLOAT, filter: extFloatLin ? gl.LINEAR : gl.NEAREST, packed: false, label: "float" });
      }
    }
    // Universal fallback requiring zero extensions: 8-bit RGBA centered at 0.5.
    candidates.push({ internalFormat: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR, packed: true, label: "rgba8-packed" });

    for (const fmt of candidates) {
      const probe = makeTarget(8, 8, fmt);
      if (probe) {
        gl.deleteFramebuffer(probe.fbo);
        gl.deleteTexture(probe.tex);
        return fmt;
      }
    }
    return null;
  };

  const ensureSimTargets = (w, h) => {
    if (!gl || !simFormat) return false;
    if (simTargets && simTargets[0].w === w && simTargets[0].h === h) return true;
    destroyTargets();
    const a = makeTarget(w, h, simFormat);
    const b = makeTarget(w, h, simFormat);
    if (!a || !b) {
      if (a) { gl.deleteFramebuffer(a.fbo); gl.deleteTexture(a.tex); }
      if (b) { gl.deleteFramebuffer(b.fbo); gl.deleteTexture(b.tex); }
      return false;
    }
    simTargets = [a, b];
    simW = w;
    simH = h;
    return true;
  };

  const initGl = () => {
    const attrs = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power"
    };
    gl = canvas.getContext("webgl2", attrs);
    isWebGL2 = !!gl;
    if (!gl) gl = canvas.getContext("webgl", attrs);
    if (!gl) return false;

    try {
      simFormat = pickSimFormat();
      if (!simFormat) throw new Error("no renderable simulation FBO format");
      packedMode = simFormat.packed;

      simProg = linkProgram(VERT, simFragSource(packedMode));
      renderProg = linkProgram(VERT, renderFragSource(packedMode));

      quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      const getU = (prog, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
      simU = getU(simProg, ["uState", "uTexel", "uAspect", "uSeg", "uSegMeta", "uDrop"]);
      renderU = getU(renderProg, ["uState", "uSimTexel", "uRes", "uTime", "uFocus", "uPointer", "uScroll", "uPulse", "uColA", "uColB", "uColC", "uColD"]);

      return ensureSimTargets(simW, simH);
    } catch (error) {
      console.warn("Hero liquid field unavailable:", error.message);
      destroyTargets();
      gl = null;
      return false;
    }
  };

  // Runtime state.
  const SIM_STEP = 1 / 120;
  const palette = HARMONIES[0].colors.map((c) => [...c]);
  const pendingDrops = [];
  const pointer = {
    active: false,
    initialized: false,
    tx: 0.62,
    ty: 0.5,
    x: 0.62,
    y: 0.5,
    prevSimX: 0.62,
    prevSimY: 0.5,
    energy: 0
  };
  const focus = { x: 0.72, y: 0.5, r: 0.3 };
  let cssWidth = 1280;
  let cssHeight = 740;
  let stageLeft = 0;
  let stageTop = 0;
  let scrollTarget = 0;
  let smoothScroll = 0;
  let pulse = 0;
  let simTime = 12.0;
  let simAccum = 0;
  let rafId = 0;
  let lastTs = 0;
  let inView = true;
  let pageActive = true;
  let ready = false;

  const isAnimating = () => !!gl && !!simTargets && !reduceMotion.matches && inView && pageActive && !document.hidden;

  const updateScrollTarget = () => {
    scrollTarget = clamp((window.scrollY - stageTop + 80) / Math.max(360, cssHeight * 0.85), 0, 1);
  };

  const measureLayout = () => {
    const rect = canvas.getBoundingClientRect();
    cssWidth = Math.max(320, Math.round(rect.width || heroLab.clientWidth || window.innerWidth));
    cssHeight = Math.max(360, Math.round(rect.height || heroLab.clientHeight || 680));
    stageLeft = rect.left;
    stageTop = rect.top + window.scrollY;

    // Display canvas pixel budget (smooth silk field does not need 4K native rasterization).
    const dpr = window.devicePixelRatio || 1;
    const budget = cssWidth < 720 ? 420000 : 680000;
    const scale = Math.min(dpr * 0.72, Math.sqrt(budget / (cssWidth * cssHeight)), 1.25);
    const bw = Math.max(2, Math.round(cssWidth * scale));
    const bh = Math.max(2, Math.round(cssHeight * scale));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    // Aspect-matched square-texel simulation grid so wave propagation is perfectly circular.
    if (gl && simFormat) {
      const aspect = cssWidth / Math.max(1, cssHeight);
      const targetH = cssWidth < 720 ? 136 : 176;
      const targetW = clamp(Math.round(targetH * aspect), 136, 352);
      ensureSimTargets(targetW, targetH);
    }

    const anchorEl = mascotImg || mascotBtn;
    if (anchorEl) {
      const m = anchorEl.getBoundingClientRect();
      if (m.width > 40 && m.height > 40) {
        focus.x = clamp((m.left + m.width * 0.5 - rect.left) / cssWidth, 0.1, 0.9);
        focus.y = clamp(1 - (m.top + m.height * 0.5 - rect.top) / cssHeight, 0.12, 0.88);
        focus.r = clamp((Math.max(m.width, m.height) * 0.62) / cssHeight, 0.16, 0.48);
      }
    }
    updateScrollTarget();
  };

  const stepPhysics = (segAx, segAy, segBx, segBy, drop) => {
    const read = simTargets[0];
    const write = simTargets[1];
    const aspect = simW / Math.max(1, simH);
    const dx = (segBx - segAx) * aspect;
    const dy = segBy - segAy;
    const speed = Math.hypot(dx, dy);

    // Continuous capsule wake strength scales smoothly with pointer displacement per step.
    let segStrength = 0;
    let segRadius = 0.045;
    let flowX = 0;
    let flowY = 0;
    if (pointer.active && speed > 0.00025) {
      const normSpeed = clamp(speed * 38, 0, 1.4);
      segStrength = 0.018 + normSpeed * 0.044;
      segRadius = 0.036 + Math.min(normSpeed, 1) * 0.022;
      const flowScale = clamp(normSpeed, 0, 1.1) * 0.16 / Math.max(speed, 0.001);
      flowX = dx * flowScale;
      flowY = dy * flowScale;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
    gl.viewport(0, 0, simW, simH);
    gl.useProgram(simProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, read.tex);
    gl.uniform1i(simU.uState, 0);
    gl.uniform2f(simU.uTexel, 1 / simW, 1 / simH);
    gl.uniform1f(simU.uAspect, aspect);
    gl.uniform4f(simU.uSeg, segAx, segAy, segBx, segBy);
    gl.uniform4f(simU.uSegMeta, segRadius, segStrength, flowX, flowY);
    if (drop) gl.uniform4f(simU.uDrop, drop.x, drop.y, drop.radius, drop.amplitude);
    else gl.uniform4f(simU.uDrop, 0, 0, 0.05, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    simTargets[0] = write;
    simTargets[1] = read;
  };

  const renderFrame = (dt) => {
    if (!gl || !simTargets) return;
    const target = HARMONIES[harmonyIdx].colors;
    const blend = dt > 0 ? 1 - Math.exp(-dt * 1.6) : 1;
    for (let i = 0; i < 4; i += 1) {
      for (let k = 0; k < 3; k += 1) palette[i][k] += (target[i][k] - palette[i][k]) * blend;
    }

    if (dt > 0) {
      smoothScroll += (scrollTarget - smoothScroll) * (1 - Math.exp(-dt * 6));
      pointer.energy += ((pointer.active ? 1 : 0) - pointer.energy) * (1 - Math.exp(-dt * 4.5));
      // Smoothly interpolate display/simulation pointer so even coarse 60Hz mouse reports carve silky curves.
      const pBlend = 1 - Math.exp(-dt * 16.0);
      pointer.x += (pointer.tx - pointer.x) * pBlend;
      pointer.y += (pointer.ty - pointer.y) * pBlend;
      pulse *= Math.exp(-dt * 1.15);
      if (pulse < 0.002) pulse = 0;

      // Fixed-timestep 120 Hz physics accumulator (up to 4 substeps per frame for consistent 60-240 Hz speed).
      simAccum = Math.min(simAccum + dt, SIM_STEP * 4.5);
      const steps = Math.min(4, Math.floor(simAccum / SIM_STEP));
      if (steps > 0) {
        simAccum -= steps * SIM_STEP;
        const startX = pointer.prevSimX;
        const startY = pointer.prevSimY;
        for (let s = 1; s <= steps; s += 1) {
          const f0 = (s - 1) / steps;
          const f1 = s / steps;
          const ax = startX + (pointer.x - startX) * f0;
          const ay = startY + (pointer.y - startY) * f0;
          const bx = startX + (pointer.x - startX) * f1;
          const by = startY + (pointer.y - startY) * f1;
          const drop = pendingDrops.length ? pendingDrops.shift() : null;
          stepPhysics(ax, ay, bx, by, drop);
        }
        pointer.prevSimX = pointer.x;
        pointer.prevSimY = pointer.y;
      }
    } else {
      smoothScroll = scrollTarget;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(renderProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, simTargets[0].tex);
    gl.uniform1i(renderU.uState, 0);
    gl.uniform2f(renderU.uSimTexel, 1 / simW, 1 / simH);
    gl.uniform2f(renderU.uRes, canvas.width, canvas.height);
    gl.uniform1f(renderU.uTime, simTime);
    gl.uniform3f(renderU.uFocus, focus.x, focus.y + smoothScroll * 0.08, focus.r);
    gl.uniform3f(renderU.uPointer, pointer.x, pointer.y, pointer.energy);
    gl.uniform1f(renderU.uScroll, smoothScroll);
    gl.uniform1f(renderU.uPulse, pulse);
    gl.uniform3fv(renderU.uColA, palette[0]);
    gl.uniform3fv(renderU.uColB, palette[1]);
    gl.uniform3fv(renderU.uColC, palette[2]);
    gl.uniform3fv(renderU.uColD, palette[3]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (!ready) {
      ready = true;
      heroLab.dataset.heroRenderer = "webgl";
    }
  };

  const tick = (now) => {
    rafId = 0;
    if (!isAnimating()) {
      lastTs = 0;
      return;
    }
    const dt = lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001)) : SIM_STEP;
    lastTs = now;
    simTime += dt;
    renderFrame(dt);
    rafId = requestAnimationFrame(tick);
  };

  const startOrPaintStatic = () => {
    cancelAnimationFrame(rafId);
    rafId = 0;
    lastTs = 0;
    simAccum = 0;
    if (!gl || !simTargets) return;
    if (isAnimating()) rafId = requestAnimationFrame(tick);
    else renderFrame(0);
  };

  const queueDrop = (x, y, radius, amplitude) => {
    if (pendingDrops.length >= 6) pendingDrops.shift();
    pendingDrops.push({ x, y, radius, amplitude });
  };

  const triggerAwakening = ({ cyclePalette = true } = {}) => {
    if (cyclePalette) {
      harmonyIdx = (harmonyIdx + 1) % HARMONIES.length;
      heroLab.dataset.labHarmony = HARMONIES[harmonyIdx].id;
    }
    const theme = HARMONIES[harmonyIdx];
    if (!gl || !simTargets) return theme.name;
    if (reduceMotion.matches) {
      renderFrame(0);
      return theme.name;
    }
    pulse = Math.min(1.2, pulse + 1);
    // Double-pulse drop at mascot center generates a rich expanding physical concentric wave.
    queueDrop(focus.x, focus.y, 0.12, -0.36);
    queueDrop(focus.x, focus.y, 0.08, 0.24);
    if (!rafId && isAnimating()) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
    return theme.name;
  };

  // Continuous hover wake tracking (zero layout reads on move; works over sticky header too).
  const handlePointerMove = (event) => {
    if (!gl || !inView || event.pointerType === "touch" || !finePointer.matches || reduceMotion.matches) return;
    const viewTop = stageTop - window.scrollY;
    const relX = (event.clientX - stageLeft) / Math.max(1, cssWidth);
    const relY = 1 - (event.clientY - viewTop) / Math.max(1, cssHeight);
    const inside = relX >= -0.02 && relX <= 1.02 && relY >= -0.02 && relY <= 1.02;
    if (!inside) {
      pointer.active = false;
      pointer.initialized = false;
      return;
    }
    const x = clamp(relX, 0, 1);
    const y = clamp(relY, 0, 1);
    if (!pointer.initialized) {
      pointer.x = x;
      pointer.y = y;
      pointer.prevSimX = x;
      pointer.prevSimY = y;
      pointer.initialized = true;
      queueDrop(x, y, 0.055, -0.14);
    }
    pointer.active = true;
    pointer.tx = x;
    pointer.ty = y;
  };

  window.addEventListener("pointermove", handlePointerMove, { passive: true });

  const releasePointer = () => {
    pointer.active = false;
    pointer.initialized = false;
  };
  document.addEventListener("pointerleave", releasePointer);
  window.addEventListener("blur", releasePointer);
  window.addEventListener("pointercancel", releasePointer);

  // Clicking open background injects a deeper, fuller physical droplet impulse.
  heroLab.addEventListener("pointerdown", (event) => {
    if (!gl || !simTargets || reduceMotion.matches || event.button !== 0) return;
    if (event.target.closest("a, button")) return;
    const viewTop = stageTop - window.scrollY;
    const x = clamp((event.clientX - stageLeft) / Math.max(1, cssWidth), 0, 1);
    const y = clamp(1 - (event.clientY - viewTop) / Math.max(1, cssHeight), 0, 1);
    pulse = Math.min(1, pulse + 0.35);
    queueDrop(x, y, 0.095, -0.34);
  });

  window.addEventListener("u1x:hero-awaken", (event) => {
    const detail = event.detail || {};
    const name = triggerAwakening({ cyclePalette: detail.cyclePalette !== false });
    if (typeof detail.onHarmony === "function") detail.onHarmony(name);
  });

  const relayout = () => {
    measureLayout();
    if (!isAnimating()) renderFrame(0);
  };

  window.addEventListener("u1x:mascot-rig-ready", relayout);
  window.addEventListener("scroll", updateScrollTarget, { passive: true });

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(relayout, 60);
  }, { passive: true });

  if ("ResizeObserver" in window) new ResizeObserver(relayout).observe(heroLab);

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) {
        measureLayout();
        startOrPaintStatic();
      } else {
        cancelAnimationFrame(rafId);
        rafId = 0;
        lastTs = 0;
        releasePointer();
      }
    }, { rootMargin: "120px" }).observe(heroLab);
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    cancelAnimationFrame(rafId);
    rafId = 0;
    destroyTargets();
    gl = null;
    ready = false;
    heroLab.dataset.heroRenderer = "fallback";
  });

  canvas.addEventListener("webglcontextrestored", () => {
    if (initGl()) {
      measureLayout();
      startOrPaintStatic();
    }
  });

  reduceMotion.addEventListener("change", startOrPaintStatic);
  document.addEventListener("visibilitychange", startOrPaintStatic);
  window.addEventListener("pagehide", () => {
    pageActive = false;
    cancelAnimationFrame(rafId);
    rafId = 0;
    lastTs = 0;
  });
  window.addEventListener("pageshow", () => {
    pageActive = true;
    measureLayout();
    startOrPaintStatic();
  });

  heroLab.dataset.labHarmony = HARMONIES[0].id;
  if (!initGl()) {
    heroLab.dataset.heroRenderer = "fallback";
  } else {
    measureLayout();
    document.fonts?.ready.then(relayout);
    startOrPaintStatic();
  }
}
