"use client";

import {useEffect, useRef} from "react";
import {usePathname} from "next/navigation";
import {mountSpacePlacement, type SpacePlacement} from "../lib/space-placement";

export default function SpaceBanner({tag, onFailure}: {tag: SpacePlacement; onFailure?: () => void}) {
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const failure = useRef(onFailure);
  useEffect(() => { failure.current = onFailure; }, [onFailure]);

  useEffect(() => {
    const host = ref.current;
    if (!host || !pathname) return;
    const mount = () => {
      delete host.dataset.spaceFailed;
      return mountSpacePlacement(host, tag, () => {
        host.dataset.spaceFailed = "true";
        failure.current?.();
      });
    };
    let dispose = mount();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) { dispose(); dispose = mount(); }
    };
    window.addEventListener("pageshow", restore);
    return () => { window.removeEventListener("pageshow", restore); dispose(); };
  }, [tag, pathname]);

  return <div ref={ref} data-space-placement={tag.width + "x" + tag.height}
    style={{maxWidth:"100%", width:tag.width, minHeight:tag.height, marginInline:"auto"}} />;
}
