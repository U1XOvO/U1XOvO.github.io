import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

const readJson = async (relativePath) => {
  const source = await readFile(path.join(root, relativePath), "utf8");
  return JSON.parse(source);
};

const escapeHtml = (value = "") =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const thumbnailVariant = (image, extension) => {
  const prefix = "/images/";
  const extensionIndex = image.lastIndexOf(".");
  if (!image.startsWith(prefix) || extensionIndex <= prefix.length) {
    throw new Error(`Thumbnail source must be a local image path: ${image}`);
  }
  return `/images/thumbnails/${image.slice(prefix.length, extensionIndex)}.${extension}`;
};

const thumbnailPicture = ({ image, alt, width, height }) => `<picture>
  <source type="image/avif" srcset="${escapeHtml(thumbnailVariant(image, "avif"))}">
  <source type="image/webp" srcset="${escapeHtml(thumbnailVariant(image, "webp"))}">
  <img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}"${width && height ? ` width="${escapeHtml(width)}" height="${escapeHtml(height)}"` : ""} loading="lazy" decoding="async">
</picture>`;

const optionalOptimizedPicture = (image, imgTag) => {
  const sources = [
    ["avif", "image/avif"],
    ["webp", "image/webp"]
  ]
    .map(([ext, mime]) => [thumbnailVariant(image, ext), mime])
    .filter(([variant]) => existsSync(path.join(root, "public", variant.slice(1))))
    .map(([variant, mime]) => `<source type="${mime}" srcset="${escapeHtml(variant)}">`)
    .join("");
  return sources ? `<picture>${sources}${imgTag}</picture>` : imgTag;
};

const site = await readJson("data/site.json");
const profile = await readJson("data/profile.json");
const projectsData = await readJson("data/projects.json");
const literature = await readJson("data/literature.json");
const literatureImages = await readJson("data/literature-images.json");
const literatureFeaturedVenues = await readJson("data/literature-featured-venues.json");
const papersData = await readJson("data/papers.json");
const acgn = await readJson("data/acgn.json");

const navigation = [
  ["/", { en: "Home", ja: "ホーム" }],
  ["/projects/", { en: "Projects", ja: "プロジェクト" }],
  ["/library/", { en: "Literature", ja: "文献" }],
  ["/paper/", { en: "Paper", ja: "論文" }],
  ["/acgn/", { en: "Gamer", ja: "ゲーム" }],
  ["/anime/", { en: "にじげん", ja: "にじげん" }]
];

const pageUi = {
  en: {
    skipLink: "Skip to content",
    brandLabel: "U1X home",
    navToggle: "Open navigation",
    navigationLabel: "Primary navigation",
    localTime: "Shanghai local time"
  },
  ja: {
    skipLink: "本文へ移動",
    brandLabel: "U1X ホーム",
    navToggle: "メニューを開く",
    navigationLabel: "メインナビゲーション",
    localTime: "上海の現地時刻"
  }
};

// A top-level /* @bundle home projects */ section is copied into both page assets.
// Unmarked opening code and /* @bundle shared */ sections are cached across pages.
async function readPageBundles(sourceFile) {
  const source = await readFile(path.join(root, "public", sourceFile), "utf8");
  const [preamble, ...sections] = source.split(/^\/\* @bundle ([\w -]+) \*\/\r?$/m);
  const bundles = new Map([["shared", preamble]]);
  for (let i = 0; i < sections.length; i += 2) {
    for (const name of sections[i].split(" ")) {
      bundles.set(name, (bundles.get(name) || "") + sections[i + 1]);
    }
  }
  return bundles;
}

const [styles, scripts] = await Promise.all([readPageBundles("styles.css"), readPageBundles("site.js")]);
const usedBundles = new Set(["shared"]);
async function writePageAssets(bundles, extension) {
  for (const [name, source] of bundles) {
    if (!usedBundles.has(name)) throw new Error(`No page uses the ${name}.${extension} bundle`);
    const imports = extension === "js" && name !== "shared"
      ? 'import { enhancementsActive, fineHover, isScrolling, reduceMotion } from "./shared.js";\n'
      : "";
    await writeFile(path.join(dist, "assets", `${name}.${extension}`), imports + source);
  }
}

