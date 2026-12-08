// Hero Optical Molecular Lattice & Folding Energy Landscape Stage (loaded exclusively on page-home).
// Completely ribbon-free: dual counter-rotating 3D geodesic crystal lattice + inner octahedron core,
// breathing protein-folding energy iso-contours with gliding caustic light arcs, floating 3D prisms,
// molecular embedding constellation with traveling signal pulses, pointer caustic probe, and click waves.
const heroLab = document.querySelector("[data-glass-lab]");
const canvas = heroLab?.querySelector("[data-hero-canvas]");

if (heroLab && canvas) {
  const ctx = canvas.getContext("2d", { alpha: true });
  const mascotBtn = heroLab.querySelector("[data-hero-remix]");
  const mascotImg = heroLab.querySelector("[data-hero-mascot-art]");
  const motionToggle = heroLab.querySelector("[data-hero-motion-toggle]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  if (ctx) {
    const TAU = Math.PI * 2;
    const MAX_WAVES = 6;
    const MAX_MOTES = 32;

    // Low-saturation sunlit pastel quartet harmonics (blush, sky, mint, lavender).
    const HARMONIES = [
      {
        id: "celadon",
        name: "Celadon Lattice",
        primary: [110, 174, 142],   // celadon mint
        secondary: [114, 170, 210], // cerulean sky
        tertiary: [158, 138, 208],  // wisteria lavender
        warm: [220, 152, 178],      // blush rose
        contour: [108, 166, 140],
        bond: [122, 162, 194]
      },
      {
        id: "cerulean",
        name: "Cerulean Field",
        primary: [108, 166, 208],
        secondary: [156, 138, 208],
        tertiary: [220, 154, 180],
        warm: [114, 178, 148],
        contour: [104, 158, 198],
        bond: [144, 136, 198]
      },
      {
        id: "wisteria",
        name: "Wisteria Prism",
        primary: [152, 132, 204],
        secondary: [220, 154, 180],
        tertiary: [112, 168, 208],
        warm: [116, 178, 148],
        contour: [144, 126, 192],
        bond: [192, 140, 172]
      },
      {
        id: "blush",
        name: "Blush Catalyst",
        primary: [216, 148, 176],
        secondary: [156, 138, 206],
        tertiary: [114, 176, 146],
        warm: [112, 170, 210],
        contour: [190, 130, 156],
        bond: [138, 156, 196]
      }
    ];

    const cloneRgb = (c) => [c[0], c[1], c[2]];
    const cur = {
      primary: cloneRgb(HARMONIES[0].primary),
      secondary: cloneRgb(HARMONIES[0].secondary),
      tertiary: cloneRgb(HARMONIES[0].tertiary),
      warm: cloneRgb(HARMONIES[0].warm),
      contour: cloneRgb(HARMONIES[0].contour),
      bond: cloneRgb(HARMONIES[0].bond)
    };
    let harmonyIdx = 0;

    const lerpRgb = (dst, src, f) => {
      dst[0] += (src[0] - dst[0]) * f;
      dst[1] += (src[1] - dst[1]) * f;
      dst[2] += (src[2] - dst[2]) * f;
    };
    const rgba = (rgb, a) => `rgba(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])},${a.toFixed(3)})`;
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    // Unified 256x64 pre-baked optical sprite atlas (5 refractive glass pearls + 5 starlights + 1 caustic halo).
    const SPRITE_COLORS = [
      [118, 182, 150],
      [116, 174, 216],
      [160, 140, 212],
      [224, 158, 186],
      [252, 249, 252]
    ];
    const CELL = 32;
    const atlas = document.createElement("canvas");
    atlas.width = 256;
    atlas.height = 64;
    const actx = atlas.getContext("2d");
    if (actx) {
      SPRITE_COLORS.forEach(([r, g, b], idx) => {
        const cx = idx * CELL + 16;
        // Row 0: Refractive optical glass droplet / molecular node.
        const cy = 16;
        const g1 = actx.createRadialGradient(cx - 2.6, cy - 2.6, 0.8, cx, cy, 13.5);
        g1.addColorStop(0, "rgba(255,255,255,0.98)");
        g1.addColorStop(0.28, `rgba(${r},${g},${b},0.72)`);
        g1.addColorStop(0.64, `rgba(${r},${g},${b},0.28)`);
        g1.addColorStop(0.84, `rgba(${r},${g},${b},0.56)`);
        g1.addColorStop(1, `rgba(${r},${g},${b},0)`);
        actx.fillStyle = g1;
        actx.beginPath();
        actx.arc(cx, cy, 13.5, 0, TAU);
        actx.fill();
        actx.strokeStyle = "rgba(255,255,255,0.88)";
        actx.lineWidth = 0.95;
        actx.beginPath();
        actx.arc(cx, cy, 9.4, 0, TAU);
        actx.stroke();
        actx.fillStyle = "rgba(255,255,255,0.97)";
        actx.beginPath();
        actx.arc(cx - 3.1, cy - 3.1, 2.2, 0, TAU);
        actx.fill();

        // Row 1: Crisp 4-point optical prism starlight.
        const sy = 48;
        const g2 = actx.createRadialGradient(cx, sy, 0.5, cx, sy, 14.5);
        g2.addColorStop(0, "rgba(255,255,255,0.98)");
        g2.addColorStop(0.35, `rgba(${r},${g},${b},0.58)`);
        g2.addColorStop(1, `rgba(${r},${g},${b},0)`);
        actx.fillStyle = g2;
        actx.beginPath();
        actx.arc(cx, sy, 14.5, 0, TAU);
        actx.fill();
        actx.fillStyle = "rgba(255,255,255,0.98)";
        actx.beginPath();
        actx.moveTo(cx, sy - 13);
        actx.quadraticCurveTo(cx + 1.4, sy - 1.4, cx + 13, sy);
        actx.quadraticCurveTo(cx + 1.4, sy + 1.4, cx, sy + 13);
        actx.quadraticCurveTo(cx - 1.4, sy + 1.4, cx - 13, sy);
        actx.quadraticCurveTo(cx - 1.4, sy - 1.4, cx, sy - 13);
        actx.closePath();
        actx.fill();
      });

      // Soft 64x64 optical caustic halo at x=160..223, y=0..63.
      const g3 = actx.createRadialGradient(192, 32, 1, 192, 32, 31);
      g3.addColorStop(0, "rgba(255,255,255,0.92)");
      g3.addColorStop(0.4, "rgba(214,234,248,0.48)");
      g3.addColorStop(0.74, "rgba(226,216,246,0.2)");
      g3.addColorStop(1, "rgba(248,220,230,0)");
      actx.fillStyle = g3;
      actx.beginPath();
      actx.arc(192, 32, 31, 0, TAU);
      actx.fill();
    }

    let seed = 0x3f7054;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Outer 3D icosahedron geodesic lattice (12 vertices, 30 edges, 20 triangular glass facets).
    const PHI = (1 + Math.sqrt(5)) / 2;
    const rawVerts = [
      [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
      [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
      [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]
    ].map(([x, y, z]) => {
      const len = Math.hypot(x, y, z);
      return [x / len, y / len, z / len];
    });

    const ICO_FACES = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
    ];

    const edgeSet = new Set();
    const ICO_EDGES = [];
    ICO_FACES.forEach(([a, b, c]) => {
      [[a, b], [b, c], [c, a]].forEach(([u, v]) => {
        const key = u < v ? `${u}-${v}` : `${v}-${u}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          ICO_EDGES.push([u, v]);
        }
      });
    });

    // Octahedral prism geometry (used both as counter-rotating inner crystal core & floating prisms).
    const OCTA_VERTS = [
      [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]
    ];
    const OCTA_FACES = [
      [0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2],
      [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5]
    ];
    const OCTA_EDGES = [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 4], [4, 3], [3, 5], [5, 2]
    ];

    // 3D aromatic molecular hex-ring geometry floating in the central optical corridor.
    const HEX_RING_VERTS = Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * TAU;
      return [Math.cos(a), Math.sin(a), (i % 2 === 0 ? 0.14 : -0.14)];
    });
    const HEX_RING_EDGES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 3], [1, 4], [2, 5]];

    // Floating 3D optical glass crystals carefully placed in open daylight negative space.
    const FLOATING_CRYSTALS = [
      { nx: 0.47, ny: 0.24, radius: 34, rx: 0.45, ry: 0.25, sx: 0.26, sy: 0.36, bobAmp: 10, bobPhase: 0.4, colorKey: "primary", depth: 0.92 },
      { nx: 0.92, ny: 0.22, radius: 27, rx: 1.1, ry: 0.8, sx: -0.34, sy: 0.28, bobAmp: 11, bobPhase: 2.1, colorKey: "tertiary", depth: 0.82 },
      { nx: 0.54, ny: 0.78, radius: 26, rx: 0.72, ry: 1.4, sx: 0.3, sy: -0.32, bobAmp: 9, bobPhase: 3.9, colorKey: "warm", depth: 0.86 },
      { nx: 0.06, ny: 0.21, radius: 23, rx: 1.55, ry: 0.55, sx: -0.24, sy: -0.3, bobAmp: 8, bobPhase: 5.1, colorKey: "secondary", depth: 0.68 }
    ];

    // Molecular embedding constellation nodes (drifting glass droplets + ephemeral proximity bonds).
    const NODE_COUNT = 38;
    const nodes = Array.from({ length: NODE_COUNT }, (_, idx) => {
      const cluster = idx % 3;
      let bx, by;
      if (cluster === 0) {
        const ang = (idx / NODE_COUNT) * TAU * 2.4 + rand() * 0.7;
        const rad = 0.15 + rand() * 0.25;
        bx = 0.73 + Math.cos(ang) * rad * 0.88;
        by = 0.5 + Math.sin(ang) * rad * 1.08;
      } else if (cluster === 1) {
        bx = 0.35 + rand() * 0.36;
        by = 0.12 + rand() * 0.78;
      } else {
        bx = 0.03 + rand() * 0.38;
        by = 0.48 + rand() * 0.44;
      }
      return {
        bx: clamp(bx, 0.03, 0.97),
        by: clamp(by, 0.08, 0.93),
        ampX: 14 + rand() * 24,
        ampY: 12 + rand() * 22,
        speedX: (0.24 + rand() * 0.28) * (idx % 2 ? 1 : -1),
        speedY: (0.2 + rand() * 0.26) * (idx % 3 ? -1 : 1),
        phase: rand() * TAU,
        depth: 0.4 + rand() * 0.6,
        radius: 5.2 + rand() * 7.8,
        palIdx: idx % 4,
        isStar: idx % 5 === 0,
        x: 0,
        y: 0,
        ox: 0,
        oy: 0,
        vx: 0,
        vy: 0
      };
    });

    // Traveling optical signal packets hopping cleanly along geodesic lattice bonds.
    const latticePulses = Array.from({ length: 8 }, (_, idx) => ({
      edgeIdx: (idx * 4) % ICO_EDGES.length,
      t: idx / 8,
      speed: 0.42 + (idx % 3) * 0.12,
      dir: idx % 2 === 0 ? 1 : -1,
      palIdx: idx % 4
    }));

    const waves = [];
    const motes = [];

    const projX = new Float32Array(rawVerts.length);
    const projY = new Float32Array(rawVerts.length);
    const projZ = new Float32Array(rawVerts.length);
    const faceOrder = ICO_FACES.map((_, idx) => ({ idx, z: 0 }));

    // Reusable contour polyline ring buffer for caustic light arcs.
    const CONTOUR_STEPS = 72;
    const contourAngles = Array.from({ length: CONTOUR_STEPS + 1 }, (_, step) => {
      const angle = (step / CONTOUR_STEPS) * TAU;
      return {
        cos: Math.cos(angle), sin: Math.sin(angle),
        cos2: Math.cos(angle * 2), sin2: Math.sin(angle * 2),
        cos3: Math.cos(angle * 3), sin3: Math.sin(angle * 3)
      };
    });
    const contourPtsX = new Float32Array(CONTOUR_STEPS + 1);
    const contourPtsY = new Float32Array(CONTOUR_STEPS + 1);

    let width = 1280;
    let height = 740;
    let dpr = 1;
    let stageBounds = { left: 0, top: 0, width: 1280, height: 740 };
    let mascotAnchor = { x: 0.74, y: 0.52, r: 215 };
    let scrollTarget = 0;
    let smoothScroll = 0;

    const pointer = {
      active: false,
      tx: 0,
      ty: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      energy: 0
    };

    let rafId = 0;
    let lastTs = 0;
    let simTime = 2.6;
    let inView = true;
    let pageActive = true;
    let userPaused = false;
    let exciteEnergy = 0;

    const isAnimating = () => !reduceMotion.matches && !userPaused && inView && pageActive && !document.hidden;

    const syncToggleUi = () => {
      if (!motionToggle) return;
      if (reduceMotion.matches) {
        motionToggle.hidden = true;
        return;
      }
      motionToggle.hidden = false;
      motionToggle.dataset.motionPaused = String(userPaused);
      motionToggle.setAttribute("aria-label", userPaused ? "Play background animation" : "Pause background animation");
      motionToggle.title = userPaused ? "Play background animation" : "Pause background animation";
      const labelEl = motionToggle.querySelector("[data-motion-toggle-label]");
      if (labelEl) labelEl.textContent = userPaused ? "Play" : "Pause";
    };

    const updateScrollTarget = () => {
      const denom = Math.max(360, stageBounds.height * 0.85);
      scrollTarget = clamp((window.scrollY - stageBounds.top + 80) / denom, 0, 1);
    };

    const measureLayout = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, Math.round(rect.width || heroLab.clientWidth || window.innerWidth));
      height = Math.max(420, Math.round(rect.height || heroLab.clientHeight || 680));
      stageBounds = { left: rect.left, top: rect.top + window.scrollY, width, height };

      const maxDpr = width * height > 1100000 ? 1.35 : 1.5;
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const bw = Math.round(width * dpr);
      const bh = Math.round(height * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const anchorEl = mascotImg || mascotBtn;
      if (anchorEl) {
        const mRect = anchorEl.getBoundingClientRect();
        if (mRect.width > 40 && mRect.height > 40) {
          mascotAnchor = {
            x: clamp((mRect.left + mRect.width * 0.5 - rect.left) / width, 0.16, 0.88),
            y: clamp((mRect.top + mRect.height * 0.48 - rect.top) / height, 0.18, 0.84),
            r: clamp(Math.max(mRect.width, mRect.height) * 0.64, 138, 258)
          };
        }
      }
      updateScrollTarget();
    };

    // Each small mesh is painted before the next one reuses its projected vertices.
    const smallMeshPoints = OCTA_VERTS.map(() => [0, 0, 0]);
    const projectSmallMesh = (verts, radius, cx, cy, rx, ry, fov, depthOffset = 0) => {
      const sinX = Math.sin(rx), cosX = Math.cos(rx);
      const sinY = Math.sin(ry), cosY = Math.cos(ry);
      for (let i = 0; i < verts.length; i += 1) {
        const [vx, vy, vz] = verts[i];
        const x = vx * radius, y = vy * radius, z = vz * radius;
        const y1 = y * cosX - z * sinX;
        const z1 = y * sinX + z * cosX;
        const x2 = x * cosY + z1 * sinY;
        const z2 = -x * sinY + z1 * cosY;
        const scale = fov / (fov + z2 + depthOffset);
        const point = smallMeshPoints[i];
        point[0] = cx + x2 * scale;
        point[1] = cy + y1 * scale;
        point[2] = z2;
      }
      return smallMeshPoints;
    };

    // Layer 1: Breathing Folding Energy Landscape Iso-Contours + Gliding Specular Caustic Arcs.
    const drawEnergyLandscape = (t, compact, fade) => {
      const cx = mascotAnchor.x * width;
      const cy = mascotAnchor.y * height - smoothScroll * 36;
      const ringCount = compact ? 5 : 7;
      const maxRadius = Math.max(width, height) * (compact ? 0.58 : 0.48);

      const basinGrad = ctx.createRadialGradient(cx, cy, 14, cx, cy, maxRadius * 0.88);
      basinGrad.addColorStop(0, rgba(cur.primary, (0.17 + exciteEnergy * 0.09) * fade));
      basinGrad.addColorStop(0.45, rgba(cur.secondary, 0.095 * fade));
      basinGrad.addColorStop(0.78, rgba(cur.tertiary, 0.045 * fade));
      basinGrad.addColorStop(1, "rgba(255,250,248,0)");
      ctx.fillStyle = basinGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, maxRadius * 0.88, 0, TAU);
      ctx.fill();

      for (let r = 0; r < ringCount; r += 1) {
        const norm = (r + 1) / ringCount;
        const baseR = mascotAnchor.r * 0.54 + norm * (maxRadius - mascotAnchor.r * 0.4);
        const alpha = (1 - norm * 0.65) * (0.34 + exciteEnergy * 0.18) * fade;
        if (alpha < 0.02) continue;

        const ringColor = r % 3 === 0 ? cur.contour : r % 3 === 1 ? cur.secondary : cur.tertiary;
        const aspectY = compact ? 0.88 : 0.78;
        const tiltAngle = -0.22 + Math.sin(t * 0.18 + r * 0.5) * 0.045;
        const cosT = Math.cos(tiltAngle);
        const sinT = Math.sin(tiltAngle);
        const phase3 = t * 0.4 + r * 0.65;
        const phase2 = -t * 0.3 + r * 1.1;
        const cos3 = Math.cos(phase3), sin3 = Math.sin(phase3);
        const cos2 = Math.cos(phase2), sin2 = Math.sin(phase2);
        const breathe = Math.sin(t * 0.6 - norm * 2.8) * (4.5 + exciteEnergy * 11);

        ctx.beginPath();
        for (let s = 0; s <= CONTOUR_STEPS; s += 1) {
          const angle = contourAngles[s];
          const lobe1 = (angle.sin3 * cos3 + angle.cos3 * sin3) * (9 + norm * 16);
          const lobe2 = (angle.cos2 * cos2 - angle.sin2 * sin2) * (5 + norm * 11);
          const rad = baseR + lobe1 + lobe2 + breathe;

          const lx = angle.cos * rad;
          const ly = angle.sin * rad * aspectY;
          let px = cx + lx * cosT - ly * sinT;
          let py = cy + lx * sinT + ly * cosT;

          if (pointer.energy > 0.01) {
            const dx = px - pointer.x;
            const dy = py - pointer.y;
            const dSq = dx * dx + dy * dy;
            const pRad = compact ? 150 : 250;
            if (dSq < pRad * pRad) {
              const dist = Math.sqrt(dSq) + 0.001;
              const pull = Math.exp(-dSq / (pRad * pRad * 0.34)) * pointer.energy * 24;
              px += (dx / dist) * pull;
              py += (dy / dist) * pull;
            }
          }

          for (let w = 0; w < waves.length; w += 1) {
            const sw = waves[w];
            if (sw.age < 0) continue;
            const dx = px - sw.x;
            const dy = py - sw.y;
            const dist = Math.sqrt(dx * dx + dy * dy) + 0.001;
            const band = Math.abs(dist - sw.radius);
            if (band < 75) {
              const bump = Math.cos((band / 75) * Math.PI * 0.5);
              const strength = bump * bump * (1 - sw.progress) * 20;
              px += (dx / dist) * strength;
              py += (dy / dist) * strength;
            }
          }

          contourPtsX[s] = px;
          contourPtsY[s] = py;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle = rgba(ringColor, alpha);
        ctx.lineWidth = r === 0 ? 1.4 : 1.0;
        const dashed = r % 2 === 1;
        if (dashed) ctx.setLineDash([4, 7]);
        ctx.stroke();
        if (dashed) ctx.setLineDash([]);

        // Gliding specular caustic light arc orbiting smoothly along key contour rings.
        if (r === 1 || r === 3 || r === 5) {
          const arcSpan = 11;
          const speed = (r === 3 ? -0.095 : 0.115) * (1 + exciteEnergy * 0.55);
          const headFloat = ((t * speed + r * 0.31) % 1 + 1) % 1;
          const headIdx = Math.floor(headFloat * CONTOUR_STEPS);
          const tailIdx = (headIdx - arcSpan + CONTOUR_STEPS) % CONTOUR_STEPS;
          const x0 = contourPtsX[tailIdx], y0 = contourPtsY[tailIdx];
          const x1 = contourPtsX[headIdx], y1 = contourPtsY[headIdx];
          const arcGrad = ctx.createLinearGradient(x0, y0, x1, y1);
          arcGrad.addColorStop(0, "rgba(255,255,255,0)");
          arcGrad.addColorStop(0.55, rgba(ringColor, Math.min(0.75, alpha * 2.1)));
          arcGrad.addColorStop(1, `rgba(255,255,255,${(0.92 * fade).toFixed(3)})`);

          ctx.beginPath();
          for (let k = 0; k <= arcSpan; k += 1) {
            const idx = (tailIdx + k) % CONTOUR_STEPS;
            if (k === 0) ctx.moveTo(contourPtsX[idx], contourPtsY[idx]);
            else ctx.lineTo(contourPtsX[idx], contourPtsY[idx]);
          }
          ctx.strokeStyle = arcGrad;
          ctx.lineWidth = 2.0;
          ctx.lineCap = "round";
          ctx.stroke();

          // Luminous diamond prism head gliding at the tip of the caustic arc.
          const half = 7.5 + exciteEnergy * 3;
          ctx.globalAlpha = 0.85 * fade;
          ctx.drawImage(atlas, (r % 4) * CELL, CELL, CELL, CELL, x1 - half, y1 - half, half * 2, half * 2);
          ctx.globalAlpha = 1;
        }
      }

      // Crisp optical microscope calibration axes behind the observatory focal well.
      ctx.strokeStyle = rgba(cur.contour, 0.24 * fade);
      ctx.lineWidth = 0.9;
      const span = compact ? 150 : 256;
      ctx.beginPath();
      ctx.moveTo(cx - span, cy);
      ctx.lineTo(cx - span * 0.56, cy);
      ctx.moveTo(cx + span * 0.56, cy);
      ctx.lineTo(cx + span, cy);
      ctx.moveTo(cx, cy - span * 0.72);
      ctx.lineTo(cx, cy - span * 0.42);
      ctx.moveTo(cx, cy + span * 0.42);
      ctx.lineTo(cx, cy + span * 0.72);
      ctx.stroke();
    };

    // Layer 2: Dual Counter-Rotating 3D Molecular Crystal Lattice (Outer Icosahedron + Inner Octahedral Core).
    const drawGeodesicLattice = (t, dt, compact, fade) => {
      const cx = mascotAnchor.x * width;
      const cy = mascotAnchor.y * height - smoothScroll * 44;
      const radius = mascotAnchor.r * (compact ? 0.88 : 0.98) * (1 + exciteEnergy * 0.08);
      const fov = 760;

      const tiltX = pointer.energy * ((pointer.y - cy) / Math.max(1, height)) * 0.46;
      const tiltY = pointer.energy * ((pointer.x - cx) / Math.max(1, width)) * -0.54;
      const rx = 0.36 + t * 0.16 + tiltX;
      const ry = t * 0.23 + tiltY;
      const rz = -0.18 + Math.sin(t * 0.14) * 0.09;

      const sinX = Math.sin(rx), cosX = Math.cos(rx);
      const sinY = Math.sin(ry), cosY = Math.cos(ry);
      const sinZ = Math.sin(rz), cosZ = Math.cos(rz);

      for (let i = 0; i < rawVerts.length; i += 1) {
        const v = rawVerts[i];
        const x = v[0] * radius, y = v[1] * radius, z = v[2] * radius;
        const y1 = y * cosX - z * sinX;
        const z1 = y * sinX + z * cosX;
        const x2 = x * cosY + z1 * sinY;
        const z3 = -x * sinY + z1 * cosY;
        const x3 = x2 * cosZ - y1 * sinZ;
        const y3 = x2 * sinZ + y1 * cosZ;
        const persp = fov / Math.max(200, fov + z3 + 120);
        projX[i] = cx + x3 * persp;
        projY[i] = cy + y3 * persp;
        projZ[i] = z3;
      }

      // Inner counter-rotating translucent octahedral prism core.
      const innerR = radius * 0.56;
      const irx = -rx * 1.15 + 0.4;
      const iry = -ry * 1.35 + 0.7;
      const innerPts = projectSmallMesh(OCTA_VERTS, innerR, cx, cy, irx, iry, fov, 120);
      ctx.beginPath();
      for (let e = 0; e < OCTA_EDGES.length; e += 1) {
        const [u, v] = OCTA_EDGES[e];
        ctx.moveTo(innerPts[u][0], innerPts[u][1]);
        ctx.lineTo(innerPts[v][0], innerPts[v][1]);
      }
      ctx.strokeStyle = rgba(cur.tertiary, (0.22 + exciteEnergy * 0.14) * fade);
      ctx.lineWidth = 0.95;
      ctx.stroke();

      // Depth-sort outer geodesic facets back-to-front.
      for (let f = 0; f < ICO_FACES.length; f += 1) {
        const [a, b, c] = ICO_FACES[f];
        faceOrder[f].idx = f;
        faceOrder[f].z = (projZ[a] + projZ[b] + projZ[c]) / 3;
      }
      faceOrder.sort((u, v) => v.z - u.z);

      for (let k = 0; k < faceOrder.length; k += 1) {
        const fIdx = faceOrder[k].idx;
        const [a, b, c] = ICO_FACES[fIdx];
        const ax = projX[a], ay = projY[a];
        const bx = projX[b], by = projY[b];
        const cx2 = projX[c], cy2 = projY[c];
        const area = (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax);
        const depthNorm = clamp((radius - faceOrder[k].z) / (radius * 2), 0, 1);
        const isFront = area < 0;
        const facetAlpha = (isFront ? 0.085 : 0.032) * (0.48 + depthNorm * 0.52) * (1 + exciteEnergy * 0.65) * fade;
        if (facetAlpha < 0.008) continue;

        const tint = fIdx % 4 === 0 ? cur.primary : fIdx % 4 === 1 ? cur.secondary : fIdx % 4 === 2 ? cur.tertiary : cur.warm;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.lineTo(cx2, cy2);
        ctx.closePath();
        ctx.fillStyle = rgba(tint, facetAlpha);
        ctx.fill();
      }

      // Crisp optical lattice edges (foreground specular bevels gleam bright white-pastel).
      for (let e = 0; e < ICO_EDGES.length; e += 1) {
        const [u, v] = ICO_EDGES[e];
        const avgZ = (projZ[u] + projZ[v]) * 0.5;
        const depthNorm = clamp((radius - avgZ) / (radius * 2), 0, 1);
        const edgeAlpha = (0.14 + depthNorm * 0.34 + exciteEnergy * 0.16) * fade;
        ctx.beginPath();
        ctx.moveTo(projX[u], projY[u]);
        ctx.lineTo(projX[v], projY[v]);
        ctx.strokeStyle = depthNorm > 0.6
          ? `rgba(255,255,255,${Math.min(0.95, edgeAlpha * 1.4).toFixed(3)})`
          : rgba(cur.bond, edgeAlpha);
        ctx.lineWidth = 0.85 + depthNorm * 0.95;
        ctx.stroke();
      }

      // Glowing signal packets gliding edge-to-edge across the geodesic lattice.
      for (let p = 0; p < latticePulses.length; p += 1) {
        const lp = latticePulses[p];
        if (dt > 0) {
          lp.t += lp.speed * (1 + exciteEnergy * 1.45) * dt;
          if (lp.t >= 1) {
            lp.t -= 1;
            const prevEnd = lp.dir > 0 ? ICO_EDGES[lp.edgeIdx][1] : ICO_EDGES[lp.edgeIdx][0];
            const candidates = [];
            for (let ei = 0; ei < ICO_EDGES.length; ei += 1) {
              if (ei === lp.edgeIdx) continue;
              if (ICO_EDGES[ei][0] === prevEnd || ICO_EDGES[ei][1] === prevEnd) candidates.push(ei);
            }
            if (candidates.length) {
              lp.edgeIdx = candidates[Math.floor(rand() * candidates.length)];
              lp.dir = ICO_EDGES[lp.edgeIdx][0] === prevEnd ? 1 : -1;
            }
          }
        }
        const [a, b] = ICO_EDGES[lp.edgeIdx];
        const u = lp.dir > 0 ? lp.t : 1 - lp.t;
        const px = projX[a] + (projX[b] - projX[a]) * u;
        const py = projY[a] + (projY[b] - projY[a]) * u;
        const pz = projZ[a] + (projZ[b] - projZ[a]) * u;
        const depthNorm = clamp((radius - pz) / (radius * 2), 0, 1);
        const half = (6 + depthNorm * 5) * (1 + exciteEnergy * 0.35);
        ctx.globalAlpha = (0.48 + depthNorm * 0.5) * fade;
        ctx.drawImage(atlas, lp.palIdx * CELL, CELL, CELL, CELL, px - half, py - half, half * 2, half * 2);
      }

      // Translucent glass residue nodes at every geodesic vertex.
      for (let i = 0; i < rawVerts.length; i += 1) {
        const depthNorm = clamp((radius - projZ[i]) / (radius * 2), 0, 1);
        const half = 4.6 + depthNorm * 5.2;
        ctx.globalAlpha = (0.36 + depthNorm * 0.6) * fade;
        ctx.drawImage(atlas, (i % 4) * CELL, 0, CELL, CELL, projX[i] - half, projY[i] - half, half * 2, half * 2);
      }
      ctx.globalAlpha = 1;
    };

    // Layer 3: Floating 3D Translucent Octahedral Optical Prisms & Molecular Hex-Ring Cluster.
    const drawFloatingCrystals = (t, compact, fade) => {
      // Delicate 3D aromatic molecular hex-ring gently rotating in the open central corridor (desktop/tablet).
      if (!compact) {
        const hcx = width * 0.44;
        const hcy = height * 0.62 - smoothScroll * 38 + Math.sin(t * 0.52) * 8;
        const hr = 44;
        const hPts = projectSmallMesh(HEX_RING_VERTS, hr, hcx, hcy, 0.65 + t * 0.22, t * 0.28, 440);
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const pt = hPts[i];
          if (i === 0) ctx.moveTo(pt[0], pt[1]);
          else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.closePath();
        ctx.fillStyle = rgba(cur.secondary, (0.075 + exciteEnergy * 0.05) * fade);
        ctx.fill();

        ctx.beginPath();
        for (let e = 0; e < HEX_RING_EDGES.length; e += 1) {
          const [u, v] = HEX_RING_EDGES[e];
          ctx.moveTo(hPts[u][0], hPts[u][1]);
          ctx.lineTo(hPts[v][0], hPts[v][1]);
        }
        ctx.strokeStyle = rgba(cur.bond, 0.28 * fade);
        ctx.lineWidth = 0.9;
        ctx.stroke();

        for (let i = 0; i < 6; i += 1) {
          ctx.globalAlpha = 0.62 * fade;
          ctx.drawImage(atlas, (i % 4) * CELL, 0, CELL, CELL, hPts[i][0] - 4.5, hPts[i][1] - 4.5, 9, 9);
        }
        ctx.globalAlpha = 1;
      }

      // Faceted 3D octahedral prisms.
      const count = compact ? 3 : FLOATING_CRYSTALS.length;
      for (let c = 0; c < count; c += 1) {
        const cr = FLOATING_CRYSTALS[c];
        let cx = compact && c === 0 ? width * 0.86 : cr.nx * width;
        let cy = (compact && c === 0 ? height * 0.17 : cr.ny * height) + Math.sin(t * 0.68 + cr.bobPhase) * cr.bobAmp - smoothScroll * (30 + cr.depth * 34);

        if (pointer.energy > 0.01) {
          const dx = cx - pointer.x;
          const dy = cy - pointer.y;
          const dist = Math.hypot(dx, dy) + 1;
          if (dist < 230) {
            const push = (1 - dist / 230) * 20 * pointer.energy;
            cx += (dx / dist) * push;
            cy += (dy / dist) * push;
          }
        }

        const rx = cr.rx + t * cr.sx;
        const ry = cr.ry + t * cr.sy;
        const r = cr.radius * (compact ? 0.72 : 1);
        const pts = projectSmallMesh(OCTA_VERTS, r, cx, cy, rx, ry, 420);

        const col = cur[cr.colorKey];
        for (let f = 0; f < OCTA_FACES.length; f += 1) {
          const [a, b, d] = OCTA_FACES[f];
          const p0 = pts[a], p1 = pts[b], p2 = pts[d];
          const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
          if (area >= 0) continue;
          const light = clamp((r - (p0[2] + p1[2] + p2[2]) / 3) / (r * 2), 0.18, 1);
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.lineTo(p2[0], p2[1]);
          ctx.closePath();
          ctx.fillStyle = rgba(col, (0.14 + light * 0.18 + exciteEnergy * 0.1) * fade);
          ctx.fill();
        }

        ctx.beginPath();
        for (let e = 0; e < OCTA_EDGES.length; e += 1) {
          const [u, v] = OCTA_EDGES[e];
          ctx.moveTo(pts[u][0], pts[u][1]);
          ctx.lineTo(pts[v][0], pts[v][1]);
        }
        ctx.strokeStyle = `rgba(255,255,255,${(0.86 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // stroke() preserves the path for the narrower tinted edge.
        ctx.strokeStyle = rgba(col, 0.44 * fade);
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }
    };

    // Layer 4: Molecular Constellation Nodes, Proximity Contact Bonds & Live Pointer Probe Web.
    const drawMolecularConstellation = (t, dt, compact, fade) => {
      const count = compact ? 22 : NODE_COUNT;

      for (let i = 0; i < count; i += 1) {
        const n = nodes[i];
        const homeX = n.bx * width + Math.sin(t * n.speedX + n.phase) * n.ampX;
        const homeY = n.by * height + Math.cos(t * n.speedY + n.phase * 1.3) * n.ampY - smoothScroll * (24 + n.depth * 36);

        if (pointer.energy > 0.01 && dt > 0) {
          const dx = homeX + n.ox - pointer.x;
          const dy = homeY + n.oy - pointer.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < 195 * 195) {
            const dist = Math.sqrt(dSq) + 0.001;
            const f = (1 - dist / 195) * pointer.energy * n.depth;
            n.vx += ((dx / dist) * 38 * f + pointer.vx * 0.8 * f) * dt;
            n.vy += ((dy / dist) * 38 * f + pointer.vy * 0.8 * f) * dt;
          }
        }
        if (dt > 0) {
          n.vx += (-n.ox * 4.8 - n.vx * 3.6) * dt;
          n.vy += (-n.oy * 4.8 - n.vy * 3.6) * dt;
          n.ox += n.vx * dt;
          n.oy += n.vy * dt;
        }

        n.x = homeX + n.ox;
        n.y = homeY + n.oy;
      }

      const linkDist = compact ? 116 : 158;
      const linkDistSq = linkDist * linkDist;
      ctx.lineWidth = 0.9;
      let pulseDrawn = 0;
      for (let i = 0; i < count; i += 1) {
        const a = nodes[i];
        for (let j = i + 1; j < count; j += 1) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > linkDistSq) continue;
          const r = 1 - Math.sqrt(dSq) / linkDist;
          const alpha = r * r * (0.34 + exciteEnergy * 0.16) * fade;
          if (alpha < 0.018) continue;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = rgba(cur.bond, alpha);
          ctx.stroke();

          // Occasional luminous signal pulse gliding across strong proximity contact bonds.
          if (r > 0.35 && pulseDrawn < 5 && (i + j) % 7 === 0) {
            pulseDrawn += 1;
            const u = ((t * 0.55 + (i * 0.19 + j * 0.13)) % 1 + 1) % 1;
            const sx = a.x + (b.x - a.x) * u;
            const sy = a.y + (b.y - a.y) * u;
            ctx.globalAlpha = Math.sin(u * Math.PI) * 0.72 * fade;
            ctx.drawImage(atlas, 4 * CELL, CELL, CELL, CELL, sx - 5.5, sy - 5.5, 11, 11);
            ctx.globalAlpha = 1;
          }
        }

        if (pointer.energy > 0.05) {
          const pdx = a.x - pointer.x;
          const pdy = a.y - pointer.y;
          const pdSq = pdx * pdx + pdy * pdy;
          const pMax = 175;
          if (pdSq < pMax * pMax) {
            const pr = 1 - Math.sqrt(pdSq) / pMax;
            ctx.beginPath();
            ctx.moveTo(pointer.x, pointer.y);
            ctx.lineTo(a.x, a.y);
            ctx.strokeStyle = rgba(cur.primary, pr * pr * 0.38 * pointer.energy * fade);
            ctx.stroke();
          }
        }
      }

      for (let i = 0; i < count; i += 1) {
        const n = nodes[i];
        const pulse = 0.78 + 0.22 * Math.sin(t * 1.6 + n.phase);
        const half = n.radius * (0.76 + n.depth * 0.36);
        ctx.globalAlpha = (0.44 + n.depth * 0.48) * pulse * fade;
        ctx.drawImage(
          atlas,
          n.palIdx * CELL,
          n.isStar ? CELL : 0,
          CELL,
          CELL,
          n.x - half,
          n.y - half,
          half * 2,
          half * 2
        );
      }
      ctx.globalAlpha = 1;
    };

    // Layer 5: Pointer Caustic Glow, Click/Awakening Diffraction Waves & Starlight Motes.
    const drawCausticsAndRipples = (dt, fade) => {
      if (pointer.energy > 0.01) {
        const r = Math.min(width, height) * 0.24;
        ctx.globalAlpha = pointer.energy * 0.34 * fade;
        ctx.drawImage(atlas, 160, 0, 64, 64, pointer.x - r, pointer.y - r, r * 2, r * 2);
        ctx.globalAlpha = 1;
      }

      for (let i = waves.length - 1; i >= 0; i -= 1) {
        const sw = waves[i];
        sw.age += dt;
        if (sw.age < 0) continue;
        sw.progress = clamp(sw.age / sw.duration, 0, 1);
        if (sw.progress >= 1) {
          waves.splice(i, 1);
          continue;
        }
        const e = easeOutQuart(sw.progress);
        sw.radius = sw.startR + e * sw.maxR;
        const alpha = Math.sin(sw.progress * Math.PI) * (1 - sw.progress * 0.34) * sw.opacity;

        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, TAU);
        ctx.strokeStyle = rgba(sw.color, alpha);
        ctx.lineWidth = Math.max(0.85, (1 - e * 0.6) * sw.lineWidth);
        ctx.stroke();

        if (sw.radius > 14) {
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, sw.radius - 4, 0, TAU);
          ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.88).toFixed(3)})`;
          ctx.lineWidth = 0.95;
          ctx.stroke();
        }
      }

      for (let i = motes.length - 1; i >= 0; i -= 1) {
        const m = motes[i];
        m.age += dt;
        if (m.age < 0) continue;
        const p = clamp(m.age / m.duration, 0, 1);
        if (p >= 1) {
          motes.splice(i, 1);
          continue;
        }
        const e = easeOutCubic(p);
        const mx = m.x + Math.sin(p * 4.2 + m.phase) * m.drift;
        const my = m.y - e * m.rise;
        const alpha = Math.sin(p * Math.PI) * 0.94;
        const half = m.size * (0.65 + Math.sin(p * Math.PI) * 0.45);
        ctx.globalAlpha = alpha;
        ctx.drawImage(atlas, m.palIdx * CELL, CELL, CELL, CELL, mx - half, my - half, half * 2, half * 2);
      }
      ctx.globalAlpha = 1;
    };

    const renderFrame = (dt) => {
      const compact = width < 720;
      const target = HARMONIES[harmonyIdx];
      const blend = dt > 0 ? 1 - Math.exp(-dt * 2.5) : 1;
      lerpRgb(cur.primary, target.primary, blend);
      lerpRgb(cur.secondary, target.secondary, blend);
      lerpRgb(cur.tertiary, target.tertiary, blend);
      lerpRgb(cur.warm, target.warm, blend);
      lerpRgb(cur.contour, target.contour, blend);
      lerpRgb(cur.bond, target.bond, blend);

      if (dt > 0) {
        smoothScroll += (scrollTarget - smoothScroll) * (1 - Math.exp(-dt * 9));
        const targetEnergy = pointer.active ? 1 : 0;
        pointer.energy += (targetEnergy - pointer.energy) * (1 - Math.exp(-dt * 6.5));
        if (pointer.active) {
          const px0 = pointer.x;
          const py0 = pointer.y;
          const pBlend = 1 - Math.exp(-dt * 12);
          pointer.x += (pointer.tx - pointer.x) * pBlend;
          pointer.y += (pointer.ty - pointer.y) * pBlend;
          pointer.vx = clamp(((pointer.x - px0) / Math.max(dt, 0.008)) * 0.055, -28, 28);
          pointer.vy = clamp(((pointer.y - py0) / Math.max(dt, 0.008)) * 0.055, -28, 28);
        } else {
          pointer.vx *= Math.exp(-dt * 8);
          pointer.vy *= Math.exp(-dt * 8);
        }
        exciteEnergy *= Math.exp(-dt * 1.65);
        if (exciteEnergy < 0.002) exciteEnergy = 0;
      }

      const fade = 1 - smoothScroll * 0.42;
      ctx.clearRect(0, 0, width, height);
      if (fade <= 0.02) return;

      drawEnergyLandscape(simTime, compact, fade);
      drawGeodesicLattice(simTime, dt, compact, fade);
      drawFloatingCrystals(simTime, compact, fade);
      drawMolecularConstellation(simTime, dt, compact, fade);
      drawCausticsAndRipples(dt, fade);
    };

    const tick = (now) => {
      rafId = 0;
      if (!isAnimating()) {
        lastTs = 0;
        return;
      }
      const rawDt = lastTs ? (now - lastTs) * 0.001 : 1 / 60;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      lastTs = now;
      simTime += dt;
      renderFrame(dt);
      rafId = requestAnimationFrame(tick);
    };

    const startOrPaintStatic = () => {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastTs = 0;
      syncToggleUi();
      if (isAnimating()) {
        rafId = requestAnimationFrame(tick);
      } else {
        renderFrame(0);
      }
    };

    const spawnRipple = (x, y, maxR, primaryWave) => {
      const theme = HARMONIES[harmonyIdx];
      if (waves.length >= MAX_WAVES) waves.shift();
      waves.push({
        x,
        y,
        startR: primaryWave ? 22 : 10,
        radius: primaryWave ? 22 : 10,
        maxR,
        age: 0,
        duration: primaryWave ? 1.55 : 1.05,
        progress: 0,
        opacity: primaryWave ? 0.62 : 0.4,
        lineWidth: primaryWave ? 2.2 : 1.5,
        color: primaryWave ? theme.primary : theme.secondary
      });
      if (primaryWave) {
        waves.push({
          x,
          y,
          startR: 12,
          radius: 12,
          maxR: maxR * 1.16,
          age: -0.14,
          duration: 1.85,
          progress: 0,
          opacity: 0.46,
          lineWidth: 1.5,
          color: theme.tertiary
        });
      }
    };

    const spawnMotes = (ox, oy, count, spread) => {
      for (let i = 0; i < count; i += 1) {
        if (motes.length >= MAX_MOTES) motes.shift();
        const ang = (i / count) * TAU + (rand() - 0.5) * 0.45;
        const dist = 16 + rand() * spread;
        motes.push({
          x: ox + Math.cos(ang) * dist,
          y: oy + Math.sin(ang) * dist * 0.86,
          rise: 38 + rand() * 68,
          drift: (rand() - 0.5) * 26,
          phase: rand() * TAU,
          size: 5 + rand() * 5.2,
          palIdx: i % 5,
          age: -rand() * 0.14,
          duration: 0.95 + rand() * 0.55
        });
      }
    };

    const triggerAwakening = ({ cyclePalette = true } = {}) => {
      if (cyclePalette) {
        harmonyIdx = (harmonyIdx + 1) % HARMONIES.length;
        heroLab.dataset.labHarmony = HARMONIES[harmonyIdx].id;
      }
      const theme = HARMONIES[harmonyIdx];
      if (reduceMotion.matches) {
        renderFrame(0);
        return theme.name;
      }
      const ox = mascotAnchor.x * width;
      const oy = mascotAnchor.y * height;
      exciteEnergy = Math.min(1.25, exciteEnergy + 0.98);
      spawnRipple(ox, oy, Math.hypot(width, height) * 0.58, true);
      spawnMotes(ox, oy, 16, 88);
      if (userPaused) {
        renderFrame(0);
      } else if (!rafId && isAnimating()) {
        lastTs = 0;
        rafId = requestAnimationFrame(tick);
      }
      return theme.name;
    };

    heroLab.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch" || !finePointer.matches || reduceMotion.matches) return;
      const rect = canvas.getBoundingClientRect();
      stageBounds = { left: rect.left, top: rect.top + window.scrollY, width: rect.width, height: rect.height };
      pointer.active = true;
      pointer.tx = event.clientX - rect.left;
      pointer.ty = event.clientY - rect.top;
      pointer.x = pointer.tx;
      pointer.y = pointer.ty;
    });

    heroLab.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch" || !finePointer.matches || reduceMotion.matches) return;
      pointer.active = true;
      pointer.tx = event.clientX - stageBounds.left;
      pointer.ty = event.clientY - (stageBounds.top - window.scrollY);
    }, { passive: true });

    const releasePointer = () => { pointer.active = false; };
    heroLab.addEventListener("pointerleave", releasePointer);
    heroLab.addEventListener("pointercancel", releasePointer);

    // Clicking anywhere on the open hero background spawns a soft optical diffraction ripple.
    heroLab.addEventListener("pointerdown", (event) => {
      if (reduceMotion.matches || userPaused || event.button !== 0) return;
      if (event.target.closest("a, button")) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      exciteEnergy = Math.min(1, exciteEnergy + 0.38);
      spawnRipple(x, y, Math.min(width, height) * 0.44, false);
      spawnMotes(x, y, 6, 36);
    });

    // Accessible Pause/Play background motion toggle (WCAG 2.2.2).
    motionToggle?.addEventListener("click", (event) => {
      event.stopPropagation();
      userPaused = !userPaused;
      heroLab.dataset.heroPaused = String(userPaused);
      startOrPaintStatic();
    });

    window.addEventListener("u1x:hero-awaken", (event) => {
      const detail = event.detail || {};
      const name = triggerAwakening({ cyclePalette: detail.cyclePalette !== false });
      if (typeof detail.onHarmony === "function") detail.onHarmony(name);
    });

    window.addEventListener("u1x:mascot-rig-ready", () => {
      measureLayout();
      if (!isAnimating()) renderFrame(0);
    });

    window.addEventListener("scroll", updateScrollTarget, { passive: true });

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        measureLayout();
        if (!isAnimating()) renderFrame(0);
      }, 60);
    }, { passive: true });

    if ("ResizeObserver" in window) {
      new ResizeObserver(() => {
        measureLayout();
        if (!isAnimating()) renderFrame(0);
      }).observe(heroLab);
    }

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
    measureLayout();
    document.fonts?.ready.then(() => {
      measureLayout();
      if (!isAnimating()) renderFrame(0);
    });
    startOrPaintStatic();
  }
}
