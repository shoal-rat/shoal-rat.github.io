(function () {
  const panel = document.querySelector("[data-search-panel]");
  const input = document.querySelector("[data-search-input]");
  const results = document.querySelector("[data-search-results]");
  if (!panel || !input || !results) return;
  let index = [];

  function clean(text) {
    return String(text || "").replace(/[#>*_\`\[\]()]/g, " ").replace(/\s+/g, " ").trim();
  }

  function render(query) {
    const q = query.trim().toLowerCase();
    if (!q) {
      results.innerHTML = '<span>Type a query to scan the notes.</span>';
      return;
    }
    const matches = index
      .filter((item) => (item.title + " " + item.content + " " + (item.tags || []).join(" ") + " " + (item.categories || []).join(" ")).toLowerCase().includes(q))
      .slice(0, 8);
    if (!matches.length) {
      results.innerHTML = '<span>No matching signal.</span>';
      return;
    }
    results.innerHTML = matches.map((item) => {
      const summary = clean(item.content).slice(0, 150);
      return '<a href="' + item.url + '"><strong>' + item.title + '</strong><span>' + summary + '...</span></a>';
    }).join("");
  }

  function openSearch() {
    panel.hidden = false;
    document.body.style.overflow = "hidden";
    if (!index.length) {
      fetch("/search.json").then((response) => response.json()).then((data) => {
        index = data;
        render(input.value);
      }).catch(() => {
        results.innerHTML = '<span>Search index unavailable.</span>';
      });
    } else {
      render(input.value);
    }
    window.setTimeout(() => input.focus(), 0);
  }

  function closeSearch() {
    panel.hidden = true;
    document.body.style.overflow = "";
  }

  document.addEventListener("click", (event) => {
    const open = event.target.closest("[data-search-open]");
    const close = event.target.closest("[data-search-close]");
    if (open) openSearch();
    if (close) closeSearch();
    if (event.target === panel) closeSearch();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) closeSearch();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearch();
    }
  });

  input.addEventListener("input", () => render(input.value));
})();
/* Keep the horizontal, scrollable navigation as the no-script fallback.
   On small screens the same links open in a keyboard-accessible disclosure. */
(function () {
  const nav = document.querySelector(".site-nav");
  const links = nav?.querySelector(".nav-links");
  const search = links?.querySelector("[data-search-open]");
  if (!links || !search) return;
  const compact = matchMedia("(max-width: 880px)");
  const menu = document.createElement("button");
  menu.type = "button";
  menu.className = "icon-button menu-toggle";
  links.id = links.id || "primary-links";
  menu.setAttribute("aria-controls", links.id);
  function setOpen(open) {
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    nav.classList.toggle("menu-open", open);
  }
  function layout() {
    setOpen(false);
    nav.classList.toggle("has-menu", compact.matches);
    if (compact.matches) {
      links.before(search, menu);
    } else {
      menu.remove();
      links.append(search);
    }
  }
  menu.addEventListener("click", () => setOpen(!nav.classList.contains("menu-open")));
  document.addEventListener("click", event => {
    if (nav.classList.contains("menu-open") && !menu.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && nav.classList.contains("menu-open")) {
      setOpen(false);
      menu.focus();
    }
  });
  document.addEventListener("focusin", event => {
    if (nav.classList.contains("menu-open") && !nav.contains(event.target)) setOpen(false);
  });
  compact.addEventListener("change", layout);
  layout();
})();

/* --- zen-hacker layer ------------------------------------------------- */

/* "/" opens search (unless already typing somewhere) */
(function () {
  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
    const el = document.activeElement;
    if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
    const opener = document.querySelector("[data-search-open]");
    if (!opener) return;
    event.preventDefault();
    opener.click();
  });
})();

/* One shared terminal, mounted in the hero on home and directly below the
   intro everywhere else. It is deliberately built here so generated article,
   archive, taxonomy and 404 pages all receive the same current command set. */
