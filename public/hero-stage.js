// Hero "Sky-Mirror Live Wallpaper" stage (loaded exclusively on page-home).
// Combines the native 4K Illya sky-mirror illustration with a real-time GPU ping-pong FBO 2D physical wave PDE:
//   - Isotropic 9-point Laplacian wave PDE (height + velocity) with absorbing border sponge layer
//   - Continuous capsule-segment cursor wake + click droplets + gentle footstep ripples on the water mirror
//   - Color-segmented 4-channel RGBA mask (R=water, G=hair/skirt flow, B=depth, A=anatomy protection)
//   - Dual-rhythm hair & chiffon skirt breeze physics with anti-bleed dual-sample boundary lock
//     so ONLY hair, ribbons, and skirt sway while surrounding sky, clouds, castles, and water stay rock-solid
//   - WebGL2 hardware trilinear mipmapping + anisotropic filtering at full native DPR (up to 4K)
// Falls back cleanly from WebGL2 RGBA16F -> WebGL1 half-float/float -> unsigned-byte FBO -> static <img>.
const heroLab = document.querySelector("[data-glass-lab]");
const canvas = heroLab?.querySelector("[data-hero-canvas]");
const wallpaperImg = heroLab?.querySelector("[data-hero-wallpaper]");

if (heroLab && canvas && wallpaperImg) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  const ART_WIDTH = Number(wallpaperImg.getAttribute("width")) || 3840;
  const ART_HEIGHT = Number(wallpaperImg.getAttribute("height")) || 2160;
  const ART_ASPECT = ART_WIDTH / ART_HEIGHT;
  const MASK_SRC = wallpaperImg.dataset.heroMask || "";

  const BLUSH = [0.96, 0.78, 0.85];
  const SKY = [0.72, 0.85, 0.97];
  const LAVENDER = [0.83, 0.79, 0.96];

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
  // and viscous advection trail (B=flowX, A=flowY), with continuous capsule wake + droplet impulses.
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

  float waveSpeedSq = 0.34;
  v += waveSpeedSq * lapH + 0.022 * lapV;

  vec2 edge = min(vUv, 1.0 - vUv);
  float edgeDist = min(edge.x * uAspect, edge.y);
  float sponge = smoothstep(0.0, 0.12, edgeDist);
  float damping = mix(0.925, 0.9915, sponge);
  v *= damping;
  h = (h + v) * mix(0.955, 0.9985, sponge);

  vec2 avgFlow = 0.25 * (sN.ba + sS.ba + sE.ba + sW.ba);
  flow = mix(flow, avgFlow, 0.18) * mix(0.92, 0.982, sponge);

  vec2 pSq = vec2(vUv.x * uAspect, vUv.y);
  if (uSegMeta.y > 0.0001 || length(uSegMeta.zw) > 0.0001) {
    vec2 aSq = vec2(uSeg.x * uAspect, uSeg.y);
    vec2 bSq = vec2(uSeg.z * uAspect, uSeg.w);
    float d = sdSegment(pSq, aSq, bSq);
    float rad = max(uSegMeta.x, 0.005);
    if (d < rad) {
      float bell = 0.5 + 0.5 * cos(3.14159265 * d / rad);
      float smoothBell = bell * bell;
      v -= smoothBell * uSegMeta.y;
      flow += uSegMeta.zw * smoothBell;
    }
  }

  if (abs(uDrop.w) > 0.0001) {
    vec2 dSq = vec2(uDrop.x * uAspect, uDrop.y);
    float dd = length(pSq - dSq);
    float dr = max(uDrop.z, 0.005);
    if (dd < dr) {
      float bell = 0.5 + 0.5 * cos(3.14159265 * dd / dr);
      v += bell * bell * uDrop.w;
    }
  }

  h = clamp(h, -1.6, 1.6);
  v = clamp(v, -1.2, 1.2);
  flow = clamp(flow, -1.2, 1.2);

  gl_FragColor = encodeState(vec4(h, v, flow.x, flow.y));
}
`;

  // Display pass: strictly isolated hair & chiffon skirt wind physics (anti-bleed boundary lock),
  // calm sky-mirror water refraction & caustics, and zero autonomous background sway.
  const renderFragSource = (packedByte) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uState;
uniform sampler2D uArt;
uniform sampler2D uMask;
uniform vec2 uSimTexel;
uniform vec2 uRes;
uniform float uArtAspect;
uniform vec2 uFocal;
uniform float uTime;
uniform vec3 uPointer;
uniform float uScroll;
uniform float uMotion;
uniform vec3 uBlush;
uniform vec3 uSky;
uniform vec3 uLavender;

vec4 decodeState(vec4 s) {
${packedByte ? "  return (s - 0.5) * 4.0;" : "  return s;"}
}

float hash1(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash1(i), hash1(i + vec2(1.0, 0.0)), u.x),
    mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec3 softLift(vec3 base, vec3 target, float amount) {
  return base + (target - base) * clamp(amount, 0.0, 0.88);
}

// Exact CSS object-fit: cover + object-position transform into artwork UV space.
vec2 coverUv(vec2 uv) {
  float viewAspect = uRes.x / max(1.0, uRes.y);
  vec2 focal = vec2(uFocal.x, 1.0 - uFocal.y);
  vec2 scale = vec2(1.0);
  if (viewAspect > uArtAspect) {
    scale.y = uArtAspect / viewAspect;
  } else {
    scale.x = viewAspect / uArtAspect;
  }
  scale *= mix(1.0, 0.990, uMotion);
  return focal + (uv - focal) * scale;
}

float moteLayer(vec2 p, float t, float gridScale, float speedX, float speedY, float seedOff) {
  vec2 q = p * gridScale + vec2(t * speedX, -t * speedY) + seedOff;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  vec2 rnd = hash2(id + seedOff);
  if (rnd.x < 0.60) return 0.0;
  vec2 center = (rnd - 0.5) * 0.58 + vec2(sin(t * 0.65 + rnd.y * 6.283) * 0.07, cos(t * 0.55 + rnd.x * 6.283) * 0.07);
  float d = length(f - center);
  float radius = 0.036 + 0.056 * fract(rnd.x * 17.3);
  float twinkle = 0.45 + 0.55 * sin(t * (1.1 + rnd.y * 1.6) + rnd.x * 31.4);
  float core = smoothstep(radius, 0.0, d);
  float halo = exp(-d * d / max(radius * radius * 0.85, 0.0005)) * 0.38;
  return (core * 0.65 + halo) * twinkle;
}

void main() {
  vec2 uv = vUv;
  float t = uTime;
  float viewAspect = uRes.x / max(1.0, uRes.y);
  vec2 baseArtUv = coverUv(uv);

  // Subtle pointer-and-scroll-only 2.5D depth parallax (zero autonomous background drift).
  float depth0 = texture2D(uMask, clamp(baseArtUv, 0.002, 0.998)).b;
  vec2 pointerDelta = (uPointer.xy - 0.5) * uPointer.z;
  vec2 parShift = (pointerDelta * vec2(0.011, 0.007) + vec2(0.0, uScroll * 0.012))
    * (depth0 - 0.40) * uMotion;
  vec2 parUv = clamp(baseArtUv - parShift, 0.002, 0.998);

  // 4-channel segmented mask: R=water, G=hair/skirt flow, B=depth, A=anatomy protection.
  vec4 mask = texture2D(uMask, parUv);
  float water = mask.r;
  float flow = mask.g;
  float protect = mask.a;

  // Live physical water wave heightfield + wide-stencil gradient.
  vec4 st = decodeState(texture2D(uState, uv));
  vec2 dStep = uSimTexel * 1.35;
  float hL = decodeState(texture2D(uState, uv - vec2(dStep.x, 0.0))).r;
  float hR = decodeState(texture2D(uState, uv + vec2(dStep.x, 0.0))).r;
  float hD = decodeState(texture2D(uState, uv - vec2(0.0, dStep.y))).r;
  float hU = decodeState(texture2D(uState, uv + vec2(0.0, dStep.y))).r;
  vec2 waveGrad = vec2(hR - hL, hU - hD);
  float waveSlope = length(waveGrad);
  vec2 silkFlow = st.ba;

  // 1) Dual-rhythm hair & chiffon skirt breeze physics with anti-bleed boundary containment.
  //    Background pixels have flow == 0 -> strictly ZERO displacement.
  //    Hair/skirt pixels verify destination stays inside hair/skirt -> ZERO background drag or sky/water bleed.
  vec2 clothOff = vec2(0.0);
  if (flow > 0.004 && uMotion > 0.01) {
    // Organic breeze gust envelope (gentle breathing wind intensity instead of mechanical loops).
    float gust = 0.74 + 0.26 * sin(t * 0.58 + sin(t * 0.24) * 1.35);

    // Upper zone (parUv.y > 0.56): silky silver hair strands & pink hair ribbons (faster, airy S-curve flutter).
    float hairZone = smoothstep(0.54, 0.62, parUv.y);
    float hairPrimary = parUv.x * 16.5 + t * 2.25 + sin(parUv.y * 11.0 - t * 0.75) * 0.95;
    float hairHarmonic = parUv.x * 31.0 + t * 3.65 + cos(parUv.y * 19.0 + t * 1.1) * 0.65;
    // Perpendicular vertical flutter dominates over gentle longitudinal slide so strands ripple like real silk.
    vec2 hairVec = vec2(
      sin(hairPrimary - 0.8) * 0.0016 + sin(hairHarmonic) * 0.0005,
      sin(hairPrimary) * 0.0044 + sin(hairHarmonic) * 0.0014
    );

    // Lower zone (parUv.y <= 0.56): layered chiffon skirt & waist ribbon (slower, weightier fabric billow).
    float skirtPhaseA = parUv.x * 11.5 - parUv.y * 6.5 + t * 1.48;
    float skirtPhaseB = parUv.x * 21.0 + parUv.y * 12.0 + t * 2.30;
    vec2 skirtVec = vec2(
      sin(skirtPhaseA) * 0.0028 + sin(skirtPhaseB) * 0.0008,
      cos(skirtPhaseA * 0.92 + 0.5) * 0.0034 + cos(skirtPhaseB) * 0.0010
    );

    vec2 rawOff = mix(skirtVec, hairVec, hairZone) * flow * gust * uMotion;

    // Anti-bleed dual-sample check: damp displacement wherever the target sample exits hair/skirt or enters anatomy.
    vec4 destMask = texture2D(uMask, clamp(parUv + rawOff, 0.002, 0.998));
    float stayInside = smoothstep(0.03, 0.28, destMask.g) * (1.0 - smoothstep(0.18, 0.55, destMask.a));
    clothOff = rawOff * stayInside;
  }

  // 2) Delicate calm-lake shimmer strictly on the shallow water mirror (never touches sky, clouds, or Illya).
  float waterDist = clamp((0.58 - parUv.y) / 0.58, 0.04, 1.0);
  float persp = 1.0 / (0.30 + waterDist * 0.70);
  float ambW1 = sin(parUv.y * 54.0 * persp - t * 1.35 + sin(parUv.x * 14.0 + t * 0.45) * 1.35);
  float ambW2 = sin(parUv.y * 88.0 * persp + parUv.x * 16.0 - t * 1.75) * 0.45;
  vec2 ambientWaterOff = vec2(ambW1 * 0.00055 + ambW2 * 0.00035, ambW1 * 0.00085)
    * water * (0.35 + 0.65 * waterDist) * uMotion;
  vec2 ambientWaterGrad = vec2(ambW2, ambW1) * water * 0.055 * uMotion;

  // 3) Interactive GPU physical water wave refraction strictly on water mirror (zero sky/castle/face wobble).
  float refractAmt = 0.036 * water * (1.0 - protect);
  vec2 physOff = (waveGrad * refractAmt - silkFlow * refractAmt * 0.40) * vec2(1.0 / uArtAspect, 1.0);

  vec2 sampleUv = clamp(parUv + clothOff + ambientWaterOff + physOff, 0.0015, 0.9985);

  // Liquid-glass chromatic micro-dispersion strictly along active moving water ripples.
  vec2 disp = waveGrad * (0.0040 * water) * vec2(1.0 / uArtAspect, 1.0);
  vec3 col;
  if (water > 0.02 && waveSlope > 0.004) {
    col.r = texture2D(uArt, clamp(sampleUv + disp, 0.0015, 0.9985)).r;
    col.g = texture2D(uArt, sampleUv).g;
    col.b = texture2D(uArt, clamp(sampleUv - disp, 0.0015, 0.9985)).b;
  } else {
    col = texture2D(uArt, sampleUv).rgb;
  }

  // 4) Water surface optical lighting: specular wave crests, prismatic sheen & caustic glints.
  vec2 waterNormalXY = (waveGrad * 3.6 + ambientWaterGrad) * water;
  vec3 n = normalize(vec3(-waterNormalXY, 1.0));
  vec2 sunUv = vec2(0.165, 0.61);
  vec2 toSun = sunUv - parUv;
  vec3 L = normalize(vec3(toSun.x * 1.4 + pointerDelta.x * 0.6, max(0.24, toSun.y * 1.1 + 0.35), 0.72));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float specWave = pow(max(dot(n, H), 0.0), 30.0) * smoothstep(0.007, 0.16, waveSlope) * water;
  float fresnel = pow(1.0 - clamp(n.z, 0.0, 1.0), 1.4) * water;

  vec3 prismCol = mix(uBlush, uSky, 0.5 + 0.5 * clamp((waveGrad.x + waveGrad.y) * 2.8, -1.0, 1.0));
  col = mix(col, mix(col, prismCol, 0.45), clamp(waveSlope * 1.5, 0.0, 1.0) * water * 0.28);
  col = softLift(col, vec3(0.99, 0.975, 0.99), specWave * 0.52);
  col = softLift(col, mix(vec3(0.985, 0.975, 0.99), uLavender, 0.28), fresnel * 0.22);

  float waveCaustic = clamp(max(st.r, 0.0) * 0.46 + waveSlope * 0.58, 0.0, 0.48) * water;
  col = softLift(col, mix(vec3(0.99, 0.98, 0.995), prismCol, 0.28), waveCaustic * 0.34);

  // Subtle dancing sparkle glints along the sunlit mirror water & foreground caustics.
  float sunTrack = exp(-pow((parUv.x - 0.18) * 2.6, 2.0)) * 0.62 + smoothstep(0.55, 0.05, parUv.y) * 0.52;
  float glintA = noise(vec2(parUv.x * 58.0 + t * 0.42, parUv.y * 92.0 * persp - t * 0.88));
  float glintB = noise(vec2(parUv.x * 43.0 - t * 0.34, parUv.y * 74.0 * persp + t * 0.68));
  float glint = pow(clamp(glintA * glintB * 2.25, 0.0, 1.0), 6.5) * water * sunTrack * uMotion;
  col = softLift(col, vec3(1.0, 0.985, 0.995), glint * 0.52);

  // 5) Soft sunrise atmospheric light shafts radiating from the horizon sun.
  vec2 sunDv = vec2((parUv.x - sunUv.x) * uArtAspect, parUv.y - sunUv.y);
  float ang = atan(sunDv.x, -sunDv.y);
  float rays = 0.6 * noise(vec2(ang * 5.4, t * 0.07)) + 0.4 * noise(vec2(ang * 11.2, 3.1 - t * 0.05));
  rays = smoothstep(0.34, 0.84, rays);
  float rayDist = length(sunDv);
  float rayMask = smoothstep(1.30, 0.10, rayDist) * (1.0 - protect * 0.78);
  col = softLift(col, vec3(1.0, 0.975, 0.965), rays * rayMask * 0.08 * uMotion);

  // 6) Drifting pastel stardust / water-mist bokeh motes across the open sky-mirror space.
  vec2 moteP = vec2(uv.x * viewAspect, uv.y);
  float m1 = moteLayer(moteP, t, 3.6, 0.065, 0.042, 1.7);
  float m2 = moteLayer(moteP, t, 5.4, 0.092, 0.058, 11.3);
  float moteMask = (1.0 - protect * 0.80) * uMotion;
  col = softLift(col, mix(vec3(1.0, 0.98, 0.99), uBlush, 0.30), m1 * 0.22 * moteMask);
  col = softLift(col, mix(vec3(0.98, 0.99, 1.0), uSky, 0.34), m2 * 0.18 * moteMask);

  // Delicate cursor light sheen strictly on the water surface.
  vec2 pdv = vec2((uv.x - uPointer.x) * viewAspect, uv.y - uPointer.y);
  float pGlow = exp(-dot(pdv, pdv) * 9.5) * uPointer.z * water;
  col = softLift(col, mix(vec3(0.99, 0.98, 0.995), uBlush, 0.22), pGlow * 0.14);

  // Fine dither against 8-bit banding.
  col += (hash1(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 210.0;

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
  let simTargets = null;
  let simFormat = null;
  let artTex = null;
  let maskTex = null;
  let artLoaded = false;
  let maskLoaded = false;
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

  const createImageTexture = (fallbackRgba) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(fallbackRgba));
    return tex;
  };

  const uploadImageTexture = (tex, img, useMipmaps = false) => {
    if (!gl || !tex || !img?.naturalWidth) return false;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (useMipmaps && isWebGL2) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const aniso = gl.getExtension("EXT_texture_filter_anisotropic")
        || gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic")
        || gl.getExtension("MOZ_EXT_texture_filter_anisotropic");
      if (aniso) {
        const maxAniso = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, maxAniso));
      }
    }
    return true;
  };

  const destroyTargets = () => {
    if (!gl) return;
    if (simTargets) {
      simTargets.forEach((t) => {
        if (t?.fbo) gl.deleteFramebuffer(t.fbo);
        if (t?.tex) gl.deleteTexture(t.tex);
      });
      simTargets = null;
    }
    if (artTex) { gl.deleteTexture(artTex); artTex = null; }
    if (maskTex) { gl.deleteTexture(maskTex); maskTex = null; }
  };

  const pickSimFormat = () => {
    const candidates = [];
    if (isWebGL2) {
      const extFloat = gl.getExtension("EXT_color_buffer_float");
      const extHalf = gl.getExtension("EXT_color_buffer_half_float");
      if (extFloat || extHalf) {
        candidates.push({ internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, filter: gl.LINEAR, packed: false });
      }
      if (extFloat) {
        const lin = gl.getExtension("OES_texture_float_linear");
        candidates.push({ internalFormat: gl.RGBA32F, type: gl.FLOAT, filter: lin ? gl.LINEAR : gl.NEAREST, packed: false });
      }
    } else {
      const extHalf = gl.getExtension("OES_texture_half_float");
      const extHalfLin = gl.getExtension("OES_texture_half_float_linear");
      gl.getExtension("WEBGL_color_buffer_half_float");
      if (extHalf) {
        candidates.push({ internalFormat: gl.RGBA, type: extHalf.HALF_FLOAT_OES, filter: extHalfLin ? gl.LINEAR : gl.NEAREST, packed: false });
      }
      const extFloat = gl.getExtension("OES_texture_float");
      const extFloatLin = gl.getExtension("OES_texture_float_linear");
      gl.getExtension("WEBGL_color_buffer_float");
      if (extFloat) {
        candidates.push({ internalFormat: gl.RGBA, type: gl.FLOAT, filter: extFloatLin ? gl.LINEAR : gl.NEAREST, packed: false });
      }
    }
    candidates.push({ internalFormat: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR, packed: true });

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
    if (simTargets) {
      simTargets.forEach((t) => {
        if (t?.fbo) gl.deleteFramebuffer(t.fbo);
        if (t?.tex) gl.deleteTexture(t.tex);
      });
      simTargets = null;
    }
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

  const SIM_STEP = 1 / 120;
  const pendingDrops = [];
  const pointer = {
    active: false,
    initialized: false,
    tx: 0.5,
    ty: 0.35,
    x: 0.5,
    y: 0.35,
    prevSimX: 0.5,
    prevSimY: 0.35,
    energy: 0
  };
  const focal = { x: 0.56, y: 0.08 };
  let cssWidth = 1280;
  let cssHeight = 740;
  let stageLeft = 0;
  let stageTop = 0;
  let scrollTarget = 0;
  let smoothScroll = 0;
  let simTime = 0;
  let simAccum = 0;
  let ambientDropTimer = 1.6;
  let ambientDropStep = 0;
  let rafId = 0;
  let lastTs = 0;
  let inView = true;
  let pageActive = true;
  let ready = false;
  let introRippled = false;
  let maskImg = null;

  const motionEnabled = () => !reduceMotion.matches;
  const isAnimating = () => !!gl && !!simTargets && artLoaded && motionEnabled() && inView && pageActive && !document.hidden;

  const updateScrollTarget = () => {
    scrollTarget = clamp((window.scrollY - stageTop + 80) / Math.max(360, cssHeight * 0.85), 0, 1);
  };

  const artToScreenUv = (artX, artY) => {
    const viewAspect = cssWidth / Math.max(1, cssHeight);
    const fx = focal.x;
    const fy = 1 - focal.y;
    let sx = 1;
    let sy = 1;
    if (viewAspect > ART_ASPECT) sy = ART_ASPECT / viewAspect;
    else sx = viewAspect / ART_ASPECT;
    const overscan = motionEnabled() ? 0.990 : 1;
    sx *= overscan;
    sy *= overscan;
    return [
      clamp(fx + (artX - fx) / sx, 0.04, 0.96),
      clamp(fy + (artY - fy) / sy, 0.04, 0.96)
    ];
  };

  const computeFocal = () => {
    const viewAspect = cssWidth / Math.max(1, cssHeight);
    if (cssWidth <= 680 || viewAspect < 0.95) {
      focal.x = 0.80;
      focal.y = 0.08;
    } else if (cssWidth <= 1024 || viewAspect < 1.32) {
      focal.x = 0.72;
      focal.y = 0.10;
    } else {
      focal.x = 0.56;
      focal.y = 0.08;
    }
    heroLab.style.setProperty("--hero-focal-x", `${(focal.x * 100).toFixed(1)}%`);
    heroLab.style.setProperty("--hero-focal-y", `${(focal.y * 100).toFixed(1)}%`);
  };

  const measureLayout = () => {
    const rect = canvas.getBoundingClientRect();
    cssWidth = Math.max(320, Math.round(rect.width || heroLab.clientWidth || window.innerWidth));
    cssHeight = Math.max(360, Math.round(rect.height || heroLab.clientHeight || 680));
    stageLeft = rect.left;
    stageTop = rect.top + window.scrollY;
    computeFocal();

    const dpr = window.devicePixelRatio || 1;
    const budget = cssWidth < 720 ? 3200000 : 8800000;
    const scale = Math.min(dpr, Math.sqrt(budget / (cssWidth * cssHeight)), 2.5);
    const bw = Math.max(2, Math.round(cssWidth * scale));
    const bh = Math.max(2, Math.round(cssHeight * scale));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    if (gl && simFormat) {
      const aspect = cssWidth / Math.max(1, cssHeight);
      const targetH = cssWidth < 720 ? 140 : 184;
      const targetW = clamp(Math.round(targetH * aspect), 140, 368);
      ensureSimTargets(targetW, targetH);
    }
    updateScrollTarget();
  };

  const queueDrop = (x, y, radius, amplitude) => {
    if (pendingDrops.length >= 6) pendingDrops.shift();
    pendingDrops.push({ x, y, radius, amplitude });
  };

  const seedAmbientRipple = () => {
    const spots = [
      [0.745, 0.115, 0.055, -0.14], // Illya's footsteps in shallow mirror water
      [0.36, 0.24, 0.060, -0.13],   // open center-left mirror water
      [0.755, 0.125, 0.048, -0.12], // delicate ankle ripple
      [0.52, 0.18, 0.056, -0.12]    // foreground sunlit water
    ];
    const [ax, ay, radius, amp] = spots[ambientDropStep % spots.length];
    ambientDropStep += 1;
    const [sx, sy] = artToScreenUv(ax, ay);
    queueDrop(sx, sy, radius, amp);
  };

  const stepPhysics = (segAx, segAy, segBx, segBy, drop) => {
    const read = simTargets[0];
    const write = simTargets[1];
    const aspect = simW / Math.max(1, simH);
    const dx = (segBx - segAx) * aspect;
    const dy = segBy - segAy;
    const speed = Math.hypot(dx, dy);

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
    if (!gl || !simTargets || !artLoaded) return;

    if (dt > 0 && motionEnabled()) {
      smoothScroll += (scrollTarget - smoothScroll) * (1 - Math.exp(-dt * 6));
      pointer.energy += ((pointer.active ? 1 : 0) - pointer.energy) * (1 - Math.exp(-dt * 4.5));
      const pBlend = 1 - Math.exp(-dt * 16.0);
      pointer.x += (pointer.tx - pointer.x) * pBlend;
      pointer.y += (pointer.ty - pointer.y) * pBlend;

      ambientDropTimer -= dt;
      if (ambientDropTimer <= 0) {
        seedAmbientRipple();
        ambientDropTimer = 3.6 + (ambientDropStep % 3) * 0.9;
      }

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

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, artTex);
    gl.uniform1i(renderU.uArt, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.uniform1i(renderU.uMask, 2);

    gl.uniform2f(renderU.uSimTexel, 1 / simW, 1 / simH);
    gl.uniform2f(renderU.uRes, canvas.width, canvas.height);
    gl.uniform1f(renderU.uArtAspect, ART_ASPECT);
    gl.uniform2f(renderU.uFocal, focal.x, focal.y);
    gl.uniform1f(renderU.uTime, simTime);
    gl.uniform3f(renderU.uPointer, pointer.x, pointer.y, pointer.energy);
    gl.uniform1f(renderU.uScroll, smoothScroll);
    gl.uniform1f(renderU.uMotion, motionEnabled() ? 1.0 : 0.0);
    gl.uniform3fv(renderU.uBlush, BLUSH);
    gl.uniform3fv(renderU.uSky, SKY);
    gl.uniform3fv(renderU.uLavender, LAVENDER);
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
    if (!gl || !simTargets || !artLoaded) return;
    if (isAnimating()) {
      if (!introRippled) {
        introRippled = true;
        const [fx, fy] = artToScreenUv(0.745, 0.115);
        queueDrop(fx, fy, 0.075, -0.20);
      }
      rafId = requestAnimationFrame(tick);
    } else {
      renderFrame(0);
    }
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

      artTex = createImageTexture([255, 250, 248, 255]);
      maskTex = createImageTexture([0, 0, 128, 0]);

      const getU = (prog, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
      simU = getU(simProg, ["uState", "uTexel", "uAspect", "uSeg", "uSegMeta", "uDrop"]);
      renderU = getU(renderProg, [
        "uState", "uArt", "uMask", "uSimTexel", "uRes", "uArtAspect", "uFocal",
        "uTime", "uPointer", "uScroll", "uMotion", "uBlush", "uSky", "uLavender"
      ]);

      if (artLoaded && wallpaperImg.naturalWidth) uploadImageTexture(artTex, wallpaperImg, true);
      if (maskLoaded && maskImg?.naturalWidth) uploadImageTexture(maskTex, maskImg, false);

      return ensureSimTargets(simW, simH);
    } catch (error) {
      console.warn("Hero live wallpaper unavailable:", error.message);
      destroyTargets();
      gl = null;
      return false;
    }
  };

  const attachArtwork = () => {
    if (!wallpaperImg.naturalWidth) return;
    if (gl) {
      const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      if (wallpaperImg.naturalWidth > maxTex || wallpaperImg.naturalHeight > maxTex) {
        heroLab.dataset.heroRenderer = "fallback";
        return;
      }
    }
    artLoaded = true;
    if (gl && artTex) {
      uploadImageTexture(artTex, wallpaperImg, true);
      measureLayout();
      startOrPaintStatic();
    }
  };

  const loadMask = () => {
    if (!MASK_SRC) return;
    maskImg = new Image();
    maskImg.decoding = "async";
    maskImg.addEventListener("load", () => {
      maskLoaded = true;
      if (gl && maskTex) {
        uploadImageTexture(maskTex, maskImg, false);
        if (!isAnimating() && artLoaded) renderFrame(0);
      }
    }, { once: true });
    maskImg.src = MASK_SRC;
  };

  const handlePointerMove = (event) => {
    if (!gl || !inView || !motionEnabled() || event.pointerType === "touch" || !finePointer.matches) return;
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

  heroLab.addEventListener("pointerdown", (event) => {
    if (!gl || !simTargets || !motionEnabled() || event.button !== 0) return;
    if (event.target.closest("a, button")) return;
    const viewTop = stageTop - window.scrollY;
    const x = clamp((event.clientX - stageLeft) / Math.max(1, cssWidth), 0, 1);
    const y = clamp(1 - (event.clientY - viewTop) / Math.max(1, cssHeight), 0, 1);
    queueDrop(x, y, 0.095, -0.34);
  });

  const relayout = () => {
    measureLayout();
    if (gl && simTargets && artLoaded) renderFrame(0);
  };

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

  loadMask();

  if (!initGl()) {
    heroLab.dataset.heroRenderer = "fallback";
  } else {
    measureLayout();
    document.fonts?.ready.then(relayout);
  }

  if (wallpaperImg.complete && wallpaperImg.naturalWidth) {
    attachArtwork();
  } else {
    wallpaperImg.addEventListener("load", attachArtwork, { once: true });
    wallpaperImg.addEventListener("error", () => {
      heroLab.dataset.heroRenderer = "fallback";
    }, { once: true });
  }
}
