// Hero "Sky-Mirror Live Wallpaper" stage (loaded exclusively on page-home).
// Combines the native 4K Illya sky-mirror illustration with a real-time GPU ping-pong FBO 2D physical wave PDE:
//   - Isotropic 9-point Laplacian wave PDE (height + velocity) with absorbing border sponge layer
//   - Continuous capsule-segment cursor wake + click droplets + gentle footstep ripples on the water mirror
//   - A stationary backing and detailed matte under the hair and dress meshes, plus eyelid occlusion
//   - Wind-blown petals in artwork space that disturb the water on contact
//   - Pointer lighting on the glass title and ripples on the water mirror.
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
uniform sampler2D uMask;
uniform vec4 uWetCover;
uniform float uAspect;
uniform vec4 uSeg;       // xy = segA (uv), zw = segB (uv)
uniform vec4 uSegMeta;   // x = radius, y = waveStrength, z = flowX, w = flowY
uniform vec4 uDrop;      // xy = pos (uv), z = radius, w = amplitude

vec4 decodeState(vec4 s) {
${packedByte ? "  return (s * 255.0 - 128.0) / 64.0;" : "  return s;"}
}

vec4 encodeState(vec4 s) {
${packedByte ? "  return clamp((s * 64.0 + 128.0) / 255.0, 0.0, 1.0);" : "  return clamp(s, -2.5, 2.5);"}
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

  // Mask the source of a wake too, so crossing the figure doesn't push
  // a phantom wave out from underneath it.
  vec2 pSq = vec2(vUv.x * uAspect, vUv.y);
  if (uSegMeta.y > 0.0001 || length(uSegMeta.zw) > 0.0001) {
    vec2 aSq = vec2(uSeg.x * uAspect, uSeg.y);
    vec2 bSq = vec2(uSeg.z * uAspect, uSeg.w);
    float d = sdSegment(pSq, aSq, bSq);
    float rad = max(uSegMeta.x, 0.005);
    if (d < rad) {
      float bell = 0.5 + 0.5 * cos(3.14159265 * d / rad);
      vec4 m = texture2D(uMask, uWetCover.xy + vUv * uWetCover.zw);
      float smoothBell = bell * bell * m.r * (1.0 - max(m.g, m.a));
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
      vec4 m = texture2D(uMask, uWetCover.xy + vUv * uWetCover.zw);
      v += bell * bell * uDrop.w * m.r * (1.0 - max(m.g, m.a));
    }
  }

  h = clamp(h, -1.6, 1.6);
  v = clamp(v, -1.2, 1.2);
  flow = clamp(flow, -1.2, 1.2);

  gl_FragColor = encodeState(vec4(h, v, flow.x, flow.y));
}
`;

  // Fine ribbons cross the edge of the painted motion mask. Guide weights
  // follow the folds in the original 3840 x 2160 coordinate system.
  const GUIDE_GLSL = `
vec2 artPoint(vec2 uv) {
  return vec2(uv.x, 1.0 - uv.y) * vec2(3840.0, 2160.0);
}

float guide(vec2 p, vec2 a, vec2 b, float radius, float falloff) {
  vec2 ab = b - a;
  vec2 tangent = normalize(ab);
  vec2 delta = p - a - tangent * clamp(dot(p - a, tangent), 0.0, length(ab));
  return 1.0 - smoothstep(radius, radius + falloff, length(delta));
}

