(() => {
  "use strict";
  // A fresh set of IDs for this document only. Never read the main site's IDs.
  const mode = new URLSearchParams(location.search).get("tidewatch");
  const optedOut = () => navigator.globalPrivacyControl === true ||
    [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack]
      .some(value => value === "1" || value === "yes");

  if (location.origin !== "https://weikezhang.cn" ||
      !["/rin/", "/rin/index.html"].includes(location.pathname) ||
      window.top !== window || mode === "preview" || mode === "off" ||
      optedOut() || !window.crypto?.randomUUID || !window.fetch) return;

  const ids = {vid: crypto.randomUUID(), sid: crypto.randomUUID(), pv: crypto.randomUUID()};
  if (mode === "me") ids.own = 1;

  let started = null, elapsed = 0, counted = false, stopped = false;
  function send(event) {
    if (stopped || optedOut()) return;
    fetch("https://tide.weikezhang.cn/e", {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      keepalive: true,
      headers: {"Content-Type": "text/plain;charset=UTF-8"},
      body: JSON.stringify({...ids, ...event})
    }).then(response => {
      if (!response.ok) stopped = true;
    }).catch(() => { stopped = true; });
  }

  function pause() {
    if (started === null) return;
    elapsed += performance.now() - started;
    started = null;
    send({t: "up", vis: Math.min(Math.round(elapsed), 86400000), end: 1});
  }
  function sync() {
    if (document.visibilityState !== "visible") return pause();
    if (started !== null) return;
    started = performance.now();
    if (!counted) {
      counted = true;
      send({t: "pv", u: "/rin/"});
    }
  }

  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", pause);
  window.addEventListener("pageshow", sync);
  sync();
})();
