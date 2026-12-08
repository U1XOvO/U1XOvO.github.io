const readingList = document.querySelector("#reading-list");
if (readingList) {
  const records = [...readingList.querySelectorAll("[data-reading-topics]")];
  const yearGroups = [...readingList.querySelectorAll("[data-reading-year-group]")];
  const yearNav = document.querySelector("[data-reading-year-nav]");
  const yearNavList = yearNav?.querySelector("ol") || null;
  const yearNavLinks = [...document.querySelectorAll("[data-reading-year-link]")];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const topicFilters = [...document.querySelectorAll("[data-topic-filter]")];
  const searchInput = document.querySelector("[data-reading-search-input]");
  const yearSelect = document.querySelector("[data-reading-year-filter]");
  const yearPicker = document.querySelector("[data-reading-year-picker]");
  const yearTrigger = document.querySelector("[data-reading-year-trigger]");
  const yearMenu = document.querySelector("[data-reading-year-menu]");
  const yearValue = document.querySelector("[data-reading-year-value]");
  const yearOptions = [...document.querySelectorAll("[data-reading-year-option]")];
  const featuredFilter = document.querySelector("[data-reading-featured-filter]");
  const readingStatus = document.querySelector("[data-reading-status]");
  const readingEmpty = document.querySelector("[data-reading-empty]");
  const resetFilters = [...document.querySelectorAll("[data-reading-reset]")];
  const topicNames = new Map(topicFilters.map((button) => [button.dataset.topicFilter, button.firstChild.textContent.trim()]));
  const normalize = (value) => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
  const recordIndex = records.map((node) => ({
    node,
    topics: node.dataset.readingTopics.split(" "),
    year: node.dataset.readingYear,
    featured: node.dataset.readingFeatured === "true",
  }));
  let searchIndex;
  const yearNavByYear = new Map(yearNavLinks.map((link) => [link.dataset.readingYearLink, link]));
  const groupMeta = yearGroups.map((group) => ({
    group,
    year: group.dataset.readingYearGroup,
    countNode: group.querySelector("[data-reading-year-count]"),
    navLink: yearNavByYear.get(group.dataset.readingYearGroup),
  }));
  let activeTopic = null;
  let searchTimer = null;
  let yearFrame = null;
  let yearMetricsDirty = true;
  let visibleYearOffsets = [];
  let activeYearLink = yearNavLinks.find((link) => link.hasAttribute("aria-current"));
  let centerYearLink = true;

  const syncYearPicker = () => {
    const selected = yearOptions.find((option) => option.dataset.readingYearOption === yearSelect.value);
    if (selected) yearValue.textContent = selected.querySelector(".reading-year-option-label").textContent;
    yearOptions.forEach((option) => option.setAttribute("aria-selected", String(option === selected)));
  };
  const setYearPickerOpen = (open) => {
    if (yearMenu.hidden === !open) return;
    yearPicker.classList.toggle("is-open", open);
    yearTrigger.setAttribute("aria-expanded", String(open));
    yearMenu.hidden = !open;
  };
  const measureYearGroups = () => {
    visibleYearOffsets = groupMeta
      .filter(({ group }) => !group.hidden)
      .map(({ group, year }) => ({ year, top: group.getBoundingClientRect().top + scrollY }));
    yearMetricsDirty = false;
  };
  const syncMobileYearRail = (activeLink) => {
    if (!activeLink || window.innerWidth > 680) return;
    const container = yearNavList && yearNavList.scrollWidth > yearNavList.clientWidth + 1
      ? yearNavList
      : yearNav && yearNav.scrollWidth > yearNav.clientWidth + 1
        ? yearNav
        : null;
    if (!container || typeof container.scrollTo !== "function") return;
    const containerRect = container.getBoundingClientRect();
    const linkRect = activeLink.getBoundingClientRect();
    const targetLeft = container.scrollLeft
      + (linkRect.left - containerRect.left)
      - (container.clientWidth - linkRect.width) / 2;
    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const clampedLeft = Math.max(0, Math.min(maxScrollLeft, targetLeft));
    if (Math.abs(clampedLeft - container.scrollLeft) < 1) return;
    container.scrollTo({
      left: clampedLeft,
      behavior: reduceMotion.matches ? "auto" : "smooth",
    });
  };
  const updateActiveYear = () => {
    yearFrame = null;
    if (yearMetricsDirty) measureYearGroups();
    const threshold = scrollY + Math.min(160, innerHeight * 0.22);
    let activeYear = visibleYearOffsets[0]?.year || null;
    for (const entry of visibleYearOffsets) {
      if (entry.top <= threshold) activeYear = entry.year;
    }
    const link = yearNavByYear.get(activeYear);
    if (link !== activeYearLink) {
      activeYearLink?.classList.remove("is-active");
      activeYearLink?.removeAttribute("aria-current");
      link?.classList.add("is-active");
      link?.setAttribute("aria-current", "location");
      activeYearLink = link;
      centerYearLink = true;
    }
    if (centerYearLink && link) syncMobileYearRail(link);
    centerYearLink = false;
  };
  const requestYearUpdate = () => {
    if (yearFrame === null) yearFrame = requestAnimationFrame(updateActiveYear);
  };
  const filterUrl = () => {
    const url = new URL(location.href);
    const values = {
      q: searchInput.value.trim(),
      year: yearSelect.value,
      topic: activeTopic,
      starred: featuredFilter.getAttribute("aria-pressed") === "true" ? "1" : "",
    };
    Object.entries(values).forEach(([key, value]) => {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    });
    return url;
  };
  const persistFilters = () => {
    const url = filterUrl();
    if (url.href !== location.href) history.pushState(null, "", url);
  };
  const updateReadingList = (persist = true) => {
    const q = normalize(searchInput.value);
    const year = yearSelect.value;
    const starred = featuredFilter.getAttribute("aria-pressed") === "true";
    const yearCounts = new Map();
    let count = 0, visibilityChanged = false;
    // Browsing, topic, year and journal filters use only compact metadata.
    if (q && !searchIndex) searchIndex = records.map((node) => normalize(node.dataset.readingSearch));
    recordIndex.forEach(({ node, topics, year: itemYear, featured }, index) => {
      const shouldHide = Boolean(
        (activeTopic && !topics.includes(activeTopic)) ||
        (year && itemYear !== year) ||
        (starred && !featured) ||
        (q && !searchIndex[index].includes(q))
      );
      if (node.hidden !== shouldHide) {
        node.hidden = shouldHide;
        visibilityChanged = true;
      }
      if (!shouldHide) {
        count += 1;
        yearCounts.set(itemYear, (yearCounts.get(itemYear) || 0) + 1);
      }
    });
    groupMeta.forEach(({ group, year: groupYear, countNode, navLink }) => {
      const n = yearCounts.get(groupYear) || 0;
      const groupHidden = n === 0;
      if (group.hidden !== groupHidden) group.hidden = groupHidden;
      const countText = `${n} ${n === 1 ? "paper" : "papers"}`;
      if (countNode.textContent !== countText) countNode.textContent = countText;
      if (navLink && navLink.getAttribute("aria-disabled") !== String(groupHidden)) {
        navLink.classList.toggle("is-unavailable", groupHidden);
        navLink.setAttribute("aria-disabled", String(groupHidden));
        if (groupHidden) navLink.setAttribute("tabindex", "-1");
        else navLink.removeAttribute("tabindex");
      }
    });
    readingEmpty.hidden = count !== 0;
    const detail = [
      activeTopic ? `in ${topicNames.get(activeTopic)}` : "",
      year ? `from ${year}` : "",
      starred ? `marked ★ (${featuredFilter.dataset.readingFeaturedLabel})` : "",
      q ? `matching “${searchInput.value.trim()}”` : "",
    ].filter(Boolean).join(" ");
    readingStatus.textContent = `Showing ${count} of ${records.length} papers${detail ? ` ${detail}` : ""}`;
    const filtersCleared = !(q || year || activeTopic || starred);
    resetFilters.forEach((button) => { if (button.disabled !== filtersCleared) button.disabled = filtersCleared; });
    topicFilters.forEach((button) => {
      const pressed = String(button.dataset.topicFilter === (activeTopic || "all"));
      if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
    });
    if (visibilityChanged) yearMetricsDirty = true;
    centerYearLink = true;
    requestYearUpdate();
    if (persist) persistFilters();
  };

  topicFilters.forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.topicFilter;
    activeTopic = id === "all" || id === activeTopic ? null : id;
    updateReadingList();
  }));
  resetFilters.forEach((button) => button.addEventListener("click", () => {
    searchInput.value = "";
    yearSelect.value = "";
    featuredFilter.setAttribute("aria-pressed", "false");
    activeTopic = null;
    syncYearPicker();
    updateReadingList();
    searchInput.focus();
  }));
  const searchChanged = () => {
    updateReadingList(false);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(persistFilters, 300);
  };
  searchInput.addEventListener("input", searchChanged);
  searchInput.addEventListener("search", searchChanged);
  featuredFilter.addEventListener("click", () => {
    featuredFilter.setAttribute("aria-pressed", String(featuredFilter.getAttribute("aria-pressed") !== "true"));
    updateReadingList();
  });
  yearSelect.addEventListener("change", () => { syncYearPicker(); updateReadingList(); });
  yearTrigger.addEventListener("click", () => setYearPickerOpen(yearTrigger.getAttribute("aria-expanded") !== "true"));
  yearTrigger.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { setYearPickerOpen(false); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setYearPickerOpen(true);
    yearOptions[event.key === "ArrowDown" ? 0 : yearOptions.length - 1].focus();
  });
  yearOptions.forEach((option) => option.addEventListener("click", () => {
    yearSelect.value = option.dataset.readingYearOption;
    yearSelect.dispatchEvent(new Event("change", { bubbles: true }));
    setYearPickerOpen(false);
    yearTrigger.focus();
  }));
  yearMenu.addEventListener("keydown", (event) => {
    const current = yearOptions.indexOf(document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault(); setYearPickerOpen(false); yearTrigger.focus(); return;
    }
    if ((event.key === "Enter" || event.key === " ") && current >= 0) {
      event.preventDefault(); yearOptions[current].click(); return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? yearOptions.length - 1
      : event.key === "ArrowDown" ? (current + 1 + yearOptions.length) % yearOptions.length
      : (current - 1 + yearOptions.length) % yearOptions.length;
    yearOptions[next].focus();
  });
  yearPicker.addEventListener("focusout", () => setTimeout(() => {
    if (!yearPicker.contains(document.activeElement)) setYearPickerOpen(false);
  }, 0));
  document.addEventListener("pointerdown", (event) => {
    if (!yearPicker.contains(event.target)) setYearPickerOpen(false);
  });
  yearNavLinks.forEach((link) => link.addEventListener("click", (event) => {
    if (link.getAttribute("aria-disabled") === "true") event.preventDefault();
  }));
  window.addEventListener("scroll", requestYearUpdate, { passive: true });
  window.addEventListener("resize", () => { yearMetricsDirty = true; requestYearUpdate(); }, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(() => { yearMetricsDirty = true; requestYearUpdate(); }).observe(readingList);
  const restoreFilters = () => {
    clearTimeout(searchTimer);
    const params = new URL(location.href).searchParams;
    searchInput.value = params.get("q") || "";
    yearSelect.value = yearOptions.some((option) => option.dataset.readingYearOption === params.get("year")) ? params.get("year") : "";
    activeTopic = topicNames.has(params.get("topic")) && params.get("topic") !== "all" ? params.get("topic") : null;
    featuredFilter.setAttribute("aria-pressed", String(params.get("starred") === "1"));
    syncYearPicker();
    updateReadingList(false);
  };
  window.addEventListener("popstate", restoreFilters);
  restoreFilters();
}