float sash(vec2 p) {
  float tip = guide(p, vec2(1987., 1210.), vec2(2020., 1154.), 42., 104.);
  float tail = guide(p, vec2(2020., 1154.), vec2(2342., 986.), 38., 119.);
  float loop = guide(p, vec2(2342., 986.), vec2(2550., 940.), 24., 90.);
  return max(tip, max(tail, loop));
}
`;

  // Background pass: fixed artwork with water and atmospheric lighting.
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
uniform float uWaterline;
uniform vec2 uRes;
uniform float uArtAspect;
uniform vec4 uCover;
uniform float uTime;
uniform float uMotion;
uniform vec3 uBlush;
uniform vec3 uSky;
uniform vec3 uLavender;

vec4 decodeState(vec4 s) {
${packedByte ? "  return (s * 255.0 - 128.0) / 64.0;" : "  return s;"}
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
  float core = 1.0 - smoothstep(0.0, radius, d);
  float halo = exp(-d * d / max(radius * radius * 0.85, 0.0005)) * 0.38;
  return (core * 0.65 + halo) * twinkle;
}

${GUIDE_GLSL}
// Lock the distant skyline and the fringe where water meets the character.
float waterCoverage(vec4 mask, vec2 uv) {
  float shore = 1.0 - smoothstep(0.50, 0.557, uv.y);
  float figure = smoothstep(0.01, 0.22, max(mask.g, mask.a));
  float nearField = smoothstep(0.72, 0.86, mask.b);
  if (uv.x > 0.47 && uv.x < 0.69 && uv.y > 0.37 && uv.y < 0.56) {
    figure = max(figure, sash(artPoint(uv)));
  }
  return shore * smoothstep(0.08, 0.95, mask.r) * (1.0 - max(figure, nearField));
}

const vec2 sunUv = vec2(0.165, 0.61);

vec3 shadeWater(vec2 artUv, vec2 uv, float water, float t) {
  // Live physical water wave heightfield + wide-stencil gradient.
  vec4 st = decodeState(texture2D(uState, uv));
  vec2 dStep = uSimTexel * 1.35;
  float hL = decodeState(texture2D(uState, uv - vec2(dStep.x, 0.0))).r;
  float hR = decodeState(texture2D(uState, uv + vec2(dStep.x, 0.0))).r;
  float hD = decodeState(texture2D(uState, uv - vec2(0.0, dStep.y))).r;
  float hU = decodeState(texture2D(uState, uv + vec2(0.0, dStep.y))).r;
  vec2 waveGrad = vec2(hR - hL, hU - hD);
  float waveSlope = length(waveGrad);
  vec2 current = st.ba;

  // Ambient shimmer and interactive refraction share the same water mask.
  float depth = clamp(1.0 - artUv.y / 0.56, 0.0, 1.0);
  float perspective = 1.0 / (0.36 + depth);
  float ripple = sin(artUv.y * 42.0 * perspective - t * 1.09 + 1.4 * sin(artUv.x * 16.0 + t * 0.51));
  float crossWave = sin(artUv.y * 82.0 * perspective + artUv.x * 29.0 - t * 1.67 + ripple);
  vec2 breeze = vec2(0.37 * crossWave, ripple + 0.46 * crossWave);
  vec2 ambientWaterOff = breeze * vec2(0.00058, 0.00112) * water * (0.21 + 0.79 * depth);
  vec2 ambientWaterGrad = breeze * 0.053;

  // Limit strong wakes smoothly. Check the far side of the refracted sample
  // as well, so a click beside the dress cannot pull a copy into the lake.
  vec2 bend = waveGrad - current * 0.40;
  float refraction = 0.027 * water * mix(0.48, 1.0, depth) * inversesqrt(1.0 + 12.0 * dot(bend, bend));
  vec2 offset = ambientWaterOff + bend * refraction * vec2(1.0 / uArtAspect, 1.0);
  vec2 target = artUv + offset * 1.12;
  float inside = waterCoverage(texture2D(uMask, target), target);
  vec2 sampleUv = artUv + offset * inside;

  // Liquid-glass chromatic micro-dispersion strictly along active moving water ripples.
  vec2 disp = waveGrad * (refraction * inside / 9.0) * vec2(1.0 / uArtAspect, 1.0);
  vec3 col;
  if (water > 0.02 && waveSlope > 0.004) {
    col.r = texture2D(uArt, sampleUv + disp).r;
    col.g = texture2D(uArt, sampleUv).g;
    col.b = texture2D(uArt, sampleUv - disp).b;
  } else {
    col = texture2D(uArt, sampleUv).rgb;
  }

  // Water surface optical lighting: specular wave crests, prismatic sheen & caustic glints.
  vec2 waterNormalXY = (waveGrad * 3.6 + ambientWaterGrad) * water;
  vec3 n = normalize(vec3(-waterNormalXY, 1.0));
  vec2 toSun = sunUv - artUv;
  vec3 L = normalize(vec3(toSun.x * 1.4, max(0.24, toSun.y * 1.1 + 0.35), 0.72));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float specWave = pow(max(dot(n, H), 0.0), 30.0) * smoothstep(0.007, 0.16, waveSlope) * water;
  float fresnel = pow(1.0 - clamp(n.z, 0.0, 1.0), 1.4) * water;

  vec3 prismCol = mix(uBlush, uSky, 0.5 + 0.5 * clamp((waveGrad.x + waveGrad.y) * 2.8, -1.0, 1.0));
  col = mix(col, mix(col, prismCol, 0.45), clamp(waveSlope * 1.5, 0.0, 1.0) * water * 0.28);
  // A crest has both a bright lip and a cool, shaded back. This also keeps
  // the wake legible in the brighter part of the reflected sky.
  float signedSlope = dot(waveGrad, normalize(toSun));
  float rim = smoothstep(0.012, 0.19, abs(signedSlope)) * water;
  col *= 1.0 - vec3(0.092, 0.071, 0.038) * rim * step(0.0, signedSlope);
  col = softLift(col, vec3(1.0, 0.985, 0.99), specWave * 0.56 + rim * step(signedSlope, 0.0) * 0.24);
  col = softLift(col, mix(vec3(0.985, 0.975, 0.99), uLavender, 0.28), fresnel * 0.22);

  float waveCaustic = clamp(max(st.r, 0.0) * 0.46 + waveSlope * 0.58, 0.0, 0.48) * water;
  col = softLift(col, mix(vec3(0.99, 0.98, 0.995), prismCol, 0.28), waveCaustic * 0.34);

  // Subtle dancing sparkle glints along the sunlit mirror water & foreground caustics.
  float sunTrack = exp(-36.0 * (artUv.x - sunUv.x) * (artUv.x - sunUv.x));
  vec2 ripples = vec2(artUv.x * 84.0, artUv.y * 173.0 * perspective);
  float facets = noise(ripples + vec2(0.49 * t, ripple - 0.73 * t));
  float crest = smoothstep(0.47, 1.37, breeze.y + 0.18 * crossWave);
  float glint = smoothstep(0.60, 0.91, facets) * crest * water;
  col = softLift(col, vec3(1.0, 0.986, 0.98), glint * (0.23 + 0.46 * sunTrack + 0.19 * depth));
  return col;
}

void main() {
  vec2 uv = vUv;
  float t = uTime;
  float viewAspect = uRes.x / max(1.0, uRes.y);
  vec2 artUv = uCover.xy + uv * uCover.zw;
  vec4 mask = texture2D(uMask, artUv);
  float protect = mask.a;
  float water = waterCoverage(mask, artUv) * uMotion;

  vec3 col;
  // The blue depth channel isolates the out-of-focus foreground crystals.
  // Fade the refraction out before applying their independent drift.
  float foreground = smoothstep(0.86, 0.935, mask.b) * uMotion;
  if (water > 0.001) {
    col = shadeWater(artUv, vec2(uv.x, uv.y / uWaterline), water, t);
  } else if (foreground > 0.0) {
    float phase = 0.58 * t + 7.0 * artUv.x;
    vec2 drift = vec2(0.00064 * sin(phase), 0.0016 * sin(phase * 1.57));
    col = texture2D(uArt, artUv + drift * foreground).rgb;
    float glimmer = smoothstep(0.65, 0.96, col.g) * (0.5 + 0.5 * sin(phase + 13.0 * artUv.y));
    col = softLift(col, vec3(1.0, 0.977, 0.97), 0.26 * foreground * glimmer);
  } else {
    col = texture2D(uArt, artUv).rgb;
  }

  // Keep shafts in the sky. Sampling the direction vector instead of a
  // polar angle avoids a visible seam through the sun at +/- pi.
  if (artUv.y > 0.55 && protect < 0.95) {
    vec2 ray = (artUv - sunUv) * vec2(uArtAspect, 1.0);
    float dist = max(length(ray), 0.001);
    vec2 dir = ray / dist;
    float shafts = noise(dir * 5.2 + t * vec2(0.082, 0.037));
    float envelope = smoothstep(0.55, 0.69, artUv.y) * (1.0 - smoothstep(0.17, 1.26, dist));
    float daylight = 0.62 + 0.26 * sin(0.41 * t) + 0.12 * sin(0.94 * t);
    float glow = envelope * (0.04 + 0.14 * shafts) * daylight;
    col = softLift(col, vec3(1.0, 0.957, 0.91), glow * (1.0 - protect) * uMotion);
  }

  // Small airborne highlights, with a quieter area around the face and text.
  vec2 moteP = vec2(uv.x * viewAspect, uv.y);
  float haze = moteLayer(moteP, t, 5.8, 0.076, 0.045, 11.3);
  col = softLift(col, vec3(1.0, 0.98, 0.99), max(haze, 0.0) * 0.28 * (1.0 - protect) * uMotion);

  // Static dither avoids a crawling grain on still areas of the illustration.
  col += (hash1(gl_FragCoord.xy) - 0.5) / 210.0;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  // Hand-traced in the painting's pixel coordinates. Red holds the solid
  // shapes, green follows keyed strands, black leaves the scenery untouched.
  // These are coverage guides, independent of the meshes' motion weights.
  const cutout = { left: 1792, width: 1792, height: 1728 };
  const selectionGuides = () => {
    const sheet = document.createElement("canvas");
    sheet.width = cutout.width;
    sheet.height = cutout.height;
    const ctx = sheet.getContext("2d", { alpha: false });
    const fill = (color, path) => {
      ctx.fillStyle = color;
      ctx.fill(new Path2D(path));
    };
    const hair = "#0f0", solid = "#f00", sky = "#000";
    ctx.translate(1900 - cutout.left, 250);

    // The spaces between the locks include two floating crystals, petals,
    // the horizon and the distant towers. Leave them on the fixed plate.
    fill(hair, `M87 562 Q64 471 150 441 Q132 370 248 327 L324 315
      Q348 272 395 257 L543 214 L695 162 L769 10 L880 26 L1050 418
      L957 701 L806 689 L719 692 L551 731 L417 754 L283 708 L275 680
      L296 659 L225 656 L212 530 L182 511 L174 473 L115 482 Z`);
    fill(sky, `M119 559 L136 502 L182 499 L182 561 Z
      M335 409 L381 381 L415 388 L390 419 L342 433 Z
      M97 458 L147 405 L181 388 L178 419 L118 456 Z
      M139 416 L183 363 L217 348 L221 368 L167 415 Z`);
    // The ribbon fades almost to white where it passes the bright clouds.
    // Trace both tails explicitly so a colour key cannot split the silk.
    fill(solid, `M64 174 Q74 162 121 140 Q182 157 236 162 Q289 165 326 183
      Q356 194 391 218 Q442 268 492 292 Q420 285 355 244
      Q355 196 319 190 Q223 208 147 310 Q147 243 165 228
      Q184 211 242 209 Q265 192 289 189 L271 184
      Q237 171 218 174 L190 164 Q149 148 138 157 L97 189 L86 186 L77 174 Z`);
    fill(hair, `M317 180 Q367 179 409 188 Q478 103 652 109 L695 68
      L669 43 Q705 8 756 6 L781 -15 L788 169 L615 289 L388 268 Z`);
    fill(sky, `M422 193 Q486 112 568 139 L499 216 Z
      M546 224 Q605 157 724 137 L648 209 Z`);
    fill(solid, `M484 287 Q488 206 543 159 Q584 113 653 118 L685 108
      L702 86 L735 60 L703 114 L658 135 L630 139 Q540 200 519 275 L505 290 Z
      M407 188 Q471 101 656 114 Q550 122 476 148 Q435 168 400 237 L383 242 Z`);

    // Crown and far-side curls. Match the two bright arcs where they cross
    // the cloud bank to the right of the cheek.
    ctx.setTransform(1, 0, 0, 1, 2620 - cutout.left, 60);
    fill(hair, `M-7 219 Q49 120 48 76 Q195 -10 353 51 L463 115
      L494 83 L549 98 L557 277 L515 298 L573 333 Q657 359 719 429
      L744 575 L670 601 L619 615 Q695 677 575 745 L484 754
      L372 656 L292 564 L138 615 L-50 523 Z`);
    fill(solid, `M14 227 Q75 71 161 77 Q233 1 363 63 Q468 102 496 198
      L465 210 L452 307 L416 358 L471 472 L486 588 L544 784
      L249 769 L70 623 L-116 557 L-168 465 L-29 348 Z`);
    fill(sky, `M552 344 Q635 361 673 400 L650 411 L588 374 Z
      M455 334 Q518 362 523 419 L492 469 Z
      M677 591 L736 576 L730 617 L649 627 Z`);

    // Gripped fabric, flared hem and the two ends of the sash.
    ctx.setTransform(1, 0, 0, 1, 1900 - cutout.left, 810);
    fill(hair, `M12 349 L149 252 L243 247 L274 190 L380 186 Q486 106 706 104
      L850 25 L952 -143 L1080 -227 L1170 -220 L1279 -32 L1415 209
      L1515 477 L1428 558 L1464 704 L1332 764 L1322 814 L1050 892
      L900 862 L758 733 L637 800 L550 740 L521 853 L396 751 L440 670
      L313 545 L310 529 L231 462 L244 419 L272 400 L228 300
      L139 348 L74 470 Z`);
    fill(solid, `M252 284 L286 211 L394 203 Q469 125 625 129
      L784 156 L897 44 L981 -120 L1138 -128 L1276 103 L1397 223
      L1448 378 L1414 451 L1322 575 L1277 720 L1060 844 L870 715
      L675 766 L564 722 L503 807 L419 742 L468 669 L369 627 L349 608
      L316 530 Q255 511 243 430 L283 405
      Q242 392 244 348 L235 329 Z`);
    fill(sky, `M422 213 Q486 182 534 164 Q553 200 577 232 Q527 241 511 245 Z
      M550 169 Q610 142 623 141 L774 166 L757 208 Q639 158 606 183 Z
      M336 642 Q414 658 459 674 L407 714 Z`);
    return sheet;
  };

  // Bake only the part of the 4K painting reached by the two meshes. Keep
  // the matte and its backing in a single texture, registered to the original.
  const PLATE_GLSL = `
