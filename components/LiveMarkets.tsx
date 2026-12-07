import type { PickedMarket } from "./MarketPicker";

export interface Featured { marketId: string; title: string; yesProb: number; closesAt?: string | null; checkedAt?: string }
export interface LiveRound { marketId: string; title: string; closesAt: string; checkedAt?: string }

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const featuredToPicked = (m: Featured): PickedMarket => ({ marketId: m.marketId, title: m.title, hasOdds: true, yesProb: m.yesProb, closesAt: m.closesAt ?? undefined, checkedAt: m.checkedAt });
export const roundToPicked = (r: LiveRound): PickedMarket => ({ marketId: r.marketId, title: r.title, hasOdds: false, yesProb: null, shortRound: true, closesAt: r.closesAt, checkedAt: r.checkedAt });

/** Live Jupiter markets under the wire; each one swaps into the rule. */
export function LiveMarkets({ featured, round, activeId, onUse }: {
  featured: Featured[] | null;
  round: LiveRound | null;
  activeId: string | undefined;
  onUse: (m: PickedMarket) => void;
}) {
  return (
    <div className="live" aria-label="Other live markets on Jupiter">
      <p className="live-h">Suggested markets</p>
      {featured === null && <p className="field-help" role="status">Loading Jupiter markets…</p>}
      {featured?.length === 0 && !round && <p className="field-help">Suggestions unavailable. Search Jupiter in the market picker above.</p>}
      <ul>
        {round && (
          <li>
            <button aria-pressed={activeId === round.marketId} onClick={() => onUse(roundToPicked(round))}>
              <span className="t">{round.title}</span>
              <span className="v">settles {clock(round.closesAt)}</span>
            </button>
          </li>
        )}
        {featured === null && [0, 1, 2].map((i) => <li key={i} className="ghost" aria-hidden />)}
        {featured?.map((m) => (
          <li key={m.marketId}>
            <button aria-pressed={activeId === m.marketId} onClick={() => onUse(featuredToPicked(m))}>
              <span className="t">{m.title}</span>
              <span className="v">{Math.round(m.yesProb * 100)}% yes</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