function layout({ title, description, pathname, content, pageClass = "", language = site.language, navigationLanguage = language, navigationActivePath = pathname }) {
  const assetName = pageClass.replace(/^page-/, "");
  usedBundles.add(assetName);
  const pageTitle = title ? `${title} · ${site.shortTitle}` : site.title;
  const canonical = new URL(pathname, site.url).href;
  const ui = pageUi[language] || pageUi.en;
  const navigationUi = pageUi[navigationLanguage] || pageUi.en;
  const nav = navigation
    .map(([href, labels]) => {
      const active = href === navigationActivePath;
      const label = labels[navigationLanguage] || labels.en;
      return `<a href="${href}"${active ? ' aria-current="page"' : ""}>${escapeHtml(label)}</a>`;
    })
    .join("");

  const expectTarget = pageClass === "page-home"
    ? "#hero-stage"
    : pageClass === "page-404"
      ? "#not-found-stage"
      : "#page-masthead";

  return `<!doctype html>
<html lang="${escapeHtml(language)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#fffaf8">
    <meta name="description" content="${escapeHtml(description)}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${escapeHtml(pageTitle)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:image" content="${site.url}/images/og.png">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(pageTitle)}">
    <meta name="twitter:description" content="${escapeHtml(description)}">
    <meta name="twitter:image" content="${site.url}/images/og.png">
    <link rel="canonical" href="${canonical}">
    <link rel="icon" href="/images/favicon.svg" type="image/svg+xml">
    <link rel="preload" href="/fonts/inter-latin-variable.woff2" as="font" type="font/woff2" crossorigin>${pageClass === "page-home" ? `\n    <link rel="preload" href="${escapeHtml(profile.heroMascot.image)}" as="image" type="image/webp" fetchpriority="high">` : ""}
    <link rel="stylesheet" href="/assets/shared.css">${styles.has(assetName) ? `\n    <link rel="stylesheet" href="/assets/${assetName}.css">` : ""}
    <link rel="expect" href="${expectTarget}" blocking="render">${pageClass === "page-home" ? `
    <script>
      try {
        const navigation = performance.getEntriesByType("navigation")[0];
        if (!location.hash && !matchMedia("(prefers-reduced-motion: reduce)").matches &&
            (navigation?.type === "reload" || !sessionStorage.getItem("u1x-overture"))) {
          document.documentElement.dataset.overture = "local";
          const preload = document.createElement("link");
          preload.rel = "modulepreload";
          preload.href = "/overture.js";
          document.head.append(preload);
        }
      } catch {}
    </script>` : ""}
    <title>${escapeHtml(pageTitle)}</title>
    <script type="module" src="/assets/shared.js"></script>${scripts.has(assetName) ? `\n    <script type="module" src="/assets/${assetName}.js"></script>` : ""}${pageClass === "page-home" ? `
    <script type="module" src="/hero-stage.js"></script>
    <script type="module">
      if (document.documentElement.dataset.overture === "local") {
        import("/overture.js").catch(() => {
          delete document.documentElement.dataset.overture;
          window.dispatchEvent(new CustomEvent("u1x:overture-done"));
        });
      }
    </script>` : ""}${pageClass === "page-library" ? `\n    <script type="module" src="/literature.js"></script>` : ""}
  </head>
  <body${pageClass ? ` class="${escapeHtml(pageClass)}"` : ""} data-ambiance="${({ "page-projects": "pink", "page-library": "blue", "page-paper": "mint", "page-acgn": "lavender", "page-anime": "lavender" })[pageClass] || "mint"}">
    <a class="skip-link" href="#main">${escapeHtml(ui.skipLink)}</a>
    <div class="site-ambient" aria-hidden="true">
      <span class="ambient-orb ambient-orb-blush"></span>
      <span class="ambient-orb ambient-orb-sky"></span>
      <span class="ambient-orb ambient-orb-mint"></span>
      <span class="ambient-orb ambient-orb-lavender"></span>
      <span class="ambient-grid"></span>
    </div>
    <header class="site-header shell" data-site-header>
      <a class="brand" href="/" aria-label="${escapeHtml(ui.brandLabel)}">
        <span class="brand-mark" aria-hidden="true">U</span>
        <span class="brand-wordmark">U1X<span class="brand-dot">.</span></span>
      </a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">
        <span></span><span></span><span></span><span class="sr-only">${escapeHtml(ui.navToggle)}</span>
      </button>
      <nav class="site-nav" id="site-nav" lang="${escapeHtml(navigationLanguage)}" aria-label="${escapeHtml(navigationUi.navigationLabel)}">${nav}</nav>
    </header>
    <main id="main">${content}</main>
    <footer class="site-footer shell" data-site-footer>
      <div class="footer-bottom">
        <p class="footer-brand-copy"><span class="footer-sparkle" aria-hidden="true">✦</span><span>© ${new Date().getFullYear()} ${escapeHtml(profile.name)}</span></p>
        <p class="footer-clock"><span class="footer-clock-dot" aria-hidden="true"></span><span>${escapeHtml(ui.localTime)}</span><time data-local-clock>UTC+08:00</time></p>
        <a class="footer-github" href="${escapeHtml(profile.github)}" rel="noreferrer">GitHub <span aria-hidden="true">↗</span></a>
      </div>
    </footer>
  </body>
</html>`;
}

const profileValues = Object.fromEntries(profile.details.map(({ label, value }) => [label, value]));
const contactEmail = profileValues.Email;
const researchWords = (profileValues["Research Interests"] || profile.name).split(/\s+/);
let headingLetterIndex = 0;
const animatedTitleWord = (word) => `<span class="hero-title-word">${Array.from(word).map((letter) => `<span class="hero-letter" style="--letter-index:${headingLetterIndex++}"><span data-hero-letter>${escapeHtml(letter)}</span></span>`).join("")}</span>`;
const researchHeading = `${researchWords.length > 1 ? `<span class="hero-title-line hero-title-lead" aria-hidden="true">${researchWords.slice(0, -1).map(animatedTitleWord).join(" ")}</span>\n` : ""}<span class="hero-title-line hero-title-biology" aria-hidden="true">${animatedTitleWord(researchWords.at(-1))}</span>`;
const projectVisual = (project) => {
  const visual = project.cover || project.example;
  if (!visual?.image) throw new Error(`Project ${project.id} needs a local image`);
  return `<div class="work-visual image-visual${project.cover ? " cover-visual" : ""}">${thumbnailPicture({ image: visual.image, alt: visual.imageAlt, width: visual.width, height: visual.height })}</div>`;
};
const homeProjectCards = profile.featuredProjectIds.map((id, index) => {
  const project = projectsData.projects.find((entry) => entry.id === id);
  if (!project) throw new Error(`Unknown featured project: ${id}`);
  const metaLine = project.tags.slice(0, 3).map((tag) => escapeHtml(tag)).join(" · ");
  return `<article class="home-work-card tone-${["blue", "green", "pink"][index % 3]}${index === 0 ? " home-work-card-lead is-active" : ""}" data-reveal data-spotlight data-work-card>
    ${projectVisual(project)}<div class="home-work-content">
    <p class="home-work-meta">${metaLine}</p>
    <h3>${escapeHtml(project.title)}</h3><p>${escapeHtml(project.description)}</p><div class="home-work-action"><a class="text-link" href="/projects/#${escapeHtml(project.id)}" data-magnetic>Explore project</a></div></div>
  </article>`;
}).join("");
const homePaper = papersData.papers.find(({ id }) => id === profile.featuredPaperId);
if (!homePaper) throw new Error(`Unknown featured publication: ${profile.featuredPaperId}`);
const homePortalTopics = literature.topics
  .filter(({ id }) => id !== "all")
  .map((topic, index) => `<a class="portal-topic-pill tone-${escapeHtml(topic.tone)}" style="--pill-index:${index}" href="/library/?topic=${escapeHtml(topic.id)}" data-magnetic><span>${escapeHtml(topic.label)}</span><strong>${topic.count}</strong></a>`)
  .join("");
