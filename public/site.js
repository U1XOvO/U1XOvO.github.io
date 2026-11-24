const siteHeader = document.querySelector("[data-site-header]") || document.querySelector(".site-header");
const toggle = document.querySelector(".nav-toggle");
const navigation = document.querySelector(".site-nav");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// Shared scroll-activity flag suppresses accidental hover measurements/decodes while wheel-scrolling.
let isScrolling = false;
let scrollIdleTimer = 0;
window.addEventListener("scroll", () => {
  isScrolling = true;
  clearTimeout(scrollIdleTimer);
  scrollIdleTimer = setTimeout(() => { isScrolling = false; }, 120);
}, { passive: true });

if (siteHeader) {
  let scrollTick = 0;
  let lastScrolled = null;
  const syncHeaderScroll = () => {
    scrollTick = 0;
    const scrolled = window.scrollY > 18;
    if (scrolled !== lastScrolled) {
      lastScrolled = scrolled;
      siteHeader.dataset.scrolled = String(scrolled);
    }
  };
  window.addEventListener("scroll", () => {
    if (!scrollTick) scrollTick = requestAnimationFrame(syncHeaderScroll);
  }, { passive: true });
  syncHeaderScroll();
}

const heroPlayground = document.querySelector("[data-hero-playground]");
if (heroPlayground) {
  const heroCopy = heroPlayground.querySelector(".hero-copy") || heroPlayground;
  const letters = [...heroPlayground.querySelectorAll("[data-hero-letter]")];
  const remix = heroPlayground.querySelector("[data-hero-remix]");
  const mascot = remix.querySelector("[data-hero-mascot-art]");
  const mascotEntry = remix.querySelector("[data-mascot-entry]") || mascot;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const offsets = letters.map(() => ({ lift: "0.00px", tilt: "0.00deg" }));
  let visible = !("IntersectionObserver" in window), pageActive = true;
  let mascotReady = false, mascotEntered = false, preparingMascot = false;
  let frame = 0, pointer = null, centers = [], burst = [], decodeTimer;
  heroPlayground.dataset.mascotReady = "false";
  // A stalled request must not leave the no-JavaScript-visible artwork hidden.
  const preparationTimer = setTimeout(() => { heroPlayground.dataset.mascotReady = "true"; }, 8000);
  const arrivalAnimations = () => typeof mascotEntry.getAnimations === "function"
    ? mascotEntry.getAnimations({ subtree: true }).filter((animation) => animation.animationName?.startsWith("mascot-arrive-"))
    : [];
  const clearPointer = () => {
    if (!frame && !pointer) return;
    cancelAnimationFrame(frame);
    frame = 0;
    pointer = null;
    letters.forEach((letter, index) => {
      const offset = offsets[index];
      if (offset.lift !== "0.00px") { letter.style.removeProperty("--letter-lift"); offset.lift = "0.00px"; }
      if (offset.tilt !== "0.00deg") { letter.style.removeProperty("--letter-tilt"); offset.tilt = "0.00deg"; }
    });
  };
  const cancelBurst = () => { burst.forEach((animation) => animation.cancel()); burst = []; };
  const updateMotion = () => {
    const overtureState = document.documentElement.dataset.overture;
    const curtainHolding = overtureState === "active" || overtureState === "revealing";
    const foreground = visible && pageActive && !document.hidden && !curtainHolding;
    if (mascotReady && foreground && !mascotEntered) {
      mascotEntered = true;
      heroPlayground.dataset.mascotEntered = "true";
    }
    const active = mascotReady && foreground && !reduceMotion.matches;
    heroPlayground.dataset.motionActive = String(active);
    remix.disabled = !active || typeof mascot.animate !== "function";
    if (!active) { clearPointer(); cancelBurst(); }
    arrivalAnimations().forEach((animation) => {
      if (!active && animation.playState === "running") animation.pause();
      else if (active && animation.playState === "paused") animation.play();
    });
  };
  window.addEventListener("u1x:overture-crystallize", () => {
    mascotEntered = true;
    heroPlayground.dataset.mascotEntered = "true";
    heroPlayground.dataset.particleCrystallized = "true";
    remix.dataset.crystallized = "true";
  }, { once: true });
  window.addEventListener("u1x:overture-done", () => {
    delete remix.dataset.crystallized;
    updateMotion();
  }, { once: true });
  const finishMascotPreparation = () => {
    if (mascotReady) return;
    mascotReady = true;
    clearTimeout(preparationTimer);
    clearTimeout(decodeTimer);
    heroPlayground.dataset.mascotReady = "true";
    updateMotion();
  };
  const prepareMascot = () => {
    if (preparingMascot || mascotReady) return;
    preparingMascot = true;
    if (!mascot.naturalWidth || typeof mascot.decode !== "function") {
      finishMascotPreparation();
      return;
    }
    // Loading has completed; decode failures or a hung decode still release the artwork.
    decodeTimer = setTimeout(finishMascotPreparation, 8000);
    try { Promise.resolve(mascot.decode()).then(finishMascotPreparation, finishMascotPreparation); }
    catch { finishMascotPreparation(); }
  };
  mascot.addEventListener("load", prepareMascot, { once: true });
  mascot.addEventListener("error", finishMascotPreparation, { once: true });
  // Reveal the articulated character only after every layer is usable. The
  // complete illustration remains visible if a request or decode fails.
  const mascotParts = [...remix.querySelectorAll("[data-mascot-part]")];
  if (mascotParts.length === 4) {
    let rigSettled = false, preparedParts = 0;
    const rigListeners = [];
    const finishRigPreparation = (ready) => {
      if (rigSettled) return;
      rigSettled = true;
      clearTimeout(rigTimer);
      rigListeners.forEach(([part, loaded, failed]) => {
        part.removeEventListener("load", loaded);
        part.removeEventListener("error", failed);
      });
      heroPlayground.dataset.mascotRig = ready ? "ready" : "fallback";
    };
    const rigTimer = setTimeout(() => finishRigPreparation(false), 8000);
    mascotParts.forEach((part) => {
      if (rigSettled) return;
      let preparing = false;
      const failed = () => finishRigPreparation(false);
      const loaded = () => {
        if (preparing || rigSettled) return;
        preparing = true;
        if (!part.naturalWidth || !part.naturalHeight || typeof part.decode !== "function") {
          failed();
          return;
        }
        const decoded = () => {
          if (rigSettled) return;
          if (!part.naturalWidth || !part.naturalHeight) { failed(); return; }
          preparedParts += 1;
          if (preparedParts === mascotParts.length) finishRigPreparation(true);
        };
        try { Promise.resolve(part.decode()).then(decoded, failed); }
        catch { failed(); }
      };
      part.addEventListener("load", loaded, { once: true });
      part.addEventListener("error", failed, { once: true });
      rigListeners.push([part, loaded, failed]);
      if (part.complete) loaded();
    });
  } else if (mascotParts.length) {
    heroPlayground.dataset.mascotRig = "fallback";
  }
  const measureLetters = () => {
    centers = letters.map((letter) => {
      const rect = letter.parentElement.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });
  };
  const paintPointer = () => {
    frame = 0;
    if (!pointer) return;
    if (!centers.length) measureLetters();
    letters.forEach((letter, index) => {
      const center = centers[index];
      const strength = Math.max(0, 1 - Math.hypot(pointer.x - center.x, pointer.y - center.y) / 120);
      const offset = offsets[index];
      const lift = `${(-6.5 * strength * strength).toFixed(2)}px`;
      const tilt = `${(2.2 * strength * (pointer.x < center.x ? -1 : 1)).toFixed(2)}deg`;
      if (offset.lift !== lift) { letter.style.setProperty("--letter-lift", lift); offset.lift = lift; }
      if (offset.tilt !== tilt) { letter.style.setProperty("--letter-tilt", tilt); offset.tilt = tilt; }
    });
  };
  heroCopy.addEventListener("pointerenter", () => {
    if (finePointer.matches && !reduceMotion.matches) measureLetters();
  });
  // Refresh invalidated geometry on demand and skip unchanged style writes.
  heroCopy.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || !finePointer.matches || reduceMotion.matches) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(paintPointer);
  }, { passive: true });
  heroCopy.addEventListener("pointerleave", clearPointer);
  window.addEventListener("scroll", () => { clearPointer(); centers = []; }, { passive: true });
  window.addEventListener("resize", () => { clearPointer(); centers = []; }, { passive: true });
  remix.addEventListener("click", () => {
    if (remix.disabled) return;
    cancelBurst();
    const animations = letters.map((letter, index) => letter.animate([
      { transform: "translateY(0) rotate(0)" },
      { transform: `translateY(-5px) rotate(${index % 2 ? 1.8 : -1.8}deg)`, offset: .34 },
      { transform: "translateY(2px) rotate(0)", offset: .68 },
      { transform: "translateY(0) rotate(0)" }
    ], { duration: 680, delay: index * 26, easing: "cubic-bezier(.22,1,.36,1)" }));
    if (!heroPlayground.hasAttribute("data-glass-lab")) {
      const arrivals = arrivalAnimations();
      arrivals.forEach((animation) => { animation.currentTime = 0; animation.play(); });
      if (!arrivals.length) animations.push(mascot.animate([
        { transform: "translateY(0) rotate(0)" },
        { transform: "translateY(-6px) rotate(-2deg)", offset: .32 },
        { transform: "translateY(-2px) rotate(1.5deg)", offset: .65 },
        { transform: "translateY(0) rotate(0)" }
      ], { duration: 900, easing: "cubic-bezier(.22,1,.36,1)" }));
    }
    burst = animations;
    Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (burst === animations) burst = [];
    });
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; updateMotion(); }).observe(remix);
  }
  document.addEventListener("visibilitychange", updateMotion);
  reduceMotion.addEventListener("change", updateMotion);
  finePointer.addEventListener("change", clearPointer);
  window.addEventListener("pagehide", () => { pageActive = false; updateMotion(); });
  window.addEventListener("pageshow", () => { pageActive = true; updateMotion(); });
  if (mascot.complete) prepareMascot();
  updateMotion();
}