const vec2 artSize = vec2(${ART_WIDTH}.0, ${ART_HEIGHT}.0);
const vec2 plateSize = vec2(${cutout.width}.0, ${cutout.height}.0);
const vec2 plateBase = vec2(${cutout.left}.0, ${ART_HEIGHT - cutout.height}.0);
`;

  const BAKE_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uInput;
uniform sampler2D uArt;
${PLATE_GLSL}
`;

  const MATTE_FRAG = BAKE_FRAG + `
void main() {
  vec3 key = texture2D(uInput, vUv).rgb;
  vec3 c = texture2D(uArt, (vUv * plateSize + plateBase) / artSize).rgb;
  // The backlit strands are warmer than the blue sky behind them. Preserve
  // partial coverage on fine lines and the folds of the white dress.
  float warm = smoothstep(-5., 9., 255. * (c.r - c.b));
  gl_FragColor = vec4(c, key.r + key.g * warm);
}
`;

  const BACKING_FRAG = BAKE_FRAG + `
vec4 sampleScene(vec2 offset) {
  vec4 sampleColor = texture2D(uInput, vUv + offset / plateSize);
  float w = 1.0 - smoothstep(0.01, 0.15, sampleColor.a);
  return vec4(sampleColor.rgb * w, w);
}

vec4 ring(float r) {
  vec2 p = vec2(r, 0.);
  vec2 d = vec2(0.707 * r);
  return sampleScene(p) + sampleScene(-p) + sampleScene(p.yx) + sampleScene(-p.yx)
       + sampleScene(d) + sampleScene(-d) + sampleScene(vec2(d.x, -d.y)) + sampleScene(vec2(-d.x, d.y));
}

void main() {
  vec4 center = texture2D(uInput, vUv);
  // A narrow soft margin catches anti-aliased outlines and WebP colour bleed.
  vec2 d = 1.6 / plateSize;
  vec2 e = vec2(d.x, -d.y);
  float rim = max(max(texture2D(uInput, vUv + d).a, texture2D(uInput, vUv - d).a),
                  max(texture2D(uInput, vUv + e).a, texture2D(uInput, vUv - e).a));
  center.a = max(center.a, 0.38 * rim);
  if (center.a == 0.) {
    gl_FragColor = center;
    return;
  }
  // Only the rim can be uncovered. Prefer nearby scenery and reach beyond
  // the maximum travel of the hair without sampling the opposite silhouette.
  vec4 hits = ring(4.);
  if (hits.a < 3.) hits += 0.5 * ring(7.);
  if (hits.a < 1.) hits += 0.25 * ring(14.);
  if (hits.a < 0.5) hits += 0.125 * ring(23.);
  // Strong gusts can expose a wider strip beneath the loose ends. Only
  // search farther when the near rings found no unobstructed scenery.
  if (hits.a < 0.1) hits += 0.0625 * ring(36.);
  if (hits.a < 0.05) hits += 0.03125 * ring(54.);
  vec3 backing = hits.a > 0. ? hits.rgb / hits.a : center.rgb;
  gl_FragColor = vec4(mix(center.rgb, backing, smoothstep(0., 0.3, center.a)), center.a);
}
`;

  // The two meshes use the original artwork as their texture. Weights are
  // evaluated at rest, so a moving strand never switches masks mid-swing.
  const LAYER_VERT = `
attribute vec2 aPos;
uniform vec4 uCover;
uniform sampler2D uMask;
uniform bool uHair;
uniform float uTime;
uniform float uStrength;
uniform vec3 uPose;
varying vec2 vUv;
varying vec2 vFixedUv;
varying float vAlpha;

// Distances and displacements are in artwork heights, independent of viewport.
const vec2 metric = vec2(${ART_ASPECT.toFixed(8)}, 1.0);

// Both meshes share the neck and shoulder pose. Keep the face rigid around
// the neck pivot and ease the shoulder lift out before the waist and wrist.
vec2 upperBody(vec2 uv, float anatomy, out float support) {
  vec2 neck = (uv - vec2(0.764, 0.785)) * metric;
  float head = 1.0 - smoothstep(0.112, 0.17, length((uv - vec2(0.755, 0.868)) * metric));
  float torso = smoothstep(0.54, 0.757, uv.y) * smoothstep(0.0, 0.78, anatomy);
  support = max(head, torso);
  vec2 rise = mix(vec2(-0.00048, 0.00155) * uPose.x, vec2(-0.00032, 0.00118) * uPose.y, head);
  return rise * support + head * uPose.z * vec2(-neck.y, neck.x);
}

${GUIDE_GLSL}
// A gust travels out from the attachment, with a smaller return wave.
float wind(float t) {
  float phase = 1.31 * t + 0.43 * sin(0.53 * t) + 0.18 * sin(0.28 * t);
  return sin(phase) + 0.23 * sin(2.09 * t - 0.8);
}

// Give each lock a single travelling bend. Projecting onto the lock's axis
// keeps neighbouring filaments together instead of pulsing across its width.
vec2 hairMotion(vec2 p, out float weight) {
  bool side = p.x > 2980.0;
  vec2 root = side ? vec2(3042., 345.) : vec2(2670., 260.);
  vec2 axis = side ? vec2(0.66, 0.75) : vec2(-0.84, 0.54);
  float run = max(0.0, dot(p - root, axis));
  float free = smoothstep(35., side ? 410. : 618., run);
  float ribbon = guide(p, vec2(2050., 421.), vec2(2370., 491.), 77., 190.);
  float tail = guide(p, vec2(2190., 716.), vec2(2630., 612.), 102., 208.);
  float fringe = guide(p, vec2(3150., 461.), vec2(3286., 621.), 67., 165.);
  weight = free * (side ? fringe * smoothstep(3005., 3175., p.x) : max(tail, ribbon));

  // The light ribbon leads the denser hair; the side curls settle later.
  float lag = run * 0.0016 + (side ? 0.18 : -0.21 * ribbon);
  float t = uTime - lag;
  float lift = wind(t + (p.y - 540.) * 0.00081);
  float flutter = sin(2.64 * t - p.y * 0.0053) * (0.68 + 0.88 * ribbon);
  // Build up the extra travel towards the tips, not at the bow or scalp.
  float reach = mix(1.55, side ? 2.3 : 2.85, free);
  vec2 bend = vec2(3.5 * wind(t - 0.44), (9.5 + 1.8 * ribbon) * lift + flutter);
  // The loop tightens on the upstroke just below the floating crystal.
  bend.y -= 3.2 * ribbon * smoothstep(3., 13., bend.y);
  return reach * (side ? vec2(-bend.y, bend.x) * 0.81 : bend);
}

// The gripped fabric and the skirt fall from different anchors. Use broad
// support around the wrist and the two contours of the planted leg so the
// edge of a painted fold cannot pull the leg along with it.
vec2 skirtMotion(vec2 p, out float weight) {
  float waist = length(p - vec2(2929., 811.));
  float arm = guide(p, vec2(3020., 699.), vec2(3270., 1057.), 67., 165.);
  float knee = smoothstep(1230., 1470., p.y);
  float legX = mix(2961., 2902., knee);
  float leg = (1.0 - smoothstep(102., 255., abs(p.x - legX))) * smoothstep(1080., 1250., p.y);
  float loose = smoothstep(100., 675., waist) * (1.0 - max(leg, arm));

  float front = guide(p, vec2(2320., 1210.), vec2(2670., 1320.), 194., 185.);
  float back = guide(p, vec2(3172., 1142.), vec2(3178., 1446.), 149., 169.);
  float silk = guide(p, vec2(1985., 1185.), vec2(2482., 928.), 58., 194.);
  weight = loose * max(silk, max(front, back));

  // The sash rides the same billow as the cloth with a lighter secondary lift.
  float t = uTime - waist * 0.00119;
  float fold = (p.x - 2700.) * 0.0037 + p.y * 0.0013;
  float billow = sin(0.97 * t + 0.31 * sin(0.50 * t) + 0.42 * fold);
  // Heavy fabric averages the incoming gust and its recent history.
  float drag = mix(wind(t), wind(t - 0.48), 0.46);
  vec2 cloth = vec2(6.55 * billow + 2.25 * drag, 4.2 * drag + 1.35 * sin(1.58 * t + fold));
  vec2 ribbon = vec2(-1.55 * billow, 4.65 * wind(t) + 0.94 * sin(2.51 * t + fold));
  // Let the hem swing in a wider arc while the lighter sash lifts farther.
  float reach = mix(1.35, 2.65, loose);
  return reach * cloth + (reach + 0.9) * silk * ribbon;
}

void main() {
  // Follow the gap between the low hair tips and the rising waist ribbon.
  float x = mix(0.467, 0.900, aPos.x);
  float seam = 0.543 + 0.042 * smoothstep(0.574, 0.633, x) + 0.026 * smoothstep(0.686, 0.758, x);
  vUv = vec2(x, mix(seam, uHair ? 0.996 : 0.204, aPos.y));

  vec4 mask = texture2D(uMask, vUv);
  vec2 edge = min(aPos, 1.0 - aPos);
  vec2 p = artPoint(vUv);
  float weight;
  vec2 offset;
  if (uHair) offset = hairMotion(p, weight);
  else offset = skirtMotion(p, weight);
  // Use a smooth intersection so overlapping tapers do not pinch the tips.
  float height = uHair ? 0.996 - seam : seam - 0.204;
  float edgeFade = smoothstep(0., 0.12, edge.x) * smoothstep(0., 0.102, height * edge.y);
  weight *= edgeFade / max(0.001, weight + edgeFade - weight * edgeFade);
  offset *= weight;
  float support;
  vec2 pose = upperBody(vUv, mask.a, support);
  vAlpha = smoothstep(0.005, 0.14, max(weight, support));
  vFixedUv = vUv + (pose + offset * uStrength / 2160.0) / metric;
  vec2 screen = (vFixedUv - uCover.xy) / uCover.zw;
  gl_Position = vec4(screen * 2.0 - 1.0, 0.0, 1.0);
}
`;

  const LAYER_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uArt;
