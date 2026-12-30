// Widths are deliberately shared by all cards so that the same optimized
// resource can be reused across the home, catalog and high-DPI displays.
export function imageVariant(source: string, format: "avif" | "webp", width?: number) {
  const w = width ? Math.min(Math.max(Math.round(width), 160), 1920) : undefined;
  if (source.startsWith("/api/media/")) {
    const url = new URL(source, "https://local.invalid");
    url.searchParams.set("format", format);
    if (w) url.searchParams.set("w", String(w));
    return url.pathname + url.search;
  }
  if (!/^https?:\/\//i.test(source)) return undefined;
  try {
    const url = new URL(source);
    if (url.hostname === "images.unsplash.com") {
      url.searchParams.delete("auto");
      url.searchParams.set("fm", format);
      url.searchParams.set("q", format === "avif" ? "66" : "74");
      if (w) url.searchParams.set("w", String(w));
      return url.toString();
    }
    return `/api/image?url=${encodeURIComponent(source)}&w=${w || 800}&format=${format}`;
  } catch { return undefined; }
}

export function responsiveImageSet(source: string, format: "avif" | "webp", widths: number[]) {
  return [...new Set(widths.filter(w => Number.isFinite(w) && w >= 160 && w <= 1920))]
    .sort((a, b) => a - b)
    .map(w => {
      const url = imageVariant(source, format, w);
      return url ? `${url} ${w}w` : "";
    }).filter(Boolean).join(", ") || undefined;
}