const heroMascotRig = profile.heroMascot.rig?.hair && profile.heroMascot.rig?.body && profile.heroMascot.rig?.blink
  ? `\n    <span class="mascot-rig" aria-hidden="true">
      <span class="mascot-rig-hair mascot-rig-motion"><img data-mascot-part src="${escapeHtml(profile.heroMascot.rig.hair)}" alt="" width="${profile.heroMascot.width}" height="${profile.heroMascot.height}" decoding="async" fetchpriority="low"></span>
      <img class="mascot-rig-body" data-mascot-part src="${escapeHtml(profile.heroMascot.rig.body)}" alt="" width="${profile.heroMascot.width}" height="${profile.heroMascot.height}" decoding="async" fetchpriority="low">
      <img class="mascot-rig-arm" data-mascot-part src="${escapeHtml(profile.heroMascot.image)}" alt="" width="${profile.heroMascot.width}" height="${profile.heroMascot.height}" decoding="async">
      <img class="mascot-rig-blink mascot-rig-motion" data-mascot-part src="${escapeHtml(profile.heroMascot.rig.blink)}" alt="" width="${profile.heroMascot.width}" height="${profile.heroMascot.height}" decoding="async" fetchpriority="low">
    </span>`
  : "";
const heroMascot = `<span class="hero-mascot-entry" data-mascot-entry>
  <span class="hero-mascot-effects" aria-hidden="true">
    <span class="mascot-arrival-flash"></span><span class="mascot-arrival-ring"></span>
    ${Array.from({ length: 6 }, (_, index) => `<span class="mascot-spark mascot-spark-${index + 1}"></span>`).join("")}
    <span class="mascot-ambient">
      <span class="mascot-ambient-orbit mascot-ambient-orbit-one"></span>
      ${Array.from({ length: 2 }, (_, index) => `<span class="mascot-ambient-cell mascot-ambient-cell-${index + 1}"></span>`).join("")}
      ${Array.from({ length: 2 }, (_, index) => `<span class="mascot-ambient-star mascot-ambient-star-${index + 1}"></span>`).join("")}
    </span>
  </span>
  <span class="hero-mascot-idle">
    <img class="hero-mascot-art" data-hero-mascot-art src="${escapeHtml(profile.heroMascot.image)}" alt="${escapeHtml(profile.heroMascot.imageAlt)}" width="${profile.heroMascot.width}" height="${profile.heroMascot.height}" decoding="async" fetchpriority="high">${heroMascotRig}
  </span>
</span>`;

const home = layout({
  title: "",
  description: site.description,
  pathname: "/",
  pageClass: "page-home",
  content: `
    <div class="home-overture" data-home-overture>
      <div class="overture-backdrop" aria-hidden="true">
        <span class="overture-grain"></span>
      </div>
      <canvas class="overture-particle-canvas" data-overture-canvas aria-hidden="true"></canvas>
      <div class="overture-center" aria-hidden="true">
        <span class="overture-ring-halo" data-overture-halo></span>
        <div class="overture-crest" data-overture-crest>
          <span class="overture-wordmark">U1X<span class="brand-dot">.</span></span>
          <span class="overture-tagline">${escapeHtml(researchWords.join(" "))}</span>
        </div>
      </div>
      <button class="overture-skip" type="button" data-overture-skip aria-label="Skip intro animation">Skip <span aria-hidden="true">✦</span></button>
    </div>
    <div class="home-scroll-bar" aria-hidden="true"><span data-home-scroll-bar></span></div>
    <div class="hero-scroll" data-hero-scroll data-glass-lab data-section-ambiance="mint" data-home-chapter="hero">
      <div class="hero-field-backdrop" aria-hidden="true">
        <span class="hero-caustic-wash hero-caustic-wash-a"></span>
        <span class="hero-caustic-wash hero-caustic-wash-b"></span>
        <canvas class="hero-kinetic-canvas" data-hero-canvas></canvas>
      </div>
      <section class="home-profile editorial-hero shell" id="hero-stage" data-hero-playground aria-labelledby="profile-title">
        <div class="hero-identity-column">
          <div class="hero-copy">
            <h1 class="hero-title" id="profile-title" aria-label="${escapeHtml(researchWords.join(" "))}">${researchHeading}</h1>
          </div>
          <aside class="profile-information hero-profile" data-spotlight data-tilt-card>
            <span class="holo-glare" aria-hidden="true"></span>
            <a class="hero-avatar" href="${escapeHtml(profile.github)}" rel="noreferrer" aria-label="Open ${escapeHtml(profile.handle)} on GitHub">${optionalOptimizedPicture(profile.avatar, `<img src="${escapeHtml(profile.avatar)}" alt="${escapeHtml(profile.avatarAlt)}" width="1149" height="1149" fetchpriority="high" decoding="async">`)}</a>
            <div class="profile-details-group">
              <div class="identity-copy"><strong>${escapeHtml(profileValues.Name || profile.name)}</strong><span>${escapeHtml(profileValues.Affiliation || "Affiliation to be added")}</span></div>
              <div class="profile-meta-list">
                ${profileValues.Location ? `<p class="profile-location">${escapeHtml(profileValues.Location)}</p>` : ""}
                ${contactEmail ? `<p class="profile-email">email: ${escapeHtml(contactEmail)}</p>` : ""}
              </div>
            </div>
          </aside>
        </div>
        <div class="hero-showcase-column">
          <div class="hero-observatory-halo" aria-hidden="true">
            <span class="halo-arc halo-arc-outer"></span>
            <span class="halo-arc halo-arc-inner"></span>
            <span class="halo-lens-glow"></span>
          </div>
          <div class="hero-pedestal" aria-hidden="true">
            <span class="pedestal-pulse" data-pedestal-pulse></span>
            <span class="pedestal-ring pedestal-ring-outer"></span>
            <span class="pedestal-ring pedestal-ring-inner"></span>
            <span class="pedestal-shadow"></span>
          </div>
          <button class="hero-mascot" type="button" data-hero-remix aria-label="${escapeHtml(profile.heroMascot.interactionLabel)}" disabled>
            ${heroMascot}
            <span class="hero-mascot-cue" aria-hidden="true">
              <span class="mascot-cue-glyph">✦</span>
              <span class="mascot-cue-text">${escapeHtml(profile.heroMascot.interactionLabel)}</span>
            </span>
          </button>
        </div>
        <button class="hero-motion-toggle" type="button" data-hero-motion-toggle aria-label="Pause background animation" title="Pause background animation">
          <span class="motion-toggle-icon" aria-hidden="true"></span>
          <span class="motion-toggle-text" data-motion-toggle-label>Pause</span>
        </button>
        <p class="sr-only" data-lab-status role="status"></p>
      </section>
      <div class="hero-horizon" aria-hidden="true"><span class="hero-horizon-node"></span></div>
    </div>
    <section class="home-work shell" id="home-work-section" aria-labelledby="home-work-title" data-section-ambiance="pink" data-home-chapter="work">
      <div class="section-heading editorial-section-heading">
        <h2 id="home-work-title">${escapeHtml(profile.workHeading)}</h2>
        <a class="text-link" href="/projects/" data-magnetic>Projects</a>
      </div>
      <div class="home-work-grid" data-work-triptych>${homeProjectCards}</div>
    </section>
    <section class="home-publication shell" id="home-publication-section" aria-labelledby="home-publication-title" data-reveal data-spotlight data-scroll-scrub data-section-ambiance="mint" data-home-chapter="paper">
      <figure class="home-publication-figure" data-tilt-card><span class="holo-glare" aria-hidden="true"></span><div class="home-publication-frame"><img src="${escapeHtml(homePaper.image)}" alt="${escapeHtml(homePaper.imageAlt)}" width="520" height="337" loading="lazy" decoding="async"></div><figcaption>${escapeHtml(homePaper.imageCredit)}</figcaption></figure>
      <div class="home-publication-copy">
        <div class="home-pub-meta"><span class="paper-year">${escapeHtml(homePaper.year)}</span><span class="pub-meta-sep" aria-hidden="true">/</span><span class="paper-venue">${escapeHtml(homePaper.venue)}</span></div>
        <h2 id="home-publication-title">${escapeHtml(homePaper.title)}</h2>
        <p class="home-publication-citation">${escapeHtml(homePaper.citation)}</p>
        <a class="text-link" href="/paper/" data-magnetic>Explore publication</a>
      </div>
    </section>
    <section class="home-library shell" id="home-library-section" aria-labelledby="home-library-title" data-reveal data-spotlight data-scroll-scrub data-section-ambiance="blue" data-home-chapter="library">
      <div class="portal-orbits" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="home-library-header">
        <div class="home-library-copy">
          <h2 id="home-library-title">${escapeHtml(literature.source.collection.replaceAll("+", " + "))}</h2>
          <p class="home-library-stats">${literature.records.length} papers · ${literature.topics.filter(({ id }) => id !== "all").length} topics</p>
        </div>
        <a class="button button-primary portal-cta" href="/library/" data-magnetic>Explore Literature <span aria-hidden="true">→</span></a>
      </div>
      <div class="portal-topic-cloud" aria-label="Explore literature by topic">${homePortalTopics}</div>
    </section>`
});

