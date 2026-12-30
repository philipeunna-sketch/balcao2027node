import {mountSpacePlacement, spacePlacements} from "./space-campaign-v2.js";

class BalcaoTopBanner extends HTMLElement {
  connectedCallback() {
    this.media = matchMedia("(max-width: 700px)");
    this.renderPlacement = () => {
      this.dispose?.();
      delete this.dataset.spaceFailed;
      const tag = this.media.matches ? spacePlacements.mobile : spacePlacements.desktop;
      this.dataset.spacePlacement = tag.width + "x" + tag.height;
      this.dispose = mountSpacePlacement(this, tag, () => { this.dataset.spaceFailed = "true"; });
    };
    this.restore = event => { if (event.persisted) this.renderPlacement(); };
    if (this.media.addEventListener) this.media.addEventListener("change", this.renderPlacement);
    else this.media.addListener(this.renderPlacement);
    window.addEventListener("pageshow", this.restore);
    this.renderPlacement();
  }

  disconnectedCallback() {
    if (this.media.removeEventListener) this.media.removeEventListener("change", this.renderPlacement);
    else this.media.removeListener(this.renderPlacement);
    window.removeEventListener("pageshow", this.restore);
    this.dispose?.();
  }
}

if (!customElements.get("balcao-top-banner")) customElements.define("balcao-top-banner", BalcaoTopBanner);