// A bounded, event-driven scene: no idle rendering loop or layout reads on move/scroll.
const glassLab = document.querySelector("[data-glass-lab]");
if (glassLab) {
  const trigger = glassLab.querySelector("[data-hero-remix]");
  const character = glassLab.querySelector("[data-mascot-entry]");
  const heroCopyNode = glassLab.querySelector(".hero-copy");
  const pulse = glassLab.querySelector("[data-lab-pulse]");
  const front = glassLab.querySelector(".lab-ribbon-front");
  const ribbonLayers = [glassLab.querySelector(".lab-ribbon-back"), front, glassLab.querySelector(".lab-energy")].filter(Boolean);
  const orbit = glassLab.querySelector(".lab-orbit");
  const status = glassLab.querySelector("[data-lab-status]");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  let frame = 0, bounds = null, point = null, inView = true, pageActive = true;
  let measurePending = true, animations = [], awakeCount = 0, lastFrameTime = 0;
  let lastCopyTransform = "";
  const position = { x: 0, y: 0, scroll: 0 };
  const layerTransforms = new Map();
  const stopAwakening = () => {
    animations.forEach((animation) => animation.cancel());
    animations = [];
    delete glassLab.dataset.labAwake;
  };
  const motionAllowed = () => pageActive && !document.hidden && !reduceMotion.matches;
  const paint = (timestamp) => {
    frame = 0;
    if (!motionAllowed() || !inView) return;
    if (measurePending || !bounds) {
      const rect = glassLab.getBoundingClientRect();
      bounds = { left: rect.left, top: rect.top + scrollY, width: rect.width, height: rect.height };
      measurePending = false;
    }
    const target = {
      scroll: Math.max(0, Math.min(1, (scrollY - bounds.top + 45) / (bounds.height * .85))),
      x: point ? Math.max(-1, Math.min(1, (point.x - bounds.left) / bounds.width * 2 - 1)) * 14 : 0,
      y: point ? Math.max(-1, Math.min(1, (point.y - (bounds.top - scrollY)) / bounds.height * 2 - 1)) * 9 : 0
    };
    if (!point && Math.abs(target.scroll - position.scroll) < .0003 && Math.abs(position.x) < .015 && Math.abs(position.y) < .015) {
      lastFrameTime = 0;
      return;
    }
    // Time-based damping feels the same on 60/120/144 Hz displays. Stop once settled.
    const elapsed = lastFrameTime ? Math.min(64, timestamp - lastFrameTime) : 1000 / 60;
    lastFrameTime = timestamp;
    const blend = 1 - Math.exp(-elapsed / 75);
    let settling = false;
    for (const key of ["x", "y", "scroll"]) {
      position[key] += (target[key] - position[key]) * blend;
      if (Math.abs(target[key] - position[key]) < (key === "scroll" ? .0003 : .015)) position[key] = target[key];
      else settling = true;
    }
    // Write directly to composited layer transforms rather than an inherited hero custom property.
    if (heroCopyNode) {
      const copyTransform = `translate3d(0,${(position.scroll * -22).toFixed(2)}px,0)`;
      if (copyTransform !== lastCopyTransform) {
        heroCopyNode.style.transform = copyTransform;
        lastCopyTransform = copyTransform;
      }
    }
    const transform = `perspective(1200px) translate3d(${position.x.toFixed(2)}px,${(position.y - position.scroll * 75).toFixed(2)}px,0) rotateY(${(position.x * .06).toFixed(3)}deg) rotate(${(-position.scroll * 7).toFixed(3)}deg) scale(${(1 - position.scroll * .065).toFixed(4)})`;
    ribbonLayers.forEach((layer) => {
      if (layerTransforms.get(layer) === transform) return;
      layer.style.transform = transform;
      layerTransforms.set(layer, transform);
    });
    if (settling) queue();
    else lastFrameTime = 0;
  };
  const queue = () => { if (!frame && motionAllowed() && inView) frame = requestAnimationFrame(paint); };
  const clearPointer = () => { point = null; if (inView) queue(); };
  const synchronize = () => {
    glassLab.dataset.labComposited = String(motionAllowed() && inView);
    if (!motionAllowed()) {
      cancelAnimationFrame(frame);
      frame = 0;
      point = null;
      lastFrameTime = 0;
      position.x = position.y = position.scroll = 0;
      stopAwakening();
      if (heroCopyNode) {
        heroCopyNode.style.removeProperty("transform");
        lastCopyTransform = "";
      }
      ribbonLayers.forEach((layer) => layer.style.removeProperty("transform"));
      layerTransforms.clear();
    } else { measurePending = true; queue(); }
  };
  glassLab.addEventListener("pointerenter", () => { if (!isScrolling) { measurePending = true; queue(); } });
  glassLab.addEventListener("pointermove", (event) => {
    if (isScrolling || event.pointerType === "touch" || !finePointer.matches || !motionAllowed()) return;
    point = { x: event.clientX, y: event.clientY };
    queue();
  }, { passive: true });
  glassLab.addEventListener("pointerleave", clearPointer);
  glassLab.addEventListener("pointercancel", clearPointer);
  window.addEventListener("scroll", clearPointer, { passive: true });
  window.addEventListener("resize", () => { point = null; measurePending = true; queue(); }, { passive: true });
  const playLabPulse = (announce = true) => {
    if (!motionAllowed() || typeof pulse?.animate !== "function") return;
    stopAwakening();
    glassLab.dataset.labAwake = "true";
    if (announce) status.textContent = "";
    const easing = "cubic-bezier(.22,1,.36,1)";
    const current = [
      ...(announce && typeof character?.animate === "function" ? [character.animate([
        { transform: "translateY(0) rotate(0)" },
        { transform: "translateY(-10px) rotate(-2deg)", offset: .3 },
        { transform: "translateY(2px) rotate(1deg)", offset: .68 },
        { transform: "translateY(0) rotate(0)" }
      ], { duration: 1100, easing })] : []),
      pulse.animate([
        { strokeDashoffset: "1.14", opacity: 0 },
        { strokeDashoffset: ".95", opacity: .95, offset: .12 },
        { strokeDashoffset: "-.9", opacity: .9, offset: .85 },
        { strokeDashoffset: "-1.14", opacity: 0 }
      ], { duration: 1750, easing: "linear" }),
      front.animate([{ opacity: .75 }, { opacity: 1, offset: .4 }, { opacity: .84 }], { duration: 1500, easing }),
      orbit.animate([{ opacity: 1 }, { opacity: .28, offset: .35 }, { opacity: 1 }], { duration: 1700, easing }),
      ...[...orbit.children].map((pearl, index) => pearl.animate([
        { transform: "translate(0,0) scale(1)" },
        { transform: `translate(${(index - 1) * 18}px,-18px) scale(1.6)`, offset: .4 },
        { transform: "translate(0,0) scale(1)" }
      ], { duration: 1400, delay: index * 80, easing }))
    ];
    animations = current;
    Promise.allSettled(current.map((animation) => animation.finished)).then(() => {
      if (animations !== current) return;
      animations = [];
      delete glassLab.dataset.labAwake;
      if (announce) {
        awakeCount += 1;
        status.textContent = `Light pulse played${awakeCount > 1 ? ` ${awakeCount} times` : ""}.`;
      }
    });
  };
  trigger.addEventListener("click", () => {
    if (!trigger.disabled) playLabPulse(true);
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      glassLab.dataset.labComposited = String(motionAllowed() && inView);
      if (inView) { measurePending = true; queue(); }
      else { cancelAnimationFrame(frame); frame = 0; lastFrameTime = 0; point = null; stopAwakening(); }
    }, { rootMargin: "80px" }).observe(glassLab);
  }
  if ("ResizeObserver" in window) new ResizeObserver(() => { measurePending = true; queue(); }).observe(glassLab);
  document.fonts?.ready.then(() => { measurePending = true; queue(); });
  finePointer.addEventListener("change", clearPointer);
  reduceMotion.addEventListener("change", synchronize);
  document.addEventListener("visibilitychange", synchronize);
  window.addEventListener("pagehide", () => { pageActive = false; synchronize(); });
  window.addEventListener("pageshow", () => { pageActive = true; synchronize(); });
  synchronize();
}

if (toggle && navigation) {
  const menuLabel = toggle.querySelector(".sr-only");
  const japanese = document.documentElement.lang === "ja";
  const desktopNav = window.matchMedia("(min-width: 901px)");
  const navLinks = [...navigation.querySelectorAll("a")];
  const currentNavLink = navigation.querySelector('a[aria-current="page"]');
  let navMetrics = new Map();
  let hoveredNavLink = null;

  const measureNavPill = () => {
    navMetrics.clear();
    if (!desktopNav.matches) {
      delete navigation.dataset.pillReady;
      navigation.style.removeProperty("--nav-pill-opacity");
      return;
    }
    navLinks.forEach((link) => {
      navMetrics.set(link, { left: link.offsetLeft, width: link.offsetWidth });
    });
    navigation.dataset.pillReady = "true";
    updateNavPill(hoveredNavLink || currentNavLink);
  };

  const updateNavPill = (targetLink) => {
    if (!desktopNav.matches) return;
    const metric = targetLink ? navMetrics.get(targetLink) : null;
    if (!metric || metric.width <= 0) {
      navigation.style.setProperty("--nav-pill-opacity", "0");
      return;
    }
    navigation.style.setProperty("--nav-pill-left", `${metric.left}px`);
    navigation.style.setProperty("--nav-pill-width", `${metric.width}px`);
    navigation.style.setProperty("--nav-pill-opacity", "1");
  };

  navLinks.forEach((link) => {
    link.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch" || !desktopNav.matches) return;
      if (!navMetrics.size) measureNavPill();
      hoveredNavLink = link;
      updateNavPill(link);
    });
    link.addEventListener("focus", () => {
      if (!desktopNav.matches) return;
      if (!navMetrics.size) measureNavPill();
      hoveredNavLink = link;
      updateNavPill(link);
    });
  });

  navigation.addEventListener("pointerleave", () => {
    hoveredNavLink = null;
    updateNavPill(currentNavLink);
  });

  const setMenuOpen = (open, returnFocus = false) => {
    toggle.setAttribute("aria-expanded", String(open));
    navigation.classList.toggle("is-open", open);
    if (menuLabel) menuLabel.textContent = japanese ? (open ? "メニューを閉じる" : "メニューを開く") : (open ? "Close navigation" : "Open navigation");
    if (returnFocus) toggle.focus();
  };
  toggle.addEventListener("click", () => setMenuOpen(toggle.getAttribute("aria-expanded") !== "true"));
  navigation.addEventListener("click", (event) => {
    if (event.target.closest("a")) setMenuOpen(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!navigation.contains(event.target) && !toggle.contains(event.target)) setMenuOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
      event.preventDefault();
      setMenuOpen(false, true);
    }
  });
  navigation.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !navigation.contains(event.relatedTarget) && !toggle.contains(event.relatedTarget)) {
      hoveredNavLink = null;
      updateNavPill(currentNavLink);
      setMenuOpen(false);
    }
  });
  desktopNav.addEventListener("change", () => {
    setMenuOpen(false);
    measureNavPill();
  });
  window.addEventListener("resize", measureNavPill, { passive: true });
  document.fonts?.ready.then(measureNavPill);
  measureNavPill();
}

