import { GeminiProvider } from "./geminiProvider";
import { MockLLMProvider } from "./mockProvider";
import { OpenAIProvider } from "./openAIProvider";
import { ILLMProvider } from "./types";

export const getLLMProvider = (): ILLMProvider => {
  const configured = (process.env.LLM_PROVIDER ?? "openai").toLowerCase();
  if (configured === "gemini") {
    return new GeminiProvider(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL ?? "gemini-3.5-flash");
  }
  if (configured === "mock") return new MockLLMProvider();
  return new OpenAIProvider(process.env.OPENAI_API_KEY, process.env.OPENAI_MODEL ?? "gpt-5.5");
};
