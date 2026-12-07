import { describeAction } from "./client/describe";
import type { Action, RuleMode, Trigger } from "./types";

export function ruleSummary(title: string, trigger: Trigger, action: Action, symbol: string, mode: RuleMode) {
  const condition = trigger.kind === "resolves_yes" ? "resolves YES" : trigger.kind === "resolves_no" ? "resolves NO" : `YES odds ${trigger.kind === "odds_above" ? "exceed" : "fall below"} ${trigger.pct}% for 30 seconds`;
  const then = mode === "alert" ? "send an in-app alert" : `${mode === "practice" ? "simulate: " : ""}${describeAction(action, symbol)}`;
  return `When ${title} ${condition}, ${then}. Executes once.`;
}
