#!/usr/bin/env node
/**
 * Style-unified AI artwork generation pipeline using the OpenAI Images API (default: gpt-image-2.5-sunburst).
 *
 * Zero external npm dependencies: uses Node.js >=20 built-ins (fetch, FormData, Blob, node:fs/promises,
 * node:crypto, node:child_process) and the existing Python Pillow environment for PNG/WebP post-processing
 * and AVIF/WebP project thumbnail regeneration.
 *
 * Environment variables:
 *   OPENAI_API_KEY       Required for live generation (not needed with --dry-run).
 *   OPENAI_BASE_URL      Optional API base URL (default: https://api.openai.com/v1).
 *   OPENAI_IMAGE_MODEL   Optional model ID (default: gpt-image-2.5-sunburst; overridden by --model).
 *   PYTHON               Optional Python executable path with Pillow installed.
 *
 * Examples:
 *   node scripts/generate-gpt-images.mjs --dry-run
 *   node scripts/generate-gpt-images.mjs --target visualize --dry-run
 *   OPENAI_API_KEY=... node scripts/generate-gpt-images.mjs --target all --stage-mascot
 *   OPENAI_API_KEY=... node scripts/generate-gpt-images.mjs --target mascot --stage-mascot --mascot-preview path/to/mascot-candidate.png
 *   node scripts/generate-gpt-images.mjs --adopt-mascot
 *   OPENAI_API_KEY=... node scripts/generate-gpt-images.mjs --target all --skip-og --model gpt-image-2.5-sunburst
 */

