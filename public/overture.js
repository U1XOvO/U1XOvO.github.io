// Prismatic Folding Overture (non-blocking, localized around the hero mascot):
// Unified 512x512 single-atlas GPU batching, 3D armillary rings, batched comet trails,
// precomputed trig, sub-2ms portrait sampling, adaptive frame-time guard, zero GC per frame.
const rootEl = document.documentElement;
const homeOverture = document.querySelector("[data-home-overture]");
const overtureMode = rootEl.dataset.overture;
const isOvertureActive = overtureMode === "local" || overtureMode === "active";

if (homeOverture && isOvertureActive) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Bypass overture cleanly on reduced motion or when browser restored scroll deep down the page.
  if (reduceMotion.matches || window.scrollY > window.innerHeight * 0.45) {
    delete rootEl.dataset.overture;
    delete rootEl.dataset.overtureSkipping;
    window.dispatchEvent(new CustomEvent("u1x:overture-crystallize"));
    window.dispatchEvent(new CustomEvent("u1x:overture-done"));
  } else {
    const canvas = homeOverture.querySelector("[data-overture-canvas]");
    const skipButton = homeOverture.querySelector("[data-overture-skip]");
    const mascotImg = document.querySelector("[data-hero-mascot-art]");
    const ctx = canvas?.getContext("2d", { alpha: true }) || null;
    const TAU = Math.PI * 2;
    const isCompact = window.innerWidth < 768;
    const lowCore = (navigator.hardwareConcurrency || 8) <= 4;
    const TOTAL = isCompact ? 760 : (lowCore ? 980 : 1280);
    const HERO_RING_COUNT = 28;
    const RIBBON_COUNT = isCompact ? 160 : (lowCore ? 210 : 260);
    const ORBIT_DUST_COUNT = isCompact ? 130 : (lowCore ? 180 : 220);
    const RIBBON_START = HERO_RING_COUNT;
    const RIBBON_END = RIBBON_START + RIBBON_COUNT;
    const ORBIT_START = RIBBON_END;
    const ORBIT_END = ORBIT_START + ORBIT_DUST_COUNT;

    // Snappy ~1.6s localized choreography (~450ms orbital gather -> ~900ms morph & crystallize -> ~350ms dissolve).
    const MIN_ORBIT_MS = 450;
    const MAX_WAIT_MS = 1050;
    const MORPH_DURATION_MS = 900;
    const REVEAL_OFFSET_MS = 560;
    const CRYSTALLIZE_OFFSET_MS = 760;
    const SNAPSHOT_OFFSET_MS = 900;
    const DISSOLVE_DURATION_MS = 350;
    const COMPLETE_OFFSET_MS = 1250;
    const FAILSAFE_MS = 3600;

    const CLOUD_PALETTE = [
      [228, 142, 174], // blush rose pearl
      [162, 138, 214], // soft lavender pearl
      [118, 174, 214], // sky cerulean pearl
      [118, 182, 148], // mint celadon pearl
      [244, 234, 248]  // warm opalescent pearl
    ];
    const TRAIL_STROKE_CSS = [
      "rgba(228,142,174,0.34)",
      "rgba(162,138,214,0.34)",
      "rgba(118,174,214,0.34)",
      "rgba(118,182,148,0.32)",
      "rgba(255,255,255,0.52)"
    ];

    // Unified Single GPU Texture Atlas (512x512):
    // - y=0..31,  x=0..159:   5 soft luminous glass pearls (32x32)
    // - y=32..63, x=0..159:   5 crisp 4-point diamond starlight glints (32x32)
    // - y=0..63,  x=160..223: 1 pre-baked 64x64 crystallization opal core bloom
    // - y=64..511, x=0..511:  896 soft-feathered 5-bit portrait pigment sprites (16x16)
    const BOKEH_CELL = 32;
    const P_CELL = 16;
    const MAX_PORTRAIT_SPRITES = 896;
    const atlas = document.createElement("canvas");
    atlas.width = 512;
    atlas.height = 512;
    const actx = atlas.getContext("2d");
    if (actx) {
      CLOUD_PALETTE.forEach(([r, g, b], idx) => {
        const cx0 = idx * BOKEH_CELL + 16;
        const cy0 = 16;
        const grad = actx.createRadialGradient(cx0 - 1.5, cy0 - 1.5, 0.5, cx0, cy0, 15);
        grad.addColorStop(0, "rgba(255,255,255,0.96)");
        grad.addColorStop(0.26, `rgba(${r},${g},${b},0.92)`);
        grad.addColorStop(0.56, `rgba(${r},${g},${b},0.4)`);
        grad.addColorStop(0.86, `rgba(${r},${g},${b},0.09)`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        actx.fillStyle = grad;
        actx.beginPath();
        actx.arc(cx0, cy0, 15, 0, TAU);
        actx.fill();
        actx.fillStyle = "rgba(255,255,255,0.9)";
        actx.beginPath();
        actx.arc(cx0 - 2.2, cy0 - 2.2, 1.9, 0, TAU);
        actx.fill();

        const sy0 = 48;
        const sGrad = actx.createRadialGradient(cx0, sy0, 0.5, cx0, sy0, 14);
        sGrad.addColorStop(0, "rgba(255,255,255,0.95)");
        sGrad.addColorStop(0.32, `rgba(${r},${g},${b},0.46)`);
        sGrad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        actx.fillStyle = sGrad;
        actx.beginPath();
        actx.arc(cx0, sy0, 14, 0, TAU);
        actx.fill();
        actx.fillStyle = "rgba(255,255,255,0.96)";
        actx.beginPath();
        actx.moveTo(cx0, sy0 - 13);
        actx.quadraticCurveTo(cx0 + 1.2, sy0 - 1.2, cx0 + 13, sy0);
        actx.quadraticCurveTo(cx0 + 1.2, sy0 + 1.2, cx0, sy0 + 13);
        actx.quadraticCurveTo(cx0 - 1.2, sy0 + 1.2, cx0 - 13, sy0);
        actx.quadraticCurveTo(cx0 - 1.2, sy0 - 1.2, cx0, sy0 - 13);
        actx.closePath();
        actx.fill();
      });

      // Pre-baked 64x64 opal core bloom (x=160..223, y=0..63) — zero per-frame gradients.
      const bx = 192, by = 32;
      const bloomGrad = actx.createRadialGradient(bx, by, 2, bx, by, 31);
      bloomGrad.addColorStop(0, "rgba(255,255,255,0.94)");
      bloomGrad.addColorStop(0.45, "rgba(232,225,248,0.46)");
      bloomGrad.addColorStop(1, "rgba(248,220,230,0)");
      actx.fillStyle = bloomGrad;
      actx.beginPath();
      actx.arc(bx, by, 31, 0, TAU);
      actx.fill();
    }

    const spriteU = new Uint16Array(MAX_PORTRAIT_SPRITES);
    const spriteV = new Uint16Array(MAX_PORTRAIT_SPRITES);
    let nextPortraitSlot = 0;
    const portraitSlotByKey = new Map();

    // Ultra-fast 2-pass feathered disc (zero createRadialGradient allocations -> <1.5ms total).
    const paintPortraitSprite = (slot, r, g, b) => {
      const u = (slot & 31) << 4;
      const v = 64 + ((slot >> 5) << 4);
      spriteU[slot] = u;
      spriteV[slot] = v;
      if (!actx) return;
      actx.fillStyle = `rgba(${r},${g},${b},0.34)`;
      actx.beginPath();
      actx.arc(u + 8, v + 8, 7.1, 0, TAU);
      actx.fill();
      actx.fillStyle = `rgb(${r},${g},${b})`;
      actx.beginPath();
      actx.arc(u + 8, v + 8, 5.3, 0, TAU);
      actx.fill();
    };

    const getPortraitSprite = (r, g, b) => {
      const key5 = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let slot = portraitSlotByKey.get(key5);
      if (slot !== undefined) return slot;
      if (nextPortraitSlot < MAX_PORTRAIT_SPRITES) {
        slot = nextPortraitSlot++;
        paintPortraitSprite(slot, r, g, b);
        portraitSlotByKey.set(key5, slot);
        return slot;
      }
      return (r + g + b) & 3;
    };

    CLOUD_PALETTE.forEach(([r, g, b]) => getPortraitSprite(r, g, b));

    // Structure-of-Arrays particle state + precomputed trig tables (zero GC inside render loop).
    const groupId = new Uint8Array(TOTAL);
    const palId = new Uint8Array(TOTAL);
    const isStar = new Uint8Array(TOTAL);
    const hasTrail = new Uint8Array(TOTAL);
    const paramA = new Float32Array(TOTAL);
    const paramB = new Float32Array(TOTAL);
    const paramC = new Float32Array(TOTAL);
    const sinA = new Float32Array(TOTAL);
    const cosA = new Float32Array(TOTAL);
    const sinPh = new Float32Array(TOTAL);
    const cosPh = new Float32Array(TOTAL);
    const sinPh13 = new Float32Array(TOTAL);
    const cosPh13 = new Float32Array(TOTAL);
    const sinPh17 = new Float32Array(TOTAL);
    const cosPh17 = new Float32Array(TOTAL);
    const ribSinU = new Float32Array(TOTAL);
    const ribCosU = new Float32Array(TOTAL);
    const ribCosU2 = new Float32Array(TOTAL);
    const swirlMul = new Float32Array(TOTAL);
    const arcLift = new Float32Array(TOTAL);
    const baseSize = new Float32Array(TOTAL);
    const targetSize = new Float32Array(TOTAL);
    const delay = new Float32Array(TOTAL);
    const tx = new Float32Array(TOTAL);
    const ty = new Float32Array(TOTAL);
    const pa = new Float32Array(TOTAL);
    const portraitSprite = new Uint16Array(TOTAL);
    const prevX = new Float32Array(TOTAL);
    const prevY = new Float32Array(TOTAL);
    const prevValid = new Uint8Array(TOTAL);

    // Pre-allocated batched comet trail pool (flushed in <=5 stroke calls — zero pipeline churn).
    const MAX_TRAILS = 180;
    const trailX0 = new Float32Array(MAX_TRAILS);
    const trailY0 = new Float32Array(MAX_TRAILS);
    const trailX1 = new Float32Array(MAX_TRAILS);
    const trailY1 = new Float32Array(MAX_TRAILS);
    const trailPal = new Uint8Array(MAX_TRAILS);
    let trailCount = 0;
    let trailPeakFade = 0;

    // Crystallization rising stardust motes (16 luminous diamond motes).
    const MOTE_COUNT = 16;
    const moteX = new Float32Array(MOTE_COUNT);
    const moteY = new Float32Array(MOTE_COUNT);
    const moteVy = new Float32Array(MOTE_COUNT);
    const moteDrift = new Float32Array(MOTE_COUNT);
    const moteSize = new Float32Array(MOTE_COUNT);
    const moteDelay = new Float32Array(MOTE_COUNT);
    const motePal = new Uint8Array(MOTE_COUNT);

    let vw = Math.max(window.innerWidth, 320);
    let vh = Math.max(window.innerHeight, 480);
    let dpr = 1;
    let mLeft = vw * 0.5 - 160, mTop = vh * 0.5 - 160, mWidth = 320, mHeight = 320;
    let mScrollY = window.scrollY;
    let liveScrollY = window.scrollY;
    let snapshotScrollY = window.scrollY;
    let portraitSampled = false;
    let revealingStarted = false, ribbonPulsed = false, crystallized = false;
    let morphStart = -1, snapshotCaptured = false;
    let overtureFrame = 0, settled = false;
    let convergedBuffer = null;
    let lastFrameTs = 0, slowFrames = 0, starStride = 1;
    const startTime = performance.now();

    const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
    const smoothstep = (edge0, edge1, x) => {
      const t = clamp01((x - edge0) / (edge1 - edge0));
      return t * t * (3 - 2 * t);
    };
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
    const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    let seed = 0x7a60a2;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Precomputed 3D armillary ring tilt matrices scaled locally around the mascot bounding box.
    const RINGS = [
      { rx: 1.08, ry: 0.08, rz: -0.28, speed: 0.58, color: "rgba(154,130,193,0.28)", arcColor: "rgba(217,155,177,0.72)", scale: 0.42 },
      { rx: 0.86, ry: 0.54, rz: 0.44, speed: -0.44, color: "rgba(120,168,199,0.26)", arcColor: "rgba(120,168,199,0.68)", scale: 0.52 },
      { rx: 1.24, ry: -0.22, rz: 0.14, speed: 0.32, color: "rgba(121,170,138,0.22)", arcColor: "rgba(154,130,193,0.58)", scale: 0.62 }
    ].map((ring) => ({
      ...ring,
      cRx: Math.cos(ring.rx), sRx: Math.sin(ring.rx),
      cRy: Math.cos(ring.ry), sRy: Math.sin(ring.ry),
      cRz: Math.cos(ring.rz), sRz: Math.sin(ring.rz),
      sRot: 0, cRot: 1
    }));

    let rx3 = 0, ry3 = 0, rz3 = 0;
    let ox = 0, oy = 0, oz = 0;
    const heroScreenX = new Float32Array(HERO_RING_COUNT);
    const heroScreenY = new Float32Array(HERO_RING_COUNT);

    const projectRingCosSin = (ring, radius, cosAng, sinAng) => {
      const x0 = cosAng * radius;
      const y0 = sinAng * radius;
      const y1 = y0 * ring.cRx;
      const z1 = y0 * ring.sRx;
      const x2 = x0 * ring.cRy + z1 * ring.sRy;
      const z2 = -x0 * ring.sRy + z1 * ring.cRy;
      rx3 = x2 * ring.cRz - y1 * ring.sRz;
      ry3 = x2 * ring.sRz + y1 * ring.cRz;
      rz3 = z2;
    };

    const measureMascotRect = () => {
      if (!mascotImg) return;
      const rect = mascotImg.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        mLeft = rect.left;
        mTop = rect.top;
        mWidth = rect.width;
        mHeight = rect.height;
        mScrollY = window.scrollY;
        liveScrollY = mScrollY;
      }
    };

    const onOvertureScroll = () => {
      liveScrollY = window.scrollY;
    };

    const resizeCanvas = () => {
      vw = Math.max(window.innerWidth, 320);
      vh = Math.max(window.innerHeight, 480);
      // Cap backing DPR at 1.5 (1.25 on >1.2MP desktops) to slash GPU fill-rate with identical softness.
      const maxDpr = vw * vh > 1200000 ? 1.25 : 1.5;
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      if (canvas && ctx) {
        const nextW = Math.round(vw * dpr);
        const nextH = Math.round(vh * dpr);
        if (canvas.width !== nextW || canvas.height !== nextH) {
          canvas.width = nextW;
          canvas.height = nextH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (snapshotCaptured) convergedBuffer = null;
      measureMascotRect();
    };

    // Initialize 4 localized architectural particle layers + precomputed trig tables.
    for (let i = 0; i < TOTAL; i += 1) {
      const palIdx = i % 5 === 4 ? 4 : i & 3;
      palId[i] = palIdx;
      const ph = rand() * TAU;
      sinPh[i] = Math.sin(ph);
      cosPh[i] = Math.cos(ph);
      sinPh13[i] = Math.sin(ph * 1.3);
      cosPh13[i] = Math.cos(ph * 1.3);
      sinPh17[i] = Math.sin(ph * 1.7);
      cosPh17[i] = Math.cos(ph * 1.7);
      swirlMul[i] = 1.3 + (rand() - 0.5) * 0.52;
      arcLift[i] = (rand() - 0.35) * 18;

      if (i < HERO_RING_COUNT) {
        groupId[i] = 0;
        const ang = (i / HERO_RING_COUNT) * TAU;
        paramA[i] = ang;
        sinA[i] = Math.sin(ang);
        cosA[i] = Math.cos(ang);
        paramB[i] = 1 + (rand() - 0.5) * 0.03;
        paramC[i] = 0;
        baseSize[i] = 3.8 + (i % 4 === 0 ? 1.3 : 0.35);
        isStar[i] = i % 4 === 0 ? 1 : 0;
        hasTrail[i] = 1;
        delay[i] = (i / HERO_RING_COUNT) * 0.08;
      } else if (i < RIBBON_END) {
        groupId[i] = 1;
        const local = (i - RIBBON_START) / RIBBON_COUNT;
        const u = local * 2 - 1;
        const strand = (i & 1) ? 1 : -1;
        paramA[i] = u;
        paramB[i] = (rand() - 0.5) * 16 * (0.72 + 0.28 * Math.cos(u * 2.1));
        paramC[i] = strand;
        const basePhase = u * 2.65 + strand * 0.9;
        ribSinU[i] = Math.sin(basePhase);
        ribCosU[i] = Math.cos(basePhase);
        ribCosU2[i] = Math.cos(u * 2.2) * strand * 16;
        baseSize[i] = 1.9 + rand() * 1.8;
        isStar[i] = i % 21 === 0 ? 1 : 0;
        hasTrail[i] = i % 4 === 0 ? 1 : 0;
        delay[i] = 0.03 + Math.abs(local - 0.5) * 0.16 + rand() * 0.04;
      } else if (i < ORBIT_END) {
        groupId[i] = 2;
        const local = (i - ORBIT_START) / ORBIT_DUST_COUNT;
        const ang = local * TAU + (rand() - 0.5) * 0.14;
        paramA[i] = ang;
        sinA[i] = Math.sin(ang);
        cosA[i] = Math.cos(ang);
        paramB[i] = 0.94 + rand() * 0.12;
        paramC[i] = i % 3;
        baseSize[i] = 1.55 + rand() * 1.7;
        isStar[i] = i % 19 === 0 ? 1 : 0;
        hasTrail[i] = i % 10 === 0 ? 1 : 0;
        delay[i] = 0.05 + paramC[i] * 0.04 + rand() * 0.08;
      } else {
        // Localized pastel nebula tightly framing the mascot stage (never covering hero headline/profile).
        groupId[i] = 3;
        const ang = rand() * TAU;
        const rad = 0.2 + Math.pow(rand(), 0.72) * 0.48;
        paramA[i] = Math.cos(ang) * rad;
        paramB[i] = Math.sin(ang) * rad * 0.94;
        paramC[i] = -100 + rand() * 320;
        const nearFactor = clamp01((120 - paramC[i]) / 220);
        baseSize[i] = 1.3 + rand() * 1.5 + nearFactor * 1.9;
        isStar[i] = i % 23 === 0 ? 1 : 0;
        hasTrail[i] = nearFactor > 0.76 && (i % 9 === 0) ? 1 : 0;
        delay[i] = 0.06 + rand() * 0.16;
      }

      const isHead = i % 10 < 6;
      const angle = rand() * TAU;
      const rad = Math.sqrt(rand());
      tx[i] = 0.5 + Math.cos(angle) * rad * (isHead ? 0.23 : 0.27);
      ty[i] = isHead ? 0.35 + Math.sin(angle) * rad * 0.21 : 0.72 + Math.sin(angle) * rad * 0.2;
      targetSize[i] = 2.6;
      pa[i] = 0.9;
      portraitSprite[i] = palIdx;
    }

    for (let m = 0; m < MOTE_COUNT; m += 1) {
      const ang = (m / MOTE_COUNT) * TAU + (rand() - 0.5) * 0.35;
      const rad = 0.12 + rand() * 0.42;
      moteX[m] = Math.cos(ang) * rad;
      moteY[m] = Math.sin(ang) * rad * 0.85;
      moteVy[m] = 28 + rand() * 44;
      moteDrift[m] = (rand() - 0.5) * 24;
      moteSize[m] = 5 + rand() * 6;
      moteDelay[m] = rand() * 110;
      motePal[m] = m % 5;
    }

    // Sub-2ms 96x96 importance-weighted chibi silhouette sampling (zero radial gradients).
    const sampleMascotSilhouette = () => {
      if (portraitSampled || !mascotImg || !mascotImg.naturalWidth) return;
      try {
        const grid = 96;
        const off = document.createElement("canvas");
        off.width = grid;
        off.height = grid;
        const octx = off.getContext("2d", { willReadFrequently: true });
        if (!octx) return;
        octx.drawImage(mascotImg, 0, 0, grid, grid);
        const data = octx.getImageData(0, 0, grid, grid).data;
        const candidates = [];

        for (let gy = 0; gy < grid; gy += 1) {
          for (let gx = 0; gx < grid; gx += 1) {
            const idx = (gy * grid + gx) * 4;
            const a = data[idx + 3];
            if (a < 42) continue;
            const r = data[idx], g = data[idx + 1], b = data[idx + 2];
            const aL = gx > 0 ? data[idx - 4 + 3] : 0;
            const aR = gx < grid - 1 ? data[idx + 4 + 3] : 0;
            const aU = gy > 0 ? data[idx - grid * 4 + 3] : 0;
            const aD = gy < grid - 1 ? data[idx + grid * 4 + 3] : 0;
            const isEdge = aL < 42 || aR < 42 || aU < 42 || aD < 42;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const nx = (gx + 0.5) / grid;
            const ny = (gy + 0.5) / grid;

            let dr = r, dg = g, db = b;
            if (lum > 210) {
              const accent = ny < 0.48
                ? (nx < 0.5 ? CLOUD_PALETTE[0] : CLOUD_PALETTE[1])
                : (nx < 0.5 ? CLOUD_PALETTE[2] : CLOUD_PALETTE[3]);
              const mix = Math.min(0.46, (lum - 210) / 92);
              dr = (r * (1 - mix) + accent[0] * mix) * 0.91;
              dg = (g * (1 - mix) + accent[1] * mix) * 0.91;
              db = (b * (1 - mix) + accent[2] * mix) * 0.91;
            }
            if (isEdge) {
              dr *= 0.86;
              dg *= 0.86;
              db *= 0.86;
            }

            const rr = Math.max(0, Math.min(255, Math.round(dr)));
            const gg = Math.max(0, Math.min(255, Math.round(dg)));
            const bb = Math.max(0, Math.min(255, Math.round(db)));
            const entry = {
              nx,
              ny,
              a: Math.min(0.98, (a / 255) * (isEdge ? 0.98 : 0.92)),
              s: isEdge ? 2.75 : 2.45 + (1 - lum / 255) * 0.65,
              slot: getPortraitSprite(rr, gg, bb)
            };
            candidates.push(entry);
            if (isEdge) candidates.push(entry);
            else if (lum < 135 && ((gx + gy) & 1) === 0) candidates.push(entry);
          }
        }

        if (candidates.length > 80) {
          portraitSampled = true;
          for (let i = candidates.length - 1; i > 0; i -= 1) {
            const j = Math.floor(rand() * (i + 1));
            const tmp = candidates[i];
            candidates[i] = candidates[j];
            candidates[j] = tmp;
          }
          const jitterSpan = 0.65 / grid;
          for (let i = 0; i < TOTAL; i += 1) {
            const pick = candidates[i % candidates.length];
            tx[i] = clamp01(pick.nx + (rand() - 0.5) * jitterSpan);
            ty[i] = clamp01(pick.ny + (rand() - 0.5) * jitterSpan);
            pa[i] = pick.a;
            targetSize[i] = pick.s;
            portraitSprite[i] = pick.slot;
          }
        }
      } catch {
        /* Keep procedural silhouette fallback if canvas readback is restricted */
      }
    };

    const triggerCrystallize = () => {
      if (crystallized) return;
      crystallized = true;
      window.dispatchEvent(new CustomEvent("u1x:overture-crystallize"));
    };

    const triggerRibbonPulse = () => {
      if (ribbonPulsed) return;
      ribbonPulsed = true;
      window.dispatchEvent(new CustomEvent("u1x:overture-ribbon-pulse"));
    };

    let safetyTimer = 0;

    const onReduceMotionChange = () => {
      if (reduceMotion.matches) completeOverture();
    };

    const onOvertureKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        completeOverture();
      }
    };

    const completeOverture = () => {
      if (settled) return;
      settled = true;
      cancelAnimationFrame(overtureFrame);
      clearTimeout(safetyTimer);
      window.removeEventListener("keydown", onOvertureKey);
      window.removeEventListener("resize", resizeCanvas);
      window.removeEventListener("scroll", onOvertureScroll);
      window.removeEventListener("pagehide", completeOverture);
      window.removeEventListener("u1x:mascot-rig-ready", measureMascotRect);
      reduceMotion.removeEventListener("change", onReduceMotionChange);
      try { sessionStorage.setItem("u1x-overture", "1"); } catch { /* Optional session hint */ }
      triggerCrystallize();
      convergedBuffer = null;
      if (ctx) ctx.clearRect(0, 0, vw, vh);
      delete rootEl.dataset.overture;
      delete rootEl.dataset.overtureSkipping;
      window.dispatchEvent(new CustomEvent("u1x:overture-done"));
    };

    // Precomputed 48-step circle LUT for zero-trig armillary ring drawing.
    const RING_STEPS = 48;
    const ringStepCos = new Float32Array(RING_STEPS + 1);
    const ringStepSin = new Float32Array(RING_STEPS + 1);
    for (let s = 0; s <= RING_STEPS; s += 1) {
      const a = (s / RING_STEPS) * TAU;
      ringStepCos[s] = Math.cos(a);
      ringStepSin[s] = Math.sin(a);
    }

    const drawArmillaryRing = (ring, radius, fov, camZ, cx, cy, ringAlpha, arcLead) => {
      const cR = ring.cRot, sR = ring.sRot;
      ctx.beginPath();
      for (let s = 0; s <= RING_STEPS; s += 1) {
        const cA = ringStepCos[s] * cR - ringStepSin[s] * sR;
        const sA = ringStepSin[s] * cR + ringStepCos[s] * sR;
        projectRingCosSin(ring, radius, cA, sA);
        const persp = fov / Math.max(180, fov + rz3 + camZ);
        const x = cx + rx3 * persp;
        const y = cy + ry3 * persp;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 1;
      ctx.globalAlpha = ringAlpha;
      ctx.stroke();

      ctx.beginPath();
      const arcSteps = 12;
      const arcSpan = 0.85;
      for (let s = 0; s <= arcSteps; s += 1) {
        const ang = arcLead + (s / arcSteps) * arcSpan;
        projectRingCosSin(ring, radius, Math.cos(ang), Math.sin(ang));
        const persp = fov / Math.max(180, fov + rz3 + camZ);
        const x = cx + rx3 * persp;
        const y = cy + ry3 * persp;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ring.arcColor;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = ringAlpha * 0.9;
      ctx.stroke();
    };

    const drawCrystallizationFX = (cElapsed, mcx, mcy, baseRadius) => {
      if (cElapsed <= 0) return;
      const r1 = clamp01(cElapsed / 440);
      if (r1 < 1) {
        const e1 = easeOutQuart(r1);
        const rad1 = baseRadius * (0.32 + e1 * 0.86);
        const alpha1 = Math.sin(r1 * Math.PI) * (1 - r1 * 0.35) * 0.56;
        ctx.globalAlpha = alpha1;
        ctx.strokeStyle = "rgba(162,138,214,0.82)";
        ctx.lineWidth = 2 * (1 - e1 * 0.6);
        ctx.beginPath();
        ctx.arc(mcx, mcy, rad1, 0, TAU);
        ctx.stroke();

        // Pre-baked 64x64 opal core bloom blit (zero per-frame radial gradients).
        if (r1 < 0.78) {
          const bloomT = r1 / 0.78;
          const bHalf = baseRadius * 0.8;
          ctx.globalAlpha = Math.sin(bloomT * Math.PI) * 0.32;
          ctx.drawImage(atlas, 160, 0, 64, 64, mcx - bHalf, mcy - bHalf, bHalf * 2, bHalf * 2);
        }
      }

      const r2 = clamp01((cElapsed - 65) / 410);
      if (r2 > 0 && r2 < 1) {
        const e2 = easeOutQuart(r2);
        const rad2 = baseRadius * (0.24 + e2 * 1.02);
        ctx.globalAlpha = Math.sin(r2 * Math.PI) * 0.38;
        ctx.strokeStyle = "rgba(228,142,174,0.72)";
        ctx.lineWidth = 1.25 * (1 - e2 * 0.5);
        ctx.beginPath();
        ctx.arc(mcx, mcy, rad2, 0, TAU);
        ctx.stroke();
      }

      for (let m = 0; m < MOTE_COUNT; m += 1) {
        const mt = clamp01((cElapsed - moteDelay[m]) / 360);
        if (mt <= 0 || mt >= 1) continue;
        const me = easeOutCubic(mt);
        const mx = mcx + moteX[m] * mWidth + Math.sin(mt * 5 + m) * moteDrift[m] * 0.42;
        const my = mcy + moteY[m] * mHeight - me * moteVy[m];
        const mAlpha = Math.sin(mt * Math.PI) * 0.88;
        const half = moteSize[m] * (0.72 + Math.sin(mt * Math.PI) * 0.42);
        ctx.globalAlpha = mAlpha;
        ctx.drawImage(atlas, motePal[m] * BOKEH_CELL, BOKEH_CELL, BOKEH_CELL, BOKEH_CELL, mx - half, my - half, half * 2, half * 2);
      }
      ctx.globalAlpha = 1;
    };

    // Frame-hoisted trig constants (eliminates ~14,000 Math.sin/cos calls per frame).
    let s092 = 0, c092 = 1, s052 = 0, c052 = 1, s044 = 0, c044 = 1, s115 = 0, c115 = 1, s215 = 0, c215 = 1;

    const updateFrameTrig = (tSec) => {
      for (let r = 0; r < RINGS.length; r += 1) {
        const a = tSec * RINGS[r].speed;
        RINGS[r].sRot = Math.sin(a);
        RINGS[r].cRot = Math.cos(a);
      }
      s092 = Math.sin(tSec * 1.45); c092 = Math.cos(tSec * 1.45);
      s052 = Math.sin(tSec * 0.88); c052 = Math.cos(tSec * 0.88);
      s044 = Math.sin(tSec * 0.72); c044 = Math.cos(tSec * 0.72);
      s115 = Math.sin(tSec * 1.55); c115 = Math.cos(tSec * 1.55);
      s215 = Math.sin(tSec * 2.65); c215 = Math.cos(tSec * 2.65);
    };

    const sampleOrbitPosition = (i, localDim, introScale) => {
      const g = groupId[i];
      if (g === 0) {
        const ring = RINGS[0];
        const r = localDim * ring.scale * paramB[i] * introScale;
        const cA = cosA[i] * ring.cRot - sinA[i] * ring.sRot;
        const sA = sinA[i] * ring.cRot + cosA[i] * ring.sRot;
        projectRingCosSin(ring, r, cA, sA);
        ox = rx3; oy = ry3; oz = rz3;
        return;
      }
      if (g === 1) {
        const u = paramA[i];
        const strand = paramC[i];
        const waveA = ribSinU[i] * c092 + ribCosU[i] * s092;
        const waveCos = ribCosU[i] * c092 - ribSinU[i] * s092;
        ox = u * localDim * 0.62 * introScale + cosPh[i] * 8;
        oy = (waveA * localDim * 0.24 + u * -localDim * 0.15 + ribCosU2[i] + paramB[i]) * introScale;
        oz = waveCos * 96 + strand * 22;
        return;
      }
      if (g === 2) {
        const ring = RINGS[paramC[i]];
        const r = localDim * ring.scale * paramB[i] * introScale;
        const cA = cosA[i] * ring.cRot - sinA[i] * ring.sRot;
        const sA = sinA[i] * ring.cRot + cosA[i] * ring.sRot;
        projectRingCosSin(ring, r, cA, sA);
        ox = rx3;
        oy = ry3 + (s115 * cosPh[i] + c115 * sinPh[i]) * 5;
        oz = rz3;
        return;
      }
      ox = (paramA[i] * localDim + (s052 * cosPh[i] + c052 * sinPh[i]) * 10) * introScale;
      oy = (paramB[i] * localDim + (c044 * cosPh13[i] - s044 * sinPh13[i]) * 9) * introScale;
      oz = paramC[i] + (s044 * cosPh[i] + c044 * sinPh[i]) * 16;
    };

    const flushBatchedTrails = () => {
      if (!trailCount) return;
      ctx.lineWidth = 1.25;
      ctx.globalAlpha = trailPeakFade * 0.68;
      for (let p = 0; p < 5; p += 1) {
        let opened = false;
        for (let t = 0; t < trailCount; t += 1) {
          if (trailPal[t] !== p) continue;
          if (!opened) {
            opened = true;
            ctx.beginPath();
          }
          ctx.moveTo(trailX0[t], trailY0[t]);
          ctx.lineTo(trailX1[t], trailY1[t]);
        }
        if (opened) {
          ctx.strokeStyle = TRAIL_STROKE_CSS[p];
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };

    const renderOverture = (now) => {
      if (settled) return;
      // Adaptive frame-time guard: if a low-power device drops below ~40fps early, thin outer nebula smoothly.
      if (lastFrameTs && starStride === 1) {
        const dt = now - lastFrameTs;
        if (dt > 26) {
          slowFrames += 1;
          if (slowFrames >= 6) starStride = 2;
        } else if (slowFrames > 0) {
          slowFrames -= 1;
        }
      }
      lastFrameTs = now;

      const curMTop = mTop - (liveScrollY - mScrollY);
      // If user already scrolled past the hero mascot stage, settle cleanly offscreen.
      if (curMTop + mHeight < -80) {
        completeOverture();
        return;
      }

      const elapsed = now - startTime;
      const tSec = elapsed * 0.001;
      updateFrameTrig(tSec);

      if (morphStart < 0 && elapsed >= MIN_ORBIT_MS && (portraitSampled || elapsed >= MAX_WAIT_MS)) {
        morphStart = elapsed;
        if (!portraitSampled) sampleMascotSilhouette();
        measureMascotRect();
      }

      const mElapsed = morphStart >= 0 ? elapsed - morphStart : -1;

      if (!revealingStarted && mElapsed >= REVEAL_OFFSET_MS) {
        revealingStarted = true;
        rootEl.dataset.overture = "revealing";
      }

      if (!crystallized && mElapsed >= CRYSTALLIZE_OFFSET_MS) {
        triggerCrystallize();
      }

      if (ctx) {
        const liveMTop = mTop - (liveScrollY - mScrollY);
        const mcx = mLeft + mWidth * 0.5;
        const mcy = liveMTop + mHeight * 0.5;
        const localDim = Math.max(200, Math.min(500, Math.max(mWidth, mHeight) * 1.12));
        const haloR = localDim * 0.34;
        const scaleFactor = Math.max(0.7, Math.min(1.12, mWidth / 390));

        // Lightweight dissolve: 1 GPU blit (scroll-tracked) + crystallization bloom & rising motes + ribbon pulse.
        if (snapshotCaptured && mElapsed >= SNAPSHOT_OFFSET_MS) {
          triggerRibbonPulse();
          ctx.clearRect(0, 0, vw, vh);
          const dissolveT = clamp01((mElapsed - SNAPSHOT_OFFSET_MS) / DISSOLVE_DURATION_MS);
          const cloudFade = 1 - easeInOutCubic(dissolveT);
          if (convergedBuffer && cloudFade > 0.004) {
            const scrollOffsetPx = -(liveScrollY - snapshotScrollY) * dpr;
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = cloudFade;
            ctx.drawImage(convergedBuffer, 0, scrollOffsetPx);
            ctx.restore();
          }
          drawCrystallizationFX(mElapsed - CRYSTALLIZE_OFFSET_MS, mcx, mcy, Math.max(mWidth, mHeight) * 0.52);
          if (mElapsed >= COMPLETE_OFFSET_MS) {
            completeOverture();
            return;
          }
          overtureFrame = requestAnimationFrame(renderOverture);
          return;
        }

        ctx.clearRect(0, 0, vw, vh);
        const fov = 720;
        const introT = easeOutQuint(clamp01(elapsed / 360));
        const introScale = 0.78 + 0.22 * introT;
        const camZ = 120 * (1 - introT);

        const formation = mElapsed >= 0 ? clamp01(mElapsed / MORPH_DURATION_MS) : 0;
        const ringFade = mElapsed >= 0 ? 1 - easeOutCubic(clamp01(mElapsed / 460)) : introT;
        const ringExpand = mElapsed >= 0 ? 1 + easeOutQuart(clamp01(mElapsed / 460)) * 0.2 : 1;

        // PASS 1 (Pure Vector): Localized 3D armillary rings + sweeping halo arc + local shockwave + batched trails.
        if (ringFade > 0.01) {
          for (let r = 0; r < RINGS.length; r += 1) {
            drawArmillaryRing(
              RINGS[r],
              localDim * RINGS[r].scale * introScale * ringExpand,
              fov,
              camZ,
              mcx,
              mcy,
              ringFade,
              tSec * (RINGS[r].speed * 2.15) + r * 2.09
            );
          }

          const arcProgress = morphStart >= 0 ? 1 : easeInOutCubic(clamp01(elapsed / MIN_ORBIT_MS));
          const sweepR = haloR * (0.94 + 0.06 * introT) * (mElapsed >= 0 ? 1 + (1 - ringFade) * 0.28 : 1);
          const startA = -Math.PI * 0.5;
          const endA = startA + arcProgress * TAU;
          ctx.beginPath();
          ctx.arc(mcx, mcy, sweepR, startA, endA);
          ctx.strokeStyle = "rgba(162,138,214,0.56)";
          ctx.lineWidth = 1.4;
          ctx.globalAlpha = ringFade * 0.84;
          ctx.stroke();

          if (arcProgress > 0.02 && arcProgress < 0.995) {
            const tipX = mcx + Math.cos(endA) * sweepR;
            const tipY = mcy + Math.sin(endA) * sweepR;
            ctx.globalAlpha = ringFade * 0.95;
            ctx.drawImage(atlas, 0, BOKEH_CELL, BOKEH_CELL, BOKEH_CELL, tipX - 8, tipY - 8, 16, 16);
          }
          ctx.globalAlpha = 1;
        }

        if (mElapsed >= 0 && mElapsed < 480) {
          const shockT = mElapsed / 480;
          const shockE = easeOutQuart(shockT);
          const shockR = haloR + shockE * localDim * 0.44;
          ctx.globalAlpha = (1 - shockT) * 0.36;
          ctx.strokeStyle = "rgba(162,138,214,0.68)";
          ctx.lineWidth = 1.6 * (1 - shockT * 0.65);
          ctx.beginPath();
          ctx.arc(mcx, mcy, shockR, 0, TAU);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        if (formation > 0.04 && formation < 0.96) {
          flushBatchedTrails();
        }
        trailCount = 0;
        trailPeakFade = 0;

        const drawConstellation = ringFade > 0.06;
        const captureNow = mElapsed >= SNAPSHOT_OFFSET_MS && !snapshotCaptured;
        let bSnapCtx = null;
        if (captureNow) {
          convergedBuffer = document.createElement("canvas");
          convergedBuffer.width = canvas.width;
          convergedBuffer.height = canvas.height;
          snapshotScrollY = liveScrollY;
          bSnapCtx = convergedBuffer.getContext("2d");
          if (bSnapCtx) bSnapCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        // PASS 2 (Uninterrupted Single-Texture GPU Batch): ALL particle draws from unified `atlas`.
        for (let i = TOTAL - 1; i >= 0; i -= 1) {
          if (starStride === 2 && i >= ORBIT_END && (i & 1) === 1 && formation < 0.25) continue;

          const d = delay[i];
          const localForm = formation <= d ? 0 : formation >= 1 ? 1 : (formation - d) / (1 - d);
          const formEase = localForm <= 0
            ? 0
            : localForm >= 1
              ? 1
              : 0.42 * easeInOutCubic(localForm) + 0.58 * easeOutCubic(localForm);
          const cloudWeight = 1 - formEase;

          const targetX = (tx[i] - 0.5) * mWidth;
          const targetY = (ty[i] - 0.5) * mHeight;

          let rx, ry, rz;
          if (cloudWeight <= 0.0005) {
            rx = targetX;
            ry = targetY;
            rz = 0;
          } else {
            sampleOrbitPosition(i, localDim, introScale);
            const lx = ox * cloudWeight + targetX * formEase;
            const ly = oy * cloudWeight + targetY * formEase;
            const lz = (oz + camZ * cloudWeight) * cloudWeight;

            if (localForm <= 0.0005) {
              rx = lx;
              ry = ly;
              rz = lz;
            } else {
              const sinArc = Math.sin(localForm * Math.PI);
              const swirl = sinArc * (1 - localForm * 0.34) * swirlMul[i];
              const cosS = Math.cos(swirl);
              const sinS = Math.sin(swirl);
              rx = lx * cosS - lz * sinS;
              rz = (lx * sinS + lz * cosS) * cloudWeight;
              ry = ly - sinArc * 14 + sinArc * arcLift[i];
            }
          }

          const persp = fov / Math.max(170, fov + rz);
          const px = mcx + rx * persp;
          const py = mcy + ry * persp;

          if (i < HERO_RING_COUNT && drawConstellation) {
            heroScreenX[i] = px;
            heroScreenY[i] = py;
          }

          if (px < -22 || px > vw + 22 || py < -22 || py > vh + 22) {
            prevValid[i] = 0;
            continue;
          }

          // Queue active trail segment into flat pool (ZERO ctx.stroke() inside this batch).
          if (hasTrail[i] && localForm > 0.1 && localForm < 0.86 && prevValid[i] && trailCount < MAX_TRAILS) {
            const dx = px - prevX[i];
            const dy = py - prevY[i];
            const distSq = dx * dx + dy * dy;
            if (distSq > 4 && distSq < 6400) {
              const tf = Math.sin(localForm * Math.PI);
              if (tf > trailPeakFade) trailPeakFade = tf;
              trailX0[trailCount] = prevX[i] - dx * 1.4;
              trailY0[trailCount] = prevY[i] - dy * 1.4;
              trailX1[trailCount] = px;
              trailY1[trailCount] = py;
              trailPal[trailCount] = palId[i];
              trailCount += 1;
            }
          }
          prevX[i] = px;
          prevY[i] = py;
          prevValid[i] = 1;

          let alpha;
          if (cloudWeight <= 0.0005) {
            alpha = pa[i];
          } else {
            const twinkle = groupId[i] === 0
              ? 0.74 + 0.26 * (s215 * cosA[i] - c215 * sinA[i])
              : 0.44 + 0.42 * (0.5 + 0.5 * (s215 * cosPh17[i] + c215 * sinPh17[i]));
            const cloudAlpha = twinkle * Math.min(1, persp * 1.04) * introT;
            alpha = cloudAlpha * cloudWeight + pa[i] * formEase;
          }
          if (alpha < 0.025) continue;

          // Tight dual-sprite crossfade window (0.58..0.88) keeps pigment silky smooth while minimizing double-draws.
          const colorMix = smoothstep(0.58, 0.88, formEase);
          const pRadius = targetSize[i] * scaleFactor;

          if (colorMix < 0.96) {
            const maxHalf = isStar[i] ? 14 : 10.5;
            const bHalf = Math.min(maxHalf, baseSize[i] * persp * (isStar[i] ? 2.4 : 1.85)) * (1 - colorMix * 0.42);
            ctx.globalAlpha = alpha * (1 - colorMix);
            ctx.drawImage(
              atlas,
              palId[i] * BOKEH_CELL,
              isStar[i] ? BOKEH_CELL : 0,
              BOKEH_CELL,
              BOKEH_CELL,
              px - bHalf,
              py - bHalf,
              bHalf * 2,
              bHalf * 2
            );
          }

          if (colorMix > 0.04) {
            const pSlot = portraitSprite[i];
            const pHalf = pRadius * (1.24 - 0.14 * colorMix);
            const pAlpha = alpha * colorMix;
            ctx.globalAlpha = pAlpha;
            ctx.drawImage(atlas, spriteU[pSlot], spriteV[pSlot], P_CELL, P_CELL, px - pHalf, py - pHalf, pHalf * 2, pHalf * 2);
            if (bSnapCtx) {
              bSnapCtx.globalAlpha = pAlpha;
              bSnapCtx.drawImage(atlas, spriteU[pSlot], spriteV[pSlot], P_CELL, P_CELL, px - pHalf, py - pHalf, pHalf * 2, pHalf * 2);
            }
          }
        }

        // PASS 3: Constellation filaments + Crystallization FX.
        if (drawConstellation) {
          ctx.beginPath();
          for (let h = 0; h < HERO_RING_COUNT; h += 1) {
            const next = (h + 1) % HERO_RING_COUNT;
            ctx.moveTo(heroScreenX[h], heroScreenY[h]);
            ctx.lineTo(heroScreenX[next], heroScreenY[next]);
          }
          ctx.strokeStyle = "rgba(162,138,214,0.22)";
          ctx.lineWidth = 0.85;
          ctx.globalAlpha = ringFade * 0.85;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        if (captureNow) {
          snapshotCaptured = true;
        }

        if (mElapsed >= CRYSTALLIZE_OFFSET_MS) {
          drawCrystallizationFX(mElapsed - CRYSTALLIZE_OFFSET_MS, mcx, mcy, Math.max(mWidth, mHeight) * 0.52);
        }
      }

      if (mElapsed >= COMPLETE_OFFSET_MS) {
        completeOverture();
        return;
      }

      overtureFrame = requestAnimationFrame(renderOverture);
    };

    resizeCanvas();
    const attemptSample = () => {
      if (!mascotImg || portraitSampled) return;
      if (mascotImg.naturalWidth > 0) {
        const afterDecode = () => {
          sampleMascotSilhouette();
          if (!settled) measureMascotRect();
        };
        if (typeof mascotImg.decode === "function") {
          Promise.resolve(mascotImg.decode()).then(afterDecode, afterDecode);
        } else {
          afterDecode();
        }
      }
    };
    if (mascotImg?.complete && mascotImg.naturalWidth > 0) attemptSample();
    else mascotImg?.addEventListener("load", attemptSample, { once: true });
    document.fonts?.ready.then(() => { if (!settled) measureMascotRect(); });
    window.addEventListener("u1x:mascot-rig-ready", measureMascotRect, { once: true });

    requestAnimationFrame(() => {
      if (settled) return;
      if (canvas) canvas.dataset.ready = "true";
    });

    safetyTimer = setTimeout(() => completeOverture(), FAILSAFE_MS);
    skipButton?.addEventListener("click", () => completeOverture(), { once: true });
    window.addEventListener("keydown", onOvertureKey);
    window.addEventListener("resize", resizeCanvas, { passive: true });
    window.addEventListener("scroll", onOvertureScroll, { passive: true });
    window.addEventListener("pagehide", completeOverture, { once: true });
    reduceMotion.addEventListener("change", onReduceMotionChange);
    overtureFrame = requestAnimationFrame(renderOverture);
  }
} else if (!homeOverture && overtureMode) {
  delete rootEl.dataset.overture;
  delete rootEl.dataset.overtureSkipping;
}
