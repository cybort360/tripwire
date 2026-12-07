import { HugeiconsIcon } from "@hugeicons/react";
import FlashIcon from "@hugeicons/core-free-icons/FlashIcon";
import Wallet01Icon from "@hugeicons/core-free-icons/Wallet01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import ArrowUpRight01Icon from "@hugeicons/core-free-icons/ArrowUpRight01Icon";
import Shield01Icon from "@hugeicons/core-free-icons/Shield01Icon";
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import BankIcon from "@hugeicons/core-free-icons/BankIcon";
import Bitcoin01Icon from "@hugeicons/core-free-icons/Bitcoin01Icon";
import Building03Icon from "@hugeicons/core-free-icons/Building03Icon";
import ChartLineData01Icon from "@hugeicons/core-free-icons/ChartLineData01Icon";
import Analytics01Icon from "@hugeicons/core-free-icons/Analytics01Icon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import RefreshIcon from "@hugeicons/core-free-icons/RefreshIcon";
import type { CSSProperties } from "react";

const icons = {
  close: Cancel01Icon,
  check: Tick02Icon,
  refresh: RefreshIcon,
  bolt: FlashIcon,
  wallet: Wallet01Icon,
  arrow: ArrowRight01Icon,
  shield: Shield01Icon,
  external: ArrowUpRight01Icon,
  chevron: ArrowDown01Icon,
  search: Search01Icon,
  bank: BankIcon,
  bitcoin: Bitcoin01Icon,
  company: Building03Icon,
  chart: ChartLineData01Icon,
  analytics: Analytics01Icon,
};
export type IconName = keyof typeof icons;

export function Icon({ name, style }: { name: IconName; style?: CSSProperties }) {
  return <HugeiconsIcon className="icon" icon={icons[name]} size={18} strokeWidth={1.7} style={style} aria-hidden="true" focusable="false" />;
}