uniform float uBlink;
uniform float uLashAA;
uniform float uSunlight;
uniform sampler2D uPlate;
${PLATE_GLSL}
varying vec2 vUv;
varying vec2 vFixedUv;
varying float vAlpha;

// The painting is a three-quarter view. Trace each eyelid in its own local
// coordinates, in source pixels. The lids occlude the iris without scaling it.
vec3 eyelid(vec3 base, vec2 p, bool farEye) {
  vec2 d = p - (farEye ? vec2(3032.5, 287.0) : vec2(2848.75, 367.0));
  vec2 axis = farEye ? vec2(0.943, -0.333) : vec2(0.913, -0.408);
  float x = dot(d, axis) * (farEye ? -1.0 : 1.0);
  float y = dot(d, vec2(-axis.y, axis.x));
  float width = farEye ? 52.0 : 88.0;
  float s = clamp(x / width, 0.0, 1.0);
  float curve = 4.0 * s * (1.0 - s);
  // Both curves end at the same two canthi. The upper lid does most of
  // the work; the lower lid starts to rise only late in the closure.
  float baseline = (farEye ? 5.0 : -10.0) * s;
  float open = baseline - curve * (farEye ? 21.5 : 19.0 + 4.0 * s);
  float shut = baseline + curve * (farEye ? 11.0 : 15.0);
  float upper = mix(open, shut, uBlink);
  float top = farEye ? -26.5 + 60.0 * (s - 0.45) * (s - 0.45)
                     : -32.5 + 75.0 * (s - 0.62) * (s - 0.62);
  float bottom = farEye ? 41.0 - 65.0 * (s - 0.77) * (s - 0.77)
                        : 33.0 - 102.0 * (s - 0.49) * (s - 0.49);
  float rim = baseline + (farEye ? 39.0 * sqrt(curve) * (0.57 + 0.76 * s) : 38.0 * curve);
  float lower = mix(rim, shut, uBlink * uBlink * uBlink);
  float aa = uLashAA;
  float footprint = smoothstep(-3.0, 2.0, x) * (1.0 - smoothstep(width - 0.5, width + 4.0, x))
    * smoothstep(top - 4.0, top + 1.0, y) * (1.0 - smoothstep(bottom - 1.0, bottom + 5.0, y));
  float lid = 1.0 - smoothstep(upper - aa, upper + aa, y) + smoothstep(lower - aa, lower + aa, y) * smoothstep(0.12, 0.48, uBlink);
  vec3 skin = mix(vec3(0.904, 0.762, 0.754), vec3(0.917, 0.750, 0.743), smoothstep(top, bottom, y));
  float shadow = exp(-0.10 * abs(upper - y)) + 0.33 * exp(-0.35 * abs(y - top - 4.0));
  skin -= vec3(0.032, 0.067, 0.058) * shadow;
  vec3 col = mix(base, skin, footprint * min(lid, 1.0));

  // A soft crease rolls down with the lid while the lower rim fades away.
  float crease = mix(top + 1.0, upper, 0.39);
  float shade = 0.19 * exp(-0.78 * abs(y - crease))
              + 0.42 * smoothstep(0.52, 0.75, uBlink) * (1.0 - uBlink) * exp(-0.8 * abs(y - lower));
  col = mix(col, vec3(0.58, 0.32, 0.36), shade * curve * footprint);

  float widthScale = farEye ? 0.82 : 1.0;
  float thickness = widthScale * (mix(4.5, 2.45, uBlink) * (1.0 - 0.75 * s) + 0.80 * curve);
  float lash = (1.0 - smoothstep(thickness - aa, thickness + aa, abs(y - upper)))
    * smoothstep(-4.0, 1.0, x) * (1.0 - smoothstep(width - 9.0, width, x));
  float flick = smoothstep(-11.0, 1.0, x) * (1.0 - smoothstep(0.0, 7.0, x));
  lash = max(lash, flick * (1.0 - smoothstep(0.35, 1.4 + aa, abs(y - 0.33 * x))));
  float spur = 1.0 - smoothstep(0.4, 1.2 + aa, abs(y - upper - 0.38 * (x - 10.0)));
  lash = max(lash, 0.84 * spur * smoothstep(-4.0, 8.0, x) * (1.0 - smoothstep(9.0, 14.0, x)));
  vec3 ink = mix(vec3(0.32, 0.18, 0.23), vec3(0.49, 0.30, 0.33), s);
  col = mix(col, ink, lash);

  // Preserve the two strands of fringe that cross the original upper lids.
  vec2 tip = farEye ? vec2(3004.5, 284.0) : vec2(2895.2, 324.0);
  float hair = (1.0 - smoothstep(0.4, 2.25, abs(p.x - tip.x - 0.06 * (p.y - tip.y))))
             * (1.0 - smoothstep(tip.y - 2.0, tip.y + 1.0, p.y));
  vec3 strand = mix(base, vec3(0.76, 0.66, 0.695), smoothstep(tip.y - 15.0, tip.y - 3.0, p.y));
  col = mix(col, strand, hair);
  return mix(base, col, smoothstep(0.0, 0.32, uBlink));
}

