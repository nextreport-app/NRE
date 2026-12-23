import { forEachConcurrent } from "@/lib/for-each-concurrent";
import { assertReportComplexity } from "@/lib/report-complexity";
import type { AiContext, ReportData } from "../nre/report-data";
import type { AiCopy } from "../pptx/fill-tags";
import { slideAiKey } from "../pptx/slide-keys";
import { AI_UNAVAILABLE_TEXT, callAI, type AiKeys } from "./client";
import {
  buildReportCommentary, cachedCommentaryAction, commentarySelectionPrompt,
  selectedCommentaryAction, shouldSelectCommentaryAction, commentaryBatchSelectionPrompt, selectedBatchCommentaryActions,
} from "./report-commentary";

function contextForSlide(slide: ReportData["campaignSlides"][number] | ReportData["adSetSlides"][number]): AiContext {
  return {...slide.ai,entityLabel:slide.kind === "campaign" ? "campaign" : slide.ai.entityLabel === "ad group" ? "ad group" : "ad set"};
}

/** Fresh and warmed reports use the same fact/action contract for every client. */
export function revalidateCachedInsights(data: ReportData, copy: ReadonlyMap<string,AiCopy>): Map<string,AiCopy> {
  return new Map([...data.campaignSlides,...data.adSetSlides].map(slide => {
    const key=slideAiKey(slide);
    const ctx=contextForSlide(slide);
    return [key,buildReportCommentary(ctx,data.platform,cachedCommentaryAction(copy.get(key),ctx,data.platform))];
  }));
}

export async function generateInsights(data: ReportData, keys: AiKeys): Promise<Map<string,AiCopy>> {
  assertReportComplexity(data);
  const slides = [...data.campaignSlides,...data.adSetSlides];
  const eligible = slides.filter(slide => shouldSelectCommentaryAction(contextForSlide(slide)));
  const choices = new Map<string, string>();
  const batches = Array.from({ length: Math.ceil(eligible.length / 8) }, (_, index) => eligible.slice(index * 8, index * 8 + 8));
  let unavailable = false;
  if (keys.anthropicApiKey || keys.groqApiKey || keys.geminiApiKey) {
    await forEachConcurrent(batches, 2, async batch => {
      if (unavailable) return;
      const contexts = batch.map(contextForSlide);
      try {
        const raw = await callAI(batch.length === 1 ? commentarySelectionPrompt(contexts[0], data.platform) : commentaryBatchSelectionPrompt(contexts, data.platform), keys);
        if (raw === AI_UNAVAILABLE_TEXT) { unavailable = true; return; }
        const actions = batch.length === 1
          ? new Map([[0, selectedCommentaryAction(raw, contexts[0])]])
          : selectedBatchCommentaryActions(raw, contexts);
        actions.forEach((action, index) => { if (action) choices.set(slideAiKey(batch[index]), action); });
      } catch {
        // Stop repeatedly contacting unavailable providers; factual copy remains available for every slide.
        unavailable = true;
      }
    });
  }
  return new Map(slides.map(slide => [slideAiKey(slide), buildReportCommentary(contextForSlide(slide), data.platform, choices.get(slideAiKey(slide)))]));
}
