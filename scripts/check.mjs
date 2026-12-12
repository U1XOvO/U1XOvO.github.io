import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jpegDimensions, isSteamLandscapeHeader } from "./image-utils.mjs";
import { deduplicateLiteratureItems } from "./literature-dedup.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

const readJson = async (relativePath) => JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
const projects = await readJson("data/projects.json");
const literature = await readJson("data/literature.json");
const literatureImages = await readJson("data/literature-images.json");
const literatureFeaturedVenues = await readJson("data/literature-featured-venues.json");
const papers = await readJson("data/papers.json");
const acgn = await readJson("data/acgn.json");
const profile = await readJson("data/profile.json");
const anime = acgn.anime;
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const escapeHtml = (value = "") => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll("\"", "&quot;")
  .replaceAll("'", "&#039;");
const thumbnailVariant = (image, extension) => {
  const prefix = "/images/";
  const extensionIndex = image.lastIndexOf(".");
  assert.ok(image.startsWith(prefix) && extensionIndex > prefix.length, `invalid thumbnail source: ${image}`);
  return `/images/thumbnails/${image.slice(prefix.length, extensionIndex)}.${extension}`;
};
const thumbnailFile = (image, extension) => path.join(root, "public", thumbnailVariant(image, extension).slice(1));
const attributeValue = (tag, name) => tag.match(new RegExp(`\\b${escapeRegExp(name)}="([^"]*)"`))?.[1];
const tagsWithAttribute = (html, tagName, attribute) => [...html.matchAll(new RegExp(`<${tagName}\\b[^>]*\\s${escapeRegExp(attribute)}(?:="[^"]*")?(?=\\s|>)[^>]*>`, "g"))].map(([tag]) => tag);

assert.ok(Array.isArray(projects.projects), "projects.json must contain a projects array");
for (const project of projects.projects) {
  for (const field of ["id", "title", "status", "description", "url", "useCase"]) assert.ok(project[field], `project missing ${field}`);
  assert.ok(Array.isArray(project.tags), `${project.id} tags must be an array`);
  assert.ok(Array.isArray(project.highlights), `${project.id} highlights must be an array`);
  assert.match(project.url, /^https:\/\/github\.com\/[^/]+\/[^/]+$/, `${project.id} must link to a GitHub repository`);
  assert.ok(Array.isArray(project.workflow) && project.workflow.length > 0, `${project.id} needs a usage workflow`);
  for (const step of project.workflow) {
    assert.ok(step.label?.trim() && step.value?.trim(), `${project.id} workflow steps need a label and value`);
  }
  assert.ok(project.example?.label?.trim() && project.example.caption?.trim(), `${project.id} needs a described example`);
  if (project.cover) {
    const cover = project.cover;
    assert.match(cover.image, /^\/images\/projects\/[a-z0-9-]+\.png$/, `${project.id} cover must use a local PNG path`);
    for (const field of ["imageAlt", "label", "source", "generationPrompt"]) assert.ok(cover[field]?.trim(), `${project.id} cover needs ${field}`);
    assert.match(cover.createdOn, /^\d{4}-\d{2}-\d{2}$/, `${project.id} cover needs a generation date`);
    const image = await readFile(path.join(root, "public", cover.image.slice(1)));
    assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${project.id} cover must be a valid PNG`);
    assert.deepEqual([cover.width, cover.height], [image.readUInt32BE(16), image.readUInt32BE(20)], `${project.id} cover dimensions must match its native image`);
    assert.equal(createHash("sha256").update(image).digest("hex"), cover.sha256, `${project.id} cover checksum must match the selected generated artwork`);
  }
  if (project.example.image) {
    const example = project.example;
    assert.match(example.image, /^\/images\/projects\/[a-z0-9-]+\.png$/, `${project.id} example image must use a local PNG path`);
    assert.ok(example.imageAlt?.trim() && example.source?.trim(), `${project.id} example image needs alternative text and provenance`);
    assert.match(example.createdOn, /^\d{4}-\d{2}-\d{2}$/, `${project.id} example needs a source date`);
    const image = await readFile(path.join(root, "public", example.image.slice(1)));
    assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${project.id} example must be a valid PNG`);
    assert.deepEqual([example.width, example.height], [image.readUInt32BE(16), image.readUInt32BE(20)], `${project.id} example dimensions must preserve its native aspect ratio`);
  }
  const visual = project.cover || project.example;
  assert.ok(visual?.image, `${project.id} needs a local project image`);
  for (const extension of ["avif", "webp"]) {
    const thumbnail = await stat(thumbnailFile(visual.image, extension));
    assert.ok(thumbnail.size > 0, `${project.id} needs a non-empty ${extension} thumbnail`);
    await access(path.join(dist, thumbnailVariant(visual.image, extension).slice(1)));
  }
}
assert.ok(Array.isArray(profile.featuredProjectIds), "homepage featured projects must be data-driven");
assert.equal(new Set(profile.featuredProjectIds).size, profile.featuredProjectIds.length, "homepage featured projects must be unique");
for (const id of profile.featuredProjectIds) assert.ok(projects.projects.some((project) => project.id === id), `unknown homepage project: ${id}`);
assert.ok(papers.papers.some((paper) => paper.id === profile.featuredPaperId), "homepage publication must reference a real paper");
assert.match(profile.heroWallpaper?.image || "", /^\/images\/[a-z0-9-]+\.webp$/, "homepage wallpaper must use a local WebP path");
assert.match(profile.heroWallpaper?.mask || "", /^\/images\/[a-z0-9-]+\.png$/, "homepage wallpaper mask must use a local PNG path");
assert.ok(profile.heroWallpaper.imageAlt?.trim(), "homepage wallpaper needs meaningful alternative text");
assert.ok(Number.isInteger(profile.heroWallpaper.width) && profile.heroWallpaper.width > 0 && Number.isInteger(profile.heroWallpaper.height) && profile.heroWallpaper.height > 0, "homepage wallpaper needs positive native dimensions");
const heroWallpaperBytes = await readFile(path.join(root, "public", profile.heroWallpaper.image.slice(1)));
assert.equal(heroWallpaperBytes.toString("ascii", 0, 4), "RIFF", "homepage wallpaper must be a valid WebP");
assert.equal(heroWallpaperBytes.toString("ascii", 8, 12), "WEBP", "homepage wallpaper must be a valid WebP");
const heroMaskBytes = await readFile(path.join(root, "public", profile.heroWallpaper.mask.slice(1)));
assert.equal(heroMaskBytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "homepage wallpaper mask must be a valid PNG");

assert.ok(Array.isArray(literature.topics), "literature.json topics must be an array");
assert.ok(Array.isArray(literature.edges), "literature.json edges must be an array");
assert.ok(Array.isArray(literature.records), "literature.json records must be an array");
assert.equal(literatureFeaturedVenues.id, "cns-major-family", "featured literature venue policy must have a stable id");
assert.ok(literatureFeaturedVenues.label, "featured literature venue policy must have a label");
assert.ok(Array.isArray(literatureFeaturedVenues.venues) && literatureFeaturedVenues.venues.length > 0, "featured literature venues must be a non-empty array");
assert.equal(new Set(literatureFeaturedVenues.venues).size, literatureFeaturedVenues.venues.length, "featured literature venues must be unique");
assert.ok(literature.source && typeof literature.source === "object", "literature.json must contain Zotero source metadata");
for (const field of ["provider", "collection", "collectionKey", "snapshotDate", "collectionVersion", "totalItems", "includedItems", "excludedReviewCount", "exclusionRule", "excludedReviewKeys"]) {
  assert.ok(Object.hasOwn(literature.source, field), `literature source missing ${field}`);
}
assert.equal(literature.source.provider, "Zotero", "literature source must be Zotero");
assert.match(literature.source.collectionKey, /^[A-Z0-9]{8}$/, "literature collection key must be a Zotero collection key");
assert.match(literature.source.snapshotDate, /^\d{4}-\d{2}-\d{2}$/, "literature snapshot date must use YYYY-MM-DD");
assert.ok(Array.isArray(literature.source.excludedReviewKeys), "excludedReviewKeys must be an array");
assert.equal(new Set(literature.source.excludedReviewKeys).size, literature.source.excludedReviewKeys.length, "excluded review keys must be unique");
assert.equal(literature.source.excludedReviewKeys.length, literature.source.excludedReviewCount, "excluded review count must match excludedReviewKeys");
assert.equal(literature.source.includedItems, literature.records.length, "included item count must match literature records");
const duplicateRecords = literature.source.duplicateRecords ?? [];
const duplicateKeys = new Set(literature.source.excludedDuplicateKeys ?? []);
assert.equal(duplicateRecords.length, literature.source.excludedDuplicateCount ?? 0, "duplicate exclusions must match their audit records");
assert.equal(duplicateKeys.size, duplicateRecords.length, "duplicate exclusions must have unique keys");
for (const duplicate of duplicateRecords) {
  const kept = literature.records.find(({ zoteroKey }) => zoteroKey === duplicate.keptKey);
  assert.ok(kept && duplicateKeys.has(duplicate.excludedKey), "duplicate audit must identify the retained and excluded keys");
  assert.equal(kept.doi.toLowerCase(), duplicate.doi, "duplicate audit DOI must match its retained record");
  assert.equal(kept.title.normalize("NFKC"), duplicate.title, "duplicate audit title must match its retained record");
  assert.ok(!literature.records.some(({ zoteroKey }) => zoteroKey === duplicate.excludedKey), "excluded duplicate must not be rendered");
  assert.ok(!literature.source.excludedReviewKeys.includes(duplicate.excludedKey), "review and duplicate exclusions must not overlap");
}
assert.equal(literature.source.totalItems, literature.source.includedItems + literature.source.excludedReviewCount + duplicateRecords.length, "total Zotero items must equal included records plus review and duplicate exclusions");
assert.match(literature.source.exclusionRule, /Review/, "literature exclusion rule must name the Review tag");

