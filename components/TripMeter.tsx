import type { CSSProperties } from "react";
import type { TriggerKind } from "./RuleBuilder";

const pctOf = (p: number) => Math.round(p * 1000) / 10;
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const TICKS = Array.from({ length: 11 }, (_, i) => i * 10);

function Rail({ left, right, children }: { left: string; right: string; children?: React.ReactNode }) {
  return (
    <div className="meter-row">
      <span className="cap">{left}</span>
      <div className="rail">
        <div className="ticks" aria-hidden>
          {TICKS.map((t) => <span key={t} className={t === 50 ? "mid" : ""} style={{ left: `${t}%` }} />)}
        </div>
        {children}
      </div>
      <span className="cap">{right}</span>
    </div>
  );
}

const at = (x: number): CSSProperties => ({ left: `${x}%` });

/** The wire: slack until there's a market, then taut, showing today's odds against the line that trips it. */
export function TripMeter({ trigger, pct, yesProb, hasMarket, closesAt }: {
  trigger: TriggerKind;
  pct: number;
  yesProb: number | null;
  hasMarket: boolean;
  closesAt?: string;
}) {
  if (!hasMarket) {
    return (
      <div className="meter idle">
        <div className="meter-row">
          <span className="cap">0%</span>
          <svg className="slack" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden>
            <path d="M0 2 Q50 30 100 2" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="cap">100%</span>
        </div>
        <p className="readout">Pick a market and the wire pulls tight.</p>
      </div>
    );
  }

  const now = yesProb === null ? null : pctOf(yesProb);

  if (trigger === "resolves_yes" || trigger === "resolves_no") {
    const yes = trigger === "resolves_yes";
    return (
      <div className="meter settle">
        <Rail left="NO" right="YES">
          <div className="taut" />
          <div className={`stake ${yes ? "at-end" : "at-start"}`} style={at(yes ? 100 : 0)}><span>Fires on {yes ? "YES" : "NO"}</span></div>
          {now !== null && <div className="now" style={at(now)}><span>{Math.round(now)}%</span></div>}
        </Rail>
        <p className="readout">
          Waits for the result. Fires only if it resolves {yes ? "YES" : "NO"}; otherwise it disarms.
          {closesAt && <> Trading closes at <b>{clock(closesAt)}</b>, and the result lands about 20 seconds later.</>}
          {now !== null && <> The market puts YES at <b>{Math.round(now)}%</b> today.</>}
        </p>
      </div>
    );
  }

  const above = trigger === "odds_above";
  const line = Math.min(99, Math.max(1, pct || 0));
  const rounded = now === null ? null : Math.round(now);
  const tripped = now !== null && (above ? now > line : now < line);
  const lo = now === null ? line : Math.min(now, line);
  const span = now === null ? 0 : Math.abs(now - line);

  return (
    <div className={`meter odds ${tripped ? "tripped" : ""}`}>
      <Rail left="0%" right="100%">
        <div className="taut" />
        {now !== null && <div className="gap" style={{ left: `${lo}%`, width: `${span}%` }} />}
        <div className="stake" style={at(line)}><span>{above ? "Above" : "Below"} {line}%</span></div>
        {now !== null && <div className="now" style={at(now)}><span>{rounded}%</span></div>}
      </Rail>
      <p className="readout" aria-live="polite">
        {rounded === null && <>Reading the market&apos;s odds…</>}
        {rounded !== null && !tripped && (
          <>YES is at <b>{rounded}%</b>. It trips when it {above ? "goes above" : "drops below"} {line}%, <b>{Math.abs(line - rounded)} points</b> from here.</>
        )}
        {rounded !== null && tripped && (
          <>YES is at <b>{rounded}%</b>, already {above ? "above" : "below"} your line. Armed now, it fires once the odds hold there for 30 seconds.</>
        )}
      </p>
    </div>
  );
}
