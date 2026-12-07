import type { Draft } from "./RuleBuilder";

/** Plain text, with the parts a person would change written as [slots]. */
const EXAMPLES: { lead: string; sentence: string; draft: Draft }[] = [
  {
    lead: "Hedge a data print",
    sentence: "If [November core CPI] [resolves at 0.3%], then [cut my SOL long by 50%].",
    draft: { query: "Core CPI November", trigger: "resolves_yes", pct: 60, action: "reduce", symbol: "SOL", amount: 50 },
  },
  {
    lead: "Trade the odds, not the headline",
    sentence: "If [a Fed cut] [goes above 60%], then [open a $20 BTC long].",
    draft: { query: "Fed rate cut", trigger: "odds_above", pct: 60, action: "open_long", symbol: "BTC", amount: 20 },
  },
  {
    lead: "Watch one fire in five minutes",
    sentence: "If [the next BTC 5-minute round] [resolves Up], then [open a $10 BTC long].",
    draft: { query: "", trigger: "resolves_yes", pct: 60, action: "open_long", symbol: "BTC", amount: 10 },
  },
];

function Sentence({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[[^\]]+\])/).map((part, i) =>
        part.startsWith("[") ? <span key={i} className="mini-slot">{part.slice(1, -1)}</span> : part,
      )}
    </>
  );
}

export function Examples({ onUse }: { onUse: (d: Draft) => void }) {
  return (
    <section className="band examples" aria-labelledby="examples-h">
      <div className="wrap">
        <h2 id="examples-h">Three tripwires worth stealing</h2>
        <ul>
          {EXAMPLES.map((e) => (
            <li key={e.lead}>
              <button onClick={() => onUse(e.draft)}>
                <span className="lead">{e.lead}</span>
                <span className="example-sentence"><Sentence text={e.sentence} /></span>
                <span className="use">Start from this one</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
