import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StepIndicator } from "../ui/step-indicator";
vi.mock("@/components/site-theme-provider", () => ({ useSiteTheme: () => ({ locale: "en" }) }));
it("renders every progress destination as a button and identifies the current step", () => {
 const html=renderToStaticMarkup(<StepIndicator step={2} visitedSteps={new Set([1,2])} onNavigate={()=>{}} canNavigate={()=>true} flow="full"/>);
 expect(html.match(/<button/g)).toHaveLength(4);
 expect(html.match(/aria-current="step"/g)).toHaveLength(1);
 expect(html).not.toContain("disabled=");
});
it("disables destinations whose requirements are incomplete", () => {
 const html=renderToStaticMarkup(<StepIndicator step={1} visitedSteps={new Set([1])} onNavigate={()=>{}} canNavigate={step=>step===1} flow="full"/>);
 expect(html.match(/disabled=""/g)).toHaveLength(3);
 expect(html).toContain("Complete the required data in earlier screens first.");
});
it("omits metrics for content reports", () => {
 const html=renderToStaticMarkup(<StepIndicator step={2} visitedSteps={new Set([1,2])} onNavigate={()=>{}} canNavigate={()=>true} flow="full" contentReport/>);
 expect(html.match(/<button/g)).toHaveLength(3);
 expect(html).not.toContain(">Metrics<");
});