import { randomBytes } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { access, mkdtemp, readdir, readFile, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-image-2.5-sunburst";
const DEFAULT_QUALITY = "high";
const REQUEST_TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 2_000;
const ALLOWED_TARGETS = new Set(["visualize", "mascot", "og"]);
const TARGET_ORDER = ["visualize", "mascot", "og"];
const ALLOWED_QUALITIES = new Set(["low", "medium", "high", "auto"]);

const TARGETS = {
  visualize: {
    id: "visualize",
    title: "Visualize_prtebd concept cover",
    endpoint: "/images/generations",
    apiSize: "1536x1024",
    background: "opaque",
    outputFormat: "png",
    outputRelativePath: "public/images/projects/visualize-prtebd-cover.png",
    publicPath: "/images/projects/visualize-prtebd-cover.png",
    finalWidth: 1672,
    finalHeight: 941,
    aspectNote: "16:9 landscape fitted cleanly to 1672x941 matching pekp-cover.png & haru-cover.png",
    dataUpdates: [
      "data/projects.json (sets visualize-prtebd.cover while preserving visualize-prtebd.example untouched)",
      "public/images/thumbnails/projects/visualize-prtebd-cover.{avif,webp} via scripts/generate-image-thumbnails.py --collections projects --force"
    ],
    imageAlt:
      "AI-generated concept illustration for Visualize_prtebd: translucent frosted-glass manifold lenses and satin-ceramic protein embedding clusters in sky blue, mint green, blush pink, and soft lavender connected by fine pearlescent arcs.",
    label: "Concept illustration",
    prompt: [
      "Use case: stylized-concept.",
      "Asset type: landscape project cover for Visualize_prtebd, an open-source tool for generating protein language model embeddings and visualizing protein sequence families with t-SNE and UMAP.",
      "Primary request: a refined, premium editorial 3D concept illustration for protein embedding spaces, paired directly with the PEKP enzyme-kinetics cover and Haru learning cover using the exact same warm-white studio cyclorama, frosted glass, satin ceramic materials, soft daylight caustics, and balanced central composition.",
      "Scene/backdrop: a clean seamless warm-white studio surface and backdrop with a very subtle pale sky-blue to whisper-soft lavender daylight gradient.",
      "Subject: a sculptural translucent frosted-glass 3D manifold composed of smooth curved glass lenses resting and gently hovering above the studio floor, cradling four harmoniously separated clusters of glowing satin-ceramic and frosted-glass protein embedding spheres in soft sky blue, pale mint green, blush pink, and soft lavender. Whisper-fine pearlescent glass arcs subtly link nearby spheres within each family cluster, evoking structured high-dimensional protein representation spaces. This is conceptual artwork, not a literal scatter plot or experimental result.",
      "Style/medium: sophisticated 3D still life, translucent frosted glass with crisp specular rim highlights and delicate refraction, smooth satin ceramic and alabaster, restrained soft physical contact shadows on the warm-white floor.",
      "Composition/framing: wide horizontal 16:9 safe composition inside the frame; a balanced central sculptural arrangement occupying about two thirds of the frame width and centered vertically with generous clean warm-white breathing room on all four sides so it reads cleanly at a small website thumbnail size and frames cleanly at 16:9.",
      "Lighting/mood: diffuse studio daylight from upper left, soft caustic reflections, calm, serene, and analytical.",
      "Color palette: warm white, soft sky blue, pale mint green, blush pink, and soft lavender only; low saturation, luminous and airy; no neon colors, no dark or black backgrounds, and no harsh black lines.",
      "Text: strictly no text, no letters, no numbers, no axes, no gridlines, no labels, no logos, and no watermark.",
      "Constraints: create an original conceptual 3D project cover matching the PEKP and Haru still-life series; avoid UI screenshots, matplotlib plots, legends, tick marks, scientific claims, dark outlines, stock-photo lab props, or cluttered decoration."
    ].join("\n")
  },

  mascot: {
    id: "mascot",
    title: "Casual-outfit Prisma Illya chibi mascot",
    endpoint: "/images/generations",
    apiSize: "1024x1024",
    background: "transparent",
    outputFormat: "png",
    outputRelativePath: "public/images/bio-mascot-illya.webp",
    publicPath: "/images/bio-mascot-illya.webp",
    blinkOutputRelativePath: "public/images/bio-mascot-illya-blink.webp",
    blinkPublicPath: "/images/bio-mascot-illya-blink.webp",
    finalWidth: 1254,
    finalHeight: 1254,
    marginRatio: 0.06,
    aspectNote: "1:1 transparent RGBA trimmed & padded cleanly to 1254x1254 WebP (q92, alpha preserved)",
    dataUpdates: [
      "data/profile.json (updates heroMascot.image, width, height, imageAlt; preserves interactionLabel; removes stale 4-part rig keys)",
      "data/hero-mascot-provenance.json (records model, prompt, alpha bounds, SHA-256 checksums, and optional blink asset metadata)"
    ],
    imageAlt:
      "Chibi casual-outfit Illyasviel von Einzbern with silky silver-ivory hair, a soft crimson-rose side hair ribbon, warm ruby-rose eyes, a pastel blush-pink knit cardigan over a warm-white collared blouse and cream-lavender pleated skirt, holding a translucent frosted-glass protein-ribbon tablet while giving a cheerful wave.",
    prompt: [
      "Use case: standalone-character-mascot.",
      "Asset type: full-body anime chibi character mascot on a true transparent alpha background for a clean, light, warm-white pastel liquid-glass personal academic website.",
      "Primary request: create ONE adorable, polished chibi (2.5 to 3 heads tall) illustration of casual-outfit Illyasviel von Einzbern (everyday casual Prisma Illya from Fate/kaleid liner Prisma☆Illya) harmonized to match a warm pastel crayon-storybook anime avatar and a translucent frosted-glass warm-white webpage.",
      "Character design:",
      "1. Likeness, hair, and face: unmistakable casual Prisma Illya likeness with long, silky silver-white / pale pearl-ivory hair, soft wispy bangs, and gently flowing shoulder-to-waist waves. Wearing her iconic soft muted crimson-rose / berry-blush fabric ribbon tied neatly as a side bow on the upper right side of her head (viewer's right) with soft trailing tails. Large, bright, luminous warm ruby-rose / soft crimson-pink anime eyes (both eyes open, warm joyful smile, delicate rosy-peach blush on cheeks).",
      "2. Casual everyday outfit: unmistakably everyday casual Prisma Illya (NOT her magical girl battle costume, NOT a lab coat, NOT gothic dark clothes). A cozy pastel blush-pink ribbed knit cardigan worn open over a crisp warm-white collared blouse tied with a neat dusty rose-plum ribbon bow at the collar, a soft cream-lavender pleated casual skirt with subtle hem detail, warm ivory knee-high socks, and cute soft rose-pink Mary Jane shoes.",
      "3. Pose and subtle AI-for-biology touch: calm, balanced full-body standing pose facing nearly front-on with a tiny cheerful tilt; both feet resting naturally side by side, clean coherent chibi anatomy, no crossed legs. Her hand on the viewer's left gently cradles a small translucent frosted-glass tablet showing a whisper-soft pastel mint-green, sky-blue, and soft-lavender folded protein ribbon diagram (with a tiny frosted pastel star/DNA charm subtly hanging from the tablet corner); her other hand on the viewer's right is raised comfortably beside her shoulder in a friendly cheerful wave with exactly five neat small fingers clearly separated from her hair and face.",
      "Style/medium: high-craft Japanese 2D pastel anime illustration with soft, delicate warm rose-taupe and dusty-plum colored lineart, airy luminous cel-watercolor shading, and gentle pearlescent highlights. Strictly NO harsh pure-black ink outlines, NO dark gothic clothing, NO magical-girl battle dress or wand, NO neon colors, and NO 3D plastic rendering.",
      "Color palette: warm white, soft blush pink, muted crimson-rose ribbon and ruby-rose eyes, soft lavender, pale sky blue, and subtle mint-green accents on the glass protein tablet; low saturation, airy, warm, and refined.",
      "Composition/framing: centered full-body character inside a square canvas with clean generous transparent margins on all four sides (entire head, crimson-rose side ribbon, flowing silver hair tips, waving fingers, and both shoes completely inside the frame, occupying about 85% of canvas height).",
      "Background: true transparent RGBA alpha background only. No backdrop, no studio floor, no ground shadow box, no white rectangle, no drawn checkerboard, no detached floating hearts/stars/sparkles or frames, no text, no logos, and no watermark."
    ].join("\n"),
    blinkPrompt: [
      "Use case: identity-preserve.",
      "Edit the provided transparent full-body chibi casual-outfit Illya illustration to create a pixel-registered blink frame for subtle animation.",
      "Make exactly ONE local edit: gently close both ruby-rose eyes into cute relaxed curved warm-plum anime eyelids as a natural smiling blink.",
      "Keep everything outside the two eye areas completely unchanged in exact canvas position, scale, color, and silhouette: square framing, head, silver-ivory hair strands, muted crimson-rose side hair ribbon, warm rose-taupe lineart, rosy cheeks, cheerful smile, raised waving hand, frosted-glass protein tablet, blush-pink cardigan, white blouse, cream-lavender pleated skirt, ivory socks, rose-pink shoes, and true transparent RGBA background.",
      "Do not shift, crop, zoom, or redraw the character, and add no background, sparkles, text, or border."
    ].join("\n")
  },

  og: {
    id: "og",
    title: "Open Graph social preview card",
    endpoint: "/images/generations",
    apiSize: "1536x1024",
    background: "opaque",
    outputFormat: "png",
    outputRelativePath: "public/images/og.png",
    publicPath: "/images/og.png",
    finalWidth: 1200,
    finalHeight: 630,
    aspectNote: "1200x630 Open Graph PNG fitted cleanly from landscape studio generation",
    dataUpdates: [
      "None (public/images/og.png is referenced directly by og:image and twitter:image in scripts/build.mjs and verified in scripts/check.mjs)"
    ],
    prompt: [
      "Use case: social-preview-card.",
      "Asset type: clean, refined editorial Open Graph social preview card for U1X's personal AI for Biology website, harmonized with a modern Inter sans-serif typography system and warm-white pastel liquid-glass aesthetic.",
      "Scene/backdrop: a bright, seamless warm-white alabaster canvas softly illuminated by airy, diffused pastel ambient gradients of blush pink, sky blue, mint green, and soft lavender.",
      "Subject and layout:",
      "- Left half (clean editorial typography zone over generous warm-white negative space): crisp modern geometric humanist sans-serif typography inspired by Inter. Render the main display wordmark \"U1X\" in calm deep slate charcoal (#354458), semi-bold weight, clean balanced tracking, with the refined sans-serif subtitle \"AI for Biology\" directly beneath it in muted sage-mint slate (#4d7e62).",
      "- Right half (sculptural liquid-glass centerpiece): an airy, balanced 3D still-life arrangement of translucent frosted-glass prisms, smooth refractive glass lenses, and a sculptural satin-ceramic and frosted-glass organic protein ribbon accented with tiny pearlescent spheres in soft sky blue, pale mint green, blush pink, and soft lavender, casting whisper-soft studio daylight shadows.",
      "Style/medium: modern Swiss-editorial sans-serif typography paired with minimalist high-craft 3D frosted-glass and satin-ceramic studio artwork, calm and luminous.",
      "Composition/framing: wide horizontal landscape layout with all typography and glass sculptures strictly centered within the middle 72% vertical band, leaving generous empty warm-white breathing room along the top, bottom, left, and right edges so cropping cleanly to 1200x630 preserves balanced framing.",
      "Color palette: warm white, blush pink, sky blue, mint green, soft lavender, and muted slate-charcoal typography; low saturation, airy and translucent; no dark backgrounds, no neon colors, and no heavy borders.",
      "Text (verbatim): ONLY \"U1X\" and \"AI for Biology\". No other words, URLs, tags, icons, watermarks, or serif fonts.",
      "Constraints: avoid serif display lettering, vintage paper grunge, bookshelves, cartoon characters, UI screenshots, stock-photo lab gear, or busy decoration."
    ].join("\n")
  }
};

const PILLOW_POSTPROCESS_SCRIPT = String.raw`
import hashlib
import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageOps

job = json.loads(sys.stdin.read())
mode = job["mode"]
input_path = Path(job["inputPath"])
output_path = Path(job["outputPath"])
raw_bytes = input_path.read_bytes()
original_sha256 = hashlib.sha256(raw_bytes).hexdigest()

def atomic_save(img, target: Path, fmt: str, **kwargs):
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f".{target.name}.tmp-{os.getpid()}")
    try:
        img.save(tmp, format=fmt, **kwargs)
        os.replace(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)

def alpha_stats(rgba_img: Image.Image):
    alpha = rgba_img.getchannel("A")
    hist = alpha.histogram()
    total = rgba_img.width * rgba_img.height
    transparent_px = sum(hist[:16])
    opaque_px = sum(hist[16:])
    ratio = transparent_px / total if total else 0.0
    mask = alpha.point(lambda a: 255 if a > 16 else 0)
    bbox = mask.getbbox() or alpha.getbbox()
    corners = [
        alpha.getpixel((0, 0)),
        alpha.getpixel((rgba_img.width - 1, 0)),
        alpha.getpixel((0, rgba_img.height - 1)),
        alpha.getpixel((rgba_img.width - 1, rgba_img.height - 1)),
    ]
    return {
        "transparentRatio": round(ratio, 6),
        "opaquePixels": opaque_px,
        "alphaBounds": list(bbox) if bbox else None,
        "cornerAlphas": corners,
    }

with Image.open(input_path) as opened:
    orig_w, orig_h = opened.size
    orig_mode = opened.mode
    img = ImageOps.exif_transpose(opened)

    if mode == "cover_png":
        target_w = int(job["targetWidth"])
        target_h = int(job["targetHeight"])
        rgb = img.convert("RGB")
        fitted = ImageOps.fit(rgb, (target_w, target_h), method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
        atomic_save(fitted, output_path, "PNG", optimize=True)
        final_bytes = output_path.read_bytes()
        if final_bytes[:8] != b"\x89PNG\r\n\x1a\n":
            raise RuntimeError("Saved file failed PNG signature verification.")
        with Image.open(output_path) as verified:
            vw, vh = verified.size
            vmode = verified.mode
        result = {
            "width": vw,
            "height": vh,
            "mode": vmode,
            "bytes": len(final_bytes),
            "sha256": hashlib.sha256(final_bytes).hexdigest(),
            "originalWidth": orig_w,
            "originalHeight": orig_h,
            "originalMode": orig_mode,
            "originalSha256": original_sha256,
        }

    elif mode == "mascot_webp":
        canvas_size = int(job["canvasSize"])
        margin_ratio = float(job.get("marginRatio", 0.06))
        has_alpha = ("A" in img.getbands()) or (img.mode == "P" and "transparency" in img.info)
        if not has_alpha:
            raise RuntimeError(
                f"Mascot image has no alpha channel (mode={img.mode}). "
                "Verify the API model/gateway supports background='transparent'."
            )
        rgba = img.convert("RGBA")
        stats = alpha_stats(rgba)
        if stats["transparentRatio"] < 0.05 or not stats["alphaBounds"]:
            raise RuntimeError(
                f"Mascot image appears opaque (transparentRatio={stats['transparentRatio']}, "
                f"cornerAlphas={stats['cornerAlphas']}). Expected true transparent RGBA cutout."
            )
        if stats["transparentRatio"] > 0.98:
            raise RuntimeError("Mascot image is nearly empty (>98% transparent).")

        crop_box = tuple(stats["alphaBounds"])
        trimmed = rgba.crop(crop_box)
        max_span = max(1, int(round(canvas_size * (1.0 - 2.0 * margin_ratio))))
        scale = min(max_span / trimmed.width, max_span / trimmed.height)
        new_w = max(1, int(round(trimmed.width * scale)))
        new_h = max(1, int(round(trimmed.height * scale)))
        resized = trimmed.resize((new_w, new_h), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
        offset_x = (canvas_size - new_w) // 2
        offset_y = (canvas_size - new_h) // 2
        canvas.paste(resized, (offset_x, offset_y), resized)

        if job.get("registeredPngPath"):
            reg_size = int(job.get("registeredPngSize", 1024))
            reg_img = canvas if canvas_size == reg_size else canvas.resize((reg_size, reg_size), Image.Resampling.LANCZOS)
            atomic_save(reg_img, Path(job["registeredPngPath"]), "PNG", optimize=True)

        if job.get("previewPngPath"):
            atomic_save(canvas, Path(job["previewPngPath"]), "PNG", optimize=True)

        atomic_save(canvas, output_path, "WEBP", quality=92, method=6, exact=True)
        final_bytes = output_path.read_bytes()
        if final_bytes[:4] != b"RIFF" or final_bytes[8:12] != b"WEBP":
            raise RuntimeError("Saved mascot failed WebP header verification.")
        with Image.open(output_path) as verified:
            if "A" not in verified.getbands():
                raise RuntimeError("Saved WebP mascot lost its alpha channel.")
            final_stats = alpha_stats(verified.convert("RGBA"))
            vw, vh = verified.size
            vmode = verified.mode
        result = {
            "width": vw,
            "height": vh,
            "mode": vmode,
            "bytes": len(final_bytes),
            "sha256": hashlib.sha256(final_bytes).hexdigest(),
            "originalWidth": orig_w,
            "originalHeight": orig_h,
            "originalMode": orig_mode,
            "originalSha256": original_sha256,
            "alphaBounds": final_stats["alphaBounds"],
            "transparentRatio": final_stats["transparentRatio"],
            "alphaValidation": "Verified real RGBA transparency; trimmed to alpha bounds and centered on transparent square canvas; WebP alpha channel verified on reload.",
        }

    elif mode == "mascot_blink_webp":
        canvas_size = int(job["canvasSize"])
        has_alpha = ("A" in img.getbands()) or (img.mode == "P" and "transparency" in img.info)
        if not has_alpha:
            raise RuntimeError(f"Blink mascot edit has no alpha channel (mode={img.mode}).")
        rgba = img.convert("RGBA")
        stats = alpha_stats(rgba)
        if stats["transparentRatio"] < 0.05 or not stats["alphaBounds"]:
            raise RuntimeError(
                f"Blink mascot edit appears opaque (transparentRatio={stats['transparentRatio']})."
            )
        registered = rgba if rgba.size == (canvas_size, canvas_size) else rgba.resize((canvas_size, canvas_size), Image.Resampling.LANCZOS)
        atomic_save(registered, output_path, "WEBP", quality=92, method=6, exact=True)
        final_bytes = output_path.read_bytes()
        if final_bytes[:4] != b"RIFF" or final_bytes[8:12] != b"WEBP":
            raise RuntimeError("Saved blink mascot failed WebP header verification.")
        with Image.open(output_path) as verified:
            if "A" not in verified.getbands():
                raise RuntimeError("Saved WebP blink mascot lost its alpha channel.")
            final_stats = alpha_stats(verified.convert("RGBA"))
            vw, vh = verified.size
            vmode = verified.mode
        result = {
            "width": vw,
            "height": vh,
            "mode": vmode,
            "bytes": len(final_bytes),
            "sha256": hashlib.sha256(final_bytes).hexdigest(),
            "originalWidth": orig_w,
            "originalHeight": orig_h,
            "originalMode": orig_mode,
            "originalSha256": original_sha256,
            "alphaBounds": final_stats["alphaBounds"],
            "transparentRatio": final_stats["transparentRatio"],
            "alphaValidation": "Verified real RGBA transparency and full-canvas registration; WebP alpha channel verified on reload.",
        }

    elif mode == "inspect_webp":
        final_bytes = input_path.read_bytes()
        if final_bytes[:4] != b"RIFF" or final_bytes[8:12] != b"WEBP":
            raise RuntimeError(f"Expected a WebP file: {input_path}")
        if "A" not in img.getbands():
            raise RuntimeError(f"Mascot WebP has no alpha channel: {input_path}")
        stats = alpha_stats(img.convert("RGBA"))
        result = {
            "width": img.width,
            "height": img.height,
            "mode": img.mode,
            "bytes": len(final_bytes),
            "sha256": hashlib.sha256(final_bytes).hexdigest(),
            "alphaBounds": stats["alphaBounds"],
            "transparentRatio": stats["transparentRatio"],
        }
    else:
        raise RuntimeError(f"Unknown post-process mode: {mode}")

print(json.dumps(result))
`;

function printUsage() {
  console.log(`Usage: node scripts/generate-gpt-images.mjs [options]

Options:
  --target <mascot|visualize|og|all>   Target(s) to generate (default: all; supports comma-separated values)
  --model <id>                         Image model ID (default: env OPENAI_IMAGE_MODEL or "${DEFAULT_MODEL}")
  --base-url <url>                     API base URL (default: env OPENAI_BASE_URL or "${DEFAULT_BASE_URL}")
  --quality <low|medium|high|auto>     Image generation quality (default: "${DEFAULT_QUALITY}")
  --skip-og                            Skip generating public/images/og.png
  --with-blink                         Also generate registered blink frame via /images/edits for mascot
  --stage-mascot                       Generate mascot WebP (+ optional preview PNG) WITHOUT updating data/profile.json
  --mascot-preview <path>              Also write a framed RGBA PNG preview of the generated mascot to <path>
  --adopt-mascot                       Adopt an already-generated public/images/bio-mascot-illya.webp into data/profile.json (no API call)
  --dry-run                            Print resolved plan and prompts without API calls or file writes
  -h, --help                           Show this help message

Environment:
  OPENAI_API_KEY       Required unless --dry-run or --adopt-mascot is set
  OPENAI_BASE_URL      Optional OpenAI-compatible API base URL
  OPENAI_IMAGE_MODEL   Optional default image model ID
  PYTHON               Optional Python executable with Pillow installed`);
}

function parseArgs(argv) {
  const options = {
    rawTargets: [],
    model: process.env.OPENAI_IMAGE_MODEL?.trim() || DEFAULT_MODEL,
    baseUrl: process.env.OPENAI_BASE_URL?.trim() || DEFAULT_BASE_URL,
    quality: DEFAULT_QUALITY,
    dryRun: false,
    skipOg: false,
    withBlink: false,
    stageMascot: false,
    mascotPreviewPath: null,
    adoptMascot: false,
    help: false
  };

  const readValue = (flag, inlineValue, index) => {
    if (inlineValue !== undefined) {
      if (!inlineValue.trim()) throw new Error(`Missing value for ${flag}`);
      return { value: inlineValue.trim(), nextIndex: index };
    }
    const next = argv[index + 1];
    if (!next || next.startsWith("-")) throw new Error(`Missing value for ${flag}`);
    return { value: next.trim(), nextIndex: index + 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const eqIndex = token.indexOf("=");
    const flag = eqIndex >= 0 ? token.slice(0, eqIndex) : token;
    const inlineValue = eqIndex >= 0 ? token.slice(eqIndex + 1) : undefined;

    if (flag === "-h" || flag === "--help") {
      options.help = true;
    } else if (flag === "--dry-run") {
      options.dryRun = true;
    } else if (flag === "--skip-og") {
      options.skipOg = true;
    } else if (flag === "--with-blink") {
      options.withBlink = true;
    } else if (flag === "--stage-mascot" || flag === "--no-adopt-mascot") {
      options.stageMascot = true;
    } else if (flag === "--adopt-mascot") {
      options.adoptMascot = true;
    } else if (flag === "--mascot-preview") {
      const parsed = readValue(flag, inlineValue, i);
      options.mascotPreviewPath = path.resolve(parsed.value);
      i = parsed.nextIndex;
    } else if (flag === "--target") {
      const parsed = readValue(flag, inlineValue, i);
      options.rawTargets.push(...parsed.value.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean));
      i = parsed.nextIndex;
    } else if (flag === "--model") {
      const parsed = readValue(flag, inlineValue, i);
      options.model = parsed.value;
      i = parsed.nextIndex;
    } else if (flag === "--base-url") {
      const parsed = readValue(flag, inlineValue, i);
      options.baseUrl = parsed.value;
      i = parsed.nextIndex;
    } else if (flag === "--quality") {
      const parsed = readValue(flag, inlineValue, i);
      const q = parsed.value.toLowerCase();
      if (!ALLOWED_QUALITIES.has(q)) {
        throw new Error(`Invalid --quality "${parsed.value}". Expected one of: ${[...ALLOWED_QUALITIES].join(", ")}`);
      }
      options.quality = q;
      i = parsed.nextIndex;
    } else {
      throw new Error(`Unknown option: ${token}`);
    }
  }

  options.baseUrl = normalizeBaseUrl(options.baseUrl);
  if (options.adoptMascot && options.stageMascot) {
    throw new Error("--adopt-mascot cannot be combined with --stage-mascot.");
  }

  const requested = options.rawTargets.length ? options.rawTargets : ["all"];
  const selected = new Set();
  for (const name of requested) {
    if (name === "all") {
      for (const id of TARGET_ORDER) selected.add(id);
    } else if (ALLOWED_TARGETS.has(name)) {
      selected.add(name);
    } else {
      throw new Error(`Unknown --target "${name}". Expected one of: mascot, visualize, og, all`);
    }
  }

  if (options.skipOg) selected.delete("og");
  options.targets = TARGET_ORDER.filter((id) => selected.has(id));
  if (!options.help && !options.adoptMascot && options.targets.length === 0) {
    throw new Error("No targets selected (for example, --target og cannot be combined with --skip-og).");
  }
  return options;
}

function normalizeBaseUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid OPENAI_BASE_URL: "${rawUrl}"`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`OPENAI_BASE_URL must use http or https, received "${parsed.protocol}"`);
  }
  return rawUrl.replace(/\/+$/, "");
}

function sanitizeBaseUrlForMetadata(baseUrl) {
  const parsed = new URL(baseUrl);
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue) {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(30_000, Math.round(seconds * 1000));
  }
  const timestamp = Date.parse(headerValue);
  if (Number.isFinite(timestamp)) {
    return Math.max(0, Math.min(30_000, timestamp - Date.now()));
  }
  return null;
}

function execFileAsync(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true, ...options }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

async function detectPythonWithPillow() {
  const candidates = [];
  if (process.env.PYTHON?.trim()) candidates.push({ cmd: process.env.PYTHON.trim(), prefixArgs: [] });
  candidates.push({ cmd: "python", prefixArgs: [] });
  candidates.push({ cmd: "python3", prefixArgs: [] });
  if (process.platform === "win32") candidates.push({ cmd: "py", prefixArgs: ["-3"] });

  // Also discover local conda/venv environments if the default Python lacks AVIF support.
  const homeDir = os.homedir();
  const condaRoots = [
    path.join(homeDir, "anaconda3", "envs"),
    path.join(homeDir, "miniconda3", "envs"),
    path.join(homeDir, "miniforge3", "envs")
  ];
  for (const envsDir of condaRoots) {
    try {
      const entries = await readdir(envsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const pyPath = process.platform === "win32"
          ? path.join(envsDir, entry.name, "python.exe")
          : path.join(envsDir, entry.name, "bin", "python");
        candidates.push({ cmd: pyPath, prefixArgs: [] });
      }
    } catch {
      // Directory not present
    }
  }

  const probe = "import PIL, sys; from PIL import features; print(f'{sys.executable}|{PIL.__version__}|{int(bool(features.check(\"webp\")))}|{int(bool(features.check(\"avif\")))}')";
  let fallback = null;
  const seen = new Set();
  for (const candidate of candidates) {
    const key = `${candidate.cmd}|${candidate.prefixArgs.join(" ")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const { stdout } = await execFileAsync(candidate.cmd, [...candidate.prefixArgs, "-c", probe], { timeout: 10_000 });
      const [executable, pillowVersion, webpFlag, avifFlag] = stdout.trim().split("|");
      if (executable && pillowVersion) {
        const spec = {
          cmd: candidate.cmd,
          prefixArgs: candidate.prefixArgs,
          executable,
          pillowVersion,
          hasWebp: webpFlag === "1",
          hasAvif: avifFlag === "1"
        };
        if (spec.hasWebp && spec.hasAvif) return spec;
        if (!fallback && spec.hasWebp) fallback = spec;
      }
    } catch {
      // Try next candidate
    }
  }
  return fallback;
}

