"use client";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { OverlayContainer } from "@/lib/client/overlay-container";
import { Icon } from "./Icon";

const desktopQuery = "(min-width: 901px)";
function subscribe(callback: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
export function RuleTicket({ open, onDismiss, children }: { open: boolean; onDismiss: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const desktop = useSyncExternalStore(subscribe, () => window.matchMedia(desktopQuery).matches, () => true);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (desktop) {
      if (dialog.matches(":modal")) dialog.close();
      if (!dialog.open) dialog.open = true;
    } else if (open) {
      if (dialog.open && !dialog.matches(":modal")) dialog.close();
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) dialog.close();
  }, [desktop, open]);
  return <dialog ref={ref} className="rule-ticket panel" id="rule-ticket" aria-labelledby="rule-ticket-title" onCancel={e => { e.preventDefault(); onDismiss(); }} onClose={() => { if (!desktop && !ref.current?.open) onDismiss(); }}>
    <div className="ticket-heading"><div><h2 id="rule-ticket-title">Create a rule</h2><span className="one-shot"><Icon name="bolt"/>Executes once</span></div><button type="button" className="quiet ticket-close" aria-label="Close rule editor" onClick={onDismiss}><Icon name="close"/></button></div>
    <OverlayContainer.Provider value={ref}>{children}</OverlayContainer.Provider>
  </dialog>;
}
