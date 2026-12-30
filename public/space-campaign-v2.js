// These two publisher-approved placements use the Space SDK on the portal itself.
// Dashboard HTML and other providers continue to run in their isolated frames.
export const spacePlacements = {
  desktop: { token: "eyJjciI6MjQ2NDQzLCJjYSI6NzMyMSwicGwiOjE2OTMwMH0=", width: 970, height: 250 },
  mobile: { token: "eyJjciI6MjQ2NDQ1LCJjYSI6NzMyMSwicGwiOjE2OTMwMX0=", width: 300, height: 250 },
};

export const loaderUrl = "https://cdn.00px.net/static/space.didnfhd.min.js";


function isOffline() {
  return navigator.onLine === false;
}

function loadSdk() {
  if (typeof window.space?.ad === "function") return Promise.resolve(window.space);
  if (!window.balcaoSpaceLoading) {
    window.balcaoSpaceLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = loaderUrl;
      script.async = true;
      script.fetchPriority = "high";
      const failed = () => {
        script.remove();
        window.balcaoSpaceLoading = undefined;
        reject(new Error("Carregador 00px indisponível"));
      };
      script.onerror = failed;
      script.onload = () => typeof window.space?.ad === "function" ? resolve(window.space) : failed();
      document.head.appendChild(script);
    });
  }
  return window.balcaoSpaceLoading;
}

export function approvedSpacePlacement(placement) {
  return Object.values(spacePlacements).find(tag =>
    tag.token === placement?.token && tag.width === placement.width && tag.height === placement.height);
}

export function mountSpacePlacement(host, tag, onFailure) {
  const slot = document.createElement("div");
  host.appendChild(slot);
  let active = true;
  let started = false;
  let failed = false;
  let resources;
  const frameIdPrefix = "space_planet_iframe_";
  const deliveryId = () => slot.querySelector("iframe")?.id.slice(frameIdPrefix.length);

  const fail = () => {
    if (!active || failed) return;
    failed = true;
    slot.dataset.spaceDelivery = "failed";
    onFailure();
  };
  const isDecision = (event) => {
    const node = event.target;
    if (!(node instanceof HTMLScriptElement) || !node.src) return false;
    const url = new URL(node.src);
    return url.origin === "https://00px.net" && url.pathname === "/target/" + tag.token + "/planet.js" &&
      slot.contains(node);
  };
  const onLoad = (event) => { if (isDecision(event) && !failed) slot.dataset.spaceDelivery = "decision-loaded"; };
  const onError = (event) => { if (isDecision(event)) fail(); };
  slot.addEventListener("load", onLoad, true);
  slot.addEventListener("error", onError, true);

  const start = async () => {
    if (!active || started || document.visibilityState !== "visible") return;
    if (isOffline()) {
      slot.dataset.spaceDelivery = "waiting-network";
      return;
    }
    started = true;
    let sdk;
    try {
      sdk = await loadSdk();
    } catch {
      if (isOffline()) {
        started = false;
        slot.dataset.spaceDelivery = "waiting-network";
      } else {
        fail();
      }
      return;
    }
    try {
      if (!active || !host.isConnected) return;
      if (document.visibilityState !== "visible") { started = false; return; }
      // Observe only resources the vendor itself requested for this placement.
      // These flags describe browser activity, never a credit in the agency's report.
      try {
        if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("resource")) {
          resources = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
              const url = new URL(entry.name, document.baseURI);
              if (url.origin !== "https://00px.net" || url.searchParams.get("d") !== deliveryId()) continue;
              const signal = url.pathname.match(/^\/tracking\/[^/]+\/(pageviews|impressions|viewables)\/?$/i)?.[1];
              if (signal) slot.setAttribute("data-space-" + signal.toLowerCase() + "-request", "observed");
            }
          });
          resources.observe({entryTypes:["resource"]});
        }
      } catch { /* Resource timing is optional in restricted browsers. */ }
      slot.dataset.spaceDelivery = "requested";
      // The native tag runs with document.currentScript inside this placement, including after SPA navigation.
      const script = document.createElement("script");
      script.textContent = `var space = window.space;
space.runs.push(function () { space.ad(${JSON.stringify(tag.token)}).setSize(${tag.width}, ${tag.height}).setMacro('').fire(); });`;
      slot.appendChild(script);
      const id = deliveryId();
      if (id) sdk.planets[id]?.setOnError?.(fail);
    } catch { fail(); }
  };
  document.addEventListener("visibilitychange", start);
  window.addEventListener("online", start);
  void start();

  return () => {
    active = false;
    document.removeEventListener("visibilitychange", start);
    window.removeEventListener("online", start);
    resources?.disconnect();
    slot.removeEventListener("load", onLoad, true);
    slot.removeEventListener("error", onError, true);
    const id = deliveryId();
    const ad = id && window.space?.planets[id];
    slot.remove();
    // Space keeps these measurements on timers after a client-side transition.
    if (ad) {
      window.clearInterval(ad.interval);
      window.clearInterval(ad.viewableInterval);
      window.clearInterval(ad.viewtimesInterval);
    }
  };
}