function runPillowJob(pythonSpec, job) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonSpec.cmd, [...pythonSpec.prefixArgs, "-c", PILLOW_POSTPROCESS_SCRIPT], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Python Pillow post-processing timed out for ${job.outputPath}`));
    }, 60_000);

    child.stdout.on("data", (chunk) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk) => stderrChunks.push(chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString("utf8").trim();
      const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
      if (code !== 0) {
        reject(new Error(`Pillow post-processing failed (exit ${code}): ${stderr || stdout || "unknown error"}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (error) {
        reject(new Error(`Unexpected Pillow JSON output: ${stdout || stderr} (${error.message})`));
      }
    });

    child.stdin.end(JSON.stringify(job));
  });
}

async function runProjectThumbnails(pythonSpec) {
  const scriptPath = path.join(ROOT, "scripts", "generate-image-thumbnails.py");
  const { stdout, stderr } = await execFileAsync(
    pythonSpec.cmd,
    [...pythonSpec.prefixArgs, scriptPath, "--collections", "projects", "--force"],
    { cwd: ROOT, timeout: 120_000 }
  );
  if (stdout.trim()) console.log(stdout.trim());
  if (stderr.trim()) console.error(stderr.trim());

  for (const ext of ["avif", "webp"]) {
    const thumbPath = path.join(ROOT, "public", "images", "thumbnails", "projects", `visualize-prtebd-cover.${ext}`);
    const info = await stat(thumbPath);
    if (info.size <= 0) throw new Error(`Generated ${ext} project thumbnail is empty: ${thumbPath}`);
  }
}

