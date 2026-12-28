(() => {
  "use strict";
  const $ = q => document.querySelector(q);
  const all = q => [...document.querySelectorAll(q)];
  const endpoint = "https://rin-titan-letters.ardent-rat-5563.chatgpt.site/api/messages";
  const db = window.locales;
  const root = document.documentElement;
  const photos = all("[data-photo]");
  const viewer = $("#viewer");
  let photo = 0, t = db.ja;
  let page = [], next = null, slip = null, readState = "loading", writeState = "";
  let requestNo = 0, expiry, pendingCursor;
  const saved = key => { try { return localStorage.getItem("rin-"+key); } catch { return null; } };
  const save = (key,value) => { try { localStorage.setItem("rin-"+key,value); } catch {} };
  const element = (tag,text,cls) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (cls) item.className = cls;
    return item;
  };
  function theme(value) {
    root.dataset.theme = value;
    const label = value === "day" ? t.night : t.day;
    $("#theme").setAttribute("aria-label",label);
    $("#theme").title = label;
    $('meta[name="theme-color"]').content = value === "day" ? "#f8f2e7" : "#101b29";
  }
  $("#theme").onclick = () => {
    theme(root.dataset.theme === "day" ? "night" : "day");
    save("theme",root.dataset.theme);
  };

  function findEntries() {
    const query = $("#query").value.normalize("NFKC").trim().toLowerCase();
    const date = $("#date").value, genre = $("#genre").value;
    let matches = 0;
    for (const item of t.entries) {
      const row = document.getElementById(item.id);
      const haystack = [item.title, item.type, item.lead, ...item.body].join(" ").normalize("NFKC").toLowerCase();
      row.hidden = !!((date && item.date !== date) || (genre && item.type !== genre) || !haystack.includes(query));
      if (!row.hidden) matches++;
    }
    $("#matches").textContent = (matches === 1 ? t.oneResult : t.result).replace("{n}",matches);
    $("#empty-archive").hidden = matches !== 0;
  }
  function clearSearch() {
    for (const id of ["date","genre","query"]) $("#"+id).value = "";
    findEntries();
  }
  $("#archive-toggle").onclick = () => {
    const form = $("#archive-fields");
    form.hidden = !form.hidden;
    $("#archive-toggle").setAttribute("aria-expanded",String(!form.hidden));
    if (form.hidden) clearSearch();
    else $("#query").focus();
  };
  $("#query").oninput = $("#date").onchange = $("#genre").onchange = findEntries;
  $("#reset").onclick = () => { clearSearch(); $("#query").focus(); };

  function indexOptions() {
    const date = $("#date"), genre = $("#genre");
    const previousDay = date.value, previousType = genre.selectedIndex;
    date.replaceChildren(new Option(t.everyDay,""));
    genre.replaceChildren(new Option(t.everyType,""));
    const format = new Intl.DateTimeFormat(root.lang,{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"});
    for (const key of new Set(t.entries.map(item => item.date))) date.add(new Option(format.format(new Date(key)),key));
    for (const type of new Set(t.entries.map(item => item.type))) genre.add(new Option(type,type));
    date.value = previousDay;
    genre.selectedIndex = Math.max(previousType,0);
    $("#tonight").href = "#" + t.entries[0].id;
  }

  function diary() {
    indexOptions();
    const entries = $("#entries");
    const opened = new Set(all("#entries details[open]").map(node => node.id));
    entries.replaceChildren();
    for (const entry of t.entries) {
      const row = element("details");
      row.id = entry.id;
      row.open = opened.has(row.id) || location.hash === "#" + entry.id;
      const summary = element("summary");
      const date = element("time");
      date.dateTime = entry.date;
      const [year,month,day] = entry.date.split("-");
      date.append(element("span",month+"."+day),element("small",year));
      const text = element("span",undefined,"description");
      text.append(element("strong",entry.title), element("span",entry.lead));
      const type = element("span",entry.type,"type");
      const plus = element("span","","plus");
      plus.setAttribute("aria-hidden","true");
      summary.append(date,text,type,plus);
      const article = element("article");
      for (const paragraph of entry.body) article.append(element("p",paragraph));
      const url = element("a",t.link,"link");
      url.href = "#" + entry.id;
      const tools = element("div",undefined,"entry-tools");
      const shot = photos.find(button => button.dataset.entry === entry.id);
      if (shot) {
        const view = element("button",t.toPhoto,"link");
        view.onclick = () => { view.focus({preventScroll:true}); showPhoto(photos.indexOf(shot)); };
        tools.append(view);
      }
      if (entry.id === "paper-star") {
        const route = element("a",t.toMap,"link");
        route.href = "#map";
        tools.append(route);
      }
      const back = element("button",t.storyReturn,"link");
      back.onclick = () => {
        row.open = false;
        if (location.hash === "#"+row.id) history.replaceState(null,"","#journal");
        summary.focus({preventScroll:true});
        row.scrollIntoView({block:"start"});
      };
      tools.append(url, back);
      article.append(tools);
      row.append(summary,article);
      entries.append(row);
    }
    findEntries();
  }
  // Each object has one link: the caption and its matching spot on the photo.
  const objects = all(".still-life a");
  const onward = {bell:"write", star:"postcard", prism:"mail", amber:"poetry"};
  let object = "bell";
  function tell(name) {
    object = name;
    for (const link of objects) {
      if (link.hash === "#"+object) link.setAttribute("aria-current","true");
      else link.removeAttribute("aria-current");
    }
    $("#tale-title").textContent = t[object+"Title"];
    $("#tale-body").textContent = t[object+"Text"];
    $("#tale-next").textContent = t[object+"Link"];
    $("#tale-next").href = "#" + onward[object];
  }
  function followHash(event) {
    const name = location.hash.slice(1);
    markLetter();
    if (name === "postcard") {
      $("#map").scrollIntoView();
      return;
    }
    if (Object.hasOwn(onward,name)) {
      const table = $("#table");
      const visible = table.getBoundingClientRect();
      tell(name);
      if (event?.type !== "hashchange" || visible.top < -20 || visible.top > innerHeight / 3)
        table.scrollIntoView();
      return;
    }
    const id = letterTarget();
    if (id) {
      if (!showLetter(id) && pendingLetter !== id) void read(null,id);
      return;
    }
    const target = document.getElementById(location.hash.slice(1));
    if (target?.matches("#entries details")) {
      if (target.hidden) clearSearch();
      target.open = true;
    }
    if (target) requestAnimationFrame(() => target.scrollIntoView());
  }
  window.addEventListener("hashchange",followHash);
  document.addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (link && location.hash === link.hash) followHash();
  });
  // WebKit can restore scroll position after deferred scripts and the first frame.
  window.addEventListener("pageshow", event => {
    if (!event.persisted && location.hash) setTimeout(followHash, 0);
  });
  const portrait = $(".portrait");
  function smallerCover() {
    if (!portrait.hasAttribute("srcset")) return;
    const source = photos.find(button => button.dataset.full === portrait.getAttribute("src"));
    if (!source) return;
    portrait.removeAttribute("srcset");
    portrait.src = source.querySelector("img").src;
  }
  portrait.addEventListener("error",smallerCover);
  if (portrait.complete && !portrait.naturalWidth) smallerCover();
  all("[data-scene]").forEach(button => {
    button.onclick = () => {
      const thumb = photos[Number(button.dataset.scene)];
      const shot = thumb.querySelector("img");
      portrait.dataset.alt = shot.dataset.alt;
      portrait.alt = shot.alt;
      portrait.srcset = shot.getAttribute("src") + " 660w, " + thumb.dataset.full + " 1536w";
      portrait.src = thumb.dataset.full;
      all("[data-scene]").forEach(el => el.setAttribute("aria-pressed",String(el===button)));
    };
  });
  function showPhoto(n) {
    photo = (n+photos.length)%photos.length;
    const button = photos[photo], thumb = button.querySelector("img");
    const full = $("#viewer img");
    full.onerror = () => {
      full.onerror = null;
      full.src = thumb.src;
    };
    full.alt = thumb.alt;
    full.src = button.dataset.full;
    $("#photo-caption").textContent = button.querySelector("span").textContent;
    $("#photo-index").textContent = (photo+1)+" / "+photos.length+" · "+t.aiShort;
    $("#photo-story").href = "#"+button.dataset.entry;
    if (!viewer.open) viewer.showModal();
  }
  $("#photo-story").onclick = () => viewer.close();
  let startTouch;
  viewer.addEventListener("touchstart",event => {
    startTouch = event.touches.length === 1 ? event.touches[0] : null;
  },{passive:true});
  viewer.addEventListener("touchend",event => {
    if (!startTouch || event.touches.length) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - startTouch.clientX;
    if (Math.abs(dx)>55 && Math.abs(dx)>2*Math.abs(end.clientY-startTouch.clientY)) showPhoto(photo+(dx<0?1:-1));
    startTouch = null;
  },{passive:true});
  photos.forEach((b,i) => { b.onclick = () => { b.focus({preventScroll:true}); showPhoto(i); }; });
  $("#prev").onclick = () => showPhoto(photo-1);
  $("#next").onclick = () => showPhoto(photo+1);
  viewer.onkeydown = event => {
    if (event.key === "ArrowRight") showPhoto(photo+1);
    if (event.key === "ArrowLeft") showPhoto(photo-1);
  };
  all("[data-about]").forEach(b => b.onclick = () => $("#profile").showModal());
  all("dialog").forEach(d => {
    d.querySelector(".close").onclick = () => d.close();
    d.onclick = e => { if (e.target === d) d.close(); };
  });

  // Public fragments contain only a numeric ID. The private withdrawal receipt
  // stays in this page's memory and is never put into a link or storage.
  let pendingLetter = null, fromLetter = null;
  function letterTarget() {
    const match = /^#letter-([1-9][0-9]{0,15})$/.exec(location.hash);
    const id = match && Number(match[1]);
    return id && Number.isSafeInteger(id+1) ? id : null;
  }
  function showLetter(id) {
    const card = document.getElementById("letter-"+id);
    if (!card && fromLetter !== id) return false;
    const target = card || $("#mail");
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"start"});
    return true;
  }
  function markLetter() {
    // :target alone is unreliable when a link is opened before its GET returns
    // or the language picker has just replaced the articles.
    const id = letterTarget();
    for (const card of all("#messages article")) {
      if (id && card.id === "letter-"+id) card.setAttribute("aria-current","location");
      else card.removeAttribute("aria-current");
    }
    const missing = id && id === fromLetter && !page.some(m=>m.id===id);
    const notice = missing && (readState === "" || readState === "none") ? "absent" : readState;
    $("#guest-status").textContent = t[notice] || "";
    $("#refresh").textContent = fromLetter || id ? t.latest : t.refresh;
  }
  function status() {
    $("#receipt").textContent = t[writeState] || "";
    $("#withdraw").hidden = !slip;
    const sent = $("#open-sent");
    sent.hidden = !slip;
    if (slip) sent.href = "#letter-"+slip.id;
    else sent.removeAttribute("href");
    markLetter();
    $("#more").hidden = !next;
    $("#retry").hidden = readState !== "offline";
    $("#refresh").disabled = $("#more").disabled = readState === "loading";
    $("#messages").setAttribute("aria-busy", String(readState === "loading"));
    $("#messages").tabIndex = page.length ? 0 : -1;
  }
  function renderWall() {
    const wall = $("#messages");
    wall.replaceChildren();
    for (const letter of page) {
      // Visitor data must only ever enter text nodes.
      const item = element("article");
      item.id = "letter-"+letter.id;
      item.tabIndex = -1;
      const byline = element("div",undefined,"byline");
      const stamp = element("time",new Date(letter.createdAt).toLocaleDateString(root.lang));
      stamp.dateTime = letter.createdAt;
      byline.append(element("small",t.guest),element("bdi",letter.name),stamp);
      const body = element("p",letter.message);
      body.dir = "auto";
      item.append(byline,body);
      if (letter.reply) {
        const reply = element("blockquote");
        reply.append(element("strong",t.reply),element("p",letter.reply));
        item.append(reply);
      }
      const anchor = element("a", t.letterAnchor, "link letter-anchor");
      anchor.href = "#"+item.id;
      const note = element("small", t.comeBack, "bookmark-note");
      item.append(anchor,note);
      wall.append(item);
    }
    status();
  }
  async function read(cursor, target = null) {
    const seq = ++requestNo;
    pendingCursor = cursor;
    pendingLetter = target;
    readState = "loading";
    status();
    try {
      const url = new URL(endpoint);
      // The API's cursor is exclusive. One read finds even a very old letter.
      if (target || cursor) url.searchParams.set("before",target ? target+1 : cursor);
      // Only automatic reads are retried. Never duplicate a visitor's submission.
      const once = () => fetch(url,{credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(8500)});
      const res = await once().catch(once);
      if (!res.ok) throw Error();
      const data = await res.json();
      if (seq !== requestNo) return;
      if (!Array.isArray(data.messages) || !data.messages.every(m =>
        m && Number.isSafeInteger(m.id) && m.id > 0 && typeof m.name === "string" &&
        typeof m.message === "string" && typeof m.createdAt === "string" &&
        (m.reply == null || typeof m.reply === "string")) ||
        !(data.next == null || Number.isSafeInteger(data.next))) throw Error();
      if (target && target !== letterTarget()) return void read();
      if (!cursor) fromLetter = target;
      page = cursor ? [...page,...data.messages] : data.messages;
      next = data.next;
      readState = page.length ? "" : "none";
      renderWall();
      if (target) showLetter(target);
      else if (!cursor) $("#messages").scrollTop = 0;
      pendingLetter = pendingCursor = null;
    } catch {
      if (seq === requestNo) { readState = "offline"; status(); }
      if (seq === requestNo && target && letterTarget() === target) $("#mail").scrollIntoView();
    }
  }
  function rememberReceipt(result) {
    clearTimeout(expiry);
    slip = result ? {id:result.message.id,receipt:result.receipt} : null;
    if (slip) expiry = setTimeout(() => {
      slip = null;
      if (writeState === "sent") writeState = "";
      status();
    },600000);
  }
  async function send(withdraw) {
    const form = $("#letter");
    const data = withdraw ? slip : Object.fromEntries(new FormData(form));
    if (!data || form.getAttribute("aria-busy") === "true") return;
    if (!withdraw && !$(".connection").hidden) return;
    if (!withdraw && (data.message.trim().split("\n").length>20 || !data.name.trim() || !data.message.trim() || [...data.name].length>24 || [...data.message].length>500)) { writeState="format"; status(); return; }
    form.setAttribute("aria-busy","true");
    all("#letter input,#letter textarea").forEach(field => field.readOnly = true);
    all("#letter button").forEach(b => b.disabled = true);
    writeState = "working";
    status();
    try {
      const res = await fetch(endpoint,{
        method:withdraw ? "DELETE" : "POST", credentials:"omit",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(18000)
      });
      const result = await res.json();
      if (!res.ok) {
        if (result.error === "expired") rememberReceipt(null);
        writeState = ["format","reserved","spam","cooldown","expired","offline"].includes(result.error) ? result.error : "uncertain";
        return;
      }
      if (!withdraw) {
        if (res.status!==201 || !Number.isSafeInteger(result?.message?.id) ||
            typeof result.receipt!=="string" || result.receipt.length!==36) throw Error();
        form.reset();
        count();
        rememberReceipt(result);
        writeState = "sent";
      } else {
        if (result?.withdrawn !== true) throw Error();
        rememberReceipt(null);
        writeState = "withdrawn";
        page = page.filter(item => item.id !== data.id);
        renderWall();
      }
      if (letterTarget()) history.replaceState(null,"","#write");
      void read();
    } catch { writeState = "uncertain"; }
    finally {
      form.removeAttribute("aria-busy");
      all("#letter input,#letter textarea").forEach(field => field.readOnly = false);
      all("#letter button").forEach(b => b.disabled = false);
      status();
    }
  }
  function count() {
    const field = $("#message");
    const length = Array.from(field.value).length;
    $("#counter").textContent = length+" / 500";
    field.setAttribute("aria-invalid",String(length>500 || field.value.trim().split("\n").length>20));
  }
  $("#message").oninput = count;
  $("#letter").onsubmit = e => { e.preventDefault(); void send(false); };
  $("#withdraw").onclick = () => send(true);
  $("#refresh").onclick = () => {
    if (letterTarget()) history.replaceState(null,"","#mail");
    void read();
  };
  const resume = () => read(pendingCursor, pendingCursor ? null : letterTarget());
  $("#retry").onclick = resume;
  window.addEventListener("offline",() => {
    $(".connection").hidden = false;
    requestNo++;
    readState = "offline";
    status();
  });
  window.addEventListener("online",() => {
    $(".connection").hidden = true;
    if (readState === "offline") void resume();
  });
  $("#more").onclick = () => read(next);

  function translate(lang) {
    t = db[lang];
    root.lang = lang;
    document.title = t.title;
    all("[data-t]").forEach(node => node.textContent = t[node.dataset.t]);
    all("[data-alt]").forEach(node => node.alt = t[node.dataset.alt]);
    all("[data-hint]").forEach(node => node.placeholder = t[node.dataset.hint]);
    all(".close").forEach(node => node.setAttribute("aria-label",t.close));
    $("#languages").setAttribute("aria-label",t.language);
    all("#languages button").forEach(node => node.setAttribute("aria-pressed",String(node.lang === lang)));
    $("nav").setAttribute("aria-label",t.nav);
    $("#profile").setAttribute("aria-label",t.about);
    $("#standalone").href = new URL("/?lang="+lang,endpoint).href;
    all("[data-label]").forEach(node => node.setAttribute("aria-label",t[node.dataset.label]));
    photos.forEach(node => node.setAttribute("aria-label",t.open+" · "+node.querySelector("span").textContent));
    theme(saved("theme")==="day" ? "day" : "night");
    tell(object);
    diary();
    renderWall();
    document.dispatchEvent(new Event("rin-language"));
  }
  all("#languages button").forEach(button => button.onclick = () => {
    save("lang",button.lang);
    const url = new URL(location.href);
    if (url.searchParams.has("lang")) {
      url.searchParams.set("lang",button.lang);
      history.replaceState(null,"",url);
    }
    translate(button.lang);
    followHash();
  });
  const requested = new URLSearchParams(location.search).get("lang") || saved("lang");
  translate(["ja","zh","en"].includes(requested) ? requested : "ja");
  pendingLetter = letterTarget();
  followHash();
  if (navigator.onLine === false) {
    $(".connection").hidden = false;
    readState = "offline";
    status();
    if (pendingLetter) $("#mail").scrollIntoView();
  } else void read(null,pendingLetter);
})();
