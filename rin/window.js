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
  let requestNo = 0, expiry;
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

  function diary() {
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
      article.append(url);
      row.append(summary,article);
      entries.append(row);
    }
  }
  function followHash() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.matches("#entries details")) target.open = true;
    if (target) requestAnimationFrame(() => target.scrollIntoView());
  }
  window.addEventListener("hashchange",followHash);
  // WebKit can restore scroll position after deferred scripts and the first frame.
  window.addEventListener("pageshow", event => {
    if (!event.persisted && location.hash) setTimeout(followHash, 0);
  });
  function showPhoto(n) {
    photo = (n+photos.length)%photos.length;
    const img = photos[photo].querySelector("img");
    Object.assign(viewer.querySelector("img"),{src:img.src,alt:img.alt});
    const caption = photos[photo].querySelector("span").textContent;
    viewer.querySelector("span").textContent = caption;
    viewer.setAttribute("aria-label",caption);
    if (!viewer.open) viewer.showModal();
  }
  photos.forEach((b,i) => { b.onclick = () => showPhoto(i); });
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

  function status() {
    $("#guest-status").textContent = t[readState] || "";
    $("#receipt").textContent = t[writeState] || "";
    $("#withdraw").hidden = !slip;
    $("#more").hidden = !next;
  }
  function renderWall() {
    const wall = $("#messages");
    wall.replaceChildren();
    for (const letter of page) {
      // Visitor data must only ever enter text nodes.
      const item = element("article");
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
      wall.append(item);
    }
    status();
  }
  async function read(cursor) {
    const seq = ++requestNo;
    readState = "loading";
    status();
    try {
      const url = new URL(endpoint);
      if (cursor) url.searchParams.set("before",cursor);
      // Only automatic reads are retried. Never duplicate a visitor's submission.
      const once = () => fetch(url,{credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(8500)});
      const res = await once().catch(once);
      if (!res.ok) throw Error();
      const data = await res.json();
      if (seq !== requestNo) return;
      page = cursor ? [...page,...data.messages] : data.messages;
      next = data.next;
      readState = page.length ? "" : "none";
      renderWall();
    } catch {
      if (seq === requestNo) { readState = "offline"; status(); }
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
    if (!withdraw && (!data.name.trim() || !data.message.trim() || [...data.name].length>24 || [...data.message].length>500)) { writeState="format"; status(); return; }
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
        form.reset();
        count();
        rememberReceipt(result);
        writeState = "sent";
      } else {
        rememberReceipt(null);
        writeState = "withdrawn";
      }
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
    $("#counter").textContent = Array.from(field.value).length+" / 500";
  }
  $("#message").oninput = count;
  $("#letter").onsubmit = e => { e.preventDefault(); void send(false); };
  $("#withdraw").onclick = () => send(true);
  $("#refresh").onclick = () => read();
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
    $("#prev").setAttribute("aria-label",({ja:"前の写真",zh:"上一张",en:"Previous photo"})[lang]);
    $("#next").setAttribute("aria-label",({ja:"次の写真",zh:"下一张",en:"Next photo"})[lang]);
    photos.forEach(node => node.setAttribute("aria-label",t.open+" · "+node.querySelector("span").textContent));
    theme(saved("theme")==="day" ? "day" : "night");
    diary();
    renderWall();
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
  followHash();
  void read();
})();