async function writeFileAtomic(filePath, content, encoding) {
  const tmpPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`
  );
  try {
    if (encoding) await writeFile(tmpPath, content, encoding);
    else await writeFile(tmpPath, content);
    await rename(tmpPath, filePath);
  } catch (error) {
    try { await unlink(tmpPath); } catch {}
    throw error;
  }
}

async function writeJsonAtomic(filePath, data) {
  await writeFileAtomic(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function isRetryableStatus(status) {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

function isUnsupportedParamError(status, bodyText) {
  if (status !== 400 && status !== 422) return false;
  return /unknown parameter|unrecognized|unsupported|extra inputs are not permitted|output_format|background|quality/i.test(bodyText);
}

function truncateErrorBody(text) {
  const compact = String(text || "").replace(/\s+/g, " ").trim();
  return compact.length > 420 ? `${compact.slice(0, 420)}...` : compact;
}

async function fetchWithTimeout(url, init, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs / 1000}s`)), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadImageUrl(imageUrl, label) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt += 1) {
    try {
      const response = await fetchWithTimeout(imageUrl, { method: "GET" });
      if (!response.ok) {
        const text = truncateErrorBody(await response.text().catch(() => ""));
        const error = new Error(`${label} image URL download failed (${response.status}): ${text}`);
        if (isRetryableStatus(response.status) && attempt <= MAX_RETRIES) {
          const delayMs = parseRetryAfterMs(response.headers.get("retry-after")) ?? RETRY_BASE_DELAY_MS * (2 ** (attempt - 1));
          console.warn(`  [retry ${attempt}/${MAX_RETRIES}] ${error.message} — waiting ${delayMs}ms`);
          await wait(delayMs);
          continue;
        }
        throw error;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.byteLength <= 1024) throw new Error(`${label} downloaded image is unexpectedly small (${bytes.byteLength} bytes)`);
      return bytes;
    } catch (error) {
      lastError = error;
      if (attempt <= MAX_RETRIES && (error.name === "AbortError" || error.cause || /timed out|fetch failed|ECONN|ETIMEDOUT/i.test(error.message))) {
        const delayMs = RETRY_BASE_DELAY_MS * (2 ** (attempt - 1));
        console.warn(`  [retry ${attempt}/${MAX_RETRIES}] ${label} download error (${error.message}) — waiting ${delayMs}ms`);
        await wait(delayMs);
        continue;
      }
      throw lastError;
    }
  }
  throw lastError;
}