const imageViewer = document.querySelector("#literature-viewer");
if (imageViewer) {
  const list = document.querySelector("#reading-list");
  const stage = imageViewer.querySelector("[data-viewer-stage]");
  const image = imageViewer.querySelector("[data-viewer-image]");
  const message = imageViewer.querySelector("[data-viewer-message]");
  const title = imageViewer.querySelector("#viewer-title");
  const meta = imageViewer.querySelector("[data-viewer-meta]");
  const counter = imageViewer.querySelector("[data-viewer-counter]");
  const closeButton = imageViewer.querySelector("[data-viewer-close]");
  const previous = imageViewer.querySelector("[data-viewer-prev]");
  const next = imageViewer.querySelector("[data-viewer-next]");
  const zoomIn = imageViewer.querySelector("[data-viewer-in]");
  const zoomOut = imageViewer.querySelector("[data-viewer-out]");
  const fit = imageViewer.querySelector("[data-viewer-fit]");
  const pointers = new Map();
  let entries = [], index = 0, opener = null, generation = 0, frame = 0, closeTimer;
  let scale = 1, x = 0, y = 0, width = 0, height = 0, areaWidth = 0, areaHeight = 0;
  let gesture = null, backdropDown = false;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // Pointer moves only update a single composited image; no layout reads in this path.
  const paint = () => {
    frame = 0;
    const limitX = Math.max(0, (width * scale - areaWidth) / 2);
    const limitY = Math.max(0, (height * scale - areaHeight) / 2);
    x = clamp(x, -limitX, limitX);
    y = clamp(y, -limitY, limitY);
    image.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`;
    stage.classList.toggle("is-zoomed", scale > 1);
    fit.textContent = scale === 1 ? "Fit" : `${Math.round(scale * 100)}%`;
    zoomOut.disabled = image.hidden || scale <= 1;
    zoomIn.disabled = image.hidden || scale >= 4;
    fit.disabled = image.hidden;
  };
  const requestPaint = () => { if (!frame) frame = requestAnimationFrame(paint); };
  const resize = () => {
    if (!imageViewer.open) return;
    areaWidth = stage.clientWidth;
    areaHeight = stage.clientHeight;
    const source = entries[index].querySelector("img");
    const sourceWidth = Number(source.getAttribute("width"));
    const sourceHeight = Number(source.getAttribute("height"));
    const ratio = Math.min((areaWidth - 20) / sourceWidth, (areaHeight - 20) / sourceHeight, 1);
    width = sourceWidth * ratio;
    height = sourceHeight * ratio;
    image.style.width = `${width}px`;
    image.style.height = `${height}px`;
    requestPaint();
  };
  const reset = () => { scale = 1; x = y = 0; requestPaint(); };
  const zoom = (value, anchorX = 0, anchorY = 0) => {
    if (image.hidden) return;
    const updated = clamp(value, 1, 4);
    x = anchorX - (anchorX - x) * updated / scale;
    y = anchorY - (anchorY - y) * updated / scale;
    scale = updated;
    requestPaint();
  };
  const show = () => {
    const token = ++generation;
    const button = entries[index];
    const card = button.closest(".reading-card");
    const source = button.querySelector("img");
    title.textContent = card.querySelector("h3").textContent;
    title.title = title.textContent;
    meta.textContent = `${button.dataset.figureLabel} · ${button.dataset.sourceLabel || `Source PDF page ${button.dataset.sourcePage}`}`;
    counter.textContent = `${index + 1} / ${entries.length}`;
    previous.disabled = index === 0;
    next.disabled = index === entries.length - 1;
    image.hidden = true;
    image.alt = source.alt;
    message.textContent = "Loading image…";
    message.hidden = false;
    pointers.clear();
    gesture = null;
    stage.classList.remove("is-dragging");
    reset();
    resize();
    image.src = source.currentSrc || source.src;
    image.decode().then(() => {
      if (token !== generation || !imageViewer.open) return;
      image.hidden = false;
      message.hidden = true;
      requestPaint();
    }).catch(() => {
      if (token === generation && imageViewer.open) message.textContent = "Image unavailable. Close and reopen to retry.";
    });
  };
  const move = (step) => {
    const updated = clamp(index + step, 0, entries.length - 1);
    if (updated !== index) { index = updated; show(); }
  };
  const close = () => {
    if (!imageViewer.open || imageViewer.classList.contains("is-closing")) return;
    if (reduceMotion.matches) { imageViewer.close(); return; }
    imageViewer.classList.add("is-closing");
    closeTimer = setTimeout(() => imageViewer.close(), 120);
  };
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-reading-image]");
    if (!button || imageViewer.open) return;
    entries = [...list.querySelectorAll(".reading-list-item:not([hidden]) [data-reading-image]")];
    index = entries.indexOf(button);
    if (index < 0) return;
    opener = button;
    imageViewer.classList.remove("is-closing");
    document.documentElement.classList.add("image-viewer-open");
    imageViewer.showModal();
    show();
  });
  closeButton.addEventListener("click", close);
  imageViewer.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  imageViewer.addEventListener("close", () => {
    clearTimeout(closeTimer);
    ++generation;
    cancelAnimationFrame(frame);
    frame = 0;
    pointers.clear();
    gesture = null;
    image.hidden = true;
    image.removeAttribute("src");
    imageViewer.classList.remove("is-closing");
    document.documentElement.classList.remove("image-viewer-open");
    opener?.focus({ preventScroll: true });
  });
  // Require both ends of a click on the backdrop; finishing an image drag never closes it.
  imageViewer.addEventListener("pointerdown", (event) => { backdropDown = event.target === imageViewer; });
  imageViewer.addEventListener("click", (event) => { if (event.target === imageViewer && backdropDown) close(); });
  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  zoomIn.addEventListener("click", () => zoom(scale * 1.4));
  zoomOut.addEventListener("click", () => zoom(scale / 1.4));
  fit.addEventListener("click", reset);
  imageViewer.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      const buttons = [...imageViewer.querySelectorAll("button:not(:disabled)")];
      const target = event.shiftKey ? buttons.at(-1) : buttons[0];
      if (document.activeElement === (event.shiftKey ? buttons[0] : buttons.at(-1))) {
        event.preventDefault();
        target.focus();
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const action = { ArrowLeft: () => move(-1), ArrowRight: () => move(1), "+": () => zoom(scale * 1.4), "=": () => zoom(scale * 1.4), "-": () => zoom(scale / 1.4), "0": reset }[event.key];
    if (action) { event.preventDefault(); action(); }
  });
  stage.addEventListener("wheel", (event) => {
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? areaHeight : 1);
    zoom(scale * Math.exp(-clamp(delta, -100, 100) * 0.003), event.clientX - rect.left - areaWidth / 2, event.clientY - rect.top - areaHeight / 2);
  }, { passive: false });
  stage.addEventListener("dblclick", (event) => {
    const rect = stage.getBoundingClientRect();
    zoom(scale > 1 ? 1 : 2, event.clientX - rect.left - areaWidth / 2, event.clientY - rect.top - areaHeight / 2);
  });
  const startGesture = () => {
    const points = [...pointers.values()];
    const rect = stage.getBoundingClientRect();
    const center = points.length > 1 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } : points[0];
    gesture = center ? { x, y, scale, center, left: rect.left, top: rect.top, distance: points.length > 1 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0 } : null;
  };
  stage.addEventListener("pointerdown", (event) => {
    if (image.hidden || event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    stage.setPointerCapture(event.pointerId);
    stage.classList.add("is-dragging");
    startGesture();
  });
  stage.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.values()];
    if (points.length > 1 && gesture.distance > 0) {
      scale = clamp(gesture.scale * Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) / gesture.distance, 1, 4);
      const anchorX = gesture.center.x - gesture.left - areaWidth / 2;
      const anchorY = gesture.center.y - gesture.top - areaHeight / 2;
      x = anchorX - (anchorX - gesture.x) * scale / gesture.scale + (points[0].x + points[1].x) / 2 - gesture.center.x;
      y = anchorY - (anchorY - gesture.y) * scale / gesture.scale + (points[0].y + points[1].y) / 2 - gesture.center.y;
    } else {
      x = gesture.x + event.clientX - gesture.center.x;
      y = gesture.y + event.clientY - gesture.center.y;
    }
    requestPaint();
  });
  const endPointer = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    startGesture();
    if (!pointers.size) stage.classList.remove("is-dragging");
  };
  stage.addEventListener("pointerup", endPointer);
  stage.addEventListener("pointercancel", endPointer);
  stage.addEventListener("lostpointercapture", endPointer);
  window.addEventListener("resize", resize, { passive: true });
}

// Enhancement state is scoped to this document, including back/forward-cache restores.
const fineHover = window.matchMedia("(hover: hover) and (pointer: fine)");
let enhancementsActive = true;
window.addEventListener("pagehide", () => { enhancementsActive = false; });
window.addEventListener("pageshow", () => { enhancementsActive = true; });

const hoverPreview = document.querySelector("[data-reading-preview]");
const readingList = document.querySelector("#reading-list");
if (hoverPreview && readingList) {
  const previewImage = hoverPreview.querySelector("[data-preview-image]");
  const previewLabel = hoverPreview.querySelector("[data-preview-label]");
  let sourceButton = null, pendingButton = null, hoverTimer = 0, generation = 0, frame = 0, point = null;
  let previewWidth = 0, previewHeight = 0, viewportWidth = innerWidth, viewportHeight = innerHeight;
  let observingFilters = false;
  // Filtering is owned by literature.js; observe hidden attributes only while a preview is active.
  const filterObserver = new MutationObserver(() => { if (sourceButton || pendingButton) hidePreview(); });
  const hidePreview = () => {
    ++generation;
    clearTimeout(hoverTimer);
    hoverTimer = 0;
    pendingButton = null;
    sourceButton = null;
    point = null;
    cancelAnimationFrame(frame);
    frame = 0;
    if (observingFilters) {
      filterObserver.disconnect();
      observingFilters = false;
    }
    if (!hoverPreview.hidden) hoverPreview.hidden = true;
    if (previewImage.hasAttribute("src")) previewImage.removeAttribute("src");
  };
  const paintPreview = () => {
    frame = 0;
    if (!point || hoverPreview.hidden) return;
    const gap = 22, edge = 12;
    const left = point.x + gap + previewWidth <= viewportWidth - edge ? point.x + gap : point.x - gap - previewWidth;
    const top = Math.min(point.y + gap, viewportHeight - previewHeight - edge);
    hoverPreview.style.transform = `translate3d(${Math.max(edge, left)}px, ${Math.max(edge, top)}px, 0)`;
  };
  const queuePreview = () => { if (!frame) frame = requestAnimationFrame(paintPreview); };
  readingList.addEventListener("pointerover", (event) => {
    if (isScrolling) return;
    const button = event.target.closest("[data-reading-image]");
    if (!button || button === sourceButton || button === pendingButton || button.contains(event.relatedTarget)
      || event.pointerType === "touch" || !fineHover.matches || !enhancementsActive
      || imageViewer?.open || button.closest("[hidden]")) return;
    hidePreview();
    const source = button.querySelector("img");
    if (!source || !source.complete || !source.naturalWidth) return;
    const token = ++generation;
    pendingButton = button;
    point = { x: event.clientX, y: event.clientY };
    if (!observingFilters) {
      filterObserver.observe(readingList, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
      observingFilters = true;
    }
    hoverTimer = setTimeout(() => {
      hoverTimer = 0;
      if (generation !== token || pendingButton !== button || isScrolling || !fineHover.matches || !enhancementsActive || imageViewer?.open || button.closest("[hidden]")) {
        hidePreview();
        return;
      }
      pendingButton = null;
      sourceButton = button;
      const scale = Math.min(296 / source.naturalWidth, 220 / source.naturalHeight, 1);
      const width = source.naturalWidth * scale, height = source.naturalHeight * scale;
      previewWidth = width + 24;
      previewHeight = height + 48;
      hoverPreview.style.width = `${previewWidth}px`;
      previewImage.style.height = `${height}px`;
      previewImage.alt = source.alt;
      previewLabel.textContent = `${button.dataset.figureLabel} · ${button.dataset.sourcePage ? `Page ${button.dataset.sourcePage}` : button.dataset.sourceLabel}`;
      previewImage.src = source.currentSrc || source.src;
      const decoded = typeof previewImage.decode === "function" ? previewImage.decode() : Promise.resolve();
      decoded.then(() => {
        if (generation !== token || sourceButton !== button || !fineHover.matches || !enhancementsActive || imageViewer?.open) return;
        hoverPreview.hidden = false;
        queuePreview();
      }).catch(() => { if (generation === token) hidePreview(); });
    }, 85);
  });
  readingList.addEventListener("pointermove", (event) => {
    if ((!sourceButton && !pendingButton) || event.pointerType === "touch") return;
    point = { x: event.clientX, y: event.clientY };
    if (sourceButton) queuePreview();
  }, { passive: true });
  readingList.addEventListener("pointerout", (event) => {
    const active = sourceButton || pendingButton;
    if (active && active.contains(event.target) && !active.contains(event.relatedTarget)) hidePreview();
  });
  readingList.addEventListener("pointercancel", hidePreview);
  document.addEventListener("pointerdown", hidePreview, { passive: true, capture: true });
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-reading-image], [data-topic-filter], [data-reading-featured-filter], [data-reading-reset], [data-reading-year-option]")) hidePreview();
  }, true);
  document.addEventListener("input", (event) => { if (event.target.matches("[data-reading-search-input]")) hidePreview(); }, true);
  document.addEventListener("change", (event) => { if (event.target.matches("[data-reading-year-filter]")) hidePreview(); }, true);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" || event.key === "Tab") hidePreview(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) hidePreview(); });
  window.addEventListener("scroll", hidePreview, { passive: true, capture: true });
  window.addEventListener("resize", () => { viewportWidth = innerWidth; viewportHeight = innerHeight; hidePreview(); }, { passive: true });
  window.addEventListener("popstate", hidePreview);
  window.addEventListener("pagehide", hidePreview);
  fineHover.addEventListener("change", hidePreview);
  if (imageViewer) new MutationObserver(() => { if (imageViewer.open) hidePreview(); }).observe(imageViewer, { attributes: true, attributeFilter: ["open"] });
}

const revealItems = [...document.querySelectorAll("[data-reveal]")];
if (revealItems.length && "IntersectionObserver" in window) {
  let revealObserver;
  const reveal = (item) => {
    item.dataset.revealState = "visible";
    revealObserver?.unobserve(item);
  };
  const initializeReveals = () => {
    revealObserver?.disconnect();
    if (reduceMotion.matches) { revealItems.forEach(reveal); return; }
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && !entry.target.closest("[hidden]")) reveal(entry.target);
      });
    }, { rootMargin: "0px 0px 48px 0px", threshold: 0.01 });
    // Batch all geometry reads before mutating styles/attributes to avoid N forced reflows.
    const viewLimit = innerHeight - 20;
    const siblings = new Map();
    const plan = [];
    revealItems.forEach((item) => {
      if (item.dataset.revealState === "visible") return;
      const position = siblings.get(item.parentElement) || 0;
      siblings.set(item.parentElement, position + 1);
      const immediate = Boolean(item.closest("[hidden]")) || item.getBoundingClientRect().top < viewLimit;
      plan.push({ item, delay: `${(position % 5) * 45}ms`, immediate });
    });
    plan.forEach(({ item, delay, immediate }) => {
      item.style.setProperty("--reveal-delay", delay);
      if (immediate) { reveal(item); return; }
      item.dataset.revealState = "pending";
      revealObserver.observe(item);
    });
  };
  document.addEventListener("focusin", (event) => {
    const item = event.target.closest("[data-reveal]");
    if (item) reveal(item);
  });
  reduceMotion.addEventListener("change", initializeReveals);
  window.addEventListener("pagehide", () => revealObserver?.disconnect());
  window.addEventListener("pageshow", initializeReveals);
  initializeReveals();
}

const footer = document.querySelector("[data-site-footer]");
if (footer) {
  const clock = footer.querySelector("[data-local-clock]");
  const japanese = document.documentElement.lang === "ja";
  let clockTimer = 0;
  const updateClock = () => {
    clearTimeout(clockTimer);
    if (!clock || !enhancementsActive || document.hidden) return;
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = new Intl.DateTimeFormat(japanese ? "ja-JP" : "en-GB", {
      timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).format(now);
    clock.title = japanese ? "上海 · UTC+08:00" : "Shanghai · UTC+08:00";
    clockTimer = setTimeout(updateClock, 60000 - now.getSeconds() * 1000 - now.getMilliseconds());
  };
  document.addEventListener("visibilitychange", updateClock);
  window.addEventListener("pagehide", () => { clearTimeout(clockTimer); });
  window.addEventListener("pageshow", updateClock);
  updateClock();
}

const filmstrip = document.querySelector("[data-project-filmstrip]");
if (filmstrip) {
  const track = filmstrip.querySelector("[data-project-track]");
  const cards = [...track.querySelectorAll("[data-project-item]")];
  const controls = filmstrip.querySelector("[data-project-controls]");
  const previous = filmstrip.querySelector("[data-project-prev]");
  const next = filmstrip.querySelector("[data-project-next]");
  const progress = filmstrip.querySelector("[data-project-progress]");
  const meterFill = filmstrip.querySelector(".project-strip-meter > span");
  const desktop = window.matchMedia("(min-width: 901px)");
  let trackFrame = 0, offsets = [], maximum = 0, current = 0, active = false;
  const updateTrack = () => {
    trackFrame = 0;
    if (!enhancementsActive) return;
    const position = track.scrollLeft;
    current = offsets.reduce((nearest, value, index) => Math.abs(value - position) < Math.abs(offsets[nearest] - position) ? index : nearest, 0);
    if (maximum > 0 && position >= maximum - 2) current = cards.length - 1;
    previous.disabled = !active || position <= 2;
    next.disabled = !active || position >= maximum - 2;
    const label = `${cards.length ? current + 1 : 0} / ${cards.length}`;
    if (progress.textContent !== label) progress.textContent = label;
    if (meterFill) meterFill.style.transform = `scaleX(${(maximum > 0 ? position / maximum : 0).toFixed(4)})`;
  };
  const queueTrack = () => { if (!trackFrame && enhancementsActive) trackFrame = requestAnimationFrame(updateTrack); };
  const measureTrack = () => {
    const rect = track.getBoundingClientRect();
    // Align controls with the CSS snap port; the track's leading padding is not a separate slide.
    const snapPadding = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
    offsets = cards.map((card) => Math.max(0, card.getBoundingClientRect().left - rect.left + track.scrollLeft - snapPadding));
    maximum = Math.max(0, track.scrollWidth - track.clientWidth);
    active = desktop.matches && maximum > 2;
    controls.hidden = !active;
    track.tabIndex = active ? 0 : -1;
    track.setAttribute("aria-roledescription", active ? "carousel" : "project collection");
    queueTrack();
  };
  const moveTrack = (index, behavior = reduceMotion.matches ? "instant" : "smooth") => {
    if (!active || !cards.length) return;
    track.scrollTo({ left: Math.max(0, Math.min(maximum, offsets[Math.max(0, Math.min(cards.length - 1, index))])), behavior });
  };
  const stepTrack = (direction) => {
    if (!active) return;
    const positions = [...new Set(offsets.map((offset) => Math.max(0, Math.min(maximum, offset))))];
    const position = direction > 0 ? positions.find((offset) => offset > track.scrollLeft + 2)
      : positions.reverse().find((offset) => offset < track.scrollLeft - 2);
    if (position !== undefined) track.scrollTo({ left: position, behavior: reduceMotion.matches ? "instant" : "smooth" });
  };
  previous.addEventListener("click", () => stepTrack(-1));
  next.addEventListener("click", () => stepTrack(1));
  track.addEventListener("scroll", queueTrack, { passive: true });

  // Tactile pointer drag on desktop filmstrip with an 8px movement threshold
  // so links, details summaries, and text selection remain crisp.
  let dragState = null;
  let suppressClick = false;
  track.addEventListener("pointerdown", (event) => {
    if (!active || event.pointerType === "touch" || event.button !== 0) return;
    if (event.target.closest("a, button, summary, details[open]")) return;
    dragState = { id: event.pointerId, startX: event.clientX, startScroll: track.scrollLeft, moved: false };
  });
  track.addEventListener("pointermove", (event) => {
    if (!dragState || event.pointerId !== dragState.id) return;
    const delta = event.clientX - dragState.startX;
    if (!dragState.moved && Math.abs(delta) < 8) return;
    if (!dragState.moved) {
      dragState.moved = true;
      track.setPointerCapture(event.pointerId);
      track.classList.add("is-dragging-track");
    }
    track.scrollLeft = dragState.startScroll - delta;
  });
  const endTrackDrag = (event) => {
    if (!dragState || event.pointerId !== dragState.id) return;
    const wasMoved = dragState.moved;
    dragState = null;
    track.classList.remove("is-dragging-track");
    if (wasMoved) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 60);
      const nearest = offsets.reduce((best, value, index) => Math.abs(value - track.scrollLeft) < Math.abs(offsets[best] - track.scrollLeft) ? index : best, 0);
      moveTrack(nearest);
    }
  };
  track.addEventListener("pointerup", endTrackDrag);
  track.addEventListener("pointercancel", endTrackDrag);
  track.addEventListener("click", (event) => {
    if (suppressClick) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  track.addEventListener("keydown", (event) => {
    if (!active || event.target !== track || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") stepTrack(event.key === "ArrowLeft" ? -1 : 1);
    else moveTrack(event.key === "Home" ? 0 : cards.length - 1);
  });
  const restoreProjectHash = () => {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const index = cards.findIndex((card) => card.id === id);
    if (index >= 0) moveTrack(index, "instant");
  };
  const positionKey = () => `project-position:${location.pathname}${location.search}${location.hash}`;
  const restoreProjectPosition = () => {
    // Recreated history entries cannot rely on the browser retaining this nested scroller.
    if (performance.getEntriesByType("navigation")[0]?.type === "back_forward") {
      try {
        const id = sessionStorage.getItem(positionKey());
        const index = cards.findIndex((card) => card.id === id);
        if (index >= 0) { moveTrack(index, "instant"); return; }
      } catch { /* Storage may be disabled; the canonical anchor remains usable. */ }
    }
    restoreProjectHash();
  };
  window.addEventListener("hashchange", restoreProjectHash);
  window.addEventListener("resize", measureTrack, { passive: true });
  desktop.addEventListener("change", measureTrack);
  if ("ResizeObserver" in window) new ResizeObserver(measureTrack).observe(track);
  window.addEventListener("pagehide", () => {
    cancelAnimationFrame(trackFrame);
    trackFrame = 0;
    if (!active || !cards.length) return;
    const position = track.scrollLeft;
    const nearest = position >= maximum - 2 ? cards.length - 1
      : offsets.reduce((index, offset, candidate) => Math.abs(offset - position) < Math.abs(offsets[index] - position) ? candidate : index, 0);
    try { sessionStorage.setItem(positionKey(), cards[nearest].id); } catch { /* Browsing does not require storage. */ }
  });
  window.addEventListener("pageshow", (event) => { measureTrack(); if (!event.persisted) restoreProjectPosition(); });
  measureTrack();
  restoreProjectPosition();
}

const lostPlayground = document.querySelector("[data-lost-playground]");
if (lostPlayground) {
  const remix = lostPlayground.querySelector("[data-lost-remix]");
  const pieces = [...lostPlayground.querySelectorAll("[data-lost-atom]")];
  const molecule = remix.querySelector("svg, img");
  let lostFrame = 0, lostPoint = null, bounds = null, animations = [];
  const resetLost = () => {
    cancelAnimationFrame(lostFrame);
    lostFrame = 0;
    lostPoint = null;
    bounds = null;
    ["--lost-x", "--lost-y", "--lost-rotation"].forEach((property) => lostPlayground.style.removeProperty(property));
  };
  const stopLost = () => {
    resetLost();
    animations.forEach((animation) => animation.cancel());
    animations = [];
    remix.disabled = reduceMotion.matches || !enhancementsActive || document.hidden || typeof molecule?.animate !== "function";
  };
  lostPlayground.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch" && fineHover.matches && !remix.disabled) bounds = lostPlayground.getBoundingClientRect();
  });
  lostPlayground.addEventListener("pointermove", (event) => {
    if (!bounds || event.pointerType === "touch" || !fineHover.matches || remix.disabled) return;
    lostPoint = { x: Math.max(-1, Math.min(1, (event.clientX - bounds.left) / bounds.width * 2 - 1)), y: Math.max(-1, Math.min(1, (event.clientY - bounds.top) / bounds.height * 2 - 1)) };
    if (!lostFrame) lostFrame = requestAnimationFrame(() => {
      lostFrame = 0;
      if (!lostPoint) return;
      lostPlayground.style.setProperty("--lost-x", `${lostPoint.x * 10}px`);
      lostPlayground.style.setProperty("--lost-y", `${lostPoint.y * 8}px`);
      lostPlayground.style.setProperty("--lost-rotation", `${lostPoint.x * 3}deg`);
    });
  }, { passive: true });
  lostPlayground.addEventListener("pointerleave", resetLost);
  lostPlayground.addEventListener("pointercancel", resetLost);
  remix.addEventListener("click", () => {
    if (remix.disabled) return;
    animations.forEach((animation) => animation.cancel());
    const targets = pieces.length ? pieces : [molecule];
    animations = targets.map((piece, index) => {
      const angle = index * Math.PI * 2 / targets.length;
      return piece.animate([
        { transform: "translate(0, 0) rotate(0) scale(1)" },
        { transform: `translate(${Math.cos(angle) * 20}px, ${Math.sin(angle) * 20}px) rotate(${index % 2 ? 14 : -14}deg) scale(.92)`, offset: .36 },
        { transform: "translate(0, 0) rotate(0) scale(1)" }
      ], { duration: 900, delay: index * 30, easing: "cubic-bezier(.22,1,.36,1)" });
    });
    const current = animations;
    Promise.allSettled(current.map((animation) => animation.finished)).then(() => { if (animations === current) animations = []; });
  });
  window.addEventListener("scroll", resetLost, { passive: true });
  window.addEventListener("resize", resetLost, { passive: true });
  fineHover.addEventListener("change", resetLost);
  reduceMotion.addEventListener("change", stopLost);
  document.addEventListener("visibilitychange", stopLost);
  window.addEventListener("pagehide", stopLost);
  window.addEventListener("pageshow", stopLost);
  stopLost();
}

const ambianceSections = [...document.querySelectorAll("[data-section-ambiance]")];
if (ambianceSections.length && "IntersectionObserver" in window) {
  const visibleSections = new Map();
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) visibleSections.set(entry.target, entry.intersectionRatio);
      else visibleSections.delete(entry.target);
    });
    if (reduceMotion.matches || !enhancementsActive) return;
    const current = [...visibleSections].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (current) document.body.dataset.ambiance = current.dataset.sectionAmbiance;
  }, { rootMargin: "-15% 0px -20% 0px", threshold: [0, .15, .35, .6] });
  const observeSections = () => {
    observer.disconnect();
    visibleSections.clear();
    if (reduceMotion.matches) { delete document.body.dataset.ambiance; return; }
    ambianceSections.forEach((section) => observer.observe(section));
  };
  reduceMotion.addEventListener("change", observeSections);
  window.addEventListener("pagehide", () => observer.disconnect());
  window.addEventListener("pageshow", observeSections);
  observeSections();
}

// Specular optical spotlight on primary liquid-glass surfaces: caches card bounds
// on pointerenter and writes only custom properties in requestAnimationFrame.
const spotlightCards = [...document.querySelectorAll("[data-spotlight], .paper-card, .anime-deity-heading")];
if (spotlightCards.length) {
  let activeCard = null, cardBounds = null, spotPoint = null, spotFrame = 0;
  const paintSpotlight = () => {
    spotFrame = 0;
    if (!activeCard || !cardBounds || !spotPoint) return;
    const x = Math.max(0, Math.min(cardBounds.width, spotPoint.x - cardBounds.left));
    const y = Math.max(0, Math.min(cardBounds.height, spotPoint.y - cardBounds.top));
    activeCard.style.setProperty("--spot-x", `${x.toFixed(1)}px`);
    activeCard.style.setProperty("--spot-y", `${y.toFixed(1)}px`);
    activeCard.style.setProperty("--spot-opacity", "1");
  };
  const clearSpotlight = () => {
    cancelAnimationFrame(spotFrame);
    spotFrame = 0;
    spotPoint = null;
    cardBounds = null;
    if (activeCard) {
      activeCard.style.setProperty("--spot-opacity", "0");
      activeCard = null;
    }
  };
  spotlightCards.forEach((card) => {
    card.addEventListener("pointerenter", (event) => {
      if (isScrolling || event.pointerType === "touch" || !fineHover.matches || reduceMotion.matches || !enhancementsActive) return;
      if (activeCard && activeCard !== card) activeCard.style.setProperty("--spot-opacity", "0");
      activeCard = card;
      cardBounds = card.getBoundingClientRect();
      spotPoint = { x: event.clientX, y: event.clientY };
      if (!spotFrame) spotFrame = requestAnimationFrame(paintSpotlight);
    });
    card.addEventListener("pointermove", (event) => {
      if (activeCard !== card || event.pointerType === "touch" || !fineHover.matches || reduceMotion.matches) return;
      spotPoint = { x: event.clientX, y: event.clientY };
      if (!spotFrame) spotFrame = requestAnimationFrame(paintSpotlight);
    }, { passive: true });
    card.addEventListener("pointerleave", () => {
      if (activeCard === card) clearSpotlight();
    });
  });
  window.addEventListener("scroll", clearSpotlight, { passive: true });
  window.addEventListener("resize", clearSpotlight, { passive: true });
  reduceMotion.addEventListener("change", clearSpotlight);
  fineHover.addEventListener("change", clearSpotlight);
}

// Ingrassia-Inspired 3D Pastel Particle Ring -> Chibi Researcher Swirl Overture (~5.5s).
// 1) 20 pastel glass pearls spin around an optical-blur 0%->100% counter inside a 3D starfield.
// 2) At 100%, the counter blurs out, the 20 ring pearls unlock, and all particles swirl in 3D
//    around the Y-axis directly into the chibi biology researcher's silhouette on her pedestal.
// 3) "AI for biology" reveals character-by-character from Gaussian blur while the high-res chibi
//    rig crystallizes seamlessly underneath the converged pastel pointillist cloud.
const homeOverture = document.querySelector("[data-home-overture]");
if (homeOverture && document.documentElement.dataset.overture === "active") {
  const canvas = homeOverture.querySelector("[data-overture-canvas]");
  const counter = homeOverture.querySelector("[data-overture-counter]");
  const halo = homeOverture.querySelector("[data-overture-halo]");
  const skipButton = homeOverture.querySelector("[data-overture-skip]");
  const mascotImg = document.querySelector("[data-hero-mascot-art]");
  const rootEl = document.documentElement;
  const ctx = canvas?.getContext("2d", { alpha: true }) || null;
  const TAU = Math.PI * 2;
  const RING_COUNT = 20;
  const TOTAL = window.innerWidth < 768 ? 960 : 1600;
  const CLOUD_PALETTE = [
    [226, 146, 175], // blush rose pearl
    [164, 142, 214], // soft lavender pearl
    [124, 175, 212], // sky cerulean pearl
    [128, 184, 152]  // mint celadon pearl
  ];

  // Single-texture GPU sprite atlas: eliminates 1,600 per-frame arc() path tessellations
  // and ~1,600 dynamic "rgb(...)" string allocations + CSS color parses during the morph.
  const CELL = 16;
  const MAX_SPRITES = 1024;
  const SPRITE_SCALE = 8 / 6;
  const atlas = document.createElement("canvas");
  atlas.width = 512;
  atlas.height = 512;
  const actx = atlas.getContext("2d");
  const spriteU = new Uint16Array(MAX_SPRITES);
  const spriteV = new Uint16Array(MAX_SPRITES);
  const paintAtlasSprite = (slot, r, g, b) => {
    const u = (slot & 31) << 4;
    const v = (slot >> 5) << 4;
    spriteU[slot] = u;
    spriteV[slot] = v;
    if (!actx) return;
    actx.fillStyle = `rgb(${r},${g},${b})`;
    actx.beginPath();
    actx.arc(u + 8, v + 8, 6, 0, TAU);
    actx.fill();
  };
  // Slots 0..511: 8x8x8 continuous RGB morph cube; slots 512..515: exact cloud pearls.
  for (let slot = 0; slot < 512; slot += 1) {
    paintAtlasSprite(
      slot,
      Math.round(((slot >> 6) & 7) * 255 / 7),
      Math.round(((slot >> 3) & 7) * 255 / 7),
      Math.round((slot & 7) * 255 / 7)
    );
  }
  for (let c = 0; c < 4; c += 1) {
    paintAtlasSprite(512 + c, CLOUD_PALETTE[c][0], CLOUD_PALETTE[c][1], CLOUD_PALETTE[c][2]);
  }
  let nextPortraitSlot = 516;
  const portraitSlotByKey = new Map();
  const getPortraitSprite = (r, g, b) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let slot = portraitSlotByKey.get(key);
    if (slot !== undefined) return slot;
    if (nextPortraitSlot < MAX_SPRITES) {
      slot = nextPortraitSlot++;
      paintAtlasSprite(slot, r, g, b);
      portraitSlotByKey.set(key, slot);
      return slot;
    }
    return ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
  };

  const sx = new Float32Array(TOTAL);
  const sy = new Float32Array(TOTAL);
  const sz = new Float32Array(TOTAL);
  const tx = new Float32Array(TOTAL);
  const ty = new Float32Array(TOTAL);
  const tz = new Float32Array(TOTAL);
  const baseSize = new Float32Array(TOTAL);
  const targetSize = new Float32Array(TOTAL);
  const delay = new Float32Array(TOTAL);
  const sinPh1 = new Float32Array(TOTAL);
  const cosPh1 = new Float32Array(TOTAL);
  const sinPh13 = new Float32Array(TOTAL);
  const cosPh13 = new Float32Array(TOTAL);
  const sinPh07 = new Float32Array(TOTAL);
  const cosPh07 = new Float32Array(TOTAL);
  const sinPh17 = new Float32Array(TOTAL);
  const cosPh17 = new Float32Array(TOTAL);
  const cr = new Uint8Array(TOTAL);
  const cg = new Uint8Array(TOTAL);
  const cb = new Uint8Array(TOTAL);
  const pr = new Uint8Array(TOTAL);
  const pg = new Uint8Array(TOTAL);
  const pb = new Uint8Array(TOTAL);
  const pa = new Float32Array(TOTAL);
  const cloudSprite = new Uint16Array(TOTAL);
  const portraitSprite = new Uint16Array(TOTAL);
  const ringCloudCss = CLOUD_PALETTE.map(([r, g, b]) => `rgb(${r},${g},${b})`);

  let vw = Math.max(window.innerWidth, 320);
  let vh = Math.max(window.innerHeight, 480);
  let dpr = 1;
  let mLeft = vw * 0.5 - 160, mTop = vh * 0.5 - 160, mWidth = 320, mHeight = 320;
  let portraitSampled = false, mascotMeasuredAtMorph = false;
  let counterEntered = false, counterExited = false, revealingStarted = false, crystallized = false, dissolving = false;
  let lastPctText = "0%";
  let overtureFrame = 0, cleanupTimer = 0, settled = false;
  const startTime = performance.now();

  const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  // Deterministic pseudo-random generator so every reload feels balanced and organic.
  let seed = 0x51f15e;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const measureMascotRect = () => {
    if (!mascotImg) return;
    const rect = mascotImg.getBoundingClientRect();
    if (rect.width > 40 && rect.height > 40) {
      mLeft = rect.left;
      mTop = rect.top;
      mWidth = rect.width;
      mHeight = rect.height;
    }
  };

  const resizeCanvas = () => {
    vw = Math.max(window.innerWidth, 320);
    vh = Math.max(window.innerHeight, 480);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas && ctx) {
      const nextW = Math.round(vw * dpr);
      const nextH = Math.round(vh * dpr);
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    measureMascotRect();
  };

  // Initialize 3D ambient coordinates + precomputed phase trig tables + fallback chibi targets.
  for (let i = 0; i < TOTAL; i += 1) {
    const palIndex = i & 3;
    const pal = CLOUD_PALETTE[palIndex];
    cr[i] = pal[0];
    cg[i] = pal[1];
    cb[i] = pal[2];
    cloudSprite[i] = 512 + palIndex;

    sx[i] = (rand() - 0.5) * vw * 1.42;
    sy[i] = (rand() - 0.5) * vh * 1.34;
    sz[i] = 45 + rand() * 480;
    const ph = rand() * TAU;
    sinPh1[i] = Math.sin(ph);
    cosPh1[i] = Math.cos(ph);
    sinPh13[i] = Math.sin(ph * 1.3);
    cosPh13[i] = Math.cos(ph * 1.3);
    sinPh07[i] = Math.sin(ph * 0.7);
    cosPh07[i] = Math.cos(ph * 0.7);
    sinPh17[i] = Math.sin(ph * 1.7);
    cosPh17[i] = Math.cos(ph * 1.7);
    baseSize[i] = i < RING_COUNT ? 2.6 : 1.2 + rand() * 1.5;
    delay[i] = i < RING_COUNT ? 0.03 + (i / RING_COUNT) * 0.14 : rand() * 0.36;

    // Fallback silhouette (head + coat bell) replaced as soon as mascotImg decodes.
    const isHead = i % 10 < 6;
    const angle = rand() * TAU;
    const rad = Math.sqrt(rand());
    tx[i] = 0.5 + Math.cos(angle) * rad * (isHead ? 0.24 : 0.28);
    ty[i] = isHead ? 0.36 + Math.sin(angle) * rad * 0.22 : 0.72 + Math.sin(angle) * rad * 0.2;
    tz[i] = (0.5 - rad) * 24;
    targetSize[i] = 1.95;
    pr[i] = pal[0];
    pg[i] = pal[1];
    pb[i] = pal[2];
    pa[i] = 0.88;
    portraitSprite[i] = cloudSprite[i];
  }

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
          if (a < 44) continue;
          const r = data[idx], g = data[idx + 1], b = data[idx + 2];
          const aL = gx > 0 ? data[idx - 4 + 3] : 0;
          const aR = gx < grid - 1 ? data[idx + 4 + 3] : 0;
          const aU = gy > 0 ? data[idx - grid * 4 + 3] : 0;
          const aD = gy < grid - 1 ? data[idx + grid * 4 + 3] : 0;
          const isEdge = aL < 44 || aR < 44 || aU < 44 || aD < 44;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const nx = (gx + 0.5) / grid;
          const ny = (gy + 0.5) / grid;

          // Keep bright lab-coat & highlight pixels legible as soft pastel glass pearls on #fffaf8.
          let dr = r, dg = g, db = b;
          if (lum > 214) {
            const accent = ny < 0.48
              ? (nx < 0.5 ? CLOUD_PALETTE[0] : CLOUD_PALETTE[1])
              : (nx < 0.5 ? CLOUD_PALETTE[2] : CLOUD_PALETTE[3]);
            const mix = Math.min(0.42, (lum - 214) / 95);
            dr = (r * (1 - mix) + accent[0] * mix) * 0.92;
            dg = (g * (1 - mix) + accent[1] * mix) * 0.92;
            db = (b * (1 - mix) + accent[2] * mix) * 0.92;
          }
          if (isEdge) {
            dr *= 0.87;
            dg *= 0.87;
            db *= 0.87;
          }

          const rr = Math.max(0, Math.min(255, Math.round(dr)));
          const gg = Math.max(0, Math.min(255, Math.round(dg)));
          const bb = Math.max(0, Math.min(255, Math.round(db)));
          const entry = {
            nx,
            ny,
            nz: ((255 - lum) / 255 - 0.35) * 26,
            r: rr,
            g: gg,
            b: bb,
            a: Math.min(0.96, (a / 255) * (isEdge ? 0.96 : 0.88)),
            s: isEdge ? 2.1 : 1.82 + (1 - lum / 255) * 0.58,
            slot: getPortraitSprite(rr, gg, bb)
          };
          candidates.push(entry);
          if (isEdge) candidates.push(entry);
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
        const jitterSpan = 0.72 / grid;
        for (let i = 0; i < TOTAL; i += 1) {
          const pick = candidates[i % candidates.length];
          tx[i] = clamp01(pick.nx + (rand() - 0.5) * jitterSpan);
          ty[i] = clamp01(pick.ny + (rand() - 0.5) * jitterSpan);
          tz[i] = pick.nz;
          pr[i] = pick.r;
          pg[i] = pick.g;
          pb[i] = pick.b;
          pa[i] = pick.a;
          targetSize[i] = pick.s;
          portraitSprite[i] = pick.slot;
        }
      }
    } catch {
      /* Keep procedural silhouette fallback if canvas readback is restricted */
    }
  };

  resizeCanvas();
  if (mascotImg?.complete && mascotImg.naturalWidth > 0) sampleMascotSilhouette();
  else mascotImg?.addEventListener("load", sampleMascotSilhouette, { once: true });
  document.fonts?.ready.then(() => { if (!settled) measureMascotRect(); });

  requestAnimationFrame(() => {
    if (settled) return;
    if (canvas) canvas.dataset.ready = "true";
    if (halo) halo.dataset.visible = "true";
  });

  const triggerCrystallize = () => {
    if (crystallized) return;
    crystallized = true;
    window.dispatchEvent(new CustomEvent("u1x:overture-crystallize"));
  };

  const completeOverture = () => {
    if (settled) return;
    settled = true;
    cancelAnimationFrame(overtureFrame);
    clearTimeout(safetyTimer);
    clearTimeout(cleanupTimer);
    window.removeEventListener("keydown", onOvertureKey);
    window.removeEventListener("resize", resizeCanvas);
    try { sessionStorage.setItem("u1x-overture", "1"); } catch { /* Optional session hint */ }
    triggerCrystallize();
    if (ctx) ctx.clearRect(0, 0, vw, vh);
    delete rootEl.dataset.overture;
    window.dispatchEvent(new CustomEvent("u1x:overture-done"));
  };

  const skipOverture = (immediate = false) => {
    if (settled) return;
    cancelAnimationFrame(overtureFrame);
    clearTimeout(safetyTimer);
    clearTimeout(cleanupTimer);
    window.removeEventListener("keydown", onOvertureKey);
    try { sessionStorage.setItem("u1x-overture", "1"); } catch { /* Optional session hint */ }
    if (immediate || reduceMotion.matches) {
      completeOverture();
      return;
    }
    if (counter) delete counter.dataset.entered;
    if (halo) halo.dataset.releasing = "true";
    if (canvas) canvas.dataset.dissolve = "true";
    rootEl.dataset.overture = "revealing";
    triggerCrystallize();
    cleanupTimer = setTimeout(completeOverture, 600);
  };

  const onOvertureKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      skipOverture(false);
    }
  };

  const renderOverture = (now) => {
    if (settled) return;
    const elapsed = now - startTime;
    const tSec = elapsed * 0.001;

    // Beat 1 & 2: Optical blur counter (0% -> 100%) with accelerated cubic ramp.
    if (!counterEntered && elapsed >= 460) {
      counterEntered = true;
      if (counter) counter.dataset.entered = "true";
    }
    if (elapsed >= 760 && elapsed <= 2720 && counter) {
      const ramp = clamp01((elapsed - 760) / 1900);
      const eased = 0.24 * ramp + 0.76 * Math.pow(ramp, 2.25);
      const pct = `${Math.min(100, Math.round(eased * 100))}%`;
      if (pct !== lastPctText) {
        lastPctText = pct;
        counter.textContent = pct;
      }
    } else if (elapsed > 2720 && lastPctText !== "100%" && counter) {
      lastPctText = "100%";
      counter.textContent = "100%";
    }

    // Beat 3: Blur out "100%" & release ring halo just before the 3D vortex morph.
    if (!counterExited && elapsed >= 2980) {
      counterExited = true;
      if (counter) delete counter.dataset.entered;
      if (halo) halo.dataset.releasing = "true";
    }

    if (!mascotMeasuredAtMorph && elapsed >= 3020) {
      mascotMeasuredAtMorph = true;
      if (!portraitSampled) sampleMascotSilhouette();
      measureMascotRect();
    }

    // Beat 4: Dissolve backdrop & unleash composited hero typography + header.
    if (!revealingStarted && elapsed >= 3920) {
      revealingStarted = true;
      rootEl.dataset.overture = "revealing";
    }

    // Beat 5: Cross-fade high-res chibi rig directly underneath converged pastel silhouette.
    if (!crystallized && elapsed >= 4700) {
      triggerCrystallize();
    }

    if (ctx) {
      ctx.clearRect(0, 0, vw, vh);
      const fov = 620;
      const cx = vw * 0.5;
      const cy = vh * 0.5;
      const mcx = mLeft + mWidth * 0.5;
      const mcy = mTop + mHeight * 0.5;
      const scaleFactor = Math.max(0.68, Math.min(1.08, mWidth / 380));

      const ringIntro = easeOutCubic(clamp01(elapsed / 680));
      const ringMix = 1 - easeInOutCubic(clamp01((elapsed - 3060) / 700));
      const formation = clamp01((elapsed - 3100) / 1720);
      const ringRadius = (vw <= 460 ? 46 : 58) * (0.74 + 0.26 * ringIntro);

      // Frame-level trig constants replace 6,400+ per-particle Math.sin/Math.cos calls.
      const s068 = Math.sin(tSec * 0.68), c068 = Math.cos(tSec * 0.68);
      const s058 = Math.sin(tSec * 0.58), c058 = Math.cos(tSec * 0.58);
      const s050 = Math.sin(tSec * 0.5), c050 = Math.cos(tSec * 0.5);
      const s230 = Math.sin(tSec * 2.3), c230 = Math.cos(tSec * 2.3);

      for (let i = TOTAL - 1; i >= 0; i -= 1) {
        const d = delay[i];
        const localForm = formation <= d ? 0 : formation >= 1 ? 1 : (formation - d) / (1 - d);
        const formEase = localForm <= 0 ? 0 : localForm >= 1 ? 1 : easeOutCubic(localForm);
        const cloudWeight = 1 - formEase;

        const targetX = (tx[i] - 0.5) * mWidth;
        const targetY = (ty[i] - 0.5) * mHeight;
        const targetZ = tz[i];

        let rx, ry, rz;
        if (cloudWeight <= 0.0005) {
          rx = targetX;
          ry = targetY;
          rz = targetZ;
        } else {
          const driftX = (s068 * cosPh1[i] + c068 * sinPh1[i]) * 14 * cloudWeight;
          const driftY = (c058 * cosPh13[i] - s058 * sinPh13[i]) * 12 * cloudWeight;
          const driftZ = (s050 * cosPh07[i] + c050 * sinPh07[i]) * 24 * cloudWeight;
          const lx = (sx[i] + driftX) * cloudWeight + targetX * formEase;
          const ly = (sy[i] + driftY) * cloudWeight + targetY * formEase;
          const lz = (sz[i] + driftZ) * cloudWeight + targetZ * formEase;

          if (localForm <= 0.0005) {
            rx = lx;
            ry = ly;
            rz = lz;
          } else {
            const sinArc = Math.sin(localForm * Math.PI);
            const swirl = sinArc * (1 - localForm * 0.32) * 1.65;
            const cosS = Math.cos(swirl);
            const sinS = Math.sin(swirl);
            rx = lx * cosS - lz * sinS;
            rz = lx * sinS + lz * cosS;
            ry = ly + sinArc * cosPh1[i] * 14;
          }
        }

        const persp = fov / Math.max(140, fov + rz);
        const ax = cx + (mcx - cx) * formEase;
        const ay = cy + (mcy - cy) * formEase;
        let px = ax + rx * persp;
        let py = ay + ry * persp;

        if (i < RING_COUNT && ringMix > 0.004) {
          const slotAngle = (i / RING_COUNT) * TAU;
          const rotAngle = slotAngle - tSec * 1.38;
          const ringX = cx + Math.cos(rotAngle) * ringRadius;
          const ringY = cy + Math.sin(rotAngle) * ringRadius;
          px = px * (1 - ringMix) + ringX * ringMix;
          py = py * (1 - ringMix) + ringY * ringMix;

          const wave = Math.pow(0.5 + 0.5 * Math.sin(tSec * 3.6 - slotAngle * 2), 2);
          const ringPearlR = (2.15 + wave * 2.25) * (0.85 + 0.15 * ringIntro);
          const morphR = targetSize[i] * scaleFactor;
          const r = morphR * (1 - ringMix) + ringPearlR * ringMix;
          const ringAlpha = (0.42 + wave * 0.54) * ringIntro;
          const alpha = pa[i] * (1 - ringMix) + ringAlpha * ringMix;
          const palCss = ringCloudCss[i & 3];

          if (ringMix > 0.18 && wave > 0.25) {
            ctx.globalAlpha = alpha * 0.22 * ringMix;
            ctx.fillStyle = palCss;
            ctx.beginPath();
            ctx.arc(px, py, r * 2.15, 0, TAU);
            ctx.fill();
          }
          const slot = formEase <= 0.02
            ? cloudSprite[i]
            : formEase >= 0.98
              ? portraitSprite[i]
              : (((cr[i] * cloudWeight + pr[i] * formEase) >> 5) << 6)
                | (((cg[i] * cloudWeight + pg[i] * formEase) >> 5) << 3)
                | ((cb[i] * cloudWeight + pb[i] * formEase) >> 5);
          const half = r * SPRITE_SCALE;
          ctx.globalAlpha = alpha;
          ctx.drawImage(atlas, spriteU[slot], spriteV[slot], CELL, CELL, px - half, py - half, half * 2, half * 2);

          if (ringMix > 0.25 && wave > 0.45) {
            ctx.globalAlpha = 0.72 * ringMix * wave;
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(px - r * 0.28, py - r * 0.28, Math.max(0.7, r * 0.34), 0, TAU);
            ctx.fill();
          }
          continue;
        }

        if (px < -12 || px > vw + 12 || py < -12 || py > vh + 12) continue;

        let alpha;
        if (cloudWeight <= 0.0005) {
          alpha = pa[i];
        } else {
          const twinkle = 0.3 + 0.42 * (0.5 + 0.5 * (s230 * cosPh17[i] + c230 * sinPh17[i]));
          let cloudAlpha = twinkle * Math.min(1, persp * 1.08);
          if (ringMix > 0.1) {
            const dxC = px - cx, dyC = py - cy;
            const distSq = dxC * dxC + dyC * dyC;
            if (distSq < 7400) {
              const clear = Math.max(0, (Math.sqrt(distSq) - 38) / 48);
              cloudAlpha *= 1 - ringMix * (1 - clear);
            }
          }
          alpha = cloudAlpha * cloudWeight + pa[i] * formEase;
        }
        if (alpha < 0.025) continue;

        const r = (baseSize[i] * persp) * cloudWeight + (targetSize[i] * scaleFactor) * formEase;
        const slot = formEase <= 0.02
          ? cloudSprite[i]
          : formEase >= 0.98
            ? portraitSprite[i]
            : (((cr[i] * cloudWeight + pr[i] * formEase) >> 5) << 6)
              | (((cg[i] * cloudWeight + pg[i] * formEase) >> 5) << 3)
              | ((cb[i] * cloudWeight + pb[i] * formEase) >> 5);
        const half = r * SPRITE_SCALE;
        ctx.globalAlpha = alpha;
        ctx.drawImage(atlas, spriteU[slot], spriteV[slot], CELL, CELL, px - half, py - half, half * 2, half * 2);
      }
      ctx.globalAlpha = 1;
    }

    // Once formation reaches 100% (elapsed >= 4840ms), every particle is stationary at its
    // converged portrait coordinate: freeze the bitmap and let the GPU compositor dissolve it
    // at 0% JS/Canvas cost for a seamless handoff to the homepage.
    if (elapsed >= 4840) {
      if (!dissolving) {
        dissolving = true;
        if (canvas) canvas.dataset.dissolve = "true";
      }
      cleanupTimer = setTimeout(completeOverture, 600);
      return;
    }

    overtureFrame = requestAnimationFrame(renderOverture);
  };

  const safetyTimer = setTimeout(() => skipOverture(true), 7400);
  skipButton?.addEventListener("click", () => skipOverture(false), { once: true });
  window.addEventListener("keydown", onOvertureKey);
  window.addEventListener("resize", resizeCanvas, { passive: true });
  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) skipOverture(true);
  });
  overtureFrame = requestAnimationFrame(renderOverture);
} else if (!homeOverture && document.documentElement.dataset.overture) {
  delete document.documentElement.dataset.overture;
}

// Homepage Act II: Triptych Card Highlight
const workTriptych = document.querySelector("[data-work-triptych]");
if (workTriptych) {
  const workCards = [...workTriptych.querySelectorAll("[data-work-card]")];
  let activeWork = workCards.find((card) => card.classList.contains("is-active")) || null;
  const activateWorkCard = (target) => {
    if (target === activeWork) return;
    activeWork = target;
    workCards.forEach((card) => card.classList.toggle("is-active", card === target));
  };
  workCards.forEach((card) => {
    card.addEventListener("pointerenter", (event) => {
      if (!isScrolling && event.pointerType !== "touch" && fineHover.matches) activateWorkCard(card);
    });
    card.addEventListener("focusin", () => activateWorkCard(card));
  });
}

// Homepage Scroll Progress Bar, 4-Act Chapter Rail & Scroll-Scrub Depth
if (document.body.classList.contains("page-home")) {
  const scrollBarFill = document.querySelector("[data-home-scroll-bar]");
  const chapterRailFill = document.querySelector("[data-chapter-fill]");
  const chapterSections = [...document.querySelectorAll("[data-home-chapter]")];
  const railLinks = [...document.querySelectorAll("[data-chapter-target]")];
  const scrubSections = [...document.querySelectorAll("[data-scroll-scrub]")];
  let scrollFrame = 0, metricsDirty = true;
  let maxScroll = 1, viewH = innerHeight;
  let lastProgressText = "", lastActiveChapterId = null;
  let chapterOffsets = [], scrubOffsets = [];

  const measureHomeScroll = () => {
    viewH = innerHeight;
    maxScroll = Math.max(1, document.documentElement.scrollHeight - viewH);
    chapterOffsets = chapterSections.map((section) => ({
      id: section.dataset.homeChapter,
      top: section.getBoundingClientRect().top + scrollY
    }));
    scrubOffsets = scrubSections.map((section) => {
      const rect = section.getBoundingClientRect();
      return { node: section, top: rect.top + scrollY, height: rect.height, lastValue: "" };
    });
    metricsDirty = false;
  };

  const paintHomeScroll = () => {
    scrollFrame = 0;
    if (!enhancementsActive) return;
    if (metricsDirty) measureHomeScroll();
    const y = scrollY;
    const progress = Math.max(0, Math.min(1, y / maxScroll));
    const progressText = progress.toFixed(4);
    // Write directly to the two leaf progress indicators instead of documentElement,
    // avoiding full-document inherited custom property invalidation on every scroll frame.
    if (progressText !== lastProgressText) {
      lastProgressText = progressText;
      if (scrollBarFill) scrollBarFill.style.transform = `scaleX(${progressText})`;
      if (chapterRailFill) chapterRailFill.style.transform = `scaleY(${progressText})`;
    }

    if (chapterOffsets.length && railLinks.length) {
      const triggerLine = y + viewH * 0.36;
      let activeId = chapterOffsets[0].id;
      for (const item of chapterOffsets) {
        if (item.top <= triggerLine) activeId = item.id;
      }
      if (y >= maxScroll - 8) activeId = chapterOffsets.at(-1).id;
      if (activeId !== lastActiveChapterId) {
        lastActiveChapterId = activeId;
        railLinks.forEach((link) => {
          const active = link.dataset.chapterTarget === activeId;
          link.classList.toggle("is-active", active);
          if (active) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      }
    }

    if (!reduceMotion.matches) {
      scrubOffsets.forEach((entryObj) => {
        const { node, top } = entryObj;
        const entry = Math.max(0, Math.min(1, (y + viewH - top) / (viewH * 0.58)));
        const easedText = (1 - Math.pow(1 - entry, 2.4)).toFixed(3);
        if (node.dataset.scrubReady !== "true") node.dataset.scrubReady = "true";
        if (entryObj.lastValue !== easedText) {
          entryObj.lastValue = easedText;
          node.style.setProperty("--scrub", easedText);
        }
      });
    }
  };

  const queueHomeScroll = () => {
    if (!scrollFrame && enhancementsActive) scrollFrame = requestAnimationFrame(paintHomeScroll);
  };

  window.addEventListener("scroll", queueHomeScroll, { passive: true });
  window.addEventListener("resize", () => { metricsDirty = true; queueHomeScroll(); }, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(() => { metricsDirty = true; queueHomeScroll(); }).observe(document.body);
  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) scrubSections.forEach((node) => { delete node.dataset.scrubReady; node.style.removeProperty("--scrub"); });
    else { metricsDirty = true; queueHomeScroll(); }
  });
  document.fonts?.ready.then(() => { metricsDirty = true; queueHomeScroll(); });
  queueHomeScroll();
}

// 3D Perspective Holographic Card Tilt (cached bounds, composited transform + glare)
const tiltCards = [...document.querySelectorAll("[data-tilt-card]")];
if (tiltCards.length) {
  let tiltActive = null, tiltRect = null, tiltPoint = null, tiltFrame = 0;
  const paintTilt = () => {
    tiltFrame = 0;
    if (!tiltActive || !tiltRect || !tiltPoint) return;
    const nx = Math.max(-1, Math.min(1, (tiltPoint.x - tiltRect.left) / tiltRect.width * 2 - 1));
    const ny = Math.max(-1, Math.min(1, (tiltPoint.y - tiltRect.top) / tiltRect.height * 2 - 1));
    const gx = Math.max(0, Math.min(100, ((nx + 1) / 2) * 100));
    const gy = Math.max(0, Math.min(100, ((ny + 1) / 2) * 100));
    tiltActive.style.setProperty("--tilt-rx", `${(-ny * 3.6).toFixed(2)}deg`);
    tiltActive.style.setProperty("--tilt-ry", `${(nx * 4.2).toFixed(2)}deg`);
    tiltActive.style.setProperty("--glare-x", `${gx.toFixed(1)}%`);
    tiltActive.style.setProperty("--glare-y", `${gy.toFixed(1)}%`);
    tiltActive.style.setProperty("--glare-opacity", "1");
  };
  const resetTilt = () => {
    cancelAnimationFrame(tiltFrame);
    tiltFrame = 0;
    tiltPoint = null;
    tiltRect = null;
    if (tiltActive) {
      ["--tilt-rx", "--tilt-ry"].forEach((prop) => tiltActive.style.removeProperty(prop));
      tiltActive.style.setProperty("--glare-opacity", "0");
      tiltActive = null;
    }
  };
  tiltCards.forEach((card) => {
    card.addEventListener("pointerenter", (event) => {
      if (isScrolling || event.pointerType === "touch" || !fineHover.matches || reduceMotion.matches || !enhancementsActive) return;
      if (tiltActive && tiltActive !== card) resetTilt();
      tiltActive = card;
      tiltRect = card.getBoundingClientRect();
      tiltPoint = { x: event.clientX, y: event.clientY };
      if (!tiltFrame) tiltFrame = requestAnimationFrame(paintTilt);
    });
    card.addEventListener("pointermove", (event) => {
      if (tiltActive !== card || event.pointerType === "touch" || !fineHover.matches || reduceMotion.matches) return;
      tiltPoint = { x: event.clientX, y: event.clientY };
      if (!tiltFrame) tiltFrame = requestAnimationFrame(paintTilt);
    }, { passive: true });
    card.addEventListener("pointerleave", () => { if (tiltActive === card) resetTilt(); });
  });
  window.addEventListener("scroll", resetTilt, { passive: true });
  window.addEventListener("resize", resetTilt, { passive: true });
  reduceMotion.addEventListener("change", resetTilt);
}

// Collector shelves (Gamer & Anime): above-the-fold cards paint immediately without
// concealing initial viewport content; below-the-fold cards deal in smoothly and
// release their CSS animations once settled.
const collectionGrids = [...document.querySelectorAll("[data-collection-grid]")];
if (collectionGrids.length) {
  const cardSelector = "[data-collect-card]";
  const allCards = collectionGrids.flatMap((grid) => [...grid.querySelectorAll(cardSelector)]);
  let dealObserver = null;

  const revealAllCards = () => {
    dealObserver?.disconnect();
    dealObserver = null;
    allCards.forEach((card) => {
      card.dataset.collect = "done";
      card.style.removeProperty("--deal-delay");
    });
  };

  if ("IntersectionObserver" in window && !reduceMotion.matches) {
    // Batch-read initial viewport visibility before arming [data-collect-armed="true"].
    const foldLimit = innerHeight - 16;
    const initialStates = allCards.map((card) => ({
      card,
      visible: card.getBoundingClientRect().top < foldLimit && card.dataset.collectCard !== "summon"
    }));
    dealObserver = new IntersectionObserver((entries) => {
      const arriving = entries.filter((entry) => entry.isIntersecting);
      if (!arriving.length) return;
      arriving.sort((a, b) => (a.boundingClientRect.top - b.boundingClientRect.top) || (a.boundingClientRect.left - b.boundingClientRect.left));
      let row = -1, column = 0, rowTop = -Infinity, summonIndex = 0;
      arriving.forEach((entry) => {
        const card = entry.target;
        const { top } = entry.boundingClientRect;
        if (top - rowTop > 12) { row += 1; column = 0; rowTop = top; } else column += 1;
        const delay = card.dataset.collectCard === "summon"
          ? Math.min(600, summonIndex++ * 95)
          : Math.min(220, (row * 2 + column) * 24);
        card.style.setProperty("--deal-delay", `${delay}ms`);
        card.dataset.collect = "in";
        card.addEventListener("animationend", () => {
          card.dataset.collect = "done";
          card.style.removeProperty("--deal-delay");
        }, { once: true });
        dealObserver?.unobserve(card);
      });
    }, { rootMargin: "0px 0px -4% 0px", threshold: 0.01 });
    initialStates.forEach(({ card, visible }) => {
      if (visible) card.dataset.collect = "done";
      else dealObserver.observe(card);
    });
    collectionGrids.forEach((grid) => { grid.dataset.collectArmed = "true"; });
  }
  reduceMotion.addEventListener("change", () => { if (reduceMotion.matches) revealAllCards(); });
  window.addEventListener("pagehide", () => { if (dealObserver) revealAllCards(); });

  let tiltCard = null, tiltRect = null, tiltPoint = null, tiltFrame = 0;
  const canTilt = (event) => !isScrolling && event.pointerType !== "touch" && fineHover.matches && !reduceMotion.matches && enhancementsActive;
  const paintCardTilt = () => {
    tiltFrame = 0;
    if (!tiltCard || !tiltRect || !tiltPoint) return;
    const nx = Math.max(0, Math.min(1, (tiltPoint.x - tiltRect.left) / tiltRect.width));
    const ny = Math.max(0, Math.min(1, (tiltPoint.y - tiltRect.top) / tiltRect.height));
    const strength = tiltCard.dataset.collectCard === "summon" ? 10 : 7;
    tiltCard.style.setProperty("--rx", `${((0.5 - ny) * strength).toFixed(2)}deg`);
    tiltCard.style.setProperty("--ry", `${((nx - 0.5) * strength * 1.2).toFixed(2)}deg`);
    tiltCard.style.setProperty("--mx", `${(nx * 100).toFixed(1)}%`);
    tiltCard.style.setProperty("--my", `${(ny * 100).toFixed(1)}%`);
  };
  const queueCardTilt = () => { if (!tiltFrame) tiltFrame = requestAnimationFrame(paintCardTilt); };
  const releaseCardTilt = () => {
    cancelAnimationFrame(tiltFrame);
    tiltFrame = 0;
    tiltPoint = null;
    tiltRect = null;
    if (!tiltCard) return;
    ["--rx", "--ry", "--mx", "--my"].forEach((prop) => tiltCard.style.removeProperty(prop));
    delete tiltCard.dataset.tilting;
    tiltCard = null;
  };

  collectionGrids.forEach((grid) => {
    grid.addEventListener("pointerover", (event) => {
      if (!canTilt(event)) return;
      const card = event.target.closest(cardSelector);
      if (!card || !grid.contains(card) || card === tiltCard) return;
      releaseCardTilt();
      tiltCard = card;
      tiltRect = card.getBoundingClientRect();
      card.dataset.tilting = "true";
      tiltPoint = { x: event.clientX, y: event.clientY };
      queueCardTilt();
    });
    // O(1) pointer tracking without closest() DOM traversal on 1,000 Hz mouse move events.
    grid.addEventListener("pointermove", (event) => {
      if (!tiltCard || isScrolling || event.pointerType === "touch") return;
      tiltPoint = { x: event.clientX, y: event.clientY };
      queueCardTilt();
    }, { passive: true });
    grid.addEventListener("pointerout", (event) => {
      if (tiltCard && !tiltCard.contains(event.relatedTarget)) releaseCardTilt();
    });
  });
  window.addEventListener("scroll", releaseCardTilt, { passive: true });
  window.addEventListener("resize", releaseCardTilt, { passive: true });
  window.addEventListener("blur", releaseCardTilt);
  window.addEventListener("pagehide", releaseCardTilt);
  fineHover.addEventListener("change", releaseCardTilt);
  reduceMotion.addEventListener("change", releaseCardTilt);
}

// Magnetic Pull Micro-Physics on Primary Interactive Pills
const magneticControls = [...document.querySelectorAll("[data-magnetic]")];
if (magneticControls.length) {
  let magNode = null, magRect = null, magPoint = null, magFrame = 0;
  const paintMagnetic = () => {
    magFrame = 0;
    if (!magNode || !magRect || !magPoint) return;
    const dx = Math.max(-1, Math.min(1, (magPoint.x - (magRect.left + magRect.width / 2)) / (magRect.width / 2)));
    const dy = Math.max(-1, Math.min(1, (magPoint.y - (magRect.top + magRect.height / 2)) / (magRect.height / 2)));
    magNode.style.setProperty("--mag-x", `${(dx * 4.5).toFixed(2)}px`);
    magNode.style.setProperty("--mag-y", `${(dy * 3.5).toFixed(2)}px`);
  };
  const resetMagnetic = () => {
    cancelAnimationFrame(magFrame);
    magFrame = 0;
    magPoint = null;
    magRect = null;
    if (magNode) {
      magNode.style.removeProperty("--mag-x");
      magNode.style.removeProperty("--mag-y");
      magNode = null;
    }
  };
  magneticControls.forEach((node) => {
    node.addEventListener("pointerenter", (event) => {
      if (isScrolling || event.pointerType === "touch" || !fineHover.matches || reduceMotion.matches || !enhancementsActive) return;
      if (magNode && magNode !== node) resetMagnetic();
      magNode = node;
      magRect = node.getBoundingClientRect();
      magPoint = { x: event.clientX, y: event.clientY };
      if (!magFrame) magFrame = requestAnimationFrame(paintMagnetic);
    });
    node.addEventListener("pointermove", (event) => {
      if (magNode !== node || event.pointerType === "touch" || !fineHover.matches || reduceMotion.matches) return;
      magPoint = { x: event.clientX, y: event.clientY };
      if (!magFrame) magFrame = requestAnimationFrame(paintMagnetic);
    }, { passive: true });
    node.addEventListener("pointerleave", () => { if (magNode === node) resetMagnetic(); });
    node.addEventListener("click", resetMagnetic);
  });
  window.addEventListener("scroll", resetMagnetic, { passive: true });
  reduceMotion.addEventListener("change", resetMagnetic);
}