const pageTitle = (title, sizeClass = "") => `
  <header class="page-title${sizeClass ? ` ${sizeClass}` : ""} reveal" id="page-masthead" data-reveal>
    <h1>${escapeHtml(title)}</h1>
  </header>`;

const emptyState = () => `<div class="empty-state">
  <span aria-hidden="true">✦</span>
  <h2>No content yet</h2>
  <p>Content will be added later.</p>
</div>`;

const formatAnimeDate = (value) => {
  const [year, month, day] = value.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
};

const orderAnimeWorks = (works) => [...works].sort((left, right) =>
  right.firstReleased.localeCompare(left.firstReleased) || left.id.localeCompare(right.id, "ja")
);

const animeCard = (work, variant = "") => `<article class="anime-card${variant ? ` ${variant}` : ""} tone-${escapeHtml(work.tone)}" data-anime-id="${escapeHtml(work.id)}" data-collect-card${variant ? "=\"summon\"" : ""}>
  <div class="anime-cover">
    ${thumbnailPicture({ image: work.image, alt: `『${work.title}』のキービジュアル` })}
  </div>
  <div class="anime-card-content">
    <time class="anime-release" datetime="${escapeHtml(work.firstReleased)}">${escapeHtml(formatAnimeDate(work.firstReleased))}</time>
    <h3>${escapeHtml(work.title)}</h3>
  </div>
</article>`;

const projectCards = projectsData.projects.length ? projectsData.projects.map((project, index) => {
  const tagList = project.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("");
  const highlights = project.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const link = project.url
    ? `<a class="text-link" href="${escapeHtml(project.url)}"${project.url.startsWith("http") ? ' rel="noreferrer"' : ""}>View repository</a>`
    : "";
  const workflow = `<dl class="project-workflow">${project.workflow.map(({ label, value }) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>`;
  const example = project.example;
  const visualCaption = project.cover && example?.image
    ? (project.cover.caption || project.useCase)
    : example.caption;
  const exampleMarkup = `<figure class="project-showcase-visual">${projectVisual(project)}<figcaption><strong>${escapeHtml(project.cover?.label || example.label)}</strong><p>${escapeHtml(visualCaption)}</p></figcaption></figure>`;
  const exampleFigureInDetails = project.cover && example?.image
    ? `<figure class="project-example-figure"><div class="work-visual image-visual">${optionalOptimizedPicture(example.image, `<img src="${escapeHtml(example.image)}" alt="${escapeHtml(example.imageAlt)}"${example.width && example.height ? ` width="${escapeHtml(example.width)}" height="${escapeHtml(example.height)}"` : ""} loading="lazy" decoding="async">`)}</div><figcaption><strong>${escapeHtml(example.label)}</strong><p>${escapeHtml(example.caption)}</p></figcaption></figure>`
    : "";
  return `<article class="project-card tone-${["blue", "green", "pink"][index % 3]}" id="${escapeHtml(project.id)}" data-project-item data-spotlight>
    <div class="project-showcase-copy"><p class="project-status">${escapeHtml(project.status)}</p>
    <h2>${escapeHtml(project.title)}</h2>
    <p>${escapeHtml(project.description)}</p>
    ${link}
    ${workflow}</div>
    ${exampleMarkup}
    <details class="project-details"><summary>Features &amp; use case</summary><div class="project-details-body"><p>${escapeHtml(project.useCase)}</p><div class="tag-list">${tagList}</div><ul>${highlights}</ul>${exampleFigureInDetails}</div></details>
  </article>`;
}).join("") : emptyState();