async function extractImageBytes(apiResponse, label) {
  const entry = Array.isArray(apiResponse?.data) ? apiResponse.data[0] : null;
  if (!entry || typeof entry !== "object") {
    throw new Error(`${label} API response did not contain data[0] image payload.`);
  }
  if (typeof entry.b64_json === "string" && entry.b64_json.trim()) {
    const cleaned = entry.b64_json.trim().replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
    const bytes = Buffer.from(cleaned, "base64");
    if (bytes.byteLength <= 1024) {
      throw new Error(`${label} decoded b64_json image is unexpectedly small (${bytes.byteLength} bytes).`);
    }
    return { bytes, delivery: "b64_json", revisedPrompt: entry.revised_prompt || null };
  }
  if (typeof entry.url === "string" && /^https?:\/\//i.test(entry.url.trim())) {
    const bytes = await downloadImageUrl(entry.url.trim(), label);
    return { bytes, delivery: "url", revisedPrompt: entry.revised_prompt || null };
  }
  throw new Error(`${label} API response contained neither b64_json nor an HTTP(S) image url.`);
}

function buildGenerationPayloadVariants(basePayload) {
  const variants = [
    { name: "full", payload: { ...basePayload } }
  ];
  if (Object.hasOwn(basePayload, "output_format")) {
    const withoutOutputFormat = { ...basePayload };
    delete withoutOutputFormat.output_format;
    variants.push({ name: "without output_format", payload: withoutOutputFormat });

    if (basePayload.background === "opaque") {
      const minimalOpaque = { ...withoutOutputFormat };
      delete minimalOpaque.background;
      variants.push({ name: "without output_format/background", payload: minimalOpaque });
    }
  }
  return variants;
}

