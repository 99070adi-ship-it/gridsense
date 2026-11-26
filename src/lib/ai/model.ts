import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export const aiConfigured = () => Boolean(process.env.NVIDIA_API_KEY);

export const chatModelId = () => process.env.AI_MODEL || "nvidia/nemotron-3.5-super-vl-120b-a12b";
const cheapModelId = () => process.env.AI_MODEL_CHEAP || "nvidia/nemotron-3.5-lightning-30b-a3b";

/** NVIDIA NIM speaks the OpenAI API. NVIDIA_BASE_URL points at a self-hosted NIM instead. */
const provider = () =>
  createOpenAICompatible({
    name: "nim",
    apiKey: process.env.NVIDIA_API_KEY,
    baseURL: process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1",
    includeUsage: true,
    // Sends the JSON schema with structured requests (used by column mapping).
    supportsStructuredOutputs: true,
  });

export const chatModel = () => provider()(chatModelId());
export const cheapModel = () => provider()(cheapModelId());