const projects = layout({
  title: "Projects",
  description: "Explore U1X's public GitHub projects in protein embeddings, enzyme kinetic prediction, and Japanese learning.",
  pathname: "/projects/",
  pageClass: "page-projects",
  content: `<div class="shell page-shell content-page-shell">
    ${pageTitle("Projects", "page-title-medium page-title-projects")}
    <div class="project-filmstrip" data-project-filmstrip>
      <div class="project-filmstrip-controls" data-project-controls hidden>
        <p class="project-strip-hint">${projectsData.projects.length} public repositories</p>
        <div class="project-strip-navigation"><button class="utility-button" type="button" data-project-prev aria-controls="project-track" aria-label="Previous project">←</button><output data-project-progress aria-live="polite" aria-label="Current project">1 / ${projectsData.projects.length}</output><button class="utility-button" type="button" data-project-next aria-controls="project-track" aria-label="Next project">→</button></div>
        <span class="project-strip-meter" aria-hidden="true"><span></span></span>
      </div>
      <section class="project-grid" id="project-track" data-project-track tabindex="0" role="region" aria-label="Project list">${projectCards}</section>
    </div>
  </div>`
});

const topicById = new Map(literature.topics.map((topic) => [topic.id, topic]));
const featuredVenueNames = new Set(literatureFeaturedVenues.venues);
const featuredVenueLabel = literatureFeaturedVenues.label;
const featuredLiteratureCount = literature.records.filter(({ venue }) => featuredVenueNames.has(venue)).length;
const literatureYearCounts = literature.records.reduce((counts, { year }) => {
  counts.set(year, (counts.get(year) || 0) + 1);
  return counts;
}, new Map());
const literatureYears = [...literatureYearCounts.keys()].sort((a, b) => Number(b) - Number(a));
const readingYearOptions = [
  '<option value="">All years</option>',
  ...literatureYears.map((year) => `<option value="${escapeHtml(year)}">${escapeHtml(year)} (${literatureYearCounts.get(year)})</option>`)
].join("");
const readingYearMenuOptions = [
  { value: "", label: "All years", count: literature.records.length },
  ...literatureYears.map((year) => ({ value: year, label: year, count: literatureYearCounts.get(year) }))
].map(({ value, label, count }, index) => `<button class="reading-year-option" type="button" role="option" id="reading-year-option-${value || "all"}" data-reading-year-option="${escapeHtml(value)}" aria-selected="${index === 0}" tabindex="-1">
  <span class="reading-year-option-label">${escapeHtml(label)}</span>
  <span class="reading-year-option-count">${count}</span>
</button>`).join("");
const readingRecordMarkupByYear = new Map(literatureYears.map((year) => [year, []]));
const itemTypeLabels = { journalArticle: "Journal article", preprint: "Preprint", conferencePaper: "Conference paper" };

literature.records.forEach((record) => {
  const image = literatureImages.images[record.zoteroKey];
  if (!image) throw new Error(`Missing reviewed literature image: ${record.zoteroKey}`);
  const sourceLabel = image.sourceType === "user-provided-image" ? "User-provided image" : `Source PDF page ${image.page}`;
  const figure = `<figure class="reading-figure">
    <button class="reading-image-button" type="button" data-reading-image aria-haspopup="dialog" aria-controls="literature-viewer" aria-label="Enlarge ${escapeHtml(image.figureLabel)}: ${escapeHtml(record.title)}" data-figure-label="${escapeHtml(image.figureLabel)}" data-source-page="${image.page ?? ""}" data-source-label="${escapeHtml(sourceLabel)}">
    <img src="${escapeHtml(image.image)}" alt="${escapeHtml(image.imageAlt)}" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">
    <span class="reading-image-hint" aria-hidden="true">⤢ <span>Enlarge</span></span>
    </button>
    <figcaption>${escapeHtml(image.figureLabel)}</figcaption>
  </figure>`;
  const topicBadges = record.topics.map((id) => {
    const topic = topicById.get(id);
    if (!topic || id === "all") throw new Error(`Unknown literature record topic: ${id}`);
    return `<span class="reading-topic tone-${escapeHtml(topic.tone)}">${escapeHtml(topic.label)}</span>`;
  }).join("");
  const fullAuthors = record.authors.join(", ");
  const authorDisplay = record.authors.length === 0
    ? '<p class="reading-authors metadata-gap">Authors unavailable in Zotero</p>'
    : record.authors.length <= 4
      ? `<p class="reading-authors">${escapeHtml(fullAuthors)}</p>`
      : `<details class="reading-authors reading-authors-expand">
          <summary aria-label="Authors: ${escapeHtml(fullAuthors)}">${escapeHtml(record.authors.slice(0, 3).join(", "))}<span>+${record.authors.length - 3} more</span></summary>
          <p>${escapeHtml(fullAuthors)}</p>
        </details>`;
  const searchText = [record.title, ...record.authors, record.venue, record.doi, ...record.tags].join(" ");
  const publicationLink = record.url
    ? `<a class="text-link" href="${escapeHtml(record.url)}" rel="noreferrer">View publication</a>`
    : '<span class="reading-link-gap">Publication link unavailable in Zotero</span>';
  const doi = record.doi
    ? `<span class="reading-doi" title="DOI ${escapeHtml(record.doi)}">DOI ${escapeHtml(record.doi)}</span>`
    : '<span class="reading-doi metadata-gap" title="DOI unavailable in Zotero">DOI unavailable in Zotero</span>';
  const isFeaturedVenue = featuredVenueNames.has(record.venue);
  const featuredStar = isFeaturedVenue
    ? `<span class="reading-featured" title="${escapeHtml(featuredVenueLabel)}" aria-label="${escapeHtml(featuredVenueLabel)}"><span aria-hidden="true">★</span></span>`
    : "";

  const markup = `<li class="reading-list-item" id="reading-${escapeHtml(record.id)}" tabindex="-1" data-record-id="${escapeHtml(record.id)}" data-reading-topics="${escapeHtml(record.topics.join(" "))}" data-reading-search="${escapeHtml(searchText)}" data-reading-year="${escapeHtml(record.year)}" data-reading-featured="${isFeaturedVenue}">
    <article class="reading-card" data-zotero-key="${escapeHtml(record.zoteroKey)}">
      ${figure}
      <div class="reading-card-content">
      <div class="reading-meta">
        <span class="reading-category">${escapeHtml(itemTypeLabels[record.itemType] || record.itemType)}</span>${featuredStar}
      </div>
      <div class="reading-topics" aria-label="Paper topics">${topicBadges}</div>
      <h3 title="${escapeHtml(record.title)}">${escapeHtml(record.title)}</h3>
      ${authorDisplay}
      <p class="reading-venue${record.venue ? "" : " metadata-gap"}">${escapeHtml(record.venue || "Venue unavailable in Zotero")}</p>
      <div class="reading-footer">${doi}${publicationLink}</div>
      </div>
    </article>
  </li>`;
  const yearRecords = readingRecordMarkupByYear.get(record.year);
  if (!yearRecords) throw new Error(`Unknown literature record year: ${record.year}`);
  yearRecords.push(markup);
});

