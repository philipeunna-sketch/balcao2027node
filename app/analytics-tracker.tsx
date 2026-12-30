"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cookieCategoryEnabled } from "../lib/cookie-choice";
import { isMobileGa4Device, selectGa4Measurement, validGa4Measurement } from "../lib/ga4-tag";

function explicitSearchConsent() {
  try { return JSON.parse(localStorage.getItem("balcao-cookie-consent-v1") || "null")?.analytics === true; }
  catch { return false; }
}

function report(event: "pageview" | "heartbeat", path: string, pageviewId?: string) {
  return fetch("/api/analytics/collect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ event, path, pageviewId, searchConsent: explicitSearchConsent() }),
    keepalive: true,
  }).catch(() => undefined);
}

type AnalyticsWindow = Window & { dataLayer?:unknown[]; gtag?:(...args:unknown[])=>void; [key:`ga-disable-${string}`]:boolean|undefined };
const currentTag = () => document.querySelector<HTMLScriptElement>("script[data-balcao-gtag]");
const gaPublicPath = () => !/^\/(?:admin|comercial|lojista|minha-conta|entrar|cadastro|anunciar|editar-anuncio)(?:\/|$)/i.test(location.pathname);

function disableGoogleAnalytics(){
  const id=validGa4Measurement(currentTag()?.dataset.balcaoGtag);
  if(id)(window as unknown as AnalyticsWindow)[`ga-disable-${id}`]=true;
}
function startGoogleAnalytics(measurementId:string) {
  if(!measurementId||!gaPublicPath()||!cookieCategoryEnabled("analytics")){disableGoogleAnalytics();return;}
  const win=window as unknown as AnalyticsWindow;
  const existing=currentTag();
  if(existing){
    // Device selection is fixed for this document. A re-render, resize,
    // orientation or SPA navigation must not load/configure another property.
    const id=validGa4Measurement(existing.dataset.balcaoGtag);
    if(id)win[`ga-disable-${id}`]=id!==measurementId;
    return;
  }
  win[`ga-disable-${measurementId}`]=false;
  win.dataLayer??=[];
  win.gtag??=function(){win.dataLayer!.push(arguments);};
  win.gtag("js",new Date());
  // GA4's standard config and Enhanced Measurement handle page views. Do
  // not also issue manual page_view events; that would double-count history
  // navigation when Enhanced Measurement is enabled on the stream.
  win.gtag("config",measurementId,{anonymize_ip:true,allow_google_signals:false,allow_ad_personalization_signals:false});
  const script=document.createElement("script");
  script.async=true;
  script.dataset.balcaoGtag=measurementId;
  script.src=`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

export default function AnalyticsTracker({measurementId="",mobileMeasurementId="",desktopMeasurementId=""}:{measurementId?:string;mobileMeasurementId?:string;desktopMeasurementId?:string}) {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() || "";
  const counted = useRef<string | null>(null);
  const device = useRef<boolean|null>(null);
  useEffect(() => {
    if (!pathname) return;
    const path = location.pathname + location.search;
    if(device.current===null){
      const nav=navigator as Navigator & {userAgentData?:{mobile?:boolean}};
      const previousDevice=document.documentElement.dataset.balcaoGa4Device;
      device.current=previousDevice==="mobile"?true:previousDevice==="desktop"?false:isMobileGa4Device({mobileHint:nav.userAgentData?.mobile,userAgent:nav.userAgent,platform:nav.platform,maxTouchPoints:nav.maxTouchPoints,narrowViewport:window.matchMedia("(max-width: 767px)").matches});
      document.documentElement.dataset.balcaoGa4Device=device.current?"mobile":"desktop";
    }
    const selectedMeasurement=selectGa4Measurement({principal:measurementId,mobile:mobileMeasurementId,desktop:desktopMeasurementId},device.current);
    if (counted.current !== path) counted.current = null;
    let timer: number | undefined;
    const sync = () => {
      if (!cookieCategoryEnabled("analytics")) {
        disableGoogleAnalytics();
        window.clearInterval(timer);
        timer = undefined;
        return;
      }
      startGoogleAnalytics(selectedMeasurement);
      if (counted.current !== path) {
        counted.current = path;
        void report("pageview", path, window.crypto.randomUUID?.());
      }
      if (timer === undefined) {
        timer = window.setInterval(() => {
          if (document.visibilityState === "visible" && cookieCategoryEnabled("analytics")) void report("heartbeat", path);
        }, 60_000);
      }
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) { counted.current = null; sync(); }
    };
    sync();
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", sync);
    window.addEventListener("focus",sync);
    window.addEventListener("balcao-cookie-consent-updated",sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus",sync);
      window.removeEventListener("balcao-cookie-consent-updated",sync);
      if(!gaPublicPath()||!cookieCategoryEnabled("analytics"))disableGoogleAnalytics();
    };
  }, [measurementId,mobileMeasurementId,desktopMeasurementId,pathname,search]);
  return null;
}