(function () {
  const ROUTES = Object.freeze({
    home: "/",
    aboutme: "/aboutme/",
    projects: "/projects/",
    archives: "/archives/",
    tags: "/tags/",
    categories: "/categories/",
    resources: "/resources/",
    lively: "/lively/",
    trips: "/trip-memory-map/",
  });
  const ROUTE_ALIASES = Object.freeze({
    about: "aboutme", archive: "archives", project: "projects",
    map: "trips", trip: "trips",
  });
  const KOANS = [
    "潮起潮落，代码常新。",
    "the wave returns to the sea.",
    "格物致知，即物穷理。",
    "no signal is also a signal.",
    "empty stack, quiet mind.",
  ];

  function hasRoute(key) {
    return Object.prototype.hasOwnProperty.call(ROUTES, key);
  }

  function resolveRoute(key) {
    return Object.prototype.hasOwnProperty.call(ROUTE_ALIASES, key) ? ROUTE_ALIASES[key] : key;
  }

  function promptPath() {
    let pathname = window.location.pathname;
    try { pathname = decodeURIComponent(pathname); } catch (_) {}
    const path = pathname.replace(/^\/+|\/+$/g, "");
    if (!path) return "~";
    const route = Object.keys(ROUTES).find((key) => ROUTES[key].replace(/^\/+|\/+$/g, "") === path);
    if (route) return "~/" + route;
    const parts = path.split("/").filter(Boolean);
    if (/^\d{4}$/.test(parts[0] || "") && parts.length > 3) return "~/notes/" + parts[parts.length - 1];
    return "~/" + parts.slice(-2).join("/");
  }

  function makePrompt() {
    const prompt = document.createElement("span");
    prompt.className = "terminal-prompt";
    const user = document.createElement("span");
    user.className = "terminal-user";
    user.textContent = "shoal@rat";
    const divider = document.createElement("span");
    divider.className = "terminal-divider";
    divider.textContent = ":";
    const path = document.createElement("span");
    path.className = "terminal-path";
    path.textContent = promptPath();
    path.title = path.textContent;
    const mark = document.createElement("span");
    mark.className = "terminal-mark";
    mark.textContent = "$";
    prompt.append(user, divider, path, mark);
    return prompt;
  }

  let host = document.querySelector(".hero-console");
  let shellSection = null;
  const isHero = Boolean(host);
  const isStandalone = document.body.hasAttribute("data-site-terminal-standalone");
  if (!host) {
    const main = document.querySelector("main");
    const section = document.createElement("section");
    section.className = "site-terminal-section";
    section.setAttribute("aria-label", "Site terminal");
    shellSection = section;
    host = document.createElement("div");
    host.className = "lab-terminal";
    section.append(host);
    if (isStandalone) {
      section.classList.add("is-standalone-terminal", "is-collapsed");
      document.body.append(section);
    } else {
      if (!main) return;
      host.classList.add("is-collapsed");
      section.classList.add("folio-terminal", "is-collapsed");
      main.append(section);
    }
  }

  host.classList.add("lab-terminal", "is-live");
  if (isHero) {
    host.hidden = false;
    host.classList.add("is-hero-terminal");
    if (host.closest(".hero-deck")) host.classList.add("is-collapsed");
  }
  const startClosed = isStandalone || host.classList.contains("is-collapsed");
  if (isStandalone) host.classList.add("is-standalone-terminal", "is-collapsed");
  host.setAttribute("aria-label", 'Site terminal. Type "help" for commands.');
  host.innerHTML = "";

  const chrome = document.createElement("div");
  chrome.className = "terminal-chrome";
  const lights = document.createElement("span");
  lights.className = "terminal-lights";
  lights.setAttribute("aria-hidden", "true");
  lights.innerHTML = "<i></i><i></i><i></i>";
  const title = document.createElement("span");
  title.className = "terminal-window-title";
  title.textContent = isHero ? "Terminal" : "shoal@rat — zsh";
  const shortcut = document.createElement("kbd");
  shortcut.textContent = "Ctrl + `";
  const toggle = document.createElement("button");
  toggle.className = "terminal-toggle";
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", String(!startClosed));
  toggle.setAttribute("aria-label", startClosed ? "Open site terminal" : "Minimize site terminal");
  toggle.setAttribute("aria-controls", "site-terminal-screen");
  toggle.textContent = startClosed ? "+" : "−";
  chrome.append(lights, title, shortcut, toggle);

  const screen = document.createElement("div");
  screen.className = "terminal-screen";
  screen.id = "site-terminal-screen";
  const out = document.createElement("div");
  out.className = "console-out";
  out.setAttribute("role", "log");
  out.setAttribute("aria-live", "polite");
  out.setAttribute("aria-relevant", "additions");

  const row = document.createElement("div");
  row.className = "console-input-row";
  row.append(makePrompt());
  const inputShell = document.createElement("span");
  inputShell.className = "terminal-input-shell";
  const field = document.createElement("input");
  field.className = "console-field";
  field.type = "text";
  field.autocomplete = "off";
  field.autocapitalize = "off";
  field.spellcheck = false;
  field.placeholder = 'type "help"';
  field.setAttribute("aria-label", 'Terminal command. Type "help" for commands.');
  const measure = document.createElement("span");
  measure.className = "terminal-input-measure";
  measure.setAttribute("aria-hidden", "true");
  const cursor = document.createElement("span");
  cursor.className = "terminal-block-cursor";
  cursor.setAttribute("aria-hidden", "true");
  inputShell.append(field, measure, cursor);
  row.append(inputShell);
  screen.append(out, row);
  host.append(chrome, screen);

  let history = [];
  try {
    const saved = JSON.parse(window.sessionStorage.getItem("shoal-terminal-history") || "[]");
    if (Array.isArray(saved)) history = saved.filter((item) => typeof item === "string").slice(-50);
  } catch (_) {}
  let historyIndex = history.length;
  let historyDraft = "";
  let scrollQueued = false;

  function scrollToLatest() {
    if (scrollQueued) return;
    scrollQueued = true;
    window.requestAnimationFrame(() => {
      screen.scrollTop = screen.scrollHeight;
      scrollQueued = false;
    });
  }

  function trimOutput() {
    const limit = isHero ? 8 : 12;
    while (out.children.length > limit) out.removeChild(out.firstChild);
  }

  function print(text, cls) {
    const line = document.createElement("div");
    line.className = "console-line" + (cls ? " " + cls : "");
    line.textContent = text;
    out.append(line);
    trimOutput();
    scrollToLatest();
  }

  function printCommand(text) {
    const line = document.createElement("div");
    line.className = "console-line is-cmd";
    line.append(makePrompt());
    const command = document.createElement("span");
    command.className = "terminal-command";
    command.textContent = text;
    line.append(command);
    out.append(line);
    trimOutput();
    scrollToLatest();
  }

  function navigate(rawTarget) {
    const requested = String(rawTarget || "").trim();
    let target = requested.toLowerCase().replace(/^~?\/+/, "").replace(/^\.\//, "").replace(/\/+$/, "");
    if (!target && /^~?\/+$/i.test(requested)) target = "home";
    target = resolveRoute(target);
    if (target === ".." || target === "~") target = "home";
    if (target === "github") {
      print("opening github.com/shoal-rat", "is-success");
      window.open("https://github.com/shoal-rat", "_blank", "noopener");
      return;
    }
    if (!hasRoute(target)) {
      print("cd: no such place: " + (rawTarget || "(empty)"), "is-error");
      return;
    }
    print("→ " + ROUTES[target], "is-success");
    window.location.assign(ROUTES[target]);
  }

  function execute(raw) {
    const value = raw.trim();
    if (!value) return;
    const parts = value.split(/\s+/);
    const cmd = (parts.shift() || "").toLowerCase();
    const arg = (parts[0] || "").toLowerCase();
    printCommand(value);

    if (hasRoute(resolveRoute(cmd))) {
      navigate(cmd);
      return;
    }

    switch (cmd) {
      case "help":
        print("commands  ls · pwd · open/cd/go <place> · back · history · whoami · date · echo · wake · still · zen · clear", "is-info");
        print("places    home · aboutme · projects · archives · tags · categories · resources · lively · trips · github", "is-quiet");
        break;
      case "ls":
        print("aboutme/  projects/  archives/  tags/  categories/  resources/  lively/  trips/", "is-info");
        break;
      case "pwd":
        print("/home/shoal/site" + window.location.pathname, "is-success");
        break;
      case "open":
      case "cd":
      case "go":
        if (!arg) print("usage: " + cmd + " <place> — try `cd projects`", "is-error");
        else navigate(arg);
        break;
      case "github":
        navigate("github");
        break;
      case "back":
        print("← browser history", "is-success");
        window.history.back();
        break;
      case "history":
        {
          const start = Math.max(0, history.length - 10);
          history.slice(start).forEach((item, index) => print(String(start + index + 1).padStart(3, " ") + "  " + item, "is-quiet"));
        }
        break;
      case "whoami":
        print("shoal rat — econ × cs × ai, learning in public.", "is-success");
        break;
      case "date":
        print(new Date().toLocaleString(undefined, { dateStyle: "full", timeStyle: "medium" }), "is-success");
        break;
      case "echo":
        print(parts.join(" "));
        break;
      case "zen":
        print(KOANS[Math.floor(Math.random() * KOANS.length)], "is-success");
        break;
      case "clear":
        out.innerHTML = "";
        break;
      case "wake": {
        const result = window.__setSea ? window.__setSea(true) : false;
        if (result === true) print("the wave runs; the fish leap.", "is-success");
        else if (result === "busy") print("the sea is already in motion.", "is-quiet");
        else if (result === "loading") print("the woodblock layers are still drying.", "is-quiet");
        else if (result === "unavailable") print("ocean renderer unavailable; the static print remains.", "is-error");
        else if (result === "reduced") print("reduced motion: a quiet tide only.", "is-quiet");
        else print("ocean controller: cd home", "is-quiet");
        break;
      }
      case "still":
      case "sleep": {
        const result = window.__setSea ? window.__setSea(false) : false;
        if (result === "settled" || result === "settling") print("the sea is still.", "is-quiet");
        else if (result === "loading") print("the woodblock layers are still drying.", "is-quiet");
        else if (result === "unavailable") print("ocean renderer unavailable; the static print remains.", "is-error");
        else print("the sea is already still.", "is-quiet");
        break;
      }
      case "sudo":
        print("permission denied: the sea does not take orders.", "is-error");
        break;
      default:
        print("zsh: command not found: " + cmd + " — try `help`", "is-error");
    }
  }

  function syncCursor() {
    const end = typeof field.selectionStart === "number" ? field.selectionStart : field.value.length;
    measure.textContent = field.value.slice(0, end).replace(/ /g, "\u00a0");
    window.requestAnimationFrame(() => {
      const measured = measure.getBoundingClientRect().width - field.scrollLeft;
      const bounded = Math.max(0, Math.min(measured, inputShell.clientWidth - 10));
      inputShell.style.setProperty("--cursor-x", bounded + "px");
    });
  }

  function useHistory(nextIndex) {
    historyIndex = Math.max(0, Math.min(history.length, nextIndex));
    field.value = historyIndex === history.length ? historyDraft : history[historyIndex];
    field.setSelectionRange(field.value.length, field.value.length);
    syncCursor();
  }

  field.addEventListener("input", syncCursor);
  field.addEventListener("click", syncCursor);
  field.addEventListener("keyup", syncCursor);
  field.addEventListener("scroll", syncCursor);
  field.addEventListener("select", syncCursor);
  field.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape" && !isStandalone) {
      toggle.click();
      toggle.focus({ preventScroll: true });
      return;
    }
    if (event.key === "Enter") {
      const value = field.value;
      if (value.trim()) {
        history.push(value.trim());
        history = history.slice(-50);
        try { window.sessionStorage.setItem("shoal-terminal-history", JSON.stringify(history)); } catch (_) {}
      }
      historyIndex = history.length;
      historyDraft = "";
      execute(value);
      field.value = "";
      syncCursor();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (historyIndex === history.length) historyDraft = field.value;
      useHistory(historyIndex - 1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      useHistory(historyIndex + 1);
    } else if (event.ctrlKey && event.key.toLowerCase() === "l") {
      event.preventDefault();
      out.innerHTML = "";
    } else if (event.ctrlKey && event.key.toLowerCase() === "c" && field.selectionStart === field.selectionEnd) {
      event.preventDefault();
      field.value = "";
      print("^C", "is-quiet");
      syncCursor();
    }
  });

  toggle.addEventListener("click", (event) => {
    event.stopPropagation();
    const collapsed = host.classList.toggle("is-collapsed");
    if (shellSection) shellSection.classList.toggle("is-collapsed", collapsed);
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.setAttribute("aria-label", collapsed ? "Open site terminal" : "Minimize site terminal");
    toggle.textContent = collapsed ? "+" : "−";
    if (!collapsed) window.setTimeout(() => field.focus(), 0);
  });

  host.addEventListener("click", (event) => {
    if (host.classList.contains("is-collapsed")) {
      if (!isHero && !isStandalone) toggle.click();
      return;
    }
    if (!event.target.closest(".console-out, button, kbd")) field.focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey && event.code === "Backquote") {
      event.preventDefault();
      if (host.classList.contains("is-collapsed")) toggle.click();
      const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      host.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      window.setTimeout(() => field.focus(), reduceMotion ? 0 : 180);
    }
  });

  if (isHero) {
    print("Try wake, still or help.", "is-success");
  } else {
    print("session attached · type `help` · ↑/↓ history · Ctrl+L clears", "is-quiet");
    print("cwd  " + promptPath(), "is-success");
  }
  syncCursor();
})();