const readingYearGroups = literatureYears.map((year) => {
  const records = readingRecordMarkupByYear.get(year);
  const paperLabel = records.length === 1 ? "paper" : "papers";
  return `<div class="reading-year-group" data-reading-year-group="${escapeHtml(year)}" role="group" aria-labelledby="reading-year-${escapeHtml(year)}">
    <div class="reading-year-heading">
      <h3 id="reading-year-${escapeHtml(year)}"><time datetime="${escapeHtml(year)}">${escapeHtml(year)}</time></h3>
      <span data-reading-year-count>${records.length} ${paperLabel}</span>
    </div>
    <ol class="reading-grid" data-reading-year-list>${records.join("")}</ol>
  </div>`;
}).join("");

const readingYearNavigation = `<nav class="reading-year-nav" data-reading-year-nav aria-label="Literature years">
  <span class="reading-year-nav-label">Years</span>
  <ol>${literatureYears.map((year, index) => {
    const count = literatureYearCounts.get(year);
    const paperLabel = count === 1 ? "paper" : "papers";
    return `<li><a class="reading-year-nav-link${index === 0 ? " is-active" : ""}" href="#reading-year-${escapeHtml(year)}" data-reading-year-link="${escapeHtml(year)}"${index === 0 ? ' aria-current="location"' : ""} aria-label="${escapeHtml(year)}, ${count} ${paperLabel}">${escapeHtml(year)}</a></li>`;
  }).join("")}</ol>
</nav>`;

const readingControls = `      <div class="reading-controls" aria-label="Paper controls">
        <label class="reading-control reading-search">
          <span>Search the collection</span>
          <input type="search" data-reading-search-input placeholder="Title, author, venue, DOI, or Zotero tag" autocomplete="off">
        </label>
        <div class="reading-control reading-year-filter" data-reading-year-picker>
          <span id="reading-year-filter-label">Year</span>
          <button class="reading-year-trigger" type="button" data-reading-year-trigger aria-haspopup="listbox" aria-expanded="false" aria-controls="reading-year-menu" aria-labelledby="reading-year-filter-label reading-year-filter-value">
            <span id="reading-year-filter-value" data-reading-year-value>All years</span>
            <span class="reading-year-chevron" aria-hidden="true"></span>
          </button>
          <div class="reading-year-menu" id="reading-year-menu" data-reading-year-menu role="listbox" aria-labelledby="reading-year-filter-label" hidden>${readingYearMenuOptions}</div>
          <select data-reading-year-filter hidden aria-hidden="true" tabindex="-1">${readingYearOptions}</select>
        </div>
        <div class="reading-control reading-featured-filter">
          <span>Journal mark</span>
          <button class="reading-featured-filter-button" type="button" data-reading-featured-filter data-reading-featured-label="${escapeHtml(featuredVenueLabel)}" aria-pressed="false" aria-label="Show only ${escapeHtml(featuredVenueLabel)} papers">
            <span class="reading-featured-filter-star" aria-hidden="true">★</span>
            <span class="reading-featured-filter-copy"><strong>Starred papers</strong><small>CNS / major family</small></span>
            <span class="reading-featured-filter-count" aria-hidden="true">${featuredLiteratureCount}</span>
          </button>
        </div>
      </div>
`;

const literatureSections = literature.records.length ? `
    <section class="reading-filter-section" aria-label="Filter research papers">
      ${readingControls}
      <div class="reading-topics-bar">
        <div class="topic-filters" aria-label="Filter papers by topic">
          ${literature.topics.map((topic) => `<button class="topic-filter tone-${escapeHtml(topic.tone)}" type="button" data-topic-filter="${escapeHtml(topic.id)}" aria-pressed="${topic.id === "all"}">${escapeHtml(topic.id === "all" ? "All topics" : topic.label)}<span>${topic.count}</span></button>`).join("")}
        </div>
        <div class="reading-actions">
          <button class="utility-button" type="button" data-reading-reset disabled>Clear all filters</button>
        </div>
      </div>
    </section>
    <section class="reading-section" aria-labelledby="reading-title">
      <div class="reading-section-header">
        <div class="section-heading compact-heading"><h2 id="reading-title">Research papers</h2></div>
        <p class="reading-results" role="status" aria-live="polite" data-reading-status>Showing all ${literature.source.includedItems} papers</p>
      </div>
      <div class="reading-browse-layout">
        ${readingYearNavigation}
        <div class="reading-year-groups" id="reading-list" tabindex="-1">${readingYearGroups}</div>
      </div>
      <div class="reading-empty" data-reading-empty hidden><p>No papers match the current filters.</p><button class="utility-button" type="button" data-reading-reset>Clear all filters</button></div>
    </section>` : emptyState();

