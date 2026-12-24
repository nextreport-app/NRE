import { expect,it } from "vitest";
import { answerCompass, compassFindings, guidedTopic } from "../model";
import { context } from "./fixture";
it("calculates source-local changes and never treats higher spend as a win",()=>{
 const findings=compassFindings(context());
 expect(findings[0]).toMatchObject({tone:"neutral",title:"Ad spend: $200.00"});
 expect(findings[1]).toMatchObject({tone:"attention"});expect(findings[1].evidence).toContain("50.0% lower");
 expect(findings[2]).toMatchObject({tone:"positive"});
});
it.each(["stale","partial","missing"] as const)("withholds advice from %s sources",status=>{
 const c=context();c.sources.forEach(s=>s.status=status);
 const answer=answerCompass(c,"overview");expect(answer.findings).toEqual([]);expect(answer.limitations[0]).toContain("No fresh, complete source");
});
it("preserves unknown counts, zero baselines and low-volume limits",()=>{
 const c=context();c.sources[0].metrics=[{label:"Unknown",current:null,previous:25},{label:"Zero baseline",current:40,previous:0},{label:"Website leads",current:0,previous:30,outcome:true}];
 const findings=compassFindings(c).filter(f=>f.sourceId==="meta");
 expect(findings).toHaveLength(2);expect(findings[0].evidence).toContain("not defined");expect(findings[1].evidence).toContain("zero denominator");expect(findings[0].tone).toBe("neutral");expect(findings[1].tone).toBe("attention");
 expect(JSON.stringify(findings)).not.toMatch(/NaN|Infinity/);
});
it("does not add channel outcomes or claim causal alignment across different dates",()=>{
 const c=context();c.sources[1].current!.endIso="2026-12-19";
 const answer=answerCompass(c,"overview");expect(answer.limitations.some(v=>v.includes("different dates"))).toBe(true);
 expect(answer.limitations.some(v=>v.includes("never added together"))).toBe(true);expect(answer.text).not.toContain("total leads");
});
it("returns honest answers to business forecasts and unsupported questions",()=>{
 expect(guidedTopic("Will my business profit grow next month?")).toBe("business");
 expect(answerCompass(context(),"business").text).toContain("cannot determine profitability");
 expect(guidedTopic("Write a poem")).toBeNull();
 expect(guidedTopic("Tell me more","attention")).toBe("attention");
});
it("filters highlights and concerns without claiming that no warnings means health",()=>{
 expect(answerCompass(context(),"highlights").findings.every(f=>f.tone==="positive")).toBe(true);
 const c=context();c.sources[0].metrics=[];
 expect(answerCompass(c,"attention").text).toContain("does not prove everything is healthy");
});

it.each([
  [3, 3, "Unchanged from the previous period."],
  [0, 0, "Unchanged from the previous period."],
  [10001, 10000, "Less than 0.1% higher"],
  [9999, 10000, "Less than 0.1% lower"],
  [1, 0, "previous value was zero"],
] as const)("describes %i versus %i without inventing a direction or precision", (current, previous, expected) => {
  const sample = context();
  sample.sources[0].metrics = [{ label: "Clicks", current, previous }];
  const [finding] = compassFindings(sample);
  expect(finding.evidence).toContain(expected);
  expect(finding.evidence).not.toMatch(/\b0\.0% (higher|lower)/);
  if (previous === 0) expect(finding.evidence).toContain("not defined");
  expect(finding.tone).toBe("neutral");
});