void main() {
  // Sample the cutout at rest and its backing at the destination. Holes
  // between the strands leave the original sky, light and water untouched.
  vec4 moving = texture2D(uPlate, (vUv * artSize - plateBase) / plateSize);
  vec4 here = texture2D(uPlate, (vFixedUv * artSize - plateBase) / plateSize);
  vec3 col = texture2D(uArt, vUv).rgb;
  float visible = vAlpha * smoothstep(0., 0.12, max(moving.a, here.a));
  if (visible == 0.) discard;
  if (uBlink > 0.0 && vUv.x > 0.735 && vUv.x < 0.797 && vUv.y > 0.81 && vUv.y < 0.89) {
    vec2 p = vec2(vUv.x, 1.0 - vUv.y) * vec2(3840.0, 2160.0);
    col = eyelid(col, p, p.x > 2962.0);
  }
  // Only the lit edges of the fabric and hair catch the shifting sunlight.
  float edgeLight = smoothstep(0.75, 0.98, col.g) * (1.0 - smoothstep(0.702, 0.753, vUv.x));
  col += (vec3(1.0, 0.967, 0.925) - col) * edgeLight * uSunlight;
  // Remove the original background contribution from translucent edges
  // before compositing them over the stationary, locally restored scene.
  vec3 pigment = clamp(col - moving.rgb * (1. - moving.a), vec3(0.), vec3(moving.a));
  gl_FragColor = vec4(pigment + here.rgb * (1. - moving.a), visible);
}
`;

  // Tiny local triangles reuse the full-screen triangle's vertex buffer.
  // Foreshortening, curvature and a two-tone fold give each petal a front
  // and a back as it turns. The character occludes petals behind her.
  const PETAL_VERT = `
attribute vec2 aPos;
uniform vec4 uCover;
uniform vec4 uPetal;
varying vec2 vLocal;
varying vec2 vUv;
void main() {
  vec2 axis = vec2(cos(uPetal.w), sin(uPetal.w));
  vec2 rotated = mat2(axis, vec2(-axis.y, axis.x)) * aPos;
  vUv = uPetal.xy + rotated * uPetal.z / vec2(3840.0, 2160.0);
  vLocal = aPos;
  gl_Position = vec4(2.0 * (vUv - uCover.xy) / uCover.zw - 1.0, 0.0, 1.0);
}
`;

  const PETAL_FRAG = `