const duplicateFixture = (key, dateAdded, tag = "Denovo", DOI = "10.1234/example") => ({ data: { key, dateAdded, tags: [{ tag }], DOI, title: "Example paper" } });
const olderFixture = duplicateFixture("AAAAAAAA", "2026-10-01T00:00:00Z");
const newerFixture = duplicateFixture("BBBBBBBB", "2026-10-25T00:00:00Z", "Denovo", "https://doi.org/10.1234/EXAMPLE");
assert.deepEqual(deduplicateLiteratureItems([newerFixture, olderFixture]).includedItems, [olderFixture], "duplicate resolution must retain the earlier key regardless of response order or DOI formatting");
assert.throws(() => deduplicateLiteratureItems([olderFixture, duplicateFixture("CCCCCCCC", "2026-10-25T00:00:00Z", "AGENT")]), /Conflicting duplicate DOI/, "duplicates with changed topic tags must require review");
assert.equal(deduplicateLiteratureItems([{ data: { key: "AAAAAAAA", title: "Example paper" } }, { data: { key: "BBBBBBBB", title: "Example paper" } }]).includedItems.length, 2, "missing DOIs must not be treated as a shared identifier");

const topicIds = new Set(literature.topics.map((topic) => topic.id));
assert.equal(topicIds.size, literature.topics.length, "literature topic ids must be unique");
const topicTones = new Set(["pink", "blue", "green", "purple", "teal", "yellow", "neutral"]);
for (const topic of literature.topics) {
  for (const field of ["id", "label", "tone", "x", "y", "mobileX", "mobileY", "count"]) {
    assert.ok(Object.hasOwn(topic, field), `literature topic missing ${field}`);
  }
  assert.ok(topicTones.has(topic.tone), `${topic.id} has an unknown tone`);
  for (const coordinate of ["x", "y", "mobileX", "mobileY"]) {
    assert.ok(Number.isFinite(topic[coordinate]) && topic[coordinate] >= 0 && topic[coordinate] <= 100, `${topic.id} ${coordinate} must be between 0 and 100`);
  }
  assert.ok(Number.isInteger(topic.count) && topic.count >= 0, `${topic.id} count must be a non-negative integer`);
}
const allTopic = literature.topics.find(({ id }) => id === "all");
assert.ok(allTopic, "literature topics must contain an all hub");
assert.equal(allTopic.count, literature.records.length, "all topic count must match literature records");

const edgeIds = new Set();
for (const edge of literature.edges) {
  for (const field of ["source", "target", "relation", "count"]) assert.ok(Object.hasOwn(edge, field), `literature edge missing ${field}`);
  assert.ok(topicIds.has(edge.source), `unknown literature edge source: ${edge.source}`);
  assert.ok(topicIds.has(edge.target), `unknown literature edge target: ${edge.target}`);
  assert.notEqual(edge.source, edge.target, `literature edge cannot be a self-loop: ${edge.source}`);
  assert.ok(Number.isInteger(edge.count) && edge.count > 0, `${edge.source} -> ${edge.target} count must be positive`);
  const edgeId = `${edge.source}->${edge.target}`;
  assert.ok(!edgeIds.has(edgeId), `duplicate literature edge: ${edgeId}`);
  edgeIds.add(edgeId);
}

