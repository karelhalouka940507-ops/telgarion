// Grumpstone: Offline kampaň – instalace (PWA), offline režim a automatické aktualizace
(function () {
  const VERSION = "Demo v15";
  const P = (window.__GS_PWA__ = { version: VERSION, prompt: null, waiting: null, reg: null, updateReady: false });
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent || "";
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroidApp = /GSKampanApp/i.test(ua);
  P.ios = isIOS; P.androidApp = isAndroidApp;
  const standalone = () =>
    isAndroidApp ||
    navigator.standalone === true ||
    (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || matchMedia("(display-mode: minimal-ui)").matches));
  P.standalone = standalone;

  function showInstall(on) {
    document.querySelectorAll(".pwa-install").forEach((b) => b.classList.toggle("hidden", !on));
  }
  function refreshInstall() { showInstall(!standalone() && /^https?:/.test(location.protocol)); }

  function closeModal() { const m = $("installModal"); if (m) m.remove(); }
  function modal(html) {
    closeModal();
    const m = document.createElement("div");
    m.id = "installModal"; m.className = "install-modal";
    m.innerHTML = '<div class="install-sheet" role="dialog" aria-label="Nainstalovat aplikaci">' + html + "</div>";
    document.body.appendChild(m);
    m.addEventListener("click", (e) => { if (e.target === m) closeModal(); });
    const ok = $("installOk"); if (ok) ok.onclick = closeModal;
    return m;
  }
  function instructions() {
    let steps;
    if (isIOS) {
      steps = "<ol><li>Otevři tuhle stránku v <b>Safari</b>.</li><li>Klepni na <b>Sdílet</b> <span aria-hidden=\"true\">⬆︎</span> (čtvereček se šipkou).</li><li>Vyber <b>Přidat na plochu</b> a potvrď <b>Přidat</b>.</li><li>Kampaň pak spouštěj ikonou <b>GS Kampaň</b> na ploše.</li></ol>";
    } else {
      steps = "<ol><li><b>Chrome:</b> nabídka <b>⋮</b> vpravo nahoře → <b>Nainstalovat aplikaci</b> (nebo <b>Přidat na plochu</b>).</li><li><b>Samsung Internet:</b> nabídka <b>☰</b> → <b>Přidat stránku do</b> → <b>Domovská obrazovka</b>.</li><li>Když máš odkaz otevřený v Messengeru nebo Gmailu, otevři ho nejdřív v Chromu.</li><li>Nebo si stáhni instalační soubor APK níže.</li></ol>";
    }
    modal('<h3>📲 Nainstalovat aplikaci</h3>' + steps +
      '<p>Po prvním načtení funguje kampaň i bez internetu. Nové verze se stáhnou samy.</p>' +
      '<div class="install-actions">' + (isIOS ? "" : '<a href="download/">⬇ Stáhnout APK</a>') + '<button class="secondary" id="installOk" type="button">Rozumím</button></div>');
  }
  async function install() {
    const mp = $("mapPickerOverlay"); if (mp) mp.classList.add("hidden");
    if (P.prompt) {
      const p = P.prompt; P.prompt = null;
      try {
        await p.prompt();
        const r = await p.userChoice;
        if (r && r.outcome === "accepted") { showInstall(false); return; }
      } catch (e) { /* fall through to instructions */ }
      instructions();
      return;
    }
    instructions();
  }
  P.install = install; P.instructions = instructions;

  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); P.prompt = e; refreshInstall(); });
  window.addEventListener("appinstalled", () => { P.prompt = null; showInstall(false); closeModal(); });
  if (window.matchMedia) {
    try { matchMedia("(display-mode: standalone)").addEventListener("change", refreshInstall); } catch (e) {}
  }

  // ---------- aktualizace ----------
  function updToast(worker) {
    P.updateReady = true;
    if (worker) P.waiting = worker;
    if ($("updToast")) return;
    const d = document.createElement("div");
    d.id = "updToast"; d.className = "upd-toast"; d.setAttribute("role", "status");
    d.innerHTML = '<span>Nová verze kampaně je připravená –</span> <button id="updGo" type="button">🔄 Aktualizovat</button> <button class="upd-close" id="updClose" type="button" aria-label="Zavřít">×</button>';
    document.body.appendChild(d);
    $("updGo").onclick = () => {
      P.reloading = true;
      const w = P.waiting || (P.reg && P.reg.waiting);
      if (w) { try { w.postMessage({ type: "SKIP_WAITING" }); } catch (e) {} }
      setTimeout(() => location.reload(), 2500); // pojistka, kdyby controllerchange nepřišel
    };
    $("updClose").onclick = () => d.remove();
  }
  P.showUpdateToast = updToast;

  function watchInstalling(reg, hadController) {
    const n = reg.installing;
    if (!n) return;
    n.addEventListener("statechange", () => {
      if (n.state === "installed" && (hadController || navigator.serviceWorker.controller)) updToast(reg.waiting || n);
    });
  }

  function registerSW() {
    if (!("serviceWorker" in navigator) || !/^https?:/.test(location.protocol)) return;
    const hadController = !!navigator.serviceWorker.controller;
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!P.reloading || refreshing) return;
      refreshing = true;
      location.reload();
    });
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "SW_ACTIVATED") P.activeVersion = e.data.version;
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      P.reg = reg; P.sw = true;
      if (reg.waiting && navigator.serviceWorker.controller) updToast(reg.waiting);
      reg.addEventListener("updatefound", () => watchInstalling(reg, hadController));
      const check = () => { if (!document.hidden) reg.update().catch(() => {}); };
      document.addEventListener("visibilitychange", check);
      window.addEventListener("focus", check);
      setInterval(check, 15 * 60 * 1000);
      navigator.serviceWorker.ready.then((r) => { P.ready = true; });
    }).catch((e) => { P.swError = String(e); });
  }

  function init() {
    ["btnInstallApp", "btnInstallAppMaps"].forEach((id) => { const b = $(id); if (b) b.addEventListener("click", (e) => { e.preventDefault(); install(); }); });
    document.querySelectorAll(".app-version").forEach((el) => { el.textContent = VERSION; });
    const badge = $("appVersionBadge"); if (badge) badge.textContent = VERSION;
    refreshInstall();
    registerSW();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
