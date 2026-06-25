import OpenAI from "openai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tripRequestSchema } from "@tripplanner/core/schemas";
import { getLLMProvider } from "../src/llm/factory";
import { GeminiProvider } from "../src/llm/geminiProvider";
import { OpenAIProvider } from "../src/llm/openAIProvider";

const request = tripRequestSchema.parse({ destination: "Paris", numberOfDays: 2 });

describe("LLM providers", () => {
  const originalProvider = process.env.LLM_PROVIDER;

  afterEach(() => {
    process.env.LLM_PROVIDER = originalProvider;
    vi.unstubAllGlobals();
  });

  it("selects OpenAI by default and Gemini explicitly", () => {
    delete process.env.LLM_PROVIDER;
    expect(getLLMProvider().providerName).toBe("openai");
    process.env.LLM_PROVIDER = "gemini";
    expect(getLLMProvider().providerName).toBe("gemini");
    process.env.LLM_PROVIDER = "mock";
    expect(getLLMProvider().providerName).toBe("mock");
  });

  it("returns an explicit missing-key error instead of falling back", async () => {
    await expect(new OpenAIProvider(undefined).createPlan(request)).rejects.toMatchObject({
      code: "MISSING_API_KEY"
    });
    await expect(new GeminiProvider(undefined).createPlan(request)).rejects.toMatchObject({
      code: "MISSING_API_KEY"
    });
  });

  it("rejects absent OpenAI structured output", async () => {
    const client = {
      responses: { parse: vi.fn().mockResolvedValue({ output_parsed: null }) }
    } as unknown as OpenAI;
    await expect(new OpenAIProvider("test", "gpt-test", client).createPlan(request)).rejects.toMatchObject({
      code: "STRUCTURED_OUTPUT_INVALID"
    });
  });

  it("rejects invalid Gemini JSON as an LLM failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "{not-json" }] } }]
    }), { status: 200 })));
    await expect(new GeminiProvider("test", "gemini-test").createPlan(request)).rejects.toMatchObject({
      code: "LLM_FAILURE"
    });
  });
});
