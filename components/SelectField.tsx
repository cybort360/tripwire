"use client";

import { Select } from "@base-ui/react/select";
import { useOverlayContainer } from "@/lib/client/overlay-container";
import { Icon } from "./Icon";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}
export function SelectField({ id, label, value, options, onValueChange, disabled = false }: { id: string; label: string; value: string; options: SelectOption[]; onValueChange: (value: string) => void; disabled?: boolean }) {
  const container = useOverlayContainer();
  return <Select.Root value={value} onValueChange={next => { if (next !== null) onValueChange(next); }} items={options} disabled={disabled}>
    <Select.Trigger id={id} className="field select-trigger" aria-label={label}><Select.Value className="select-value"/><Select.Icon className="select-chevron"><Icon name="chevron"/></Select.Icon></Select.Trigger>
    <Select.Portal container={container}><Select.Positioner className="dropdown-positioner" sideOffset={6} align="start" alignItemWithTrigger={false} collisionPadding={12} positionMethod="fixed"><Select.Popup className="dropdown-popup"><Select.List className="dropdown-list">{options.map(option => <Select.Item key={option.value} className="dropdown-option" value={option.value} disabled={option.disabled}><div className="dropdown-option-copy"><Select.ItemText>{option.label}</Select.ItemText>{option.description && <span className="dropdown-description">{option.description}</span>}</div><Select.ItemIndicator className="dropdown-check"><Icon name="check"/></Select.ItemIndicator></Select.Item>)}</Select.List></Select.Popup></Select.Positioner></Select.Portal>
  </Select.Root>;
}
