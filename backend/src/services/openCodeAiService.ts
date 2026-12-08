import { config } from '../config/environment';
import { AiProviderUsage } from '../types/index';

export type AiErrorCode =
  | 'AI_MISCONFIGURED'
  | 'AI_UNAUTHORIZED'
  | 'AI_MODEL_NOT_FOUND'
  | 'AI_RATE_LIMITED'
  | 'AI_TIMEOUT'
  | 'AI_UNAVAILABLE'
  | 'AI_MALFORMED_RESPONSE'
  | 'AI_ABORTED';

export class AiServiceError extends Error {
  public readonly code: AiErrorCode;
  public readonly statusCode: number;
  public readonly retryable: boolean;

  constructor(code: AiErrorCode, message: string, statusCode = 502, retryable = true) {
    super(message);
    this.name = 'AiServiceError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
    Object.setPrototypeOf(this, AiServiceError.prototype);
  }
}

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionOptions {
  messages: ChatCompletionMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  maxAttempts?: number;
  signal?: AbortSignal;
  enableThinking?: boolean;
}

export interface ChatCompletionResult {
  content: string;
  model: string;
  provider: string;
  usage: AiProviderUsage;
}

export interface StreamCompletionOptions extends ChatCompletionOptions {
  onDelta: (deltaText: string) => void;
}

/**
 * Sanitizes untrusted user text before embedding in prompts.
 * Truncates oversized inputs and neutralizes delimiter breakouts without altering user intent.
 */
export function sanitizeUserPrompt(input: string, maxLength = 8000): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/\u0000/g, '')
    .replace(/<\/?(system|assistant|developer|instructions?)>/gi, '[filtered-tag]')
    .trim()
    .slice(0, maxLength);
}

/**
 * Extracts a JSON payload from model output (handles optional markdown code fences).
 */
export function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstObj = candidate.indexOf('{');
  const firstArr = candidate.indexOf('[');
  let start = -1;
  let endChar = '}';

  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    start = firstObj;
    endChar = '}';
  } else if (firstArr !== -1) {
    start = firstArr;
    endChar = ']';
  }

  if (start === -1) return candidate;
  const lastEnd = candidate.lastIndexOf(endChar);
  if (lastEnd <= start) return candidate.slice(start);
  return candidate.slice(start, lastEnd + 1);
}

export class OpenCodeAiService {
  private getApiKey(): string {
    return (
      process.env.OPENCODE_API_KEY ||
      process.env.NVIDIA_API_KEY ||
      config.opencodeApiKey ||
      config.aiApiKey ||
      ''
    ).trim();
  }

  private getBaseUrl(): string {
    return (
      process.env.OPENCODE_BASE_URL ||
      config.opencodeBaseUrl ||
      'https://integrate.api.nvidia.com/v1'
    )
      .trim()
      .replace(/\/+$/, '');
  }

  public getPrimaryModel(): string {
    return (
      process.env.OPENCODE_MODEL ||
      config.opencodeModel ||
      'nvidia/nemotron-3.5-super-vl-120b-a12b'
    ).trim();
  }

  public getFastModel(): string {
    return (
      process.env.OPENCODE_FAST_MODEL ||
      config.opencodeFastModel ||
      'nvidia/nemotron-3.5-lightning-30b-a3b'
    ).trim();
  }

  public getProviderName(): string {
    return (process.env.AI_PROVIDER || config.aiProvider || 'opencode').trim();
  }

  public isConfigured(): boolean {
    return Boolean(this.getApiKey() && this.getBaseUrl());
  }

  private buildRequestExtras(model: string, enableThinking?: boolean): Record<string, any> {
    const lower = model.toLowerCase();
    if (lower.includes('nemotron')) {
      return {
        chat_template_kwargs: { enable_thinking: Boolean(enableThinking) },
      };
    }
    if (lower.includes('mistral-large-4')) {
      return {
        reasoning_effort: enableThinking ? 'medium' : 'low',
      };
    }
    return {};
  }