const recordIds = new Set();
const zoteroKeys = new Set();
const normalizedTitles = new Set();
const dois = new Set();
const excludedReviewKeys = new Set(literature.source.excludedReviewKeys);
const itemTypes = new Set(["journalArticle", "preprint", "conferencePaper", "webpage"]);
assert.deepEqual(literatureImages.selectionPriority, ["graphical-abstract", "figure-1"], "literature images must prefer graphical abstracts over Figure 1");
assert.deepEqual(Object.keys(literatureImages.images).sort(), literature.records.map(({ zoteroKey }) => zoteroKey).sort(), "every literature record must have exactly one image mapping");
for (const record of literature.records) {
  const image = literatureImages.images[record.zoteroKey];
  assert.equal(image.image, `/images/literature/${record.zoteroKey.toLowerCase()}.webp`, `${record.zoteroKey} must use a stable local image path`);
  assert.ok(image.imageAlt?.includes(record.title), `${record.zoteroKey} image must identify its paper`);
  if (image.kind === "graphical-abstract") {
    assert.equal(image.figureLabel, "Graphical abstract");
  } else {
    const figure = /^figure-([1-9]\d*)$/.exec(image.kind);
    assert.ok(figure, `${record.zoteroKey} needs a numbered source figure`);
    assert.equal(image.figureLabel, `Figure ${figure[1]}`, `${record.zoteroKey} figure label must match its selection`);
    if (figure[1] !== "1") {
      assert.ok(image.selectionReason?.trim() && image.attachmentKey, `${record.zoteroKey} needs a reviewed PDF source and reason for the alternative figure`);
    }
  }
  const sourceType = image.sourceType ?? "zotero-pdf";
  assert.ok(["zotero-pdf", "user-provided-image"].includes(sourceType), `${record.zoteroKey} needs a supported image source`);
  assert.match(image.sourceSha256, /^[a-f0-9]{64}$/, `${record.zoteroKey} needs its source hash`);
  if (sourceType === "user-provided-image") {
    assert.equal(image.attachmentKey, null, `${record.zoteroKey} must not invent a Zotero attachment for a supplied image`);
    assert.equal(image.page, null, `${record.zoteroKey} must not invent a PDF page for a supplied image`);
    assert.equal(image.pageSize, null, `${record.zoteroKey} must not use PDF dimensions for a supplied image`);
    assert.equal(image.coordinateSystem, "Source image pixels; crop [left, top, right, bottom] from the top-left.");
    assert.equal(image.sourceImage, `/images/literature/sources/${record.zoteroKey.toLowerCase()}.png`);
    const sourceBytes = await readFile(path.join(root, "public", image.sourceImage.slice(1)));
    assert.equal(sourceBytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${record.zoteroKey} supplied source must be PNG`);
    assert.deepEqual(image.sourceImageSize, [sourceBytes.readUInt32BE(16), sourceBytes.readUInt32BE(20)], `${record.zoteroKey} source dimensions must match its PNG`);
    assert.equal(createHash("sha256").update(sourceBytes).digest("hex"), image.sourceSha256, `${record.zoteroKey} supplied source must match its hash`);
    assert.ok(image.sourceNote, `${record.zoteroKey} needs a supplied-image provenance note`);
  } else {
    assert.match(image.attachmentKey, /^[A-Z0-9]{8}$/, `${record.zoteroKey} needs its source attachment key`);
    assert.ok(Number.isInteger(image.page) && image.page > 0, `${record.zoteroKey} needs a 1-based source page`);
  }
  assert.equal(image.sourceUrl, record.url, `${record.zoteroKey} image source must match the paper`);
  assert.ok(image.reviewedOn && image.graphicalAbstractCheck, `${record.zoteroKey} needs a recorded source review`);
  assert.ok(image.width > 0 && image.height > 0, `${record.zoteroKey} needs image dimensions`);
  const [left, top, right, bottom] = image.crop;
  const [sourceWidth, sourceHeight] = sourceType === "user-provided-image" ? image.sourceImageSize : image.pageSize;
  assert.ok(left >= 0 && top >= 0 && right > left && bottom > top && right <= sourceWidth && bottom <= sourceHeight, `${record.zoteroKey} crop must stay within its source`);
  const bytes = await readFile(path.join(root, "public", image.image.slice(1)));
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF", `${record.zoteroKey} image must be WebP`);
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP", `${record.zoteroKey} image must be WebP`);
  for (const field of ["id", "zoteroKey", "itemType", "title", "date", "year", "authors", "venue", "doi", "url", "theme", "topics", "tags"]) {
    assert.ok(Object.hasOwn(record, field), `literature record missing ${field}`);
  }
  assert.ok(!recordIds.has(record.id), `duplicate literature record id: ${record.id}`);
  assert.ok(!zoteroKeys.has(record.zoteroKey), `duplicate Zotero key: ${record.zoteroKey}`);
  recordIds.add(record.id);
  zoteroKeys.add(record.zoteroKey);
  assert.match(record.zoteroKey, /^[A-Z0-9]{8}$/, `${record.id} must contain a Zotero item key`);
  assert.equal(record.id, `zotero-${record.zoteroKey.toLowerCase()}`, `${record.zoteroKey} must have a stable record id`);
  assert.ok(!excludedReviewKeys.has(record.zoteroKey), `${record.zoteroKey} is both included and excluded`);
  assert.ok(itemTypes.has(record.itemType), `${record.zoteroKey} has an unexpected item type`);
  assert.ok(record.title.trim(), `${record.zoteroKey} title must not be empty`);
  assert.doesNotMatch(record.title, /<[^>]+>/, `${record.zoteroKey} title must be plain text`);
  assert.match(record.year, /^(?:19|20)\d{2}$/, `${record.zoteroKey} year must use YYYY`);
  assert.ok(Array.isArray(record.authors), `${record.zoteroKey} authors must be an array`);
  assert.ok(Array.isArray(record.topics) && record.topics.length > 0, `${record.zoteroKey} must belong to at least one topic`);
  assert.equal(new Set(record.topics).size, record.topics.length, `${record.zoteroKey} topic memberships must be unique`);
  assert.ok(record.topics.includes(record.theme), `${record.zoteroKey} theme must remain one of its current topics`);
  assert.ok(topicIds.has(record.theme) && record.theme !== "all", `${record.zoteroKey} must reference a non-hub topic`);
  assert.ok(Array.isArray(record.tags), `${record.zoteroKey} tags must be an array`);
  assert.ok(!record.tags.includes("Review"), `${record.zoteroKey} must not carry the excluded Review tag`);
  const taggedTopics = literature.topics.filter((topic) => topic.sourceTag && record.tags.includes(topic.sourceTag)).map(({ id }) => id);
  assert.deepEqual(record.topics, taggedTopics, `${record.zoteroKey} must retain every current Zotero topic membership`);
  if (record.doi) {
    const normalizedDoi = record.doi.toLowerCase();
    assert.ok(!dois.has(normalizedDoi), `duplicate DOI: ${record.doi}`);
    dois.add(normalizedDoi);
    assert.equal(record.url, `https://doi.org/${record.doi}`, `${record.zoteroKey} must use its canonical DOI URL`);
  } else if (record.url) {
    assert.match(record.url, /^https?:\/\//, `${record.zoteroKey} fallback URL must be HTTP(S)`);
  }
  const normalizedTitle = record.title.normalize("NFKC").toLowerCase();
  assert.ok(!normalizedTitles.has(normalizedTitle), `duplicate normalized title: ${record.title}`);
  normalizedTitles.add(normalizedTitle);
}

const nonHubTopics = literature.topics.filter(({ id }) => id !== "all");
assert.equal(new Set(nonHubTopics.map(({ tone }) => tone)).size, nonHubTopics.length, "each literature topic must have a distinct color");
assert.equal(nonHubTopics.reduce((sum, topic) => sum + topic.count, 0), literature.records.reduce((sum, record) => sum + record.topics.length, 0), "topic counts must include overlapping memberships without duplicating records");
for (const topic of nonHubTopics) {
  assert.equal(literature.records.filter(({ topics }) => topics.includes(topic.id)).length, topic.count, `${topic.id} count must match its records`);
}
assert.ok(Array.isArray(acgn.shelves), "acgn.json must contain a shelves array");
for (const shelf of acgn.shelves) {
  for (const field of ["id", "label", "title", "tone"]) assert.ok(shelf[field], `ACGN shelf missing ${field}`);
  assert.ok(Array.isArray(shelf.items), `${shelf.id} items must be an array`);
}
assert.ok(acgn.steam && typeof acgn.steam === "object", "acgn.json must contain Steam library metadata");
for (const field of ["source", "sourceUrl", "checkedOn"]) {
  assert.ok(acgn.steam[field], `Steam metadata missing ${field}`);
}
assert.equal(acgn.steam.sourceUrl, "https://steamcommunity.com/id/U1X0217/games/?tab=all", "Steam source URL must match the provided public games page");
assert.match(acgn.steam.checkedOn, /^\d{4}-\d{2}-\d{2}$/, "Steam checkedOn must be an ISO date");
assert.ok(acgn.steam.profile && typeof acgn.steam.profile === "object", "Steam profile metadata must be present");
for (const field of ["source", "sourceUrl", "checkedOn", "handle", "screenshot", "screenshotAlt", "screenshotWidth", "screenshotHeight", "sourceSha256", "crop", "mobileCrop"]) {
  assert.ok(acgn.steam.profile[field], `Steam profile metadata missing ${field}`);
}
assert.equal(acgn.steam.profile.sourceUrl, "https://steamcommunity.com/id/U1X0217/", "Steam profile URL must match the provided public profile");
assert.match(acgn.steam.profile.checkedOn, /^\d{4}-\d{2}-\d{2}$/, "Steam profile checkedOn must be an ISO date");
assert.equal(acgn.steam.profile.handle, "U1X0217", "Steam profile handle must match the public profile URL");
assert.match(acgn.steam.profile.screenshot, /^\/images\/steam-profile-[\w-]+\.(?:png|jpe?g)$/i, "Steam profile screenshot must use a local PNG or JPEG path");
assert.match(acgn.steam.profile.screenshotAlt, /\S/, "Steam profile screenshot needs meaningful alternative text");
for (const field of ["screenshotWidth", "screenshotHeight"]) {
  assert.ok(Number.isInteger(acgn.steam.profile[field]) && acgn.steam.profile[field] > 0, `Steam profile ${field} must be a positive integer`);
}
const steamProfileBytes = await readFile(path.join(root, "public", acgn.steam.profile.screenshot.slice(1)));
assert.equal(createHash("sha256").update(steamProfileBytes).digest("hex"), acgn.steam.profile.sourceSha256, "Steam profile screenshot must match its source hash");
const steamProfileIsPng = acgn.steam.profile.screenshot.toLowerCase().endsWith(".png");
if (steamProfileIsPng) assert.equal(steamProfileBytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "Steam profile PNG screenshot must have a PNG signature");
const steamProfileDimensions = steamProfileIsPng
  ? { width: steamProfileBytes.readUInt32BE(16), height: steamProfileBytes.readUInt32BE(20) }
  : jpegDimensions(steamProfileBytes);
assert.equal(steamProfileDimensions.width, acgn.steam.profile.screenshotWidth, "Steam profile screenshot width must match the file");
assert.equal(steamProfileDimensions.height, acgn.steam.profile.screenshotHeight, "Steam profile screenshot height must match the file");
for (const crop of [acgn.steam.profile.crop, acgn.steam.profile.mobileCrop]) {
  for (const field of ["x", "y", "width", "height"]) assert.ok(Number.isInteger(crop[field]) && crop[field] >= 0, `Steam profile crop ${field} must be a nonnegative integer`);
  assert.ok(crop.width > 0 && crop.height > 0, "Steam profile crop must have positive dimensions");
  assert.ok(crop.x + crop.width <= acgn.steam.profile.screenshotWidth && crop.y + crop.height <= acgn.steam.profile.screenshotHeight, "Steam profile crop must remain inside the screenshot");
}
assert.ok(Array.isArray(acgn.steam.games), "Steam games must be an array");
assert.ok(acgn.steam.games.length > 0, "Steam games must not be empty");
assert.equal(acgn.steam.totalGames, acgn.steam.games.length, "Steam game count must match the game array");
const steamGameIds = new Set();
for (const game of acgn.steam.games) {
  for (const field of ["appid", "name", "image", "imageAlt"]) assert.ok(game[field], `Steam game missing ${field}`);
  assert.ok(Number.isInteger(game.appid) && game.appid > 0, `${game.name} must have a positive Steam app ID`);
  assert.ok(!steamGameIds.has(game.appid), `duplicate Steam app ID: ${game.appid}`);
  steamGameIds.add(game.appid);
  assert.equal(game.image, `/images/steam/${game.appid}.jpg`, `${game.name} must use its local Steam cover`);
  const steamImagePath = path.join(root, "public", game.image.slice(1));
  await access(steamImagePath);
  const steamImageBytes = await readFile(steamImagePath);
  const steamImageDimensions = jpegDimensions(steamImageBytes);
  assert.ok(isSteamLandscapeHeader(steamImageBytes), `${game.name} must use an official landscape Steam header, received ${steamImageDimensions.width}x${steamImageDimensions.height}`);
  await access(thumbnailFile(game.image, "avif"));
  await access(thumbnailFile(game.image, "webp"));
}
const steamById = new Map(acgn.steam.games.map(game => [game.appid, game]));
const { categories, excludedAppIds } = acgn.steam;
assert.ok(categories.length > 0 && categories.every(group => group.title.trim() && group.appids.length), "Steam categories need a title and games");
assert.equal(new Set(categories.map(group => group.title)).size, categories.length, "duplicate Steam category");
const visibleIds = categories.flatMap(group => group.appids);
const assignedIds = [...visibleIds, ...excludedAppIds];
assert.equal(new Set(assignedIds).size, assignedIds.length, "Steam games cannot appear twice or be both listed and excluded");
assert.deepEqual(new Set(assignedIds), steamGameIds, "assign each Steam app to a category or explicitly exclude it");
const visibleSteam = visibleIds.map(id => steamById.get(id));
for (const game of visibleSteam) {
  assert.doesNotMatch(game.name, /\b(beta|playtest|test server|demo)\b|测试服|公测|公开试玩/i, "test and demo apps must stay off the page");
}
assert.ok(acgn.nintendoSwitch && typeof acgn.nintendoSwitch === "object", "acgn.json must contain Nintendo Switch library metadata");
for (const field of ["source", "sourceUrl", "checkedOn"]) {
  assert.ok(acgn.nintendoSwitch[field], `Nintendo Switch metadata missing ${field}`);
}
assert.equal(acgn.nintendoSwitch.sourceUrl, "https://web.xiaoheihe.cn/account/switch_bind/home?userid=10708519&is_share=1", "Nintendo Switch source URL must match the provided share page");
assert.match(acgn.nintendoSwitch.checkedOn, /^\d{4}-\d{2}-\d{2}$/, "Nintendo Switch checkedOn must be an ISO date");
assert.ok(Array.isArray(acgn.nintendoSwitch.games), "Nintendo Switch games must be an array");
assert.ok(acgn.nintendoSwitch.games.length > 0, "Nintendo Switch games must not be empty");
assert.equal(acgn.nintendoSwitch.totalGames, acgn.nintendoSwitch.games.length, "Nintendo Switch game count must match the game array");
const switchGameIds = new Set();
for (const game of acgn.nintendoSwitch.games) {
  for (const field of ["id", "name", "image", "imageAlt"]) assert.ok(game[field], `Nintendo Switch game missing ${field}`);
  assert.match(game.id, /^[0-9A-F]{16}$/, `${game.name} must have a Nintendo title ID`);
  assert.ok(!switchGameIds.has(game.id), `duplicate Nintendo Switch title ID: ${game.id}`);
  switchGameIds.add(game.id);
  assert.equal(game.image, `/images/nintendo-switch/${game.id}.webp`, `${game.name} must use its local Nintendo Switch cover`);
  await access(path.join(root, "public", game.image.slice(1)));
  await access(thumbnailFile(game.image, "avif"));
  await access(thumbnailFile(game.image, "webp"));
}
const switchOrder = acgn.switchCategories.flatMap(group => group.ids);
assert.equal(switchOrder.length, new Set(switchOrder).size, "duplicate Switch game in display order");
assert.deepEqual(new Set(switchOrder), switchGameIds, "Switch categories must cover the complete snapshot");
const switchById = new Map(acgn.nintendoSwitch.games.map(game => [game.id, game]));
const orderedSwitch = switchOrder.map(id => switchById.get(id));
assert.ok(profile.avatar === "/images/github-avatar.jpg", "profile avatar must use the local GitHub image");
assert.ok(Array.isArray(profile.details) && profile.details.length > 0, "profile.json must contain detail placeholders");
for (const detail of profile.details) assert.ok(detail.label, "profile detail missing label");
assert.ok(anime && typeof anime === "object", "acgn.json must contain anime collection data");
for (const field of ["title", "description", "favoritesHeading"]) {
  assert.ok(anime[field], `anime collection missing ${field}`);
}
assert.ok(anime.deity && typeof anime.deity === "object", "anime collection must contain a deity section");
for (const field of ["heading", "title"]) assert.ok(anime.deity[field], `anime deity section missing ${field}`);
assert.equal(anime.title, "アニメ", "anime page title must use the requested Japanese wording");
assert.equal(anime.deity.heading, "唯一真神！", "anime deity heading must preserve the requested Chinese wording and emphasis");
assert.ok(!Object.hasOwn(anime, "favoritesDescription"), "anime favorites description must remain removed");
assert.ok(!Object.hasOwn(anime.deity, "description"), "anime deity description must remain removed");
assert.ok(Array.isArray(anime.deity.works) && anime.deity.works.length === 7, "Prisma Illya deity section must contain seven individual works");
assert.ok(Array.isArray(anime.favorites) && anime.favorites.length > 0, "anime favorites must not be empty");
const animeTones = new Set(["pink", "blue", "green", "purple"]);
const animeWorks = [...anime.deity.works, ...anime.favorites];
const animeIds = new Set();
for (const collection of [anime.deity.works, anime.favorites]) {
  for (let index = 1; index < collection.length; index += 1) {
    assert.ok(collection[index - 1].firstReleased <= collection[index].firstReleased, "anime works must be stored in first-release order");
  }
}
for (const work of animeWorks) {
  for (const field of ["id", "title", "firstReleased", "tone", "image", "anilistId", "coverSource", "coverCheckedOn"]) {
    assert.ok(work[field], `${work.id || "anime work"} missing ${field}`);
  }
  assert.match(work.id, /^[a-z0-9-]+$/, `${work.title} needs a stable lowercase id`);
  assert.ok(!animeIds.has(work.id), `duplicate anime id: ${work.id}`);
  animeIds.add(work.id);
  assert.match(work.firstReleased, /^\d{4}-\d{2}-\d{2}$/, `${work.title} firstReleased must use YYYY-MM-DD`);
  assert.ok(Number.isFinite(Date.parse(`${work.firstReleased}T00:00:00Z`)), `${work.title} has an invalid firstReleased date`);
  assert.ok(animeTones.has(work.tone), `${work.title} has an unknown anime tone`);
  assert.ok(Number.isInteger(work.anilistId) && work.anilistId > 0, `${work.title} needs a positive AniList ID`);
  assert.match(work.image, new RegExp(`^/images/anime/${work.id}\\.(?:png|jpe?g|webp)$`), `${work.title} must use its local anime cover`);
  assert.match(work.coverSource, /^https:\/\//, `${work.title} needs a cover source URL`);
  assert.match(work.coverCheckedOn, /^\d{4}-\d{2}-\d{2}$/, `${work.title} coverCheckedOn must use YYYY-MM-DD`);
  await access(path.join(root, "public", work.image.slice(1)));
  await access(thumbnailFile(work.image, "avif"));
  await access(thumbnailFile(work.image, "webp"));
}
assert.ok(animeIds.has("fate-stay-night-2006"), "anime favorites must include Fate/stay night");
assert.ok(animeIds.has("fate-zero"), "anime favorites must include Fate/Zero separately");
assert.ok(!Object.hasOwn(acgn, "virtualLiver"), "removed virtual-liver collection data must not remain");
assert.ok(Array.isArray(papers.papers), "papers.json must contain a papers array");
assert.ok(papers.journalMetrics && typeof papers.journalMetrics === "object", "papers.json must contain journalMetrics");
for (const [venue, metrics] of Object.entries(papers.journalMetrics)) {
  for (const field of ["asOf", "impactFactor", "fiveYearImpactFactor", "source", "sourceUrl", "checkedOn"]) {
    assert.ok(metrics[field], `${venue} journal metrics missing ${field}`);
  }
}
for (const paper of papers.papers) {
  for (const field of ["id", "title", "year", "venue", "citation", "doi", "url", "image", "imageAlt", "imageCredit"]) {
    assert.ok(paper[field], `paper missing ${field}`);
  }
  assert.ok(Array.isArray(paper.authors) && paper.authors.length > 0, `${paper.id} authors must be a non-empty array`);
  assert.ok(paper.authors.includes(paper.highlightAuthor), `${paper.id} highlighted author must appear in authors`);
  assert.ok(papers.journalMetrics[paper.venue], `${paper.id} missing journal metrics for ${paper.venue}`);
}

const files = await readdir(dist, { recursive: true });
const htmlFiles = files
  .filter((file) => file.endsWith(".html"))
  .map((file) => file.split(path.sep).join("/"))
  .sort();
assert.deepEqual(htmlFiles, ["404.html", "acgn/index.html", "anime/index.html", "index.html", "library/index.html", "paper/index.html", "projects/index.html"], "expected six routes plus 404.html");

const linkPattern = /(?:href|src)="([^"]+)"/g;
const missing = [];
for (const relativeHtml of htmlFiles) {
  const absoluteHtml = path.join(dist, relativeHtml);
  const html = await readFile(absoluteHtml, "utf8");
  assert.match(html, /<meta name="description" content="[^"]+">/, `${relativeHtml} needs a description`);
  assert.match(html, /<link rel="canonical" href="https:\/\/u1xovo\.github\.io\//, `${relativeHtml} needs a canonical URL`);
  assert.doesNotMatch(html, /codex-preview|Starter Project|react-loading-skeleton/i, `${relativeHtml} contains starter metadata`);
  for (const property of ["og:title", "og:description", "og:url", "og:image"]) {
    assert.match(html, new RegExp(`<meta property="${property}" content="[^"]+">`), `${relativeHtml} needs ${property} metadata`);
  }
  for (const name of ["twitter:card", "twitter:title", "twitter:description", "twitter:image"]) {
    assert.match(html, new RegExp(`<meta name="${name}" content="[^"]+">`), `${relativeHtml} needs ${name} metadata`);
  }
  const fontPreload = tagsWithAttribute(html, "link", "href").find((tag) => attributeValue(tag, "href") === "/fonts/inter-latin-variable.woff2");
  assert.ok(fontPreload, `${relativeHtml} must preload the local Inter font`);
  assert.equal(attributeValue(fontPreload, "rel"), "preload", `${relativeHtml} font hint must preload`);
  assert.equal(attributeValue(fontPreload, "as"), "font", `${relativeHtml} font preload must identify its resource type`);
  assert.equal(attributeValue(fontPreload, "type"), "font/woff2", `${relativeHtml} font preload must identify its format`);
  assert.match(fontPreload, /\scrossorigin(?:="(?:anonymous)?")?(?=\s|>)/, `${relativeHtml} font preload needs matching CORS mode`);
  const footers = [...html.matchAll(/<footer\b[^>]*class="[^"]*\bsite-footer\b[^"]*"[^>]*>([\s\S]*?)<\/footer>/g)];
  assert.equal(footers.length, 1, `${relativeHtml} must contain one shared site footer`);
  const footer = footers[0][1];
  assert.ok(tagsWithAttribute(footer, "a", "href").some((tag) => attributeValue(tag, "href") === escapeHtml(profile.github)), `${relativeHtml} footer must retain the profile GitHub link`);
  assert.equal(tagsWithAttribute(footer, "time", "data-local-clock").length, 1, `${relativeHtml} footer must contain one semantic local clock`);
  assert.match(footer, /Shanghai|上海/, `${relativeHtml} footer must identify the clock location`);
  if (relativeHtml !== "library/index.html") {
    assert.equal(tagsWithAttribute(html, "[a-z][a-z0-9]*", "data-reading-preview").length, 0, `${relativeHtml} must not contain the Literature preview`);
  }
  const route = relativeHtml === "index.html" ? "home" : relativeHtml.split(/[/.]/)[0];
  const stylesheets = tagsWithAttribute(html, "link", "href").filter((tag) => attributeValue(tag, "rel") === "stylesheet");
  assert.deepEqual(stylesheets.map((tag) => attributeValue(tag, "href")), ["/assets/shared.css", `/assets/${route}.css`], `${relativeHtml} must use shared and route styles in layer order`);
  const modules = tagsWithAttribute(html, "script", "src").map((tag) => attributeValue(tag, "src"));
  const pageModules = route === "home" ? ["/hero-stage.js"] : route === "library" ? ["/literature.js"] : [];
  assert.deepEqual(modules, ["/assets/shared.js", `/assets/${route}.js`, ...pageModules], `${relativeHtml} must load only its own modules`);
  assert.doesNotMatch(html, /\/overture\.js/, `${relativeHtml} must not load /overture.js`);

  for (const match of html.matchAll(linkPattern)) {
    const reference = match[1].split("#")[0].split("?")[0];
    if (!reference || /^(?:https?:|mailto:|tel:|data:)/.test(reference)) continue;
    let target = reference.startsWith("/")
      ? path.join(dist, reference.slice(1))
      : path.resolve(path.dirname(absoluteHtml), reference);
    if (reference.endsWith("/")) target = path.join(target, "index.html");
    try {
      await access(target);
    } catch {
      missing.push(`${relativeHtml} -> ${reference}`);
    }
  }
}

assert.deepEqual(missing, [], `broken internal links:\n${missing.join("\n")}`);
const interFont = await readFile(path.join(root, "public", "fonts", "inter-latin-variable.woff2"));
assert.equal(interFont.toString("ascii", 0, 4), "wOF2", "self-hosted Inter asset must be a WOFF2 font");
assert.equal(interFont.readUInt32BE(8), interFont.length, "self-hosted Inter font must have a complete WOFF2 payload");
assert.deepEqual(await readFile(path.join(dist, "fonts", "inter-latin-variable.woff2")), interFont, "build must preserve the local font bytes");
const paperHtml = await readFile(path.join(dist, "paper", "index.html"), "utf8");
const acgnHtml = await readFile(path.join(dist, "acgn", "index.html"), "utf8");
const animeHtml = await readFile(path.join(dist, "anime", "index.html"), "utf8");
const homeHtml = await readFile(path.join(dist, "index.html"), "utf8");
const projectsHtml = await readFile(path.join(dist, "projects", "index.html"), "utf8");
const libraryHtml = await readFile(path.join(dist, "library", "index.html"), "utf8");
const notFoundHtml = await readFile(path.join(dist, "404.html"), "utf8");
assert.equal(tagsWithAttribute(homeHtml, "[a-z][a-z0-9]*", "data-hero-scroll").length, 1, "homepage must contain one hero scroll wrapper");
assert.doesNotMatch(homeHtml, /\b(?:data-helix-node|hero-guide|data-hero-mascot-art|hero-showcase-column|data-home-overture)\b/, "homepage must omit the removed mascot, overture, and helix guide markup");
assert.doesNotMatch(homeHtml, /\b(?:data-helix-canvas|data-dna-[\w-]+)\b/, "homepage must replace the old animated DNA artwork");
const wallpaperImages = tagsWithAttribute(homeHtml, "img", "data-hero-wallpaper");
assert.equal(wallpaperImages.length, 1, "homepage must contain one hero wallpaper image");
for (const [attribute, value] of [["src", profile.heroWallpaper.image], ["data-hero-mask", profile.heroWallpaper.mask], ["alt", profile.heroWallpaper.imageAlt], ["width", String(profile.heroWallpaper.width)], ["height", String(profile.heroWallpaper.height)], ["fetchpriority", "high"]]) {
  assert.equal(attributeValue(wallpaperImages[0], attribute), escapeHtml(value), `homepage wallpaper ${attribute} must match its configured artwork`);
}
assert.equal(tagsWithAttribute(homeHtml, "button", "data-hero-motion-toggle").length, 0, "homepage must omit the removed pause motion button");
for (const className of ["home-publication", "home-library"]) {
  const section = tagsWithAttribute(homeHtml, "section", "data-reveal").find((tag) => attributeValue(tag, "class")?.split(/\s+/).includes(className));
  assert.ok(section, `homepage ${className} must participate in progressive scroll reveals`);
}
assert.equal(tagsWithAttribute(homeHtml, "article", "data-reveal").filter((tag) => attributeValue(tag, "class")?.split(/\s+/).includes("home-work-card")).length, profile.featuredProjectIds.length, "every featured project card must participate in progressive scroll reveals");
assert.equal(tagsWithAttribute(projectsHtml, "[a-z][a-z0-9]*", "data-project-filmstrip").length, 1, "Projects must contain one filmstrip");
const projectTracks = tagsWithAttribute(projectsHtml, "section", "data-project-track");
assert.equal(projectTracks.length, 1, "Projects must contain one filmstrip track");
for (const [attribute, value] of [["id", "project-track"], ["tabindex", "0"], ["role", "region"], ["aria-label", "Project list"]]) {
  assert.equal(attributeValue(projectTracks[0], attribute), value, `project track must expose ${attribute}=${value}`);
}
assert.deepEqual(tagsWithAttribute(projectsHtml, "article", "data-project-item").map((tag) => attributeValue(tag, "id")), projects.projects.map(({ id }) => id), "project filmstrip must preserve every project exactly once in data order");
for (const direction of ["prev", "next"]) {
  const buttons = tagsWithAttribute(projectsHtml, "button", `data-project-${direction}`);
  assert.equal(buttons.length, 1, `Projects must have one ${direction} control`);
  assert.equal(attributeValue(buttons[0], "aria-controls"), "project-track", `project ${direction} control must identify its track`);
  assert.equal(attributeValue(buttons[0], "type"), "button", `project ${direction} control must not submit forms`);
  assert.ok(attributeValue(buttons[0], "aria-label"), `project ${direction} control must have an accessible name`);
}
assert.equal(tagsWithAttribute(projectsHtml, "output", "data-project-progress").length, 1, "Projects must expose one semantic progress output");
const readingPreviews = tagsWithAttribute(libraryHtml, "[a-z][a-z0-9]*", "data-reading-preview");
assert.equal(readingPreviews.length, 1, "Literature must reuse one hover preview");
assert.match(readingPreviews[0], /\shidden(?=\s|>)/, "Literature hover preview must start hidden");
assert.equal(attributeValue(readingPreviews[0], "aria-hidden"), "true", "hover preview must not duplicate accessible viewer content");
const previewImages = tagsWithAttribute(libraryHtml, "img", "data-preview-image");
assert.equal(previewImages.length, 1, "Literature preview must reuse one image");
assert.equal(attributeValue(previewImages[0], "alt"), "", "decorative hover image must not repeat thumbnail alternative text");
assert.equal(attributeValue(previewImages[0], "src"), undefined, "hover preview must not load an image until requested");
assert.equal(tagsWithAttribute(libraryHtml, "[a-z][a-z0-9]*", "data-preview-label").length, 1, "Literature preview must include a figure label");
assert.equal(tagsWithAttribute(notFoundHtml, "[a-z][a-z0-9]*", "data-lost-playground").length, 1, "404 must contain one molecule playground");
const lostRemix = tagsWithAttribute(notFoundHtml, "button", "data-lost-remix");
assert.equal(lostRemix.length, 1, "404 must contain one molecule remix control");
assert.equal(attributeValue(lostRemix[0], "aria-label"), "Remix the molecule", "404 remix must have an accessible name");
assert.match(notFoundHtml, /<svg\b[^>]*aria-hidden="true"/, "404 molecule artwork must be decorative");
assert.match(notFoundHtml, /This page has not grown yet\./, "404 must preserve its existing heading");
assert.match(notFoundHtml, /href="\/">Back home<\/a>/, "404 must retain its homepage escape route");
assert.match(notFoundHtml, /href="\/library\/">Literature garden<\/a>/, "404 must retain its Literature escape route");
for (const [html, entries] of [[homeHtml, projects.projects.filter(({ id }) => profile.featuredProjectIds.includes(id))], [projectsHtml, projects.projects]]) {
  for (const project of entries) {
    const visual = project.cover || project.example;
    for (const extension of ["avif", "webp"]) assert.ok(html.includes(`<source type="image/${extension}" srcset="${thumbnailVariant(visual.image, extension)}">`), `${project.id} must render its ${extension} thumbnail`);
    assert.ok(html.includes(`<img src="${visual.image}" alt="${escapeHtml(visual.imageAlt)}" width="${visual.width}" height="${visual.height}" loading="lazy" decoding="async">`), `${project.id} must retain its original image, dimensions, alternative text, and lazy loading`);
  }
}
assert.doesNotMatch(homeHtml, /class="profile-github"/, "homepage profile header must not render the GitHub handle row");
assert.match(libraryHtml, /<section class="reading-filter-section" aria-label="Filter research papers">/, "Literature page must retain its paper filters");
assert.doesNotMatch(libraryHtml, /Knowledge archipelago|data-knowledge-map|data-map-stage|knowledge-island|map-bridge|graph-paper-node/, "Literature page must omit the knowledge map");
assert.ok(tagsWithAttribute(libraryHtml, "body", "class").some((tag) => attributeValue(tag, "class")?.split(/\s+/).includes("page-library")), "Literature page must expose its page class for scoped scrolling performance styles");
assert.match(acgnHtml, /<h1>Gamer<\/h1>/, "Gamer page must render its page title");
assert.ok(tagsWithAttribute(acgnHtml, "body", "class").some((tag) => attributeValue(tag, "class")?.split(/\s+/).includes("page-acgn")), "Gamer page must expose its page class for scoped performance styles");
assert.doesNotMatch(acgnHtml, /store\.steampowered\.com/, "Game cards must omit external store links");
assert.doesNotMatch(acgnHtml, /steamcommunity\.com|steam-profile-/, "Gamer must omit the Steam account screenshot and links");
assert.doesNotMatch(acgnHtml, /class="game-dock"|type="search"/, "Gamer must omit the platform toolbar and search");
assert.match(acgnHtml, /id="steam-games-title"[^>]*>Steam<\/h2>[\s\S]*id="switch-games-title"[^>]*>Nintendo Switch<\/h2>/, "Steam must render above Nintendo Switch");
const steamSection = acgnHtml.match(/<section class="game-platform steam-platform"[^>]*>[\s\S]*?<\/section>/)[0];
assert.match(steamSection, /Steam<\/h2>\s*<img src="\/images\/steam-pc\.webp" alt="[^"]+"/, "Steam heading needs the gaming PC illustration");
assert.equal((steamSection.match(/class="game-grid"/g) || []).length, 1, "Steam games must share one continuous grid");
assert.doesNotMatch(steamSection, /<h3\b|steam-category/, "Steam categories only determine the display order");
const switchSection = acgnHtml.match(/<section class="game-platform switch-platform"[^>]*>[\s\S]*?<\/section>/)[0];
assert.match(switchSection, /Nintendo Switch<\/h2>\s*<img src="\/images\/switch-consoles\.webp" alt="[^"]+"/, "Switch heading needs both consoles");
assert.equal((switchSection.match(/class="game-grid"/g) || []).length, 1, "Switch games must share one continuous grid");
assert.doesNotMatch(switchSection, /<h3\b/, "Switch categories only determine the display order");
for (const [platform, games] of [["steam", visibleSteam], ["switch", orderedSwitch]]) {
  const cards = [...acgnHtml.matchAll(new RegExp(`<figure class="game-card ${platform}-game-card"[^>]*>([\\s\\S]*?)</figure>`, "g"))];
  assert.deepEqual(cards.map(([, card]) => [attributeValue(card.match(/<img [^>]+>/)[0], "src"), card.match(/<figcaption [^>]+>(.*?)<\/figcaption>/)[1]]),
    games.map(game => [game.image, escapeHtml(game.displayName ?? game.name)]), `${platform} covers and titles must follow the configured order`);
}
assert.equal((acgnHtml.match(/class="game-card steam-game-card"/g) || []).length, visibleSteam.length, "rendered Steam card count must match its data");
assert.equal((acgnHtml.match(/class="game-card switch-game-card"/g) || []).length, acgn.nintendoSwitch.games.length, "rendered Nintendo Switch card count must match its data");
for (const game of [...visibleSteam, ...acgn.nintendoSwitch.games]) {
  assert.ok(acgnHtml.includes(`<source type="image/avif" srcset="${thumbnailVariant(game.image, "avif")}">`), `${game.name} must render its AVIF thumbnail`);
  assert.ok(acgnHtml.includes(`<source type="image/webp" srcset="${thumbnailVariant(game.image, "webp")}">`), `${game.name} must render its WebP thumbnail`);
  assert.ok(acgnHtml.includes(`<img src="${game.image}" alt="${escapeHtml(game.imageAlt)}" loading="lazy" decoding="async">`), `${game.name} must retain its original-image fallback`);
}
assert.match(homeHtml, /<a href="\/acgn\/">Gamer<\/a><a href="\/anime\/">にじげん<\/a>/, "primary navigation must end with Gamer and にじげん");
assert.match(animeHtml, /<html lang="ja">/, "Anime page must declare Japanese document language");
assert.match(animeHtml, /<nav class="site-nav" id="site-nav" lang="en" aria-label="Primary navigation"><a href="\/">Home<\/a><a href="\/projects\/">Projects<\/a><a href="\/library\/">Literature<\/a><a href="\/paper\/">Paper<\/a><a href="\/acgn\/">Gamer<\/a><a href="\/anime\/" aria-current="page">にじげん<\/a><\/nav>/, "Anime page navigation must keep English shared labels and the にじげん route label");
assert.doesNotMatch(animeHtml, /nijigen-subnav|にじげんのカテゴリ/, "Anime page must omit the removed category subnavigation");
assert.match(animeHtml, /<nav class="site-nav" id="site-nav" lang="en" aria-label="Primary navigation">[\s\S]*?<a href="\/anime\/" aria-current="page">にじげん<\/a><\/nav>/, "Anime page must keep the parent にじげん link active in the shared navigation");
assert.match(animeHtml, /<h1>アニメ<\/h1>/, "Anime page must render its Japanese title");
assert.doesNotMatch(animeHtml, /\/manga\/|\/virtual-liver\/|漫畫|バーチャルライバー/, "Anime subnavigation must not retain removed category entries");
assert.match(animeHtml, /<h2 id="anime-deity-title">Fate\/kaleid liner プリズマ☆イリヤ<\/h2>/, "Anime page must render the Prisma Illya deity collection");
assert.match(animeHtml, /唯一真神！/, "Anime page must render the requested deity heading");
assert.match(animeHtml, /<h2 id="anime-favorites-title">お気に入り<\/h2>/, "Anime page must render its Japanese favorites heading");
assert.doesNotMatch(animeHtml, /<h1>Anime<\/h1>|Explore U1X's anime collection\.|No content yet|Content will be added later\.|初公開日順。同じ作品の複数シーズンはひとつにまとめています|『プリズマ☆イリヤ』だけは、各作品をひとつずつ並べています。/, "Anime page must omit removed explanatory copy");
const renderedAnimeIds = [...animeHtml.matchAll(/data-anime-id="([^"]+)"/g)].map((match) => match[1]);
const orderedAnimeIds = (works) => [...works]
  .sort((left, right) => right.firstReleased.localeCompare(left.firstReleased) || left.id.localeCompare(right.id, "ja"))
  .map(({ id }) => id);
assert.deepEqual(renderedAnimeIds, [...orderedAnimeIds(anime.deity.works), ...orderedAnimeIds(anime.favorites)], "rendered anime cards must show newest first within each collection");
assert.equal((animeHtml.match(/anime-deity-card/g) || []).length, anime.deity.works.length, "rendered deity card count must match data");
assert.equal((animeHtml.match(/<article class="anime-card(?:\s|")/g) || []).length, animeWorks.length, "rendered anime card count must match data");
for (const work of animeWorks) {
  const source = escapeRegExp(work.image);
  const alt = escapeRegExp(escapeHtml(`『${work.title}』のキービジュアル`));
  assert.match(animeHtml, new RegExp(`<img src="${source}" alt="${alt}" loading="lazy" decoding="async">`), `${work.title} must render its local Japanese-alt cover`);
  assert.ok(animeHtml.includes(`<source type="image/avif" srcset="${thumbnailVariant(work.image, "avif")}">`), `${work.title} must render its AVIF thumbnail`);
  assert.ok(animeHtml.includes(`<source type="image/webp" srcset="${thumbnailVariant(work.image, "webp")}">`), `${work.title} must render its WebP thumbnail`);
}
const styles = await readFile(path.join(root, "public", "styles.css"), "utf8");
assert.match(styles, /\.anime-grid\s*\{[^}]*grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\)/s, "favorite Anime grid must use six desktop columns");
assert.doesNotMatch(styles, /\.virtual-liver-/, "removed virtual-liver styles must not remain");
assert.match(styles, /\.anime-deity-grid\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\)/s, "Prisma Illya grid must use paired tracks for four desktop cards per row");
assert.match(styles, /\.anime-deity-card\s*\{[^}]*grid-column:\s*span 2/s, "Prisma Illya cards must span two tracks");
assert.match(styles, /\.anime-deity-card:nth-child\(5\)\s*\{[^}]*grid-column:\s*2\s*\/\s*span 2/s, "the three-card Prisma Illya second row must be centered");
assert.match(styles, /\.anime-deity-heading\s*\{[^}]*text-align:\s*center/s, "Prisma Illya section heading must be centered");
assert.match(styles, /\.anime-deity-heading\s*\{[^}]*--anime-deity-heading-size:\s*clamp\(1\.9rem,\s*4\.3vw,\s*3\.65rem\)/s, "Prisma Illya heading must define a shared desktop title size");
assert.match(styles, /\.anime-deity-heading\s*>\s*\.anime-deity-label\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none;[^}]*color:\s*#c56b75;[^}]*font-size:\s*var\(--anime-deity-heading-size\);[^}]*text-align:\s*center/s, "Prisma Illya label must override generic paragraph styles with a centered soft-red title treatment");
assert.match(styles, /\.anime-deity-heading h2\s*\{[^}]*font-size:\s*clamp\(1\.25rem,\s*2\.35vw,\s*2\.05rem\)/s, "Prisma Illya title must use a secondary display size below the deity label");
assert.match(styles, /\.anime-deity-card \.anime-card-content\s*\{[^}]*align-items:\s*center;[^}]*text-align:\s*center/s, "Prisma Illya card text must be centered");
const animeCoverRule = styles.match(/\.anime-cover img\s*\{([^}]*)\}/)?.[1] || "";
assert.match(animeCoverRule, /object-fit:\s*cover/, "anime covers must fill their shared frame with proportional cropping");
assert.match(libraryHtml, /<section class="reading-section"/, "Literature page must render the reading list section");
assert.equal((libraryHtml.match(/<section class=/g) || []).length, 2, "Literature page must contain exactly two content sections");
assert.equal((libraryHtml.match(/class="reading-list-item"/g) || []).length, literature.records.length, "rendered reading list count must match literature records");
assert.doesNotMatch(libraryHtml, /reading-year-stamp/, "literature cards must not render per-card year timestamps");
for (const record of literature.records) {
  assert.ok(libraryHtml.includes(`id="reading-${record.id}" tabindex="-1"`), `${record.id} must have a focusable reading target`);
  assert.ok(libraryHtml.includes(`data-record-id="${record.id}" data-reading-topics="${record.topics.join(" ")}"`), `${record.id} must expose all topics for filtering`);
  assert.ok(libraryHtml.includes(`data-reading-year="${record.year}"`), `${record.id} must expose its year for filtering`);
  assert.ok(libraryHtml.includes(`data-reading-featured="${literatureFeaturedVenues.venues.includes(record.venue)}"`), `${record.id} must expose its featured-journal state for filtering`);
}
const featuredRecordCount = literature.records.filter((record) => literatureFeaturedVenues.venues.includes(record.venue)).length;
const readingCards = [...libraryHtml.matchAll(/<article class="reading-card" data-zotero-key="([A-Z0-9]{8})">([\s\S]*?)<\/article>/g)];
assert.equal(readingCards.length, literature.records.length, "every literature record must render a card with its Zotero key");
for (const [, key, card] of readingCards) {
  const source = literatureImages.images[key];
  assert.equal((card.match(/<img\b/g) || []).length, 1, `${key} must render exactly one source thumbnail`);
  assert.ok(card.includes(`src="${source.image}"`), `${key} must render its own reviewed image`);
  assert.ok(card.includes(`alt="${escapeHtml(source.imageAlt)}"`), `${key} must preserve image alternative text`);
  assert.ok(card.includes(`width="${source.width}" height="${source.height}" loading="lazy"`), `${key} must reserve image dimensions and lazy load`);
  const sourceLabel = source.sourceType === "user-provided-image" ? "User-provided image" : `Source PDF page ${source.page}`;
  assert.ok(card.includes(`data-figure-label="${source.figureLabel}" data-source-page="${source.page ?? ""}" data-source-label="${sourceLabel}"`), `${key} must retain figure provenance for the viewer`);
  assert.ok(card.includes(`<figcaption>${escapeHtml(source.figureLabel)}</figcaption>`), `${key} must visibly identify its source figure`);
  assert.ok(card.includes('class="reading-card-content"'), `${key} must group its paper metadata`);
  const record = literature.records.find(({ zoteroKey }) => zoteroKey === key);
  const itemTypeLabel = { journalArticle: "Journal article", preprint: "Preprint", conferencePaper: "Conference paper" }[record.itemType];
  assert.ok(card.includes(`<span class="reading-category">${itemTypeLabel}</span>`), `${key} must identify its item type`);
  const renderedTopics = [...card.matchAll(/<span class="reading-topic tone-([^"]+)">([^<]+)<\/span>/g)].map(([, tone, label]) => ({ tone, label }));
  assert.deepEqual(renderedTopics, record.topics.map((id) => {
    const topic = literature.topics.find((topic) => topic.id === id);
    return { tone: topic.tone, label: escapeHtml(topic.label) };
  }), `${key} must display all of its current topic badges`);
  assert.equal((card.match(/<a\b/g) || []).length, record.url ? 1 : 0, `${key} must preserve the existing publication-link availability`);
  assert.equal((card.match(/data-reading-image\b/g) || []).length, 1, `${key} must have one image viewer trigger`);
  assert.ok(card.includes('aria-haspopup="dialog" aria-controls="literature-viewer"'), `${key} must identify its accessible image dialog`);
}
assert.equal((libraryHtml.match(/<dialog\b/g) || []).length, 1, "Literature must share one image viewer across all cards");
assert.doesNotMatch(libraryHtml, /corpus-meta|Zotero snapshot|Browse results|Copy filtered link|data-reading-share|Source: Zotero/, "Literature must omit removed summary and utility copy");
assert.match(libraryHtml, /<dialog[^>]+aria-labelledby="viewer-title"/, "image viewer must have an accessible title");
assert.equal((libraryHtml.match(/class="reading-featured"/g) || []).length, featuredRecordCount, "featured reading-card star count must match the venue policy");
assert.equal((libraryHtml.match(/<span class="reading-category">[^<]+<\/span><span class="reading-featured"/g) || []).length, featuredRecordCount, "featured stars must immediately follow the item type in the shared metadata group");
assert.equal((libraryHtml.match(/data-reading-featured="true"/g) || []).length, featuredRecordCount, "featured filter data must match the venue policy");
assert.match(libraryHtml, new RegExp(`data-reading-featured-filter data-reading-featured-label="${literatureFeaturedVenues.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" aria-pressed="false"`), "Literature page must render the featured-journal toggle in its default off state");
assert.match(libraryHtml, new RegExp(`<span class="reading-featured-filter-count" aria-hidden="true">${featuredRecordCount}<\\/span>`), "featured-journal toggle must show its paper count");
assert.match(libraryHtml, /data-reading-search-input/, "Literature page must render reading search");
const literatureYears = [...new Set(literature.records.map(({ year }) => year))].sort((a, b) => Number(b) - Number(a));
const renderedYearGroups = [...libraryHtml.matchAll(/data-reading-year-group="((?:19|20)\d{2})"/g)].map((match) => match[1]);
assert.deepEqual(renderedYearGroups, literatureYears, "literature year groups must render once each from newest to oldest");
assert.equal((libraryHtml.match(/data-reading-year-list/g) || []).length, literatureYears.length, "every literature year group must contain one paper list");
assert.match(libraryHtml, /<nav class="reading-year-nav" data-reading-year-nav aria-label="Literature years">/, "Literature page must render the interactive year navigation");
const yearNavMarkup = libraryHtml.match(/<nav class="reading-year-nav"[\s\S]*?<\/nav>/)?.[0] || "";
const renderedNavYears = [...yearNavMarkup.matchAll(/data-reading-year-link="((?:19|20)\d{2})"/g)].map((match) => match[1]);
assert.deepEqual(renderedNavYears, literatureYears, "year navigation must follow the newest-to-oldest group order");
assert.equal((yearNavMarkup.match(/aria-current="location"/g) || []).length, 1, "year navigation must expose one initial current year");
for (const year of literatureYears) {
  assert.ok(yearNavMarkup.includes(`href="#reading-year-${year}"`), `${year} navigation link must target its year heading`);
  assert.match(libraryHtml, new RegExp(`<h3 id="reading-year-${year}"><time datetime="${year}">${year}<\\/time><\\/h3>`), `${year} group must render a semantic year heading`);
  const groupMarkup = libraryHtml.match(new RegExp(`<div class="reading-year-group" data-reading-year-group="${year}"[\\s\\S]*?<ol class="reading-grid" data-reading-year-list>([\\s\\S]*?)<\\/ol>\\s*<\\/div>`))?.[1] || "";
  const expectedYearCount = literature.records.filter((record) => record.year === year).length;
  assert.ok(groupMarkup, `${year} group must contain its paper list`);
  assert.equal((groupMarkup.match(/class="reading-list-item"/g) || []).length, expectedYearCount, `${year} group must contain every paper from that year`);
  assert.ok([...groupMarkup.matchAll(/data-reading-year="((?:19|20)\d{2})"/g)].every((match) => match[1] === year), `${year} group must not contain papers from another year`);
}
assert.match(libraryHtml, /data-reading-year-picker/, "Literature page must render the custom year picker");
assert.match(libraryHtml, /data-reading-year-trigger[^>]*aria-haspopup="listbox"[^>]*aria-expanded="false"/, "custom year picker trigger must expose its popup state");
const yearMenuMarkup = libraryHtml.match(/<div class="reading-year-menu"[\s\S]*?<\/div>/)?.[0] || "";
assert.equal((yearMenuMarkup.match(/data-reading-year-option=/g) || []).length, literatureYears.length + 1, "custom year picker must render All years and every literature year");
assert.equal((yearMenuMarkup.match(/aria-selected="true"/g) || []).length, 1, "custom year picker must expose one selected option");
const yearFilterMarkup = libraryHtml.match(/<select data-reading-year-filter[^>]*>([\s\S]*?)<\/select>/)?.[1] || "";
assert.ok(yearFilterMarkup, "Literature page must render the year filter");
assert.match(libraryHtml, /<select data-reading-year-filter hidden aria-hidden="true" tabindex="-1">/, "native year select must remain hidden behind the custom picker");
assert.equal((yearFilterMarkup.match(/<option\b/g) || []).length, literatureYears.length + 1, "year filter must contain All years and every unique literature year");
assert.match(yearFilterMarkup, /^<option value="">All years<\/option>/, "year filter must default to all years");
for (const year of literatureYears) {
  const count = literature.records.filter((record) => record.year === year).length;
  assert.ok(yearFilterMarkup.includes(`<option value="${year}">${year} (${count})</option>`), `year filter must include ${year} with its paper count`);
}
assert.doesNotMatch(libraryHtml, /data-reading-sort/, "Literature page must keep year groups in fixed newest-to-oldest order");
assert.match(styles, /\.reading-year-nav\s*\{[^}]*position:\s*sticky/s, "literature year navigation must remain visible while scrolling year groups");
assert.match(styles, /\.reading-featured-filter-button\[aria-pressed="true"\]\s*\{[^}]*background:\s*linear-gradient/s, "featured-journal toggle must expose a distinct pressed state");
assert.match(libraryHtml, /aria-live="polite" data-reading-status/, "Literature page must expose reading results to assistive technology");
assert.doesNotMatch(libraryHtml, /Knowledge graph|A topic map derived from the five mutually exclusive tags used in the Zotero collection|Reading list|Every non-review record in the Zotero|reviews excluded/i, "Literature page must omit removed headings and descriptions");
assert.doesNotMatch(libraryHtml, /How artificial intelligence is reengineering protein engineering|Generative AI for controllable protein sequence design: A survey|AI-driven protein design|Machine learning for functional protein design|Advances in Machine Learning Models for Predicting Enzyme Kinetic Parameters|Harnessing Machine Learning for Enzyme Enantioselectivity/, "Literature page must not render excluded reviews");
const paperCardBodies = [...paperHtml.matchAll(/<article class="paper-card">([\s\S]*?)<\/article>/g)].map((match) => match[1]);
assert.equal(paperCardBodies.length, papers.papers.length, "rendered paper card count must match papers.json");
for (const [index, cardBody] of paperCardBodies.entries()) {
  assert.equal((cardBody.match(/<a\b/g) || []).length, 1, `${papers.papers[index].id} paper card must contain exactly one link`);
  assert.match(cardBody, /<a class="text-link"[^>]*>View publication<\/a>/, `${papers.papers[index].id} paper card link must be View publication`);
  const metrics = papers.journalMetrics[papers.papers[index].venue];
  assert.match(cardBody, new RegExp(`<span>IF<\\/span><strong>${metrics.impactFactor.replace(".", "\\.")}<\\/strong>`), `${papers.papers[index].id} missing current IF`);
  assert.match(cardBody, new RegExp(`<span>5Y IF<\\/span><strong>${metrics.fiveYearImpactFactor.replace(".", "\\.")}<\\/strong>`), `${papers.papers[index].id} missing current 5Y IF`);
}
await access(path.join(dist, "hero-stage.js"));
await access(path.join(dist, profile.heroWallpaper.image.slice(1)));
await access(path.join(dist, profile.heroWallpaper.mask.slice(1)));
await access(path.join(dist, "images", "og.png"));
await access(path.join(dist, "images", "favicon.svg"));
await access(path.join(dist, "images", "github-avatar.jpg"));
await access(path.join(dist, "data", "projects.json"));
await access(path.join(dist, ".nojekyll"));
await access(path.join(dist, "sitemap.xml"));
const sitemap = await readFile(path.join(dist, "sitemap.xml"), "utf8");
assert.match(sitemap, /<loc>https:\/\/u1xovo\.github\.io\/anime\/<\/loc>/, "Anime route must be listed in the sitemap");
assert.doesNotMatch(sitemap, /\/manga\/|\/virtual-liver\//, "removed category routes must not remain in the sitemap");

console.log(`Checked ${htmlFiles.length} HTML files, ${projects.projects.length} projects, ${literature.topics.length} literature topics, ${literature.records.length} literature records, ${papers.papers.length} papers, ${visibleSteam.length} of ${acgn.steam.games.length} Steam games displayed, ${acgn.nintendoSwitch.games.length} Nintendo Switch games, and all internal links.`);
