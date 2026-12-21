import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({call:vi.fn(),keys:vi.fn()}));
vi.mock("@/lib/ai/client",()=>({callAI:m.call,aiKeysFromEnv:m.keys}));
import{compassTopic}from"../question";
beforeEach(()=>{vi.clearAllMocks();m.keys.mockReturnValue({anthropicApiKey:"test"});});
it("answers recognised questions without a provider call",async()=>{expect(await compassTopic("What needs attention?")).toEqual({topic:"attention",method:"guided"});expect(m.call).not.toHaveBeenCalled();});
it("accepts only a topic from AI, never generated numbers or advice",async()=>{
 m.call.mockResolvedValue('{"topic":"actions"}');expect(await compassTopic("Which lever matters?")).toEqual({topic:"actions",method:"AI-assisted"});
 m.call.mockResolvedValue('{"topic":"actions","claim":"Profit grew 90%"}');expect(await compassTopic("Which lever matters?")).toEqual({topic:"help",method:"guided"});
});
it("falls back safely on failure or missing keys",async()=>{m.call.mockRejectedValue(Error("Unavailable"));expect((await compassTopic("Unfamiliar request")).topic).toBe("help");m.keys.mockReturnValue({});expect((await compassTopic("Unfamiliar request")).method).toBe("guided");});