const library = layout({
  title: "Literature",
  description: `Explore ${literature.source.includedItems} non-review AI and protein papers from U1X's Zotero library through a searchable paper collection.`,
  pathname: "/library/",
  pageClass: "page-library",
  content: `<div class="shell page-shell content-page-shell">
    ${pageTitle("Literature", "page-title-long page-title-literature")}
    ${literatureSections}
  </div>
  <div class="reading-hover-preview" data-reading-preview hidden aria-hidden="true"><img data-preview-image alt=""><span data-preview-label></span></div>
  <dialog class="literature-viewer" id="literature-viewer" closedby="any" aria-labelledby="viewer-title" aria-describedby="viewer-help">
    <div class="viewer-shell">
      <header class="viewer-header">
        <div class="viewer-heading"><p data-viewer-meta></p><h2 id="viewer-title"></h2></div>
        <button class="viewer-button viewer-close" type="button" data-viewer-close aria-label="Close image viewer" autofocus>×</button>
      </header>
      <div class="viewer-stage" data-viewer-stage>
        <img data-viewer-image alt="" decoding="async" draggable="false" hidden>
        <p class="viewer-message" data-viewer-message role="status">Loading image…</p>
      </div>
      <footer class="viewer-footer">
        <div class="viewer-toolbar" role="group" aria-label="Image controls">
          <button class="viewer-button" type="button" data-viewer-prev aria-label="Previous paper image">←</button>
          <span class="viewer-counter" data-viewer-counter aria-live="polite"></span>
          <button class="viewer-button" type="button" data-viewer-next aria-label="Next paper image">→</button>
          <span class="viewer-divider" aria-hidden="true"></span>
          <button class="viewer-button" type="button" data-viewer-out aria-label="Zoom out">−</button>
          <button class="viewer-button viewer-fit" type="button" data-viewer-fit aria-label="Fit image to screen">Fit</button>
          <button class="viewer-button" type="button" data-viewer-in aria-label="Zoom in">+</button>
        </div>
        <p id="viewer-help">Scroll or pinch to zoom · Drag to explore · ← → switch · Esc close</p>
      </footer>
    </div>
  </dialog>`
});

const paperCards = papersData.papers.length
  ? papersData.papers.map((paper) => {
      const journalMetrics = papersData.journalMetrics?.[paper.venue];
      if (!journalMetrics) throw new Error(`Missing journal metrics for ${paper.venue}`);
      const authors = paper.authors.map((author) => author === paper.highlightAuthor
        ? `<mark class="paper-author-highlight"><strong>${escapeHtml(author)}</strong></mark>`
        : escapeHtml(author)
      ).join(", ");
      const paperLink = escapeHtml(paper.url);
      const metricsDescription = `${paper.venue} journal metrics, data as of ${journalMetrics.asOf}, source: ${journalMetrics.source}`;
      return `<article class="paper-card">
        <figure class="paper-figure">
          <div class="paper-image">
            <img src="${escapeHtml(paper.image)}" alt="${escapeHtml(paper.imageAlt)}" width="520" height="337" decoding="async">
          </div>
          <figcaption>
            <span class="paper-figure-label">Visual abstract</span>
            <span class="paper-image-credit">${escapeHtml(paper.imageCredit)}</span>
          </figcaption>
        </figure>
        <div class="paper-content">
          <div class="paper-meta"><span class="paper-year">${escapeHtml(paper.year)}</span><span class="paper-venue">${escapeHtml(paper.venue)}</span></div>
          <h2>${escapeHtml(paper.title)}</h2>
          <p class="paper-authors">${authors}</p>
          <div class="paper-citation-row">
            <p class="paper-citation">${escapeHtml(paper.citation)}</p>
            <div class="paper-metrics" aria-label="${escapeHtml(metricsDescription)}" title="${escapeHtml(metricsDescription)}">
              <span class="journal-metric journal-metric-if"><span>IF</span><strong>${escapeHtml(journalMetrics.impactFactor)}</strong></span>
              <span class="journal-metric journal-metric-5y"><span>5Y IF</span><strong>${escapeHtml(journalMetrics.fiveYearImpactFactor)}</strong></span>
            </div>
          </div>
          <a class="text-link" href="${paperLink}" rel="noreferrer">View publication</a>
          <p class="paper-doi">DOI: ${escapeHtml(paper.doi)}</p>
        </div>
      </article>`;
    }).join("")
  : emptyState();

const paperPage = layout({
  title: "Paper",
  description: papersData.description,
  pathname: "/paper/",
  pageClass: "page-paper",
  content: `<div class="shell page-shell content-page-shell">
    ${pageTitle("Paper", "page-title-paper")}
    <section class="paper-grid" aria-label="Paper list">${paperCards}</section>
  </div>`
});

const shelfCards = acgn.shelves.length ? acgn.shelves.map((shelf) => {
  const items = shelf.items.length
    ? `<ul>${shelf.items.map((item) => `<li><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.note || "")}</span></li>`).join("")}</ul>`
    : `<div class="shelf-empty"><span>Awaiting entries</span><p>Add the first item in <code>data/acgn.json</code>.</p></div>`;
  return `<article class="shelf-card tone-${escapeHtml(shelf.tone)}">
    <p class="card-label">${escapeHtml(shelf.label)}</p>
    <h2>${escapeHtml(shelf.title)}</h2>
    ${items}
  </article>`;
}).join("") : "";

const gameCards = (games, platform) => games.length
  ? games.map((game) => `<figure class="game-card ${platform}-game-card" data-collect-card>
      <div class="game-cover ${platform}-game-cover">
        ${thumbnailPicture({ image: game.image, alt: game.imageAlt })}
      </div>
      <figcaption title="${escapeHtml(game.name)}">${escapeHtml(game.name)}</figcaption>
    </figure>`).join("")
  : emptyState();