async function generateImageViaApi({ baseUrl, apiKey, payload, label }) {
  const url = `${baseUrl}/images/generations`;
  const variants = buildGenerationPayloadVariants(payload);
  let lastError;

  for (let variantIndex = 0; variantIndex < variants.length; variantIndex += 1) {
    const variant = variants[variantIndex];
    for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt += 1) {
      try {
        const response = await fetchWithTimeout(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(variant.payload)
        });

        if (!response.ok) {
          const bodyText = await response.text().catch(() => "");
          const summary = truncateErrorBody(bodyText);
          if (variantIndex + 1 < variants.length && isUnsupportedParamError(response.status, bodyText)) {
            console.warn(`  [fallback] ${label}: gateway rejected "${variant.name}" payload (${response.status}: ${summary}); retrying ${variants[variantIndex + 1].name}.`);
            break;
          }
          const error = new Error(`${label} API request failed (HTTP ${response.status}): ${summary}`);
          if (isRetryableStatus(response.status) && attempt <= MAX_RETRIES) {
            const delayMs = parseRetryAfterMs(response.headers.get("retry-after")) ?? RETRY_BASE_DELAY_MS * (2 ** (attempt - 1));
            console.warn(`  [retry ${attempt}/${MAX_RETRIES}] ${error.message} — waiting ${delayMs}ms`);
            await wait(delayMs);
            continue;
          }
          throw error;
        }

        const json = await response.json();
        return await extractImageBytes(json, label);
      } catch (error) {
        lastError = error;
        const isTransientNetwork =
          error.name === "AbortError" ||
          /timed out|fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|socket/i.test(error.message);
        if (isTransientNetwork && attempt <= MAX_RETRIES) {
          const delayMs = RETRY_BASE_DELAY_MS * (2 ** (attempt - 1));
          console.warn(`  [retry ${attempt}/${MAX_RETRIES}] ${label} network/timeout error (${error.message}) — waiting ${delayMs}ms`);
          await wait(delayMs);
          continue;
        }
        throw lastError;
      }
    }
  }
  throw lastError;
}

