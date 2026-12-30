"use client";

import { useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import "./project-settings-tabs.css";

export const PROJECT_SETTINGS_TABS = [
  { id: "appearance", label: "Identidade visual" },
  { id: "access", label: "Acesso e segurança" },
  { id: "communication", label: "Comunicação" },
  { id: "content", label: "Conteúdo e mídias" },
  { id: "integrations", label: "Integrações" },
  { id: "payments", label: "Pagamentos" },
  { id: "seo", label: "SEO e webmaster" },
] as const;
type TabId = typeof PROJECT_SETTINGS_TABS[number]["id"];

export default function ProjectSettingsTabs({ panels }: { panels: Record<TabId, ReactNode> }) {
  const [active, setActive] = useState<TabId>("appearance");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % PROJECT_SETTINGS_TABS.length; break;
      case "ArrowLeft": next = (index + PROJECT_SETTINGS_TABS.length - 1) % PROJECT_SETTINGS_TABS.length; break;
      case "Home": next = 0; break;
      case "End": next = PROJECT_SETTINGS_TABS.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const id = PROJECT_SETTINGS_TABS[next].id;
    setActive(id);
    tabRefs.current[id]?.focus();
  }
  return (
    <div className="project-settings">
      <div className="project-settings-tabs" role="tablist" aria-label="Configurações do projeto">
        {PROJECT_SETTINGS_TABS.map(({ id, label }, index) => (
          <button key={id} ref={node => { tabRefs.current[id] = node; }} id={`project-settings-tab-${id}`} type="button" role="tab"
            aria-controls={`project-settings-panel-${id}`} aria-selected={active === id} tabIndex={active === id ? 0 : -1}
            onClick={() => setActive(id)} onKeyDown={event => move(event, index)}>{label}</button>
        ))}
      </div>
      {PROJECT_SETTINGS_TABS.map(({ id }) => (
        <section key={id} id={`project-settings-panel-${id}`} role="tabpanel" aria-labelledby={`project-settings-tab-${id}`} hidden={active !== id} className="project-settings-panel">
          {panels[id]}
        </section>
      ))}
    </div>
  );
}
