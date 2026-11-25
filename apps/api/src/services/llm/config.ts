/**
 * LLM configuration — reads env vars, validates model IDs against live list at startup.
 * Never prints secret keys.
 */

export interface LlmConfig {
  primaryProvider: 'groq' | 'gemini';
  fallbackProvider: 'groq' | 'gemini' | 'none';
  groq: {
    apiKey: string;
    modelChat: string;
    modelParser: string;
    baseUrl: string;
  };
  gemini: {
    apiKey: string;
    model: string;
  };
  dailyRequestBudget: number;
  dailyTokenBudget: number;
}

/** Parse and return config from process.env */
export function readLlmConfig(): LlmConfig {
  const primary = (process.env['LLM_PROVIDER_PRIMARY'] ?? 'groq') as 'groq' | 'gemini';
  const fallback = (process.env['LLM_PROVIDER_FALLBACK'] ?? 'gemini') as 'groq' | 'gemini' | 'none';

  return {
    primaryProvider: primary,
    fallbackProvider: fallback,
    groq: {
      apiKey: process.env['GROQ_API_KEY'] ?? '',
      modelChat: process.env['GROQ_MODEL_CHAT'] ?? 'llama-3.3-70b-versatile',
      modelParser: process.env['GROQ_MODEL_PARSER'] ?? 'llama-3.1-8b-instant',
      baseUrl: 'https://api.groq.com/openai/v1',
    },
    gemini: {
      apiKey: process.env['GEMINI_API_KEY'] ?? '',
      model: process.env['GEMINI_MODEL'] ?? 'gemini-2.5-flash',
    },
    dailyRequestBudget: parseInt(process.env['LLM_DAILY_REQUEST_BUDGET'] ?? '200', 10),
    dailyTokenBudget: parseInt(process.env['LLM_DAILY_TOKEN_BUDGET'] ?? '50000', 10),
  };
}

/**
 * Verifies model IDs against the live Groq /models list at startup.
 * Logs a warning (not an error) for unknown model IDs — service still starts.
 * Never logs the API key.
 */
export async function verifyGroqModels(config: LlmConfig): Promise<void> {
  if (!config.groq.apiKey) {
    console.warn(
      '[LLM] GROQ_API_KEY is not set — Groq provider will be unavailable; falling back to Gemini.',
    );
    return;
  }

  const modelsToCheck = [config.groq.modelChat, config.groq.modelParser];
  let available: string[] = [];

  try {
    const res = await fetch(`${config.groq.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${config.groq.apiKey}` },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.warn(
        `[LLM] Could not fetch Groq model list (HTTP ${res.status}) — skipping startup verification.`,
      );
      return;
    }

    const body = (await res.json()) as { data: Array<{ id: string }> };
    available = body.data.map((m) => m.id);
  } catch {
    console.warn('[LLM] Could not reach Groq models endpoint at startup — skipping verification.');
    return;
  }

  for (const modelId of modelsToCheck) {
    if (available.includes(modelId)) {
      console.info(`[LLM] ✅ Groq model "${modelId}" confirmed in live models list.`);
    } else {
      console.warn(
        `[LLM] ⚠️  Groq model "${modelId}" NOT found in live models list. ` +
          `Available models: ${available.slice(0, 8).join(', ')}${available.length > 8 ? ' ...' : ''}. ` +
          `Set GROQ_MODEL_CHAT / GROQ_MODEL_PARSER env vars to override.`,
      );
    }
  }
}