const steamGames = gameCards(acgn.steam.games, "steam");
const switchGames = gameCards(acgn.nintendoSwitch.games, "switch");
const steamProfile = acgn.steam.profile;
// Display crops preserve the uploaded screenshot's pixels at every breakpoint.
const profileCropStyle = (crop, prefix) => [
  `--${prefix}-ratio:${crop.width} / ${crop.height}`,
  `--${prefix}-width:${(100 * steamProfile.screenshotWidth / crop.width).toFixed(6)}%`,
  `--${prefix}-left:${(-100 * crop.x / crop.width).toFixed(6)}%`,
  `--${prefix}-top:${(-100 * crop.y / crop.height).toFixed(6)}%`
].join(";");
const steamProfileStyle = `${profileCropStyle(steamProfile.crop, "profile")};${profileCropStyle(steamProfile.mobileCrop, "profile-mobile")}`;
const acgnPage = layout({
  title: "Gamer",
  description: "Explore U1X's Steam and Nintendo Switch game collections.",
  pathname: "/acgn/",
  pageClass: "page-acgn",
  content: `<div class="shell page-shell content-page-shell">
    ${pageTitle("Gamer", "page-title-acgn")}
    <section class="game-platform steam-platform" aria-labelledby="steam-games-title">
      <h2 class="game-platform-title steam-platform-title" id="steam-games-title" data-reveal>Steam Games</h2>
      <a class="steam-profile-card" href="${escapeHtml(steamProfile.sourceUrl)}" aria-label="Visit ${escapeHtml(steamProfile.handle)} on Steam" style="${steamProfileStyle}">
        <span class="steam-profile-shot">${optionalOptimizedPicture(steamProfile.screenshot, `<img class="steam-profile-screenshot" src="${escapeHtml(steamProfile.screenshot)}" alt="${escapeHtml(steamProfile.screenshotAlt)}" width="${steamProfile.screenshotWidth}" height="${steamProfile.screenshotHeight}" decoding="async" draggable="false">`)}</span>
        <span class="steam-profile-action" aria-hidden="true">Steam profile <span>↗</span></span>
      </a>
      <div class="game-grid" aria-label="Steam game collection" data-collection-grid>${steamGames}</div>
    </section>
    <section class="game-platform switch-platform" aria-labelledby="switch-games-title">
      <h2 class="game-platform-title switch-platform-title" id="switch-games-title" data-reveal>Nintendo Switch</h2>
      <div class="game-grid" aria-label="Nintendo Switch game collection" data-collection-grid>${switchGames}</div>
    </section>
    ${shelfCards ? `<section class="shelf-grid" aria-label="Other ACGN collection categories">${shelfCards}</section>` : ""}
  </div>`
});

const anime = acgn.anime;
const animeDeityWorks = orderAnimeWorks(anime.deity.works);
const animeFavoriteWorks = orderAnimeWorks(anime.favorites);
const animeDeityCards = animeDeityWorks.map((work) => animeCard(work, "anime-deity-card")).join("");
const animeFavoriteCards = animeFavoriteWorks.map((work) => animeCard(work)).join("");

const animePage = layout({
  title: anime.title,
  description: anime.description,
  pathname: "/anime/",
  pageClass: "page-anime",
  language: "ja",
  navigationLanguage: "en",
  content: `<div class="shell page-shell content-page-shell">
    ${pageTitle(anime.title, "page-title-anime")}
    <section class="anime-section anime-deity-section" aria-labelledby="anime-deity-title">
      <div class="anime-section-heading anime-deity-heading" data-reveal>
        <p class="anime-deity-label">${escapeHtml(anime.deity.heading)}</p>
        <h2 id="anime-deity-title">${escapeHtml(anime.deity.title)}</h2>
      </div>
      <div class="anime-grid anime-deity-grid" aria-label="${escapeHtml(anime.deity.title)}" data-collection-grid="summon">${animeDeityCards}</div>
    </section>
    <section class="anime-section anime-favorites-section" aria-labelledby="anime-favorites-title">
      <div class="anime-section-heading" data-reveal>
        <h2 id="anime-favorites-title">${escapeHtml(anime.favoritesHeading)}</h2>
      </div>
      <div class="anime-grid" aria-label="${escapeHtml(anime.favoritesHeading)}" data-collection-grid>${animeFavoriteCards}</div>
    </section>
  </div>`
});

const notFound = layout({
  title: "Page not found",
  description: "The requested page does not exist.",
  pathname: "/404.html",
  pageClass: "page-404",
  content: `<div class="shell not-found" id="not-found-stage" data-lost-playground>
    <div class="not-found-card" data-spotlight>
      <button class="lost-molecule" type="button" data-lost-remix aria-label="Remix the molecule" disabled>
        <svg viewBox="0 0 240 160" fill="none" aria-hidden="true" focusable="false">
          <path d="M60 80 100 38 150 48 182 100 126 126 60 80M100 38 126 126M60 80 182 100" stroke="#a8bab7" stroke-width="2"/>
          <g data-lost-atom><circle cx="60" cy="80" r="19" fill="#dceefa" stroke="#78a8c7" stroke-width="2"/></g>
          <g data-lost-atom><circle cx="100" cy="38" r="15" fill="#ddf0e4" stroke="#79aa8a" stroke-width="2"/></g>
          <g data-lost-atom><circle cx="150" cy="48" r="12" fill="#e8e1f8" stroke="#9a82c1" stroke-width="2"/></g>
          <g data-lost-atom><circle cx="182" cy="100" r="20" fill="#f8dce6" stroke="#d99bb1" stroke-width="2"/></g>
          <g data-lost-atom><circle cx="126" cy="126" r="14" fill="#ddf0e4" stroke="#79aa8a" stroke-width="2"/></g>
        </svg>
      </button>
      <p class="not-found-code">404</p><h1>This page has not grown yet.</h1><p class="not-found-lead">Return home or wander through the literature garden.</p><div class="hero-actions"><a class="button button-primary" href="/">Back home</a><a class="button button-quiet" href="/library/">Literature garden</a></div>
    </div>
  </div>`
});

const pages = [
  ["index.html", home],
  ["projects/index.html", projects],
  ["library/index.html", library],
  ["paper/index.html", paperPage],
  ["acgn/index.html", acgnPage],
  ["anime/index.html", animePage],
  ["404.html", notFound]
];

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(path.join(root, "public"), dist, { recursive: true });
await cp(path.join(root, "data"), path.join(dist, "data"), { recursive: true });
await mkdir(path.join(dist, "assets"), { recursive: true });
await Promise.all([writePageAssets(styles, "css"), writePageAssets(scripts, "js")]);
for (const [relativePath, html] of pages) {
  const output = path.join(dist, relativePath);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, html, "utf8");
}

const sitemapPaths = navigation.map(([pathname]) => pathname);
const sitemap = sitemapPaths.map((pathname) => `  <url><loc>${new URL(pathname, site.url).href}</loc></url>`).join("\n");
await writeFile(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap}\n</urlset>\n`, "utf8");

console.log(`Built ${pages.length} pages into dist/.`);