  private assertConfigured(): { apiKey: string; baseUrl: string } {
    const apiKey = this.getApiKey();
    const baseUrl = this.getBaseUrl();
    if (!apiKey || !baseUrl) {
      throw new AiServiceError(
        'AI_MISCONFIGURED',
        'OpenCode AI provider credentials (OPENCODE_API_KEY / OPENCODE_BASE_URL) are not configured on the server.',
        503,
        false
      );
    }
    return { apiKey, baseUrl };
  }

  private mapHttpFailure(status: number, bodyText: string, model: string): AiServiceError {
    let detail = '';
    try {
      const parsed = JSON.parse(bodyText);
      detail = parsed?.error?.message || parsed?.detail || parsed?.message || '';
    } catch {
      detail = bodyText.slice(0, 200);
    }

    if (status === 401 || status === 403) {
      return new AiServiceError(
        'AI_UNAUTHORIZED',
        'AI provider authentication failed. Please verify the server-side OpenCode API key.',
        502,
        false
      );
    }
    if (status === 404) {
      return new AiServiceError(
        'AI_MODEL_NOT_FOUND',
        `Configured AI model "${model}" was not found or is unsupported by the provider endpoint.`,
        502,
        false
      );
    }
    if (status === 429) {
      return new AiServiceError(
        'AI_RATE_LIMITED',
        'The AI provider is currently rate-limiting requests. Please retry shortly.',
        429,
        true
      );
    }
    if (status >= 500) {
      return new AiServiceError(
        'AI_UNAVAILABLE',
        `AI provider service error (HTTP ${status})${detail ? `: ${detail}` : ''}`,
        503,
        true
      );
    }
    return new AiServiceError(
      'AI_UNAVAILABLE',
      `AI provider rejected the request (HTTP ${status})${detail ? `: ${detail}` : ''}`,
      502,
      false
    );
  }

  private createCombinedAbortSignal(timeoutMs: number, externalSignal?: AbortSignal): {
    signal: AbortSignal;
    cleanup: () => void;
    didTimeout: () => boolean;
  } {
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    return {
      signal: controller.signal,
      didTimeout: () => timedOut,
      cleanup: () => {
        clearTimeout(timer);
        if (externalSignal) {
          externalSignal.removeEventListener('abort', onExternalAbort);
        }
      },
    };
  }

  public async chatCompletion(options: ChatCompletionOptions): Promise<ChatCompletionResult> {
    const { apiKey, baseUrl } = this.assertConfigured();
    const model = (options.model || this.getPrimaryModel()).trim();
    const provider = this.getProviderName();
    const timeoutMs = options.timeoutMs || config.opencodeTimeoutMs || 45000;
    const maxAttempts = Math.max(1, options.maxAttempts ?? 2);

    let lastError: AiServiceError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const start = Date.now();
      const abortControl = this.createCombinedAbortSignal(timeoutMs, options.signal);

      try {
        const payload = {
          model,
          messages: options.messages,
          temperature: options.temperature ?? 0.35,
          max_tokens: options.maxTokens ?? 2400,
          stream: false,
          ...this.buildRequestExtras(model, options.enableThinking),
        };

        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: abortControl.signal,
        });

        const rawText = await res.text();
        if (!res.ok) {
          const err = this.mapHttpFailure(res.status, rawText, model);
          if (err.retryable && attempt < maxAttempts) {
            lastError = err;
            await new Promise((r) => setTimeout(r, 700 * attempt));
            continue;
          }
          throw err;
        }

