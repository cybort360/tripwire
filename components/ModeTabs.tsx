"use client";
import { useRef } from "react";
import type { RuleMode } from "@/lib/types";

const modes: { value: RuleMode; label: string }[] = [{ value: "practice", label: "Practice" }, { value: "alert", label: "Alerts" }, { value: "live", label: "Live" }];
export function ModeTabs({ value, onChange }: { value: RuleMode; onChange: (mode: RuleMode) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return <div className="mode-tabs" role="tablist" aria-label="Rule mode">{modes.map((mode, index) => <button key={mode.value} ref={el => { refs.current[index] = el; }} id={`mode-${mode.value}`} type="button" role="tab" aria-controls="mode-content" aria-selected={value === mode.value} tabIndex={value === mode.value ? 0 : -1} onClick={() => onChange(mode.value)} onKeyDown={e => {
    const next = e.key === "ArrowRight" ? (index + 1) % modes.length : e.key === "ArrowLeft" ? (index + modes.length - 1) % modes.length : e.key === "Home" ? 0 : e.key === "End" ? modes.length - 1 : null;
    if (next === null) return;
    e.preventDefault(); onChange(modes[next].value); refs.current[next]?.focus();
  }}>{mode.label}</button>)}</div>;
}
