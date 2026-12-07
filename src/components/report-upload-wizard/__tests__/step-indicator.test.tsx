import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StepIndicator } from "../ui/step-indicator";
vi.mock("@/components/site-theme-provider", () => ({ useSiteTheme: () => ({ locale: "en" }) }));
it("renders every progress destination as a button and identifies the current step", () => {
 const html=renderToStaticMarkup(<StepIndicator step={2} visitedSteps={new Set([1,2,3,4])} onNavigate={()=>{}} canNavigate={()=>true} flow="full"/>);
 expect(html.match(/<button/g)).toHaveLength(4);
 expect(html.match(/aria-current="step"/g)).toHaveLength(1);
 expect(html).not.toContain("disabled=");
});
it("disables destinations whose requirements are incomplete", () => {
 const html=renderToStaticMarkup(<StepIndicator step={1} visitedSteps={new Set([1])} onNavigate={()=>{}} canNavigate={step=>step===1} flow="full"/>);
 expect(html.match(/disabled=""/g)).toHaveLength(3);
 expect(html).toContain("Use the Continue button at the bottom to reach this step.");
});
it("omits metrics for content reports", () => {
 const html=renderToStaticMarkup(<StepIndicator step={2} visitedSteps={new Set([1,2])} onNavigate={()=>{}} canNavigate={()=>true} flow="full" contentReport/>);
 expect(html.match(/<button/g)).toHaveLength(3);
 expect(html).not.toContain(">Metrics<");
});

it("keeps upcoming steps disabled even when their data is ready", () => {
 const html=renderToStaticMarkup(<StepIndicator step={2} visitedSteps={new Set([1,2])} onNavigate={()=>{}} canNavigate={()=>true} flow="full"/>);
 expect(html.match(/disabled=""/g)).toHaveLength(2);
});

it("preserves navigation requirements in the Blue Studio rail", () => {
 const html=renderToStaticMarkup(<StepIndicator variant="rail" step={2} visitedSteps={new Set([1,2])} onNavigate={()=>{}} canNavigate={()=>true} flow="full"/>);
 expect(html.match(/<button/g)).toHaveLength(4);
 expect(html.match(/disabled=""/g)).toHaveLength(2);
 expect(html.match(/data-state="complete"/g)).toHaveLength(1);
 expect(html.match(/aria-current="step"/g)).toHaveLength(1);
});
it("shows a three-step content rail and a read-only completed summary", () => {
 const html=renderToStaticMarkup(<StepIndicator variant="rail" complete step={4} visitedSteps={new Set([1,2,4])} onNavigate={()=>{}} canNavigate={()=>true} flow="full" contentReport/>);
 expect(html.match(/<button/g)).toHaveLength(3);
 expect(html.match(/disabled=""/g)).toHaveLength(3);
 expect(html.match(/data-state="complete"/g)).toHaveLength(3);
 expect(html).not.toContain(">Metrics<");
});
