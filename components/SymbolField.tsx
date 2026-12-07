"use client";

import { Autocomplete } from "@base-ui/react/autocomplete";
import { useOverlayContainer } from "@/lib/client/overlay-container";
import { Icon } from "./Icon";

const symbols = ["SOL", "BTC", "ETH", "SPY", "QQQ", "NVDA", "TSLA", "AAPL"];
export function SymbolField({ value, onValueChange, disabled = false }: { value: string; onValueChange: (value: string) => void; disabled?: boolean }) {
  const container = useOverlayContainer();
  return <Autocomplete.Root items={symbols} value={value} onValueChange={(text, details) => { if (details.reason !== "escape-key") onValueChange(text.toUpperCase()); }} disabled={disabled} filter={(item, query) => symbols.includes(query.toUpperCase()) || item.includes(query.toUpperCase())}>
    <Autocomplete.InputGroup className="symbol-input-group"><Autocomplete.Input id="phoenix-symbol" aria-label="Phoenix market" className="field symbol-input" required pattern="[A-Za-z0-9]{1,12}" maxLength={12} autoComplete="off" spellCheck={false}/><Autocomplete.Trigger className="symbol-trigger" aria-label="Show Phoenix markets"><Icon name="chevron"/></Autocomplete.Trigger></Autocomplete.InputGroup>
    <Autocomplete.Portal container={container}><Autocomplete.Positioner className="dropdown-positioner" sideOffset={6} align="start" collisionPadding={12} positionMethod="fixed"><Autocomplete.Popup className="dropdown-popup symbol-popup"><div className="dropdown-heading">Phoenix markets</div><Autocomplete.Empty className="dropdown-empty">No suggested symbol matches. Your custom symbol will be checked when you arm the rule.</Autocomplete.Empty><Autocomplete.List className="dropdown-list">{(symbol: string) => <Autocomplete.Item key={symbol} value={symbol} className="dropdown-option"><span>{symbol}</span>{symbol === value && <span className="dropdown-check"><Icon name="check"/></span>}</Autocomplete.Item>}</Autocomplete.List><p className="dropdown-footnote">Choose a suggestion or enter another Phoenix symbol.</p></Autocomplete.Popup></Autocomplete.Positioner></Autocomplete.Portal>
  </Autocomplete.Root>;
}