precision mediump float;
uniform sampler2D uMask;
uniform vec3 uFold;
varying vec2 vLocal;
varying vec2 vUv;
void main() {
  float x = vLocal.x;
  float y = (vLocal.y + (x * x - 0.44) * 0.22) / (0.13 + 0.33 * abs(uFold.x));
  vec2 p = vec2(1.19 * x, y * (1.0 - 0.24 * x));
  float notch = smoothstep(0.5, 0.84, x) * (1.0 - smoothstep(0.0, 0.29, abs(y)));
  float d = length(p) + 0.19 * notch;
  float alpha = 1.0 - smoothstep(0.91 - uFold.z, 0.95 + uFold.z, d);
  vec3 petal = mix(vec3(0.90, 0.56, 0.68), vec3(1.0, 0.86, 0.89), smoothstep(-0.81, 0.65, x));
  float fold = smoothstep(-0.2, 0.36, y * uFold.x + 0.13 * x);
  petal = mix(petal, vec3(1.0, 0.976, 0.93), 0.37 * fold + 0.29 * smoothstep(0.69, 1.0, d));
  vec4 mask = texture2D(uMask, vUv);
  gl_FragColor = vec4(petal, alpha * uFold.y * (1.0 - smoothstep(0.01, 0.38, max(mask.a, mask.g))));
}
`;

  // Reuse a single strip topology for both layers. Duplicate the end points
  // between rows to join the strips without drawing across the mesh.
  const makeLayerGrid = (columns, rows) => {
    const points = [];
    for (let y = 0; y < rows; y++) {
      if (y) points.push(0, y / rows);
      for (let x = 0; x <= columns; x++) {
        points.push(x / columns, y / rows, x / columns, (y + 1) / rows);
      }
      if (y + 1 < rows) points.push(1, (y + 1) / rows);
    }
    return points;
  };

  let gl = null;
  let isWebGL2 = false;
  let simProg = null;
  let renderProg = null;
  let simU = null;
  let renderU = null;
  let layerProg = null;
  let layerU = null;
  let layerVertices = 0;
  let petalProg = null;
  let petalU = null;
  let simTargets = null;
  let simFormat = null;
  let artTex = null;
  let maskTex = null;
  let plateTex = null;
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
    if (fmt.packed) gl.clearColor(128 / 255, 128 / 255, 128 / 255, 128 / 255);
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

  // Run once per GL context. Reuse the guide texture as the final backing
  // so only one RGBA texture remains after preparation.
  const prepareCutout = () => {
    const { width, height } = cutout;
    const fmt = { internalFormat: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
    const pass = (frag, from, to) => {
      const program = linkProgram(VERT, frag);
      gl.useProgram(program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      gl.uniform1i(gl.getUniformLocation(program, "uInput"), 0);
      gl.uniform1i(gl.getUniformLocation(program, "uArt"), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.deleteProgram(program);
    };

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, artTex);
    gl.activeTexture(gl.TEXTURE0);
    let seed, plate;
    try {
      seed = makeTarget(width, height, fmt);
      plate = makeTarget(width, height, fmt);
      if (!seed || !plate) throw new Error("Character texture unavailable");
      gl.viewport(0, 0, width, height);
      gl.bindTexture(gl.TEXTURE_2D, plate.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, selectionGuides());
      pass(MATTE_FRAG, plate, seed);
      pass(BACKING_FRAG, seed, plate);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (isWebGL2) {
        gl.bindTexture(gl.TEXTURE_2D, plate.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      if (gl.getError() !== gl.NO_ERROR) throw new Error("Character texture preparation failed");
      plateTex = plate.tex;
    } catch (error) {
      console.warn("Hero character separation unavailable:", error.message);
      gl.deleteProgram(layerProg);
      layerProg = null;
    } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (seed) { gl.deleteFramebuffer(seed.fbo); gl.deleteTexture(seed.tex); }
      if (plate) gl.deleteFramebuffer(plate.fbo);
      if (plate && !plateTex) gl.deleteTexture(plate.tex);
    }
  };

  const destroyTargets = () => {
    releaseGlass();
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
    if (plateTex) { gl.deleteTexture(plateTex); plateTex = null; }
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
  // Project the waves onto the lake plane. The physics buffers only cover
  // visible water, with a consistent vertical foreshortening on every screen.
  const FORESHORTENING = 0.62;
  let waterline = 0.557;
  const pendingDrops = [];
  const pointer = {
    active: false,
    initialized: false,
    tx: 0.5,
    ty: 0.35,
    x: 0.5,
    y: 0.35,
    prevSimX: 0.5,
    prevSimY: 0.35
  };
  const cover = new Float32Array([0, 0, 1, 1]);
  let cssWidth = 1280;
  let cssHeight = 740;
  let stageLeft = 0;
  let stageTop = 0;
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

  // One object-fit: cover transform for the CSS fallback, water, and both meshes.
  const computeCover = () => {
    const aspect = cssWidth / cssHeight;
    const [fx, fy] = cssWidth <= 680 || aspect < 0.95 ? [0.80, 0.08]
      : cssWidth <= 1024 || aspect < 1.32 ? [0.72, 0.10] : [0.56, 0.08];
    heroLab.style.setProperty("--hero-focal-x", `${fx * 100}%`);
    heroLab.style.setProperty("--hero-focal-y", `${fy * 100}%`);
    const sx = Math.min(1, aspect / ART_ASPECT);
    const sy = Math.min(1, ART_ASPECT / aspect);
    cover.set([fx * (1 - sx), (1 - fy) * (1 - sy), sx, sy]);
  };

  // The title pass runs only over the heading. R is exact text coverage,
  // G and B are two radii of the same contours, for the lip and curved face.
  const TITLE_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uLetters;
uniform sampler2D uScene;
uniform sampler2D uLake;
uniform vec4 uLakeRect;
uniform vec2 uDecode;
uniform vec2 uEm;
uniform vec2 uPixel;
uniform vec4 uLight; // local pointer xy, unit direction of the rim light zw
uniform vec3 uPulse;
uniform float uTime;

vec2 relief(vec2 p) {
  return texture2D(uLetters, p).gb;
}

// Cubic sRGB-to-linear approximation for the stroke contrast budget.
float luminance(vec3 c) {
  vec3 linear = c * (c * (.305306 * c + .682171) + .012523);
  return dot(linear, vec3(.2126, .7152, .0722));
}

// Integrate coverage and bevels together. A single centre sample can miss a
// subpixel facet entirely on small screens, especially during a ripple.
vec4 crystalCuts(vec2 p) {
  vec2 mask = texture2D(uLetters, p).rg;
  float lip = 1. - smoothstep(.38, .68, mask.g);
  float cut = smoothstep(.35, .62, mask.g) * (1. - smoothstep(.62, .98, mask.g));
  float inner = smoothstep(.62, .82, mask.g) * (1. - smoothstep(.82, 1., mask.g));
  return vec4(1., lip, cut, inner) * mask.r;
}

void main() {
  vec2 delta = (vUv - uPulse.xy) / uEm;
  float r = length(delta);
  float wave = r - uPulse.z * 5.7;
  float envelope = exp(-wave * wave * 7.) * (1. - smoothstep(.46, .85, uPulse.z));
  float crest = cos(wave * 7.) * envelope;
  vec2 local = (vUv - uLight.xy) / uEm;
  float focus = exp(-dot(local, local) * 1.85);
  float arrival = (vUv.x - .28 * vUv.y + .55 - 1.14 * min(uTime, 2.)) * 8.;
  float flash = exp(-arrival * arrival);
  // Only the image in the glass moves. The letters stay on their baselines.
  vec2 p = vUv;
  vec2 contour = relief(p);
  float shadow = relief(p + uEm * vec2(-.004, .017)).g;
  vec3 scene = texture2D(uScene, vUv).rgb;
  // Soften only the busy cloud detail next to a stroke. Keep the sky outside
  // the lettering unchanged, even when the title touches the mobile gutter.
  vec3 bg = mix(scene, vec3(1., .985, .975), smoothstep(.01, .4, contour.y) * .55);
  bg *= 1. - .14 * shadow;
  if (contour.x < .015) {
    gl_FragColor = vec4(bg, 1.);
    return;
  }

  vec2 dx = vec2(uEm.x * .012, 0.);
  vec2 dy = vec2(0., uEm.y * .012);
  vec2 gx = relief(p - dx) - relief(p + dx);
  vec2 gy = relief(p - dy) - relief(p + dy);
  vec2 rim = vec2(gx.x, gy.x);
  vec2 face = vec2(gx.y, gy.y);
  // A shallow curved shoulder softens the transition into the flat face.
  vec2 a = uPixel * vec2(.375, .125);
  vec2 b = uPixel * vec2(-.125, .375);
  vec4 cuts = .25 * (crystalCuts(p + a) + crystalCuts(p - a)
                   + crystalCuts(p + b) + crystalCuts(p - b));
  vec3 facets = cuts.yzw / max(cuts.x, .001);
  float lip = facets.x;
  float cut = facets.y;
  vec2 slope = rim + face * 1.55;
  vec2 axis = slope / max(length(slope), .12);
  vec3 n = normalize(vec3(axis * (lip + cut * .66) + face * 1.55, 1.));

  // Bend the actual image behind the lettering, including animated water.
  vec2 lens = n.xy * (.076 + .023 * crest) - .034 * local * focus;
  lens += .024 * delta / max(r, .001) * crest;
  vec2 ray = p - uEm * (lens + vec2(.004, .016));
  vec3 through = texture2D(uScene, ray).rgb;
  float facing = dot(axis, uLight.zw);
  // The reflected sky is cooler above the horizon and rosier in the lake.
  // Vary the face's transmission, leaving the rim free of a coloured stroke.
  float small = smoothstep(.009, .021, uPixel.x / uEm.x);
  float lightness = dot(mix(scene, through, .25), vec3(.2126, .7152, .0722));
  float sunlit = smoothstep(.64, .96, lightness);
  float height = p.y + .045 * p.x + .045 * n.y;
  vec3 pearl = mix(vec3(.72,.49,.79), vec3(.36,.64,.92), smoothstep(.14,.42,height));
  pearl = mix(pearl, vec3(.60,.52,.86), smoothstep(.44,.82,height));
  float transmission = .81 - .15 * sunlit - .055 * small;
  vec3 col = through * transmission * mix(vec3(1.), pearl, .72);
  col += (through - scene) * .72;
  // Sample the wallpaper's existing heightfield, folding the title across
  // the horizon so the lower strokes can catch waves even on tall layouts.
  vec2 lake = uLakeRect.xy + p * uLakeRect.zw;
  lake.y = 1. - abs(1. - lake.y);
  float water = dot(vec2(texture2D(uLake, lake).r, 1.), uDecode);
  float reflected = clamp(water * 1.6, -.8, .8) * (1. - smoothstep(.3,.52,p.y));
  float drift = sin(.39 * max(0., uTime));
  float band = (height - .33 - .028 * drift - .034 * reflected) * 34.;
  col += vec3(.14,.13,.15) * exp(-band * band);
  col += vec3(.16,.23,.27) * abs(reflected) * (.5 + cut);
  // Keep a continuous readable core, even under the moving water highlight.
  // Reserve the bright glints for the bevel and allow for the CSS veil.
  col = clamp(col, 0., 1.);
  float budget = max(.025, (luminance(bg) + .05) / 3.6 - .05);
  col *= sqrt(min(1., budget / max(.001, luminance(col))));
  float glint = pow(max(0., facing), 9.);
  float lightWave = .18 * flash + .16 * crest + .04 * envelope;
  col += (.12 + .24 * focus) * facets.z * max(0., -facing);
  col = mix(col, vec3(1.), lip * (.24 + .75 * max(0., facing)));
  col += (.58 + .36 * focus) * glint * cut;
  col += lightWave * (.47 + 1.3 * cut + glint);
  gl_FragColor = vec4(mix(bg, col, cuts.x), 1.);
}
`;

  const title = heroLab.querySelector(".hero-title-trigger");
  const highContrast = matchMedia("(forced-colors: active)");
  let glass = null;
  let pulse = [0, 0, -10];
  const restAngle = 2.22;
  const light = { x: -1, y: 2, tx: -1, ty: 2, angle: restAngle };

  const prepareGlass = () => {
    if (!title || highContrast.matches) return;
    const program = linkProgram(VERT, TITLE_FRAG);
    const uniform = name => gl.getUniformLocation(program, name);
    glass = {
      program, letters: createImageTexture([0, 0, 0, 255]), scene: createImageTexture([0, 0, 0, 255]),
      mask: uniform("uLetters"), backdrop: uniform("uScene"), em: uniform("uEm"), pixel: uniform("uPixel"),
      light: uniform("uLight"), pulse: uniform("uPulse"), time: uniform("uTime"),
      lake: uniform("uLake"), lakeRect: uniform("uLakeRect"), decode: uniform("uDecode")
    };
  };

  const enableGlass = () => {
    try { prepareGlass(); }
    catch (error) { console.warn("Glass lettering unavailable:", error.message); }
  };

  const releaseGlass = () => {
    if (glass && gl) {
      gl.deleteTexture(glass.letters);
      gl.deleteTexture(glass.scene);
      gl.deleteProgram(glass.program);
    }
    glass = null;
    heroLab.removeAttribute("data-glass-title");
  };

  // Rasterize only on type/layout changes. The inline markers supply the real
  // baselines, so the small word and the descenders match the accessible HTML.
  const measureGlass = () => {
    if (!glass) return;
    const rect = title.getBoundingClientRect();
    const em = parseFloat(getComputedStyle(title).fontSize);
    const sx = canvas.width / cssWidth, sy = canvas.height / cssHeight;
    const pad = .24 * em;
    const x = Math.max(0, Math.floor((rect.left - stageLeft - pad) * sx));
    const y = Math.max(0, Math.floor((stageTop + cssHeight - rect.bottom - scrollY - pad) * sy));
    const w = Math.min(canvas.width - x, Math.ceil((rect.width + pad * 2) * sx));
    const h = Math.min(canvas.height - y, Math.ceil((rect.height + pad * 2) * sy));
    if (w < 1 || h < 1) return;
    const left = stageLeft + x / sx;
    const top = stageTop + (canvas.height - y - h) / sy;
    Object.assign(glass, { x, y, w, h, left, top, width: w / sx, height: h / sy, size: em });

    const words = [...title.querySelectorAll(".hero-title-word")].map(word => {
      const origin = word.firstElementChild.getBoundingClientRect();
      const style = getComputedStyle(word);
      return {
        text: word.textContent, font: style.fontWeight + " " + style.fontSize + " " + style.fontFamily,
        tracking: style.letterSpacing, size: parseFloat(style.fontSize),
        x: origin.left - left, y: origin.top + scrollY - top
      };
    });
    const key = JSON.stringify([words, w, h, sx, sy]);
    if (glass.key === key) return;
    const map = document.createElement("canvas");
    const scale = sx < 1.5 ? 2 : 1;
    map.width = w * scale;
    map.height = h * scale;
    const ctx = map.getContext("2d", { alpha: false });
    if (!ctx) return releaseGlass();
    ctx.scale(sx * scale, sy * scale);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    for (const word of words) {
      ctx.font = word.font;
      ctx.letterSpacing = word.tracking;
      ctx.lineWidth = Math.max(.72, word.size * .009);
      // Off-canvas text casts two soft contours into the green and blue channels.
      for (const [color, blur] of [["#00f", .072], ["#0f0", .012]]) {
        ctx.shadowColor = color;
        ctx.shadowOffsetX = map.width;
        ctx.shadowBlur = blur * Math.max(word.size, .72 * em) * sx * scale * 2;
        ctx.fillText(word.text, word.x - glass.width, word.y);
      }
      ctx.shadowColor = "transparent";
      ctx.shadowOffsetX = ctx.shadowBlur = 0;
      ctx.fillStyle = ctx.strokeStyle = "#f00";
      ctx.strokeText(word.text, word.x, word.y);
      ctx.fillText(word.text, word.x, word.y);
    }
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, glass.letters);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, glass.scene);
    // Match the alpha-free drawing buffer for copyTexSubImage2D.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
    glass.key = key;
    glass.checkCopy = true;
  };

  const drawGlass = dt => {
    if (!glass?.key) return;
    const { x, y, w, h, width, height, size } = glass;
    const motion = motionEnabled();
    // Track direction around a ring. Changing distance never sweeps a bright
    // spot across the face, and crossing +/- pi takes the short way around.
    const hovering = motion && light.tx >= 0 && light.tx <= 1 && light.ty >= 0 && light.ty <= 1;
    const follow = 1 - Math.exp(-dt * (hovering ? 14 : 6));
    light.x += (light.tx - light.x) * follow;
    light.y += (light.ty - light.y) * follow;
    const dx = (light.tx - .5) * width, dy = (light.ty - .5) * height;
    const idle = restAngle + .33 * Math.sin(.39 * simTime);
    let target = idle;
    if (hovering) target = Math.hypot(dx, dy) < .08 * size ? light.angle : Math.atan2(dy, dx);
    const angleDelta = target - light.angle;
    light.angle += Math.atan2(Math.sin(angleDelta), Math.cos(angleDelta)) * follow;
    const angle = motion ? light.angle : restAngle;
    gl.useProgram(glass.program);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, glass.letters);
    gl.uniform1i(glass.mask, 4);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, glass.scene);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x, y, w, h);
    if (glass.checkCopy) {
      glass.checkCopy = false;
      if (gl.getError() !== gl.NO_ERROR) return releaseGlass();
    }
    gl.uniform1i(glass.backdrop, 5);
    gl.uniform2f(glass.em, size / width, size / height);
    gl.uniform2f(glass.pixel, 1 / w, 1 / h);
    gl.uniform4f(glass.light, motion ? light.x : -1, motion ? light.y : 2, Math.cos(angle), Math.sin(angle));
    gl.uniform3f(glass.pulse, pulse[0], pulse[1], motion ? Math.min(1, simTime - pulse[2]) : 1);
    gl.uniform1f(glass.time, motion ? simTime : -1);
    const lakeHeight = Math.max(.02, waterline) * canvas.height;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, simTargets[0].tex);
    gl.uniform1i(glass.lake, 0);
    gl.uniform4f(glass.lakeRect, x / canvas.width, y / lakeHeight, w / canvas.width, h / lakeHeight);
    const waveGain = motion ? 1 : 0;
    gl.uniform2f(glass.decode, waveGain * (packedMode ? 255 / 64 : 1), packedMode ? -2 * waveGain : 0);
    gl.viewport(x, y, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (!heroLab.hasAttribute("data-glass-title")) heroLab.dataset.glassTitle = "";
  };

  title?.addEventListener("glasspulse", event => {
    if (!glass?.key || !motionEnabled()) return;
    const { x, y } = event.detail;
    pulse = [(x - glass.left) / glass.width, 1 - (y + scrollY - glass.top) / glass.height, simTime];
  });

  const measureLayout = () => {
    const rect = canvas.getBoundingClientRect();
    cssWidth = rect.width || heroLab.clientWidth || window.innerWidth;
    cssHeight = rect.height || heroLab.clientHeight || 680;
    stageLeft = rect.left;
    stageTop = rect.top + window.scrollY;
    computeCover();

    const dpr = window.devicePixelRatio || 1;
    const budget = cssWidth < 720 ? 3200000 : 8800000;
    const scale = Math.min(dpr, Math.sqrt(budget / (cssWidth * cssHeight)), 2.5);
    const bw = Math.max(2, Math.round(cssWidth * scale));
    const bh = Math.max(2, Math.round(cssHeight * scale));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    waterline = clamp((0.557 - cover[1]) / cover[3], 0, 1);
    if (gl && simFormat) {
      const aspect = cssWidth / Math.max(1, cssHeight);
      const density = Math.min(cssWidth < 720 ? 152 : 190, 448 / aspect);
      const targetW = Math.max(32, Math.round(density * aspect));
      const targetH = Math.max(12, Math.round(density * waterline / FORESHORTENING));
      if (targetW !== simW || targetH !== simH) {
        pendingDrops.length = 0;
        pointer.active = pointer.initialized = false;
      }
      ensureSimTargets(targetW, targetH);
    }
    if (glass) {
      try {
        measureGlass();
      } catch (error) {
        releaseGlass();
        console.warn("Using static title:", error.message);
      }
    }
  };

  const queueDrop = (x, y, radius, amplitude) => {
    if (pendingDrops.length >= 6) pendingDrops.shift();
    pendingDrops.push({ x, y, radius, amplitude });
  };

  const atWater = (x, y, radius, amp) => {
    const sx = (x - cover[0]) / cover[2];
    const sy = (y - cover[1]) / cover[3];
    if (sx < 0.015 || sx > 0.985 || sy < 0.015 || sy > waterline - 0.015) return;
    queueDrop(sx, sy, radius, amp);
  };

  const seedAmbientRipple = () => {
    // Only visible footfalls should make a ripple, even on ultrawide screens.
    if (ambientDropStep++ % 2 === 0) atWater(0.739, 0.091, 0.062, -0.19);
    else atWater(0.778, 0.158, 0.051, -0.15);
  };

  // Landing point, radius in source pixels, flight time and initial phase.
  // Each path ends in open water; the larger, nearer petals turn more slowly.
  const petals = [
    [0.056, 0.13, 38, 14.4, 0.76], [0.177, 0.32, 17, 17.4, 0.32],
    [0.264, 0.19, 22, 13.8, 0.58], [0.352, 0.438, 14, 19.1, 0.81],
    [0.438, 0.26, 21, 15.2, 0.13], [0.508, 0.39, 16, 16.9, 0.44],
    [0.566, 0.143, 28, 15.6, 0.88], [0.664, 0.107, 20, 18.3, 0.67],
    [0.843, 0.133, 24, 14.9, 0.52], [0.914, 0.35, 17, 17.7, 0.24],
    [0.951, 0.097, 43, 13.3, 0.85]
  ].map(([x, y, radius, duration, phase]) => ({ x, y, radius, duration, phase, landed: false }));

  const drawPetals = () => {
    if (!petalProg || !maskLoaded || !motionEnabled()) return;
    gl.useProgram(petalProg);
    gl.uniform1i(petalU.uMask, 2);
    gl.uniform4fv(petalU.uCover, cover);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const petal of petals) {
      const { x, y, radius, duration, phase } = petal;
      const age = (simTime + phase * duration) % (duration + 3.2);
      const remaining = Math.max(0, 1 - age / duration);
      const settleTime = clamp((age - duration) / 0.62, 0, 1);
      const settled = settleTime * settleTime * (3 - 2 * settleTime);
      if (!remaining && !petal.landed) atWater(x, y, 0.022 + radius * 0.0005, -0.045 - radius * 0.0019);
      petal.landed = !remaining;
      const turn = age * (2.4 - 0.018 * radius) + phase * 23;
      const sway = Math.sin(turn * 0.57);
      const bend = Math.sin(Math.min(remaining * 7, 1) * Math.PI / 2);
      const px = x + 0.186 * remaining + bend * (0.021 * sway + 0.012 * Math.sin(0.63 * simTime)) - settled * 0.003;
      const py = y + (1.05 - y) * remaining + bend * 0.012 * Math.sin(turn + 1.7);
      if (px < cover[0] - 0.02 || px > cover[0] + cover[2] + 0.02 ||
          py < cover[1] - 0.03 || py > cover[1] + cover[3] + 0.03) continue;
      const angle = (0.41 + 0.58 * sway + 0.15 * Math.cos(turn)) * (1 - settled);
      const flip = Math.cos(turn) * (1 - settled) + settled * 0.34;
      const opacity = 0.80 * clamp(1 - (age - duration - 0.3) / 2.6, 0, 1);
      gl.uniform4f(petalU.uPetal, px, py, radius, angle);
      gl.uniform3f(petalU.uFold, flip, opacity, radius > 32 ? 0.31 : 0.12);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
  };

  const stepPhysics = (segAx, segAy, segBx, segBy, drop) => {
    const read = simTargets[0];
    const write = simTargets[1];
    const aspect = simW / simH;
    const radiusScale = FORESHORTENING / waterline;
    const dx = (segBx - segAx) * aspect;
    const dy = (segBy - segAy) / waterline;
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
    gl.uniform1i(simU.uMask, 2);
    gl.uniform4f(simU.uWetCover, cover[0], cover[1], cover[2], cover[3] * waterline);
    gl.uniform4f(simU.uSeg, segAx, segAy / waterline, segBx, segBy / waterline);
    gl.uniform4f(simU.uSegMeta, segRadius * radiusScale, segStrength, flowX, flowY);
    if (drop) gl.uniform4f(simU.uDrop, drop.x, drop.y / waterline, drop.radius * radiusScale, drop.amplitude);
    else gl.uniform4f(simU.uDrop, 0, 0, 0.05, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    simTargets[0] = write;
    simTargets[1] = read;
  };

  const drawLayer = (hair, t) => {
    const breeze = 0.81 + 0.16 * Math.sin(t * 0.63) + 0.105 * Math.sin(t * 0.37 + 1.2);
    gl.uniform1i(layerU.uHair, hair);
    gl.uniform1f(layerU.uTime, t);
    gl.uniform1f(layerU.uStrength, breeze);
    gl.drawArrays(gl.TRIANGLE_STRIP, 3, layerVertices);
  };

  // Both eyes use the same clock. Choose the timing once per blink, with a
  // quick close, short contact and a slower release that settles gently.
  let nextBlink = 3.8;
  let closeTime = 0.103;
  let holdTime = 0.025;
  let openTime = 0.176;
  const easeLid = (u) => u * u * (3 - 2 * u);
  const blinkAt = (t) => {
    const age = t - nextBlink;
    if (age <= 0) return 0;
    if (age < closeTime) return easeLid(age / closeTime);
    const opening = (age - closeTime - holdTime) / openTime;
    if (opening <= 0) return 1;
    if (opening < 1) return 1 - easeLid(opening + 0.26 * opening * (1 - opening));

    nextBlink = t + 3.35 + 3.6 * Math.random();
    const pace = 0.92 + 0.18 * Math.random();
    closeTime = 0.103 * pace;
    holdTime = 0.018 + 0.014 * Math.random();
    openTime = 0.176 * pace;
    return 0;
  };

  const drawCharacter = () => {
    if (!layerProg || !maskLoaded || !motionEnabled()) return;
    if (!plateTex) prepareCutout();
    if (!plateTex) return;
    gl.useProgram(layerProg);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, plateTex);
    gl.uniform1i(layerU.uPlate, 3);
    gl.uniform1i(layerU.uArt, 1);
    gl.uniform1i(layerU.uMask, 2);
    gl.uniform4fv(layerU.uCover, cover);
    const phase = 1.38 * simTime + 0.23 * Math.sin(0.57 * simTime);
    const breath = Math.sin(phase) + 0.12 * Math.sin(2 * phase);
    const tilt = 0.0036 * Math.sin(0.83 * simTime) + 0.0017 * Math.sin(phase - 0.6);
    gl.uniform3f(layerU.uPose, breath, Math.sin(phase - 0.19), tilt);
    gl.uniform1f(layerU.uBlink, blinkAt(simTime));
    gl.uniform1f(layerU.uLashAA, clamp(0.55 * ART_HEIGHT * cover[3] / canvas.height, 0.8, 2.4));
    gl.uniform1f(layerU.uSunlight, 0.12 + 0.075 * Math.sin(0.41 * simTime) + 0.04 * Math.sin(0.94 * simTime));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawLayer(false, simTime - 0.42); // The heavier dress catches the breeze later.
    drawLayer(true, simTime);
    gl.disable(gl.BLEND);
  };

  const renderFrame = (dt) => {
    if (!gl || !simTargets || !artLoaded) return;

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    if (dt > 0 && motionEnabled() && maskLoaded && waterline > 0.02) {
      const pBlend = 1 - Math.exp(-dt * 16.0);
      pointer.x += (pointer.tx - pointer.x) * pBlend;
      pointer.y += (pointer.ty - pointer.y) * pBlend;

      ambientDropTimer -= dt;
      if (ambientDropTimer <= 0) {
        seedAmbientRipple();
        ambientDropTimer = 3.1 + 2.4 * Math.random();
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

    gl.uniform1i(renderU.uMask, 2);
    gl.uniform1f(renderU.uWaterline, waterline);

    gl.uniform2f(renderU.uSimTexel, 1 / simW, 1 / simH);
    gl.uniform2f(renderU.uRes, canvas.width, canvas.height);
    gl.uniform1f(renderU.uArtAspect, ART_ASPECT);
    gl.uniform4fv(renderU.uCover, cover);
    gl.uniform1f(renderU.uTime, simTime);
    gl.uniform1f(renderU.uMotion, motionEnabled() ? 1.0 : 0.0);
    gl.uniform3fv(renderU.uBlush, BLUSH);
    gl.uniform3fv(renderU.uSky, SKY);
    gl.uniform3fv(renderU.uLavender, LAVENDER);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawPetals();
    drawCharacter();
    drawGlass(dt);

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
        seedAmbientRipple();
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
      enableGlass();

      // The first three vertices are the full-screen triangle used by both
      // water passes. Older WebGL1 devices may only support fragment textures.
      layerProg = null;
      if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0) {
        try {
          layerProg = linkProgram(LAYER_VERT, LAYER_FRAG);
        } catch (error) {
          console.warn("Hero character layers unavailable:", error.message);
        }
      }
      petalProg = null;
      try {
        petalProg = linkProgram(PETAL_VERT, PETAL_FRAG);
      } catch (error) {
        console.warn("Hero petals unavailable:", error.message);
      }
      const grid = layerProg ? makeLayerGrid(144, 80) : [];
      layerVertices = grid.length / 2;
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3, ...grid]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      artTex = createImageTexture([255, 250, 248, 255]);
      maskTex = createImageTexture([0, 0, 128, 0]);

      const getU = (prog, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
      simU = getU(simProg, ["uState", "uMask", "uWetCover", "uTexel", "uAspect", "uSeg", "uSegMeta", "uDrop"]);
      if (petalProg) petalU = getU(petalProg, ["uMask", "uPetal", "uFold", "uCover"]);
      if (layerProg) layerU = getU(layerProg, ["uArt", "uMask", "uPlate", "uCover", "uTime", "uStrength", "uHair", "uPose", "uBlink", "uLashAA", "uSunlight"]);
      renderU = getU(renderProg, [
        "uState", "uArt", "uMask", "uSimTexel", "uWaterline", "uRes", "uArtAspect", "uCover",
        "uTime", "uMotion", "uBlush", "uSky", "uLavender"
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
    if (glass?.key) {
      light.tx = (event.clientX - glass.left) / glass.width;
      light.ty = 1 - (event.clientY + scrollY - glass.top) / glass.height;
    }
    const inside = relX >= -0.02 && relX <= 1.02 && relY >= -0.02 && relY <= waterline && waterline > 0.02;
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
    light.tx = -1;
    light.ty = 2;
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
    if (y <= waterline && waterline > 0.02) queueDrop(x, y, 0.082, -0.32);
  });

  const relayout = () => {
    measureLayout();
    if (gl && simTargets && artLoaded) renderFrame(0);
  };

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(relayout, 60);
  }, { passive: true });

  if ("ResizeObserver" in window) new ResizeObserver(relayout).observe(heroLab);
  if (title && "ResizeObserver" in window) new ResizeObserver(relayout).observe(title);
  highContrast.addEventListener("change", () => {
    if (!gl) return;
    if (highContrast.matches) releaseGlass();
    else enableGlass();
    relayout();
  });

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
