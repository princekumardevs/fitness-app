/**
 * LLM usage tracking — in-memory + Mongoose persistence.
 * Records requests and tokens per provider per day.
 * Non-fatal: errors here never propagate to callers.
 */

import mongoose, { Schema, type Document } from 'mongoose';

// ─── Mongoose model ───────────────────────────────────────────────────────────

interface ILlmUsage extends Document {
  date: string; // YYYY-MM-DD in UTC
  provider: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  updatedAt: Date;
}

const LlmUsageSchema = new Schema<ILlmUsage>(
  {
    date: { type: String, required: true },
    provider: { type: String, required: true },
    requests: { type: Number, default: 0 },
    promptTokens: { type: Number, default: 0 },
    completionTokens: { type: Number, default: 0 },
  },
  { timestamps: true },
);

LlmUsageSchema.index({ date: 1, provider: 1 }, { unique: true });

export const LlmUsage =
  (mongoose.models['LlmUsage'] as mongoose.Model<ILlmUsage> | undefined) ??
  mongoose.model<ILlmUsage>('LlmUsage', LlmUsageSchema);

// ─── In-memory fast-path (avoids DB hit per token) ───────────────────────────

interface DayStats {
  requests: number;
  promptTokens: number;
  completionTokens: number;
}

const _inMemory: Map<string, DayStats> = new Map();

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

function memKey(date: string, provider: string): string {
  return `${date}:${provider}`;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Records one LLM call. Fire-and-forget from the LLM service.
 * Updates the in-memory counter immediately; persists to DB asynchronously.
 */
export async function recordLlmUsage(
  provider: string,
  requests: number,
  promptTokens: number,
  completionTokens: number,
): Promise<void> {
  const date = todayUTC();
  const key = memKey(date, provider);

  // Update in-memory
  const existing = _inMemory.get(key) ?? { requests: 0, promptTokens: 0, completionTokens: 0 };
  existing.requests += requests;
  existing.promptTokens += promptTokens;
  existing.completionTokens += completionTokens;
  _inMemory.set(key, existing);

  // Persist to Mongoose (upsert — non-fatal if DB is not ready)
  try {
    await LlmUsage.findOneAndUpdate(
      { date, provider },
      {
        $inc: { requests, promptTokens, completionTokens },
        $setOnInsert: { date, provider },
      },
      { upsert: true, returnDocument: 'after' },
    );
  } catch {
    // DB write failures are non-fatal — in-memory stats remain valid
  }
}

/**
 * Returns today's usage for all providers combined, with budget percentage.
 */
export async function getTodayUsage(
  dailyRequestBudget: number,
  dailyTokenBudget: number,
): Promise<{
  date: string;
  requests: number;
  totalTokens: number;
  requestBudgetPct: number;
  tokenBudgetPct: number;
  warning: string | null;
}> {
  const date = todayUTC();

  // Try DB first (most accurate across server restarts)
  let totalRequests = 0;
  let totalPrompt = 0;
  let totalCompletion = 0;

  try {
    const rows = await LlmUsage.find({ date });
    for (const row of rows) {
      totalRequests += row.requests;
      totalPrompt += row.promptTokens;
      totalCompletion += row.completionTokens;
    }
  } catch {
    // Fall back to in-memory if DB unavailable
    for (const [key, stats] of _inMemory.entries()) {
      if (key.startsWith(date)) {
        totalRequests += stats.requests;
        totalPrompt += stats.promptTokens;
        totalCompletion += stats.completionTokens;
      }
    }
  }

  const totalTokens = totalPrompt + totalCompletion;
  const requestBudgetPct =
    dailyRequestBudget > 0 ? Math.round((totalRequests / dailyRequestBudget) * 100) : 0;
  const tokenBudgetPct =
    dailyTokenBudget > 0 ? Math.round((totalTokens / dailyTokenBudget) * 100) : 0;

  const maxPct = Math.max(requestBudgetPct, tokenBudgetPct);
  let warning: string | null = null;
  if (maxPct >= 100) {
    warning = "You've reached today's estimated AI budget. Provider limits may differ.";
  } else if (maxPct >= 80) {
    warning = `You've used ${maxPct}% of today's AI budget. The coach may become unavailable soon.`;
  }

  return { date, requests: totalRequests, totalTokens, requestBudgetPct, tokenBudgetPct, warning };
}