/* Notebook pages. Keep the sections and all their anchors usable without JS. */
(function () {
  const main = document.querySelector("main#main");
  if (!main || document.body.matches(".is-home, [data-site-terminal-standalone]")) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const intro = main.querySelector(".page-intro");
  if (intro) {
    const svgNS = "http://www.w3.org/2000/svg";
    const waves = document.createElementNS(svgNS, "svg");
    waves.setAttribute("class", "folio-waves");
    waves.setAttribute("aria-hidden", "true");
    waves.setAttribute("viewBox", "0 0 760 220");
    waves.setAttribute("preserveAspectRatio", "none");
    for (let i = 0; i < 17; i++) {
      const curve = document.createElementNS(svgNS, "path");
      const y = 16 + i * 6;
      curve.setAttribute("d", "M-10 " + (110 + y) + " C210 " + (165 + i * 3) +
        " 252 " + (y - 81) + " 431 " + (y + 60) +
        " S636 " + (y + 76 - i * 6) + " 794 " + (y - 35));
      curve.style.setProperty("--i", i);
      curve.setAttribute("pathLength", "1");
      waves.append(curve);
    }
    intro.prepend(waves);
  }

  function arrive(panel) {
    if (reduce.matches || !panel.animate) return;
    panel.animate([{ opacity: .38, translate: "0 12px" }, { opacity: 1, translate: "0 0" }],
      { duration: 460, easing: "cubic-bezier(.15,.83,.3,1)" });
  }

  const nav = main.querySelector(".projects-page .collection-nav");
  if (nav) {
    const anchors = [...nav.querySelectorAll('a[href^="#"]')];
    const panels = anchors.map(a => document.getElementById(a.hash.slice(1)));
    function select(hash, animate) {
      const chosen = Math.max(0, anchors.findIndex(a => a.hash === hash));
      panels.forEach((section, index) => {
        section.hidden = index !== chosen;
        if (section.hidden) anchors[index].removeAttribute("aria-current");
        else anchors[index].setAttribute("aria-current", "true");
      });
      if (animate) arrive(panels[chosen]);
    }
    if (panels.every(Boolean)) {
      nav.classList.add("enhanced");
      select(location.hash, false);
      for (const a of anchors) {
        a.addEventListener("click", event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
          event.preventDefault();
          if (location.hash !== a.hash) history.pushState(null, "", a.hash);
          select(a.hash, true);
        });
      }
      window.addEventListener("hashchange", () => select(location.hash, true));
    }
  }

  // Filter the actual published cards, including their language and tools.
  for (const panel of main.querySelectorAll("[data-filter]")) {
    const notes = panel.dataset.filter === "notes";
    const cards = [...panel.querySelectorAll(notes ? ".timeline-row" : ".project-card")];
    const entries = cards.map(card => ({
      card, year: card.querySelector("time")?.dateTime.slice(0, 4),
      text: card.textContent.toLowerCase().replace(/\s+/g, " ")
    }));
    const bar = document.createElement("div");
    bar.className = "filter-bar";
    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = notes ? "Search titles and tags" : "Find a project, language or tool";
    input.setAttribute("aria-label", input.placeholder);
    const count = document.createElement("span");
    count.className = "filter-count";
    count.setAttribute("role", "status");
    bar.append(input);
    let year = "";
    function filter() {
      const terms = input.value.toLowerCase().trim().split(/\s+/);
      let shown = 0;
      for (const row of entries) {
        const match = (!year || row.year === year) && terms.every(term => row.text.includes(term));
        row.card.hidden = !match;
        if (match) shown++;
      }
      count.textContent = shown ? shown + " of " + entries.length : "No matches";
    }
    if (notes) {
      const years = document.createElement("div");
      years.className = "year-picker";
      years.setAttribute("role", "group");
      years.setAttribute("aria-label", "Publication year");
      for (const value of ["", ...new Set(entries.map(row => row.year))]) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = value || "All years";
        button.setAttribute("aria-pressed", String(value === year));
        button.addEventListener("click", () => {
          year = value;
          for (const el of years.children) el.setAttribute("aria-pressed", String(el === button));
          filter();
        });
        years.append(button);
      }
      bar.prepend(years);
    }
    bar.append(count);
    if (notes) panel.prepend(bar);
    else panel.querySelector(".project-grid").before(bar);
    input.addEventListener("input", filter);
    filter();
  }

  const article = main.querySelector(".article-shell");
  if (!article) return;
  const body = article.querySelector(".article-body");
  if (reduce.matches) {
    for (const clip of body.querySelectorAll("video[autoplay][controls]")) {
      clip.autoplay = false;
      clip.pause();
    }
  }
  const headings = [...body.querySelectorAll("h2, h3")];
  const meter = document.createElement("div");
  meter.className = "reading-progress";
  meter.setAttribute("aria-hidden", "true");
  document.body.append(meter);
  function update() {
    const bounds = article.getBoundingClientRect();
    const length = Math.max(1, bounds.height - innerHeight);
    meter.style.transform = "scaleX(" + Math.max(0, Math.min(1, -bounds.top / length)) + ")";
  }
  let pending = false;
  function requestUpdate() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; update(); });
  }
  addEventListener("scroll", requestUpdate, { passive: true });
  addEventListener("resize", requestUpdate);
  if (window.ResizeObserver) new ResizeObserver(requestUpdate).observe(article);
  update();
  if (headings.length > 1) {
    const contents = document.createElement("details");
    contents.className = "reading-index";
    const summary = document.createElement("summary");
    summary.textContent = "On this page";
    contents.append(summary);
    headings.forEach((heading, i) => {
      if (!heading.id) heading.id = "note-section-" + (i + 1);
      const link = document.createElement("a");
      link.textContent = heading.textContent;
      link.href = "#" + encodeURIComponent(heading.id);
      contents.append(link);
    });
    body.before(contents);
  }
})();