        const data = JSON.parse(rawText);
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
          throw new AiServiceError(
            'AI_MALFORMED_RESPONSE',
            'The AI provider returned an empty response.',
            502,
            true
          );
        }

        const latencyMs = Date.now() - start;
        return {
          content: content.trim(),
          model: data?.model || model,
          provider,
          usage: {
            promptTokens: data?.usage?.prompt_tokens || 0,
            completionTokens: data?.usage?.completion_tokens || 0,
            totalTokens: data?.usage?.total_tokens || 0,
            latencyMs,
            model: data?.model || model,
            provider,
          },
        };
      } catch (err: any) {
        if (err instanceof AiServiceError) {
          if (err.retryable && attempt < maxAttempts) {
            lastError = err;
            await new Promise((r) => setTimeout(r, 700 * attempt));
            continue;
          }
          throw err;
        }
        if (err?.name === 'AbortError') {
          if (options.signal?.aborted) {
            throw new AiServiceError('AI_ABORTED', 'AI request was cancelled by the user.', 499, false);
          }
          const timeoutErr = new AiServiceError(
            'AI_TIMEOUT',
            `AI provider request timed out after ${Math.round(timeoutMs / 1000)}s.`,
            504,
            true
          );
          if (attempt < maxAttempts) {
            lastError = timeoutErr;
            continue;
          }
          throw timeoutErr;
        }
        const netErr = new AiServiceError(
          'AI_UNAVAILABLE',
          `Unable to reach OpenCode AI provider (${err?.message || 'network error'}).`,
          503,
          true
        );
        if (attempt < maxAttempts) {
          lastError = netErr;
          await new Promise((r) => setTimeout(r, 700 * attempt));
          continue;
        }
        throw netErr;
      } finally {
        abortControl.cleanup();
      }
    }

    throw lastError || new AiServiceError('AI_UNAVAILABLE', 'AI request failed.', 503, true);
  }

  public async streamChatCompletion(options: StreamCompletionOptions): Promise<ChatCompletionResult> {
    const { apiKey, baseUrl } = this.assertConfigured();
    const model = (options.model || this.getFastModel()).trim();
    const provider = this.getProviderName();
    const timeoutMs = options.timeoutMs || config.opencodeTimeoutMs || 45000;
    const start = Date.now();
    const abortControl = this.createCombinedAbortSignal(timeoutMs, options.signal);

    try {
      const payload = {
        model,
        messages: options.messages,
        temperature: options.temperature ?? 0.5,
        max_tokens: options.maxTokens ?? 1800,
        stream: true,
        ...this.buildRequestExtras(model, options.enableThinking),
      };

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: abortControl.signal,
      });

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        throw this.mapHttpFailure(res.status, bodyText, model);
      }

      if (!res.body) {
        throw new AiServiceError('AI_UNAVAILABLE', 'Streaming response body was unavailable from provider.', 502, true);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullContent = '';
      let usageData: any = null;
      let resolvedModel = model;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data:')) continue;
          const dataPart = trimmed.slice(5).trim();
          if (dataPart === '[DONE]') continue;

          try {
            const chunk = JSON.parse(dataPart);
            if (chunk?.model) resolvedModel = chunk.model;
            if (chunk?.usage) usageData = chunk.usage;
            const delta = chunk?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              fullContent += delta;
              options.onDelta(delta);
            }
          } catch {
            // Ignore partial or keepalive SSE comments
          }
        }
      }

      if (!fullContent.trim()) {
        throw new AiServiceError('AI_MALFORMED_RESPONSE', 'Streaming completed with empty AI content.', 502, true);
      }

      const latencyMs = Date.now() - start;
      return {
        content: fullContent.trim(),
        model: resolvedModel,
        provider,
        usage: {
          promptTokens: usageData?.prompt_tokens || 0,
          completionTokens: usageData?.completion_tokens || 0,
          totalTokens: usageData?.total_tokens || 0,
          latencyMs,
          model: resolvedModel,
          provider,
        },
      };
    } catch (err: any) {
      if (err instanceof AiServiceError) throw err;
      if (err?.name === 'AbortError') {
        if (options.signal?.aborted) {
          throw new AiServiceError('AI_ABORTED', 'Streaming cancelled by user.', 499, false);
        }
        throw new AiServiceError('AI_TIMEOUT', `Streaming request timed out after ${Math.round(timeoutMs / 1000)}s.`, 504, true);
      }
      throw new AiServiceError(
        'AI_UNAVAILABLE',
        `Streaming connection failed (${err?.message || 'network error'}).`,
        503,
        true
      );
    } finally {
      abortControl.cleanup();
    }
  }

  public async structuredJson<T>(params: {
    systemPrompt: string;
    userPrompt: string;
    validate: (raw: unknown) => T;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
  }): Promise<{ data: T; usage: AiProviderUsage; model: string; provider: string }> {
    const messages: ChatCompletionMessage[] = [
      {
        role: 'system',
        content: `${params.systemPrompt}\n\nCRITICAL OUTPUT CONTRACT: Respond with strictly valid JSON matching the requested schema. Do NOT include markdown fences, preamble, or trailing commentary.`,
      },
      { role: 'user', content: params.userPrompt },
    ];

    const startedAt = Date.now();
    const overallBudgetMs = params.timeoutMs || config.opencodeTimeoutMs || 45000;

    const first = await this.chatCompletion({
      messages,
      model: params.model,
      temperature: params.temperature ?? 0.25,
      maxTokens: params.maxTokens ?? 3200,
      timeoutMs: overallBudgetMs,
      maxAttempts: 1,
      signal: params.signal,
    });

    try {
      const parsed = JSON.parse(extractJsonString(first.content));
      const validated = params.validate(parsed);
      return {
        data: validated,
        usage: first.usage,
        model: first.model,
        provider: first.provider,
      };
    } catch (firstErr: any) {
      const elapsedMs = Date.now() - startedAt;
      const remainingMs = overallBudgetMs - elapsedMs;
      if (remainingMs < 10000) {
        throw new AiServiceError(
          'AI_MALFORMED_RESPONSE',
          `AI response failed structured validation: ${firstErr?.message || 'Invalid JSON format'}`,
          502,
          true
        );
      }

      // Controlled single repair attempt bounded strictly inside the remaining timeout budget
      const repair = await this.chatCompletion({
        messages: [
          ...messages,
          { role: 'assistant', content: first.content.slice(0, 4000) },
          {
            role: 'user',
            content: `Your previous JSON failed validation with error: ${firstErr?.message || 'Invalid JSON'}. Return ONLY the corrected valid JSON object conforming strictly to every required field and type.`,
          },
        ],
        model: params.model,
        temperature: 0.15,
        maxTokens: params.maxTokens ?? 3200,
        timeoutMs: remainingMs,
        maxAttempts: 1,
        signal: params.signal,
      });

      try {
        const parsedRepair = JSON.parse(extractJsonString(repair.content));
        const validatedRepair = params.validate(parsedRepair);
        return {
          data: validatedRepair,
          usage: {
            promptTokens: first.usage.promptTokens + repair.usage.promptTokens,
            completionTokens: first.usage.completionTokens + repair.usage.completionTokens,
            totalTokens: first.usage.totalTokens + repair.usage.totalTokens,
            latencyMs: first.usage.latencyMs + repair.usage.latencyMs,
            model: repair.model,
            provider: repair.provider,
          },
          model: repair.model,
          provider: repair.provider,
        };
      } catch (repairErr: any) {
        throw new AiServiceError(
          'AI_MALFORMED_RESPONSE',
          `AI response failed structured validation: ${repairErr?.message || 'Invalid JSON format'}`,
          502,
          true
        );
      }
    }
  }

  public async checkHealth(): Promise<{
    configured: boolean;
    reachable: boolean;
    provider: string;
    baseUrl: string;
    primaryModel: string;
    fastModel: string;
    availableModelsCount?: number;
    error?: string;
  }> {
    const provider = this.getProviderName();
    const baseUrl = this.getBaseUrl();
    const primaryModel = this.getPrimaryModel();
    const fastModel = this.getFastModel();
    const apiKey = this.getApiKey();

    if (!apiKey || !baseUrl) {
      return {
        configured: false,
        reachable: false,
        provider,
        baseUrl,
        primaryModel,
        fastModel,
        error: 'OPENCODE_API_KEY or OPENCODE_BASE_URL missing.',
      };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${baseUrl}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        return {
          configured: true,
          reachable: false,
          provider,
          baseUrl,
          primaryModel,
          fastModel,
          error: `HTTP ${res.status}`,
        };
      }
      const data = await res.json();
      return {
        configured: true,
        reachable: true,
        provider,
        baseUrl,
        primaryModel,
        fastModel,
        availableModelsCount: Array.isArray(data?.data) ? data.data.length : undefined,
      };
    } catch (err: any) {
      return {
        configured: true,
        reachable: false,
        provider,
        baseUrl,
        primaryModel,
        fastModel,
        error: err?.message || 'Connection failed',
      };
    }
  }
}

export const openCodeAiService = new OpenCodeAiService();
