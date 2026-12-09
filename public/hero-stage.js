// Hero "Pearl Light" stage (loaded exclusively on page-home).
// A single full-bleed WebGL light field: slow domain-warped satin folds in the site's
// blush / sky / mint / lavender palette, lit by a soft key light with satin sheen,
// a luminous focus behind the mascot, faint volumetric shafts, and refractive ripples.
// Falls back to the static CSS washes when WebGL is unavailable.
const heroLab = document.querySelector("[data-glass-lab]");
const canvas = heroLab?.querySelector("[data-hero-canvas]");

if (heroLab && canvas) {
  const mascotImg = heroLab.querySelector("[data-hero-mascot-art]");
  const mascotBtn = heroLab.querySelector("[data-hero-remix]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Low-saturation pastel quartet (sRGB 0..1), sculpted over warm pearl white in the shader.
  const BLUSH = [0.955, 0.775, 0.842];
  const SKY = [0.745, 0.858, 0.958];
  const MINT = [0.755, 0.898, 0.822];
  const LAVENDER = [0.838, 0.802, 0.956];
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
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

  const fragSource = () => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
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
uniform vec4 uRipple[4];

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

// Smooth architectural liquid-silk & curved glass-caustic height field.
// Uses broad harmonic folds warped by smooth 2-octave flow (no high-frequency noise bumps).
float silkHeight(vec2 fp, vec2 q, vec2 r, float t) {
  vec2 sp = fp + 1.38 * r + 0.52 * q;
  // Sweeping diagonal drapery ribbons flowing from lower-left toward upper-right
  float diag = sp.x * 1.75 - sp.y * 1.42;
  float crossD = sp.x * 0.95 + sp.y * 1.95;
  float foldA = sin(diag * 1.85 + sin(crossD * 0.95 - t * 0.14) * 1.35 + t * 0.12);
  float foldB = sin(diag * 3.10 - crossD * 0.65 - t * 0.09 + q.x * 2.1) * 0.48;
  float swell = fbm2(sp * 0.78 + vec2(t * 0.024, -t * 0.020)) * 0.82;
  return foldA * 0.56 + foldB * 0.42 + swell;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = uTime;

  // Refractive ripples (click / awakening): bend the field and catch a pearlescent rim of light.
  float rippleLight = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 rp = uRipple[i];
    if (rp.w > 0.001) {
      vec2 d = p - vec2(rp.x * aspect, rp.y);
      float dist = length(d);
      float band = dist - rp.z;
      float env = exp(-band * band * 56.0) * rp.w;
      float wave = sin(band * 40.0) * env;
      p += d / (dist + 0.0001) * wave * 0.018;
      rippleLight += env * (0.5 + 0.5 * cos(band * 40.0));
    }
  }

  // Gentle pointer parallax and scroll drift.
  vec2 par = (uPointer.xy - 0.5) * vec2(0.052, 0.036) * uPointer.z;
  vec2 fp = p * 0.92 + par + vec2(0.0, uScroll * 0.28);

  // Broad, sweeping domain-warped satin folds (smooth 2-octave flow).
  vec2 q = vec2(
    fbm2(fp * 0.85 + vec2(0.0, t * 0.025)),
    fbm2(fp * 0.85 + vec2(5.2, 1.3) - vec2(t * 0.021, 0.0))
  );
  vec2 r = vec2(
    fbm2(fp * 0.88 + 1.55 * q + vec2(1.7, 9.2) + t * 0.028),
    fbm2(fp * 0.88 + 1.55 * q + vec2(8.3, 2.8) - t * 0.024)
  );
  float h = silkHeight(fp, q, r, t);

  // Smooth analytic finite-difference gradient of the silk surface.
  float eps = 0.014;
  float hx = silkHeight(fp + vec2(eps, 0.0), q, r, t);
  float hy = silkHeight(fp + vec2(0.0, eps), q, r, t);
  vec2 grad = vec2(hx - h, hy - h) / eps;

  // Studio-composed chromatic atmosphere over warm pearl white:
  // balanced across all four quadrants so glass cards and typography feel immersed in depth.
  vec3 paper = vec3(0.996, 0.982, 0.976);
  vec3 col = paper;

  float cornerBlush = exp(-dot((uv - vec2(0.14, 0.22)) * vec2(1.12, 1.22), (uv - vec2(0.14, 0.22)) * vec2(1.12, 1.22)) * 2.0);
  float cornerSky = exp(-dot((uv - vec2(0.84, 0.84)) * vec2(1.08, 1.22), (uv - vec2(0.84, 0.84)) * vec2(1.08, 1.22)) * 1.9);
  float cornerMint = exp(-dot((uv - vec2(0.45, 0.80)) * vec2(1.10, 1.26), (uv - vec2(0.45, 0.80)) * vec2(1.10, 1.26)) * 2.0);
  float cornerLav = exp(-dot((uv - vec2(0.86, 0.20)) * vec2(1.05, 1.18), (uv - vec2(0.86, 0.20)) * vec2(1.05, 1.18)) * 2.0);

  float flowA = smoothstep(-0.55, 0.65, q.x + 0.45 * h);
  float flowB = smoothstep(-0.48, 0.62, r.x - 0.35 * h);
  float flowC = smoothstep(-0.45, 0.65, q.y - 0.32 * r.x);
  float flowD = smoothstep(-0.25, 0.70, 0.50 * h + 0.32 * length(r));

  col = mix(col, uColA, clamp(cornerMint * 0.44 + flowA * 0.36, 0.0, 0.72));
  col = mix(col, uColB, clamp(cornerSky * 0.46 + flowB * 0.34, 0.0, 0.72));
  col = mix(col, uColC, clamp(cornerLav * 0.44 + flowC * 0.32, 0.0, 0.68));
  col = mix(col, uColD, clamp(cornerBlush * 0.50 + flowD * 0.28, 0.0, 0.70));

  // Sculptural silk lighting: readable sweeping troughs, luminous satin ridges, and glass-caustic highlights.
  vec3 n = normalize(vec3(-grad * 0.46, 1.0));
  vec2 lp = (uPointer.xy - 0.5) * uPointer.z;
  vec3 L = normalize(vec3(-0.34 + lp.x * 0.72, 0.56 + lp.y * 0.56, 0.75));
  vec3 L2 = normalize(vec3(0.58, -0.32, 0.74));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float rimDiff = clamp(dot(n, L2), 0.0, 1.0);
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  vec3 H2 = normalize(L2 + vec3(0.0, 0.0, 1.0));
  float specSilk = pow(max(dot(n, H), 0.0), 10.0);
  float specCrest = pow(max(dot(n, H), 0.0), 30.0);
  float specBack = pow(max(dot(n, H2), 0.0), 18.0);
  float fresnel = pow(1.0 - clamp(n.z, 0.0, 1.0), 1.35);

  // Velvety cool-lavender shadow troughs & warm pearlescent crests for tangible 3D drapery depth.
  vec3 troughTint = mix(vec3(0.878, 0.874, 0.935), mix(uColB, uColC, 0.55), 0.26);
  float shade = smoothstep(0.30, 0.94, diff);
  col = mix(col * troughTint, col * 1.032, shade);

  // Delicate pearlescent chromatic dispersion along curved silk ridges.
  vec3 pearlTint = mix(
    mix(uColB, uColD, 0.5 + 0.5 * sin(h * 3.4 + q.x * 2.2 + t * 0.14)),
    mix(uColA, uColC, 0.5 + 0.5 * cos(h * 2.9 - r.y * 2.1)),
    0.5
  );
  col = mix(col, mix(pearlTint, vec3(1.0, 0.996, 0.992), 0.48), fresnel * 0.44);

  // Sweeping luminous silk highlights + subtle second-bounce studio rim.
  col += specSilk * (0.14 + 0.06 * uPulse) * mix(vec3(1.0, 0.995, 0.992), pearlTint, 0.22);
  col += specCrest * (0.24 + 0.12 * uPulse) * vec3(1.0, 0.997, 0.994);
  col += specBack * 0.075 * mix(uColD, vec3(1.0, 0.994, 0.990), 0.55);

  // Thin luminous caustic filaments tracing the crest lines of the sculptural glass waves.
  float crestLine = exp(-pow(abs(h - 0.35), 2.0) * 18.0) * (0.45 + 0.55 * fresnel);
  float crestLine2 = exp(-pow(abs(h + 0.48), 2.0) * 22.0) * (0.4 + 0.6 * rimDiff);
  col += (crestLine * 0.13 + crestLine2 * 0.085) * vec3(1.0, 0.997, 0.994);

  // Soft architectural sunlight shafts descending diagonally from upper right.
  vec2 src = vec2(aspect * 0.76, 1.38);
  vec2 dv = p - src;
  float ang = atan(dv.x, -dv.y);
  float rays = 0.62 * noise(vec2(ang * 5.2, t * 0.04)) + 0.38 * noise(vec2(ang * 11.5, 2.7 - t * 0.032));
  rays = smoothstep(0.06, 0.48, rays);
  float rayMask = smoothstep(1.85, 0.28, length(dv));
  col += rays * rayMask * 0.068 * vec3(1.0, 0.994, 0.988);

  // Subtle translucent glass-caustic bloom behind the mascot (keeps silk depth visible).
  vec2 fc = vec2(uFocus.x * aspect, uFocus.y);
  vec2 fdv = (p - fc) * vec2(1.0, 0.88);
  float fd2 = dot(fdv, fdv) / max(uFocus.z * uFocus.z, 0.0001);
  float glow = exp(-fd2 * 1.18);
  col = mix(col, vec3(1.0, 0.995, 0.992), glow * (0.34 + 0.20 * uPulse));
  float halo = exp(-pow(sqrt(fd2) - 1.12, 2.0) * 6.5);
  col += halo * (0.035 + 0.065 * uPulse) * mix(uColA, vec3(1.0, 0.995, 0.992), 0.52);

  // Pointer caustic sheen: a soft glass-lens warmth following the cursor.
  vec2 pdv = p - vec2(uPointer.x * aspect, uPointer.y);
  float pGlow = exp(-dot(pdv, pdv) * 6.0) * uPointer.z;
  col += pGlow * 0.055 * mix(vec3(1.0, 0.996, 0.992), uColD, 0.25);

  col += rippleLight * 0.12 * mix(vec3(1.0, 0.996, 0.992), pearlTint, 0.3);

  // Restrained outer vignette for studio framing and depth.
  float vig = smoothstep(0.48, 1.38, length((uv - vec2(0.54, 0.52)) * vec2(1.15, 1.0)));
  col = mix(col, col * vec3(0.952, 0.944, 0.972), vig * 0.62);

  // Fine dither against 8-bit banding.
  col += (hash1(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 170.0;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  let gl = null;
  let program = null;
  let uniforms = null;
  let buffer = null;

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

  const initGl = () => {
    gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power"
    });
    if (!gl) return false;
    try {
      const vs = compile(gl.VERTEX_SHADER, VERT);
      const fs = compile(gl.FRAGMENT_SHADER, fragSource());
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.bindAttribLocation(program, 0, "aPos");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "link failed");
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const names = ["uRes", "uTime", "uFocus", "uPointer", "uScroll", "uPulse", "uColA", "uColB", "uColC", "uColD", "uRipple"];
      uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name === "uRipple" ? "uRipple[0]" : name)]));
      return true;
    } catch (error) {
      console.warn("Hero light field unavailable:", error.message);
      gl = null;
      return false;
    }
  };

  // Runtime state.
  const palette = HARMONIES[0].colors.map((c) => [...c]);
  const rippleData = new Float32Array(16);
  const ripples = [];
  const pointer = { active: false, tx: 0.62, ty: 0.5, x: 0.62, y: 0.5, energy: 0 };
  const focus = { x: 0.72, y: 0.5, r: 0.3 };
  let cssWidth = 1280;
  let cssHeight = 740;
  let stageTop = 0;
  let scrollTarget = 0;
  let smoothScroll = 0;
  let pulse = 0;
  let simTime = 12.0;
  let rafId = 0;
  let lastTs = 0;
  let inView = true;
  let pageActive = true;
  let ready = false;

  const isAnimating = () => !!gl && !reduceMotion.matches && inView && pageActive && !document.hidden;

  const updateScrollTarget = () => {
    scrollTarget = clamp((window.scrollY - stageTop + 80) / Math.max(360, cssHeight * 0.85), 0, 1);
  };

  const measureLayout = () => {
    const rect = canvas.getBoundingClientRect();
    cssWidth = Math.max(320, Math.round(rect.width || heroLab.clientWidth || window.innerWidth));
    cssHeight = Math.max(360, Math.round(rect.height || heroLab.clientHeight || 680));
    stageTop = rect.top + window.scrollY;

    // The field is soft, so it renders below device resolution with a pixel budget.
    const dpr = window.devicePixelRatio || 1;
    const budget = cssWidth < 720 ? 420000 : 640000;
    const scale = Math.min(dpr * 0.7, Math.sqrt(budget / (cssWidth * cssHeight)), 1.25);
    const bw = Math.max(2, Math.round(cssWidth * scale));
    const bh = Math.max(2, Math.round(cssHeight * scale));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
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

  const renderFrame = (dt) => {
    if (!gl) return;
    const target = HARMONIES[harmonyIdx].colors;
    const blend = dt > 0 ? 1 - Math.exp(-dt * 1.6) : 1;
    for (let i = 0; i < 4; i += 1) {
      for (let k = 0; k < 3; k += 1) palette[i][k] += (target[i][k] - palette[i][k]) * blend;
    }

    if (dt > 0) {
      smoothScroll += (scrollTarget - smoothScroll) * (1 - Math.exp(-dt * 6));
      pointer.energy += ((pointer.active ? 1 : 0) - pointer.energy) * (1 - Math.exp(-dt * 2.4));
      const pBlend = 1 - Math.exp(-dt * 3.2);
      pointer.x += (pointer.tx - pointer.x) * pBlend;
      pointer.y += (pointer.ty - pointer.y) * pBlend;
      pulse *= Math.exp(-dt * 1.1);
      if (pulse < 0.002) pulse = 0;
    } else {
      smoothScroll = scrollTarget;
    }

    rippleData.fill(0);
    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      const rp = ripples[i];
      rp.age += dt;
      const progress = rp.age / rp.duration;
      if (progress >= 1) {
        ripples.splice(i, 1);
      }
    }
    ripples.slice(-4).forEach((rp, i) => {
      const progress = clamp(rp.age / rp.duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      rippleData[i * 4] = rp.x;
      rippleData[i * 4 + 1] = rp.y;
      rippleData[i * 4 + 2] = rp.startR + eased * rp.maxR;
      rippleData[i * 4 + 3] = Math.sin(progress * Math.PI) * (1 - progress * 0.5) * rp.strength;
    });

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
    gl.uniform1f(uniforms.uTime, simTime);
    gl.uniform3f(uniforms.uFocus, focus.x, focus.y + smoothScroll * 0.08, focus.r);
    gl.uniform3f(uniforms.uPointer, pointer.x, pointer.y, pointer.energy);
    gl.uniform1f(uniforms.uScroll, smoothScroll);
    gl.uniform1f(uniforms.uPulse, pulse);
    gl.uniform3fv(uniforms.uColA, palette[0]);
    gl.uniform3fv(uniforms.uColB, palette[1]);
    gl.uniform3fv(uniforms.uColC, palette[2]);
    gl.uniform3fv(uniforms.uColD, palette[3]);
    gl.uniform4fv(uniforms.uRipple, rippleData);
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
    const dt = lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001)) : 1 / 60;
    lastTs = now;
    simTime += dt;
    renderFrame(dt);
    rafId = requestAnimationFrame(tick);
  };

  const startOrPaintStatic = () => {
    cancelAnimationFrame(rafId);
    rafId = 0;
    lastTs = 0;
    if (!gl) return;
    if (isAnimating()) rafId = requestAnimationFrame(tick);
    else renderFrame(0);
  };

  const spawnRipple = (x, y, maxR, strength, duration) => {
    if (ripples.length >= 4) ripples.shift();
    ripples.push({ x, y, startR: 0.02, maxR, strength, duration, age: 0 });
  };

  const triggerAwakening = ({ cyclePalette = true } = {}) => {
    if (cyclePalette) {
      harmonyIdx = (harmonyIdx + 1) % HARMONIES.length;
      heroLab.dataset.labHarmony = HARMONIES[harmonyIdx].id;
    }
    const theme = HARMONIES[harmonyIdx];
    if (!gl) return theme.name;
    if (reduceMotion.matches) {
      renderFrame(0);
      return theme.name;
    }
    pulse = Math.min(1.2, pulse + 1);
    spawnRipple(focus.x, focus.y, Math.hypot(cssWidth / cssHeight, 1) * 0.9, 1, 2.6);
    if (!rafId && isAnimating()) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
    return theme.name;
  };

  const toFieldCoords = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1),
      y: clamp(1 - (event.clientY - rect.top) / Math.max(1, rect.height), 0, 1)
    };
  };

  heroLab.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || !finePointer.matches || reduceMotion.matches) return;
    const { x, y } = toFieldCoords(event);
    pointer.active = true;
    pointer.tx = x;
    pointer.ty = y;
  }, { passive: true });

  const releasePointer = () => { pointer.active = false; };
  heroLab.addEventListener("pointerleave", releasePointer);
  heroLab.addEventListener("pointercancel", releasePointer);

  // Clicking open background sends a soft refractive ripple through the field.
  heroLab.addEventListener("pointerdown", (event) => {
    if (!gl || reduceMotion.matches || event.button !== 0) return;
    if (event.target.closest("a, button")) return;
    const { x, y } = toFieldCoords(event);
    pulse = Math.min(1, pulse + 0.25);
    spawnRipple(x, y, 0.55, 0.7, 1.9);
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
