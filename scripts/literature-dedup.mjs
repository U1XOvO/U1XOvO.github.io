const text = (value = "") => String(value).normalize("NFKC").replace(/\s+/g, " ").trim();
const normalizedDoi = (value) => text(value).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").toLowerCase();
const tags = (data) => JSON.stringify([...new Set((data.tags ?? []).map(({ tag }) => text(tag)))].sort());

// Deduplicate only an exact DOI/title/tag-set match. Conflicting source records
// remain a review error, so a duplicate cannot silently lose a topic or keyword.
export function deduplicateLiteratureItems(items) {
  const groups = new Map();
  for (const item of items) {
    const data = item.data ?? item;
    const key = normalizedDoi(data.DOI) || `key:${data.key}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const includedItems = [];
  const duplicates = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      includedItems.push(group[0]);
      continue;
    }
    const first = group[0].data ?? group[0];
    for (const item of group) {
      const data = item.data ?? item;
      if (text(data.title).toLowerCase() !== text(first.title).toLowerCase() || tags(data) !== tags(first)) {
        throw new Error(`Conflicting duplicate DOI ${normalizedDoi(first.DOI)}: title or tags differ; snapshot not written`);
      }
      if (!Number.isFinite(Date.parse(data.dateAdded))) {
        throw new Error(`${data.key}: duplicate resolution requires a valid Zotero dateAdded; snapshot not written`);
      }
    }
    group.sort((a, b) => Date.parse((a.data ?? a).dateAdded) - Date.parse((b.data ?? b).dateAdded)
      || (a.data ?? a).key.localeCompare((b.data ?? b).key));
    const kept = group[0].data ?? group[0];
    includedItems.push(group[0]);
    for (const item of group.slice(1)) {
      const excluded = item.data ?? item;
      duplicates.push({ keptKey: kept.key, excludedKey: excluded.key, doi: normalizedDoi(kept.DOI), title: text(kept.title), keptDateAdded: kept.dateAdded, excludedDateAdded: excluded.dateAdded });
    }
  }
  return { includedItems, duplicates };
}