async function editImageViaApi({ baseUrl, apiKey, imageBytes, filename, fields, label }) {
  const url = `${baseUrl}/images/edits`;
  const variants = buildGenerationPayloadVariants(fields);
  let lastError;

  for (let variantIndex = 0; variantIndex < variants.length; variantIndex += 1) {
    const variant = variants[variantIndex];
    for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt += 1) {
      try {
        const form = new FormData();
        form.append("image", new Blob([imageBytes], { type: "image/png" }), filename);
        for (const [key, value] of Object.entries(variant.payload)) {
          if (value !== undefined && value !== null) form.append(key, String(value));
        }

        const response = await fetchWithTimeout(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}` },
          body: form
        });

        if (!response.ok) {
          const bodyText = await response.text().catch(() => "");
          const summary = truncateErrorBody(bodyText);
          if (variantIndex + 1 < variants.length && isUnsupportedParamError(response.status, bodyText)) {
            console.warn(`  [fallback] ${label}: gateway rejected "${variant.name}" edit payload (${response.status}: ${summary}); retrying ${variants[variantIndex + 1].name}.`);
            break;
          }
          const error = new Error(`${label} edit API request failed (HTTP ${response.status}): ${summary}`);
          if (isRetryableStatus(response.status) && attempt <= MAX_RETRIES) {
            const delayMs = parseRetryAfterMs(response.headers.get("retry-after")) ?? RETRY_BASE_DELAY_MS * (2 ** (attempt - 1));
            console.warn(`  [retry ${attempt}/${MAX_RETRIES}] ${error.message} — waiting ${delayMs}ms`);
            await wait(delayMs);
            continue;
          }
          throw error;
        }

        const json = await response.json();
        return await extractImageBytes(json, label);
      } catch (error) {
        lastError = error;
        const isTransientNetwork =
          error.name === "AbortError" ||
          /timed out|fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|socket/i.test(error.message);
        if (isTransientNetwork && attempt <= MAX_RETRIES) {
          const delayMs = RETRY_BASE_DELAY_MS * (2 ** (attempt - 1));
          console.warn(`  [retry ${attempt}/${MAX_RETRIES}] ${label} edit error (${error.message}) — waiting ${delayMs}ms`);
          await wait(delayMs);
          continue;
        }
        throw lastError;
      }
    }
  }
  throw lastError;
}

async function runVisualizeTarget({ options, apiKey, pythonSpec, tempDir, today }) {
  const spec = TARGETS.visualize;
  const outputPath = path.join(ROOT, spec.outputRelativePath);
  const rawPath = path.join(tempDir, "visualize-raw.png");

  console.log(`\n[visualize] Generating ${spec.outputRelativePath} via ${options.model}...`);
  const generated = await generateImageViaApi({
    baseUrl: options.baseUrl,
    apiKey,
    label: "visualize",
    payload: {
      model: options.model,
      prompt: spec.prompt,
      size: spec.apiSize,
      quality: options.quality,
      background: spec.background,
      output_format: spec.outputFormat,
      n: 1
    }
  });
  await writeFile(rawPath, generated.bytes);

  const processed = await runPillowJob(pythonSpec, {
    mode: "cover_png",
    inputPath: rawPath,
    outputPath,
    targetWidth: spec.finalWidth,
    targetHeight: spec.finalHeight
  });

  const projectsJsonPath = path.join(ROOT, "data", "projects.json");
  const projectsData = JSON.parse(await readFile(projectsJsonPath, "utf8"));
  const targetProject = projectsData.projects?.find((entry) => entry.id === "visualize-prtebd");
  if (!targetProject) {
    throw new Error("Could not find project id \"visualize-prtebd\" in data/projects.json");
  }

  const coverRecord = {
    image: spec.publicPath,
    imageAlt: spec.imageAlt,
    width: processed.width,
    height: processed.height,
    label: spec.label,
    source: `OpenAI Images API (${options.model}); AI-generated conceptual artwork`,
    createdOn: today,
    sha256: processed.sha256,
    generationPrompt: spec.prompt
  };

  // Place cover immediately after id (matching pekp and haru) while preserving example & all other keys untouched.
  const updatedProject = {};
  for (const [key, value] of Object.entries(targetProject)) {
    if (key === "cover") continue;
    updatedProject[key] = value;
    if (key === "id") updatedProject.cover = coverRecord;
  }
  const projectIndex = projectsData.projects.findIndex((entry) => entry.id === "visualize-prtebd");
  projectsData.projects[projectIndex] = updatedProject;
  await writeJsonAtomic(projectsJsonPath, projectsData);

  console.log("[visualize] Regenerating project AVIF/WebP thumbnails...");
  await runProjectThumbnails(pythonSpec);

  return {
    target: "visualize",
    output: spec.outputRelativePath,
    dimensions: `${processed.width}x${processed.height}`,
    bytes: processed.bytes,
    sha256: processed.sha256,
    delivery: generated.delivery,
    updatedFiles: [
      spec.outputRelativePath,
      "data/projects.json",
      "public/images/thumbnails/projects/visualize-prtebd-cover.avif",
      "public/images/thumbnails/projects/visualize-prtebd-cover.webp"
    ]
  };
}

async function runMascotTarget({ options, apiKey, pythonSpec, tempDir, today }) {
  const spec = TARGETS.mascot;
  const outputPath = path.join(ROOT, spec.outputRelativePath);
  const rawPath = path.join(tempDir, "mascot-raw.png");
  const registeredNeutralPng = options.withBlink ? path.join(tempDir, "mascot-registered-neutral.png") : null;

  console.log(`\n[mascot] Generating ${spec.outputRelativePath} via ${options.model}...`);
  const generated = await generateImageViaApi({
    baseUrl: options.baseUrl,
    apiKey,
    label: "mascot",
    payload: {
      model: options.model,
      prompt: spec.prompt,
      size: spec.apiSize,
      quality: options.quality,
      background: spec.background,
      output_format: spec.outputFormat,
      n: 1
    }
  });
  await writeFile(rawPath, generated.bytes);

  const processed = await runPillowJob(pythonSpec, {
    mode: "mascot_webp",
    inputPath: rawPath,
    outputPath,
    canvasSize: spec.finalWidth,
    marginRatio: spec.marginRatio,
    registeredPngPath: registeredNeutralPng,
    registeredPngSize: 1024,
    previewPngPath: options.mascotPreviewPath
  });

  const updatedFiles = [spec.outputRelativePath];
  if (options.mascotPreviewPath) updatedFiles.push(options.mascotPreviewPath);
  let blinkProcessed = null;

  if (options.withBlink && registeredNeutralPng) {
    console.log(`[mascot] Generating optional registered blink frame ${spec.blinkOutputRelativePath} via /images/edits...`);
    const neutralPngBytes = await readFile(registeredNeutralPng);
    const blinkGenerated = await editImageViaApi({
      baseUrl: options.baseUrl,
      apiKey,
      imageBytes: neutralPngBytes,
      filename: "bio-mascot-pastel-neutral.png",
      label: "mascot-blink",
      fields: {
        model: options.model,
        prompt: spec.blinkPrompt,
        size: spec.apiSize,
        quality: options.quality,
        background: spec.background,
        output_format: spec.outputFormat,
        n: 1
      }
    });
    const blinkRawPath = path.join(tempDir, "mascot-blink-raw.png");
    await writeFile(blinkRawPath, blinkGenerated.bytes);
    blinkProcessed = await runPillowJob(pythonSpec, {
      mode: "mascot_blink_webp",
      inputPath: blinkRawPath,
      outputPath: path.join(ROOT, spec.blinkOutputRelativePath),
      canvasSize: spec.finalWidth
    });
    updatedFiles.push(spec.blinkOutputRelativePath);
  }

  if (options.stageMascot) {
    console.log("[mascot] Staged candidate only (--stage-mascot): data/profile.json and data/hero-mascot-provenance.json left untouched until user approval.");
    console.log("[mascot] Once approved, run: node scripts/generate-gpt-images.mjs --adopt-mascot --model " + options.model);
  } else {
    const profileJsonPath = path.join(ROOT, "data", "profile.json");
    const profileData = JSON.parse(await readFile(profileJsonPath, "utf8"));
    const existingInteractionLabel = profileData.heroMascot?.interactionLabel?.trim() || "Awaken the glass laboratory";
    profileData.heroMascot = {
      image: spec.publicPath,
      imageAlt: spec.imageAlt,
      width: processed.width,
      height: processed.height,
      interactionLabel: existingInteractionLabel
    };
    await writeJsonAtomic(profileJsonPath, profileData);
    updatedFiles.push("data/profile.json");

    const provenancePath = path.join(ROOT, "data", "hero-mascot-provenance.json");
    const provenance = {
      image: spec.publicPath,
      source: "OpenAI Images API",
      model: options.model,
      endpoint: `${sanitizeBaseUrlForMetadata(options.baseUrl)}/images/generations`,
      generatedOn: today,
      selectedVariant: "Casual-outfit Prisma Illya chibi mascot with soft pastel lineart and frosted-glass protein tablet harmonized with github-avatar.jpg and liquid-glass palette",
      originalDimensions: {
        width: processed.originalWidth,
        height: processed.originalHeight
      },
      outputDimensions: {
        width: processed.width,
        height: processed.height
      },
      alphaBounds: processed.alphaBounds,
      transparentRatio: processed.transparentRatio,
      originalFormat: "PNG RGBA",
      webFormat: "WebP, quality 92, exact RGBA alpha preserved",
      prompt: spec.prompt,
      originalSha256: processed.originalSha256,
      imageSha256: processed.sha256,
      bytes: processed.bytes,
      alphaValidation: processed.alphaValidation
    };
    if (blinkProcessed) {
      provenance.optionalBlinkFrame = {
        image: spec.blinkPublicPath,
        endpoint: `${sanitizeBaseUrlForMetadata(options.baseUrl)}/images/edits`,
        width: blinkProcessed.width,
        height: blinkProcessed.height,
        alphaBounds: blinkProcessed.alphaBounds,
        transparentRatio: blinkProcessed.transparentRatio,
        originalSha256: blinkProcessed.originalSha256,
        imageSha256: blinkProcessed.sha256,
        bytes: blinkProcessed.bytes,
        prompt: spec.blinkPrompt,
        alphaValidation: blinkProcessed.alphaValidation
      };
    }
    await writeJsonAtomic(provenancePath, provenance);
    updatedFiles.push("data/hero-mascot-provenance.json");
  }

  return {
    target: options.stageMascot ? "mascot (staged)" : "mascot",
    output: spec.outputRelativePath,
    dimensions: `${processed.width}x${processed.height} (RGBA, transparent ${(processed.transparentRatio * 100).toFixed(1)}%)`,
    bytes: processed.bytes,
    sha256: processed.sha256,
    delivery: generated.delivery,
    updatedFiles
  };
}

async function adoptStagedMascot({ options, pythonSpec, today }) {
  const spec = TARGETS.mascot;
  const webpPath = path.join(ROOT, spec.outputRelativePath);
  await access(webpPath);

  const inspected = await runPillowJob(pythonSpec, {
    mode: "inspect_webp",
    inputPath: webpPath,
    outputPath: webpPath
  });

  const profileJsonPath = path.join(ROOT, "data", "profile.json");
  const profileData = JSON.parse(await readFile(profileJsonPath, "utf8"));
  const existingInteractionLabel = profileData.heroMascot?.interactionLabel?.trim() || "Awaken the glass laboratory";
  profileData.heroMascot = {
    image: spec.publicPath,
    imageAlt: spec.imageAlt,
    width: inspected.width,
    height: inspected.height,
    interactionLabel: existingInteractionLabel
  };
  await writeJsonAtomic(profileJsonPath, profileData);

  const provenancePath = path.join(ROOT, "data", "hero-mascot-provenance.json");
  const provenance = {
    image: spec.publicPath,
    source: "OpenAI Images API",
    model: options.model,
    endpoint: `${sanitizeBaseUrlForMetadata(options.baseUrl)}/images/generations`,
    generatedOn: today,
    selectedVariant: "Casual-outfit Prisma Illya chibi mascot with soft pastel lineart and frosted-glass protein tablet harmonized with github-avatar.jpg and liquid-glass palette",
    outputDimensions: {
      width: inspected.width,
      height: inspected.height
    },
    alphaBounds: inspected.alphaBounds,
    transparentRatio: inspected.transparentRatio,
    webFormat: "WebP, quality 92, exact RGBA alpha preserved",
    prompt: spec.prompt,
    imageSha256: inspected.sha256,
    bytes: inspected.bytes,
    alphaValidation: "Verified real RGBA WebP alpha channel on adoption."
  };
  await writeJsonAtomic(provenancePath, provenance);

  console.log(`Adopted staged mascot ${spec.outputRelativePath} (${inspected.width}x${inspected.height}, sha256=${inspected.sha256.slice(0, 12)}...).`);
  console.log("Updated: data/profile.json, data/hero-mascot-provenance.json");
  console.log("Next step: run `npm test` to rebuild dist/ and verify all site invariants.");
}

async function runOgTarget({ options, apiKey, pythonSpec, tempDir }) {
  const spec = TARGETS.og;
  const outputPath = path.join(ROOT, spec.outputRelativePath);
  const rawPath = path.join(tempDir, "og-raw.png");

  console.log(`\n[og] Generating ${spec.outputRelativePath} via ${options.model}...`);
  const generated = await generateImageViaApi({
    baseUrl: options.baseUrl,
    apiKey,
    label: "og",
    payload: {
      model: options.model,
      prompt: spec.prompt,
      size: spec.apiSize,
      quality: options.quality,
      background: spec.background,
      output_format: spec.outputFormat,
      n: 1
    }
  });
  await writeFile(rawPath, generated.bytes);

  const processed = await runPillowJob(pythonSpec, {
    mode: "cover_png",
    inputPath: rawPath,
    outputPath,
    targetWidth: spec.finalWidth,
    targetHeight: spec.finalHeight
  });

  return {
    target: "og",
    output: spec.outputRelativePath,
    dimensions: `${processed.width}x${processed.height}`,
    bytes: processed.bytes,
    sha256: processed.sha256,
    delivery: generated.delivery,
    updatedFiles: [spec.outputRelativePath]
  };
}

async function printDryRunPlan(options) {
  const pythonSpec = await detectPythonWithPillow();
  const hasApiKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const thumbScriptExists = await access(path.join(ROOT, "scripts", "generate-image-thumbnails.py"))
    .then(() => true)
    .catch(() => false);

  console.log("=== GPT Image Generation Pipeline (DRY RUN — no API calls, no file writes) ===");
  console.log(`Model:          ${options.model}`);
  console.log(`Base URL:       ${sanitizeBaseUrlForMetadata(options.baseUrl)}`);
  console.log(`Quality:        ${options.quality}`);
  console.log(`OPENAI_API_KEY: ${hasApiKey ? "set (masked)" : "not set (required when running without --dry-run)"}`);
  console.log(`Python Pillow:  ${pythonSpec ? `${pythonSpec.executable} (Pillow ${pythonSpec.pillowVersion})` : "not found (required for live post-processing)"}`);
  console.log(`Thumbnails cmd: ${thumbScriptExists ? "scripts/generate-image-thumbnails.py (found)" : "MISSING"}`);
  console.log(`Targets (${options.targets.length}):    ${options.targets.join(", ")}${options.skipOg ? " (--skip-og)" : ""}${options.stageMascot ? " (--stage-mascot)" : ""}${options.withBlink ? " (--with-blink)" : ""}`);
  if (options.mascotPreviewPath) {
    console.log(`Mascot preview: ${options.mascotPreviewPath}`);
  }
  console.log(`Timeout/Retry:  ${REQUEST_TIMEOUT_MS / 1000}s timeout, up to ${MAX_RETRIES} retries with exponential backoff`);

  for (const id of options.targets) {
    const spec = TARGETS[id];
    console.log(`\n--- Target: ${spec.id} (${spec.title}) ---`);
    console.log(`  Endpoint:     POST ${sanitizeBaseUrlForMetadata(options.baseUrl)}${spec.endpoint}`);
    console.log(`  API params:   model=${options.model}, size=${spec.apiSize}, quality=${options.quality}, background=${spec.background}, output_format=${spec.outputFormat}`);
    console.log(`  Output file:  ${spec.outputRelativePath} (${spec.finalWidth}x${spec.finalHeight})`);
    console.log(`  Post-process: ${spec.aspectNote}`);
    if (id === "mascot" && options.mascotPreviewPath) {
      console.log(`  Preview PNG:  ${options.mascotPreviewPath}`);
    }
    if (id === "mascot" && options.withBlink) {
      console.log(`  Blink edit:   POST ${sanitizeBaseUrlForMetadata(options.baseUrl)}/images/edits -> ${spec.blinkOutputRelativePath} (${spec.finalWidth}x${spec.finalHeight} RGBA WebP)`);
    }
    console.log("  Data updates:");
    const updates = id === "mascot" && options.stageMascot
      ? ["STAGED ONLY (--stage-mascot): data/profile.json and data/hero-mascot-provenance.json unchanged until --adopt-mascot"]
      : spec.dataUpdates;
    for (const update of updates) {
      console.log(`    - ${update}`);
    }
    console.log("  Prompt:");
    for (const line of spec.prompt.split("\n")) {
      console.log(`    ${line}`);
    }
  }
  console.log("\nDry run complete. Export OPENAI_API_KEY and re-run without --dry-run to generate assets.");
}

async function loadLocalEnvFallback() {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(ROOT, filename);
    let raw;
    try {
      raw = await readFile(filePath, "utf8");
    } catch {
      continue;
    }
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const cleaned = line.startsWith("export ") ? line.slice(7).trim() : line;
      const eq = cleaned.indexOf("=");
      if (eq <= 0) continue;
      const key = cleaned.slice(0, eq).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || process.env[key]?.trim()) continue;
      let value = cleaned.slice(eq + 1).trim();
      if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (value) process.env[key] = value;
    }
  }
}

async function main() {
  await loadLocalEnvFallback();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  if (options.dryRun) {
    await printDryRunPlan(options);
    return;
  }

  const pythonSpec = await detectPythonWithPillow();
  if (!pythonSpec) {
    throw new Error("Python with Pillow (PIL) is required for PNG/WebP post-processing and thumbnail generation.");
  }

  const today = new Date().toISOString().slice(0, 10);
  if (options.adoptMascot) {
    await adoptStagedMascot({ options, pythonSpec, today });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is not set. Export it before running live generation, or pass --dry-run to inspect the plan.\n" +
      "  PowerShell: $env:OPENAI_API_KEY = \"sk-...\"\n" +
      "  bash/zsh:   export OPENAI_API_KEY=\"sk-...\""
    );
  }

  const tempDir = await mkdtemp(path.join(os.tmpdir(), "u1x-gpt-images-"));
  const results = [];

  try {
    for (const id of options.targets) {
      if (id === "visualize") {
        results.push(await runVisualizeTarget({ options, apiKey, pythonSpec, tempDir, today }));
      } else if (id === "mascot") {
        results.push(await runMascotTarget({ options, apiKey, pythonSpec, tempDir, today }));
      } else if (id === "og") {
        results.push(await runOgTarget({ options, apiKey, pythonSpec, tempDir, today }));
      }
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }

  console.log("\n=== Generation Summary ===");
  for (const item of results) {
    console.log(`- ${item.target}: ${item.output} [${item.dimensions}, ${item.bytes} bytes, sha256=${item.sha256.slice(0, 12)}..., delivery=${item.delivery}]`);
    console.log(`  Updated: ${item.updatedFiles.join(", ")}`);
  }
  console.log("\nNext step: run `npm test` to rebuild dist/ and verify all site invariants.");
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