/* Animate only on entry. Nothing starts hidden, even if a tab is restored
   midway down the page or the user jumps directly to an anchor. */
(function () {
  if (!window.IntersectionObserver || !Element.prototype.animate) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const cards = document.querySelectorAll(
    ".post-card, .project-card, .resource-card, .story-panel, .taxonomy-card, .timeline-row, .logic-panel, .feature-card, .live-card, .topic, .note-list li, .section-bar, .ledger-stats > div"
  );
  if (!cards.length) return;

  const pending = new Map();
  const observer = new IntersectionObserver((entries) => {
    const groups = new Map();
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const node = entry.target;
      observer.unobserve(node);
      if (reduce.matches || node.matches(":focus-within")) continue;
      const group = node.parentNode;
      const order = groups.get(group) || 0;
      groups.set(group, order + 1);
      const row = node.matches(".note-list li, .timeline-row");
      const start = row ? "-14px 0" : "0 24px";
      const flow = node.animate([
        { opacity: .12, translate: start },
        { opacity: 1, translate: "0 0" }
      ], {
        duration: row ? 530 : 690, delay: Math.min(3, order) * 78,
        easing: "cubic-bezier(.18,.83,.25,1)", fill: "backwards"
      });
      pending.set(node, flow);
      flow.onfinish = flow.oncancel = () => pending.delete(node);
    }
  }, { rootMargin: "0px 0px -12px" });

  for (const card of cards) {
    if (card.getBoundingClientRect().top > innerHeight) observer.observe(card);
  }
  document.addEventListener("focusin", ({ target }) => {
    for (const [node, animation] of pending) {
      if (node.contains(target)) animation.cancel();
    }
  });
  reduce.addEventListener("change", () => {
    if (reduce.matches) pending.forEach(animation => animation.cancel());
  });

  // Light moves over the print without tilting the type or shifting links.
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const media = document.querySelectorAll(".project-media, .feature-media, .live-media");
  for (const plate of media) {
    const card = plate.closest("article, .live-card");
    if (!card) continue;
    let frame = 0;
    card.addEventListener("pointermove", (event) => {
      if (frame || reduce.matches || !fine.matches || event.pointerType === "touch") return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const box = card.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        plate.style.setProperty("--light-x", (100 * x).toFixed(1) + "%");
        plate.style.setProperty("--light-y", (100 * y).toFixed(1) + "%");
        plate.style.setProperty("--pan-x", (1.8 - 3.6 * x).toFixed(2) + "%");
        plate.style.setProperty("--pan-y", (1.8 - 3.6 * y).toFixed(2) + "%");
      });
    });
  }
})();
