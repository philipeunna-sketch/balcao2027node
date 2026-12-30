type Category = "analytics" | "marketing";

export function cookieCategoryEnabled(category: Category): boolean {
  try {
    const previous = JSON.parse(localStorage.getItem("balcao-cookie-consent-v1") || "null");
    return previous?.[category] !== false;
  } catch {
    return true;
  }
}
