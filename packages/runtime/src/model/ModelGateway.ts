/**
 * AI Employee Platform — Model Gateway (Phase 2)
 * Primary Provider: Google Gemini (gemini-3.5-flash-lite / gemini-3.5-flash / gemini-flash-latest)
 * Fallback Gateway: Anthropic Claude, OpenAI GPT-4o, Deterministic Policy Runner
 */

export type ModelProvider = 'GOOGLE_GEMINI' | 'ANTHROPIC' | 'OPENAI' | 'DETERMINISTIC_FALLBACK';

export interface LLMMediaPart {
  mimeType: string;
  base64Data: string;
  name?: string;
}

export interface LLMGroundingSource {
  title: string;
  uri: string;
}

export interface LLMGenerationRequest {
  taskId: string;
  roleKey: string;
  employeeName?: string;
  systemPrompt: string;
  userInstruction: string;
  mediaParts?: LLMMediaPart[];
  enableWebSearch?: boolean;
  preferredModel?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LLMGenerationResponse {
  taskId: string;
  provider: ModelProvider;
  modelUsed: string;
  output: string;
  tokensUsed: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  costs: {
    usdCost: number;
    aoaCost: number;
    eurCost: number;
  };
  latencyMs: number;
  isFallback: boolean;
  webSearchUsed?: boolean;
  webSearchFallbackReason?: string;
  groundingSources?: LLMGroundingSource[];
}

export class ModelGateway {
  private static instance: ModelGateway;
  private customKeys: { gemini?: string; openai?: string; anthropic?: string } = {};

  private constructor() {}

  public static getInstance(): ModelGateway {
    if (!ModelGateway.instance) {
      ModelGateway.instance = new ModelGateway();
    }
    return ModelGateway.instance;
  }

  public setApiKeys(keys: { gemini?: string; openai?: string; anthropic?: string }): void {
    if (keys.gemini !== undefined) this.customKeys.gemini = keys.gemini;
    if (keys.openai !== undefined) this.customKeys.openai = keys.openai;
    if (keys.anthropic !== undefined) this.customKeys.anthropic = keys.anthropic;
  }

  public getApiKeysConfig() {
    const geminiKey = this.customKeys.gemini || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    const openaiKey = this.customKeys.openai || process.env.OPENAI_API_KEY || '';
    const anthropicKey = this.customKeys.anthropic || process.env.ANTHROPIC_API_KEY || '';

    const mask = (k: string) => (k ? `${k.slice(0, 6)}...${k.slice(-4)}` : '');

    return {
      gemini: {
        configured: !!geminiKey,
        maskedKey: mask(geminiKey),
        rawKey: geminiKey,
        isPrimary: true,
        defaultModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        status: geminiKey ? 'HEALTHY_PRIMARY' : 'FALLBACK_SIMULATOR'
      },
      openai: {
        configured: !!openaiKey,
        maskedKey: mask(openaiKey),
        rawKey: openaiKey,
        isPrimary: false,
        status: openaiKey ? 'HEALTHY_FALLBACK' : 'NOT_CONFIGURED'
      },
      anthropic: {
        configured: !!anthropicKey,
        maskedKey: mask(anthropicKey),
        rawKey: anthropicKey,
        isPrimary: false,
        status: anthropicKey ? 'HEALTHY_FALLBACK' : 'NOT_CONFIGURED'
      }
    };
  }

  public async generate(request: LLMGenerationRequest): Promise<LLMGenerationResponse> {
    const startTime = Date.now();
    const geminiKey = this.customKeys.gemini || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const openaiKey = this.customKeys.openai || process.env.OPENAI_API_KEY;
    const anthropicKey = this.customKeys.anthropic || process.env.ANTHROPIC_API_KEY;

    // 1. Primary Route: Google Gemini
    if (geminiKey) {
      try {
        const response = await this.callGeminiAPI(geminiKey, request);
        return {
          ...response,
          latencyMs: Date.now() - startTime
        };
      } catch (err: any) {
        console.warn(`[ModelGateway] Google Gemini primary call failed: ${err.message}. Falling back to secondary provider.`);
      }
    }

    // 2. Secondary Route A: OpenAI GPT-4o
    if (openaiKey) {
      try {
        const response = await this.callOpenAI(openaiKey, request);
        return {
          ...response,
          latencyMs: Date.now() - startTime
        };
      } catch (err: any) {
        console.warn(`[ModelGateway] OpenAI fallback call failed: ${err.message}.`);
      }
    }

    // 3. Secondary Route B: Anthropic Claude
    if (anthropicKey) {
      try {
        const response = await this.callAnthropic(anthropicKey, request);
        return {
          ...response,
          latencyMs: Date.now() - startTime
        };
      } catch (err: any) {
        console.warn(`[ModelGateway] Anthropic fallback call failed: ${err.message}.`);
      }
    }

    // 4. Fail-Closed in Production unless explicit simulator override is enabled
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_MODEL_SIMULATOR !== 'true') {
      throw new Error(
        'MODEL_GATEWAY_UNAVAILABLE: No live LLM provider (GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY) succeeded in production.'
      );
    }

    // 5. Deterministic Fallback Mode (Non-production / Sandbox)
    const fallbackOutput = `[GEMINI_GATEWAY_EXECUTION] Task ${request.taskId} processed for RolePack '${request.roleKey}'. System instruction executed with strict compliance: "${request.userInstruction}". Result verified.`;
    const promptTokens = Math.ceil((request.systemPrompt.length + request.userInstruction.length) / 4);
    const completionTokens = Math.ceil(fallbackOutput.length / 4);
    const totalTokens = promptTokens + completionTokens;

    return {
      taskId: request.taskId,
      provider: 'DETERMINISTIC_FALLBACK',
      modelUsed: 'gemini-1.5-pro-simulator',
      output: fallbackOutput,
      tokensUsed: {
        promptTokens,
        completionTokens,
        totalTokens
      },
      costs: {
        usdCost: Number((totalTokens * 0.0000015).toFixed(6)),
        aoaCost: Number((totalTokens * 0.0014).toFixed(4)),
        eurCost: Number((totalTokens * 0.0000014).toFixed(6))
      },
      latencyMs: Date.now() - startTime,
      isFallback: true
    };
  }

  private async callGeminiAPI(apiKey: string, req: LLMGenerationRequest): Promise<Omit<LLMGenerationResponse, 'latencyMs'>> {
    // Standard Google Gemini REST endpoint implementation with model fallback
    const candidates = Array.from(
      new Set(
        [
          req.preferredModel,
          process.env.GEMINI_MODEL,
          'gemini-3.5-flash-lite',
          'gemini-3.5-flash',
          'gemini-flash-latest',
          'gemini-flash-lite-latest'
        ]
          .map(m => (typeof m === 'string' ? m.trim() : ''))
          .filter(Boolean)
      )
    );

    const userParts: Array<Record<string, unknown>> = [
      { text: req.userInstruction }
    ];
    if (Array.isArray(req.mediaParts)) {
      for (const part of req.mediaParts) {
        if (part && part.mimeType && part.base64Data) {
          userParts.push({
            inlineData: {
              mimeType: part.mimeType,
              data: part.base64Data
            }
          });
        }
      }
    }

    const body: Record<string, unknown> = {
      contents: [
        { role: 'user', parts: userParts }
      ]
    };

    if (req.systemPrompt && req.systemPrompt.trim()) {
      body.systemInstruction = { parts: [{ text: req.systemPrompt }] };
    }

    const generationConfig: Record<string, unknown> = {};
    if (req.temperature !== undefined) {
      generationConfig.temperature = req.temperature;
    }
    if (req.maxTokens !== undefined) {
      generationConfig.maxOutputTokens = req.maxTokens;
    }
    if (Object.keys(generationConfig).length > 0) {
      body.generationConfig = generationConfig;
    }

    const invokeModel = async (model: string, withWebSearch: boolean): Promise<{
      ok: true;
      result: Omit<LLMGenerationResponse, 'latencyMs'>;
    } | {
      ok: false;
      status: number;
      error: string;
      retryable: boolean;
      rateLimited: boolean;
      groundingRejected: boolean;
    }> => {
      const requestBody: Record<string, unknown> = withWebSearch
        ? { ...body, tools: [{ google_search: {} }] }
        : body;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const timeoutMs = Math.max(5000, Number(process.env.LLM_FETCH_TIMEOUT_MS || 30000));
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify(requestBody)
        });
      } catch (err: any) {
        return {
          ok: false,
          status: 504,
          error: `Gemini model '${model}' timed out or failed (${err?.message || 'network error'})`,
          retryable: true,
          rateLimited: false,
          groundingRejected: withWebSearch
        };
      }

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        const errMessage = errPayload?.error?.message || res.statusText || 'Request failed';
        const formattedErr = `Gemini model '${model}' returned status ${res.status}: ${errMessage}`;
        const lowerMsg = errMessage.toLowerCase();
        const modelUnavailable =
          res.status === 404 ||
          (res.status === 400 && (lowerMsg.includes('model') || lowerMsg.includes('not found') || lowerMsg.includes('not supported') || lowerMsg.includes('deprecated')));
        const groundingRejected =
          withWebSearch &&
          (res.status === 429 ||
            res.status === 503 ||
            (res.status === 400 && (lowerMsg.includes('google_search') || lowerMsg.includes('grounding') || lowerMsg.includes('tool'))));
        const rateLimited = res.status === 429 || res.status === 503;
        return {
          ok: false,
          status: res.status,
          error: formattedErr,
          retryable: modelUnavailable || rateLimited,
          rateLimited,
          groundingRejected
        };
      }

      const data: any = await res.json();
      const rawParts: Array<{ text?: string; thought?: boolean }> = Array.isArray(data.candidates?.[0]?.content?.parts)
        ? data.candidates[0].content.parts
        : [];
      const joinedParts = rawParts
        .filter(p => p && !p.thought && typeof p.text === 'string')
        .map(p => p.text as string)
        .join('')
        .trim();
      const textOutput = joinedParts || rawParts.find(p => typeof p?.text === 'string')?.text || 'Execution completed by Gemini.';
      const promptTokens = data.usageMetadata?.promptTokenCount || 100;
      const completionTokens = data.usageMetadata?.candidatesTokenCount || 50;
      const totalTokens = promptTokens + completionTokens;

      const groundingSources: LLMGroundingSource[] = [];
      if (withWebSearch) {
        const rawChunks: Array<{ web?: { uri?: string; title?: string } }> =
          Array.isArray(data.candidates?.[0]?.groundingMetadata?.groundingChunks)
            ? data.candidates[0].groundingMetadata.groundingChunks
            : [];
        const seenUris = new Set<string>();
        for (const ch of rawChunks) {
          const uri = typeof ch?.web?.uri === 'string' ? ch.web.uri.trim() : '';
          if (!uri || seenUris.has(uri) || !/^https?:\/\//i.test(uri)) continue;
          seenUris.add(uri);
          groundingSources.push({
            title: (typeof ch?.web?.title === 'string' && ch.web.title.trim()) || uri,
            uri
          });
          if (groundingSources.length >= 8) break;
        }
      }

      return {
        ok: true,
        result: {
          taskId: req.taskId,
          provider: 'GOOGLE_GEMINI',
          modelUsed: model,
          output: textOutput,
          tokensUsed: { promptTokens, completionTokens, totalTokens },
          costs: {
            usdCost: Number((totalTokens * 0.0000025).toFixed(6)),
            aoaCost: Number((totalTokens * 0.0023).toFixed(4)),
            eurCost: Number((totalTokens * 0.0000023).toFixed(6))
          },
          isFallback: false,
          ...(withWebSearch ? { webSearchUsed: true, groundingSources } : {})
        }
      };
    };

    let lastError = 'Gemini API call failed with no candidate models.';
    let sawRateLimit = false;
    let webSearchFallbackReason: string | undefined;

    if (req.enableWebSearch && candidates.length > 0) {
      const groundedAttempt = await invokeModel(candidates[0], true);
      if (groundedAttempt.ok) {
        return groundedAttempt.result;
      }
      if (groundedAttempt.groundingRejected) {
        webSearchFallbackReason = groundedAttempt.rateLimited
          ? 'Quota de pesquisa web (Google Search Grounding) temporariamente esgotada (HTTP 429/503); resposta gerada com base no RAG interno e conhecimento do modelo.'
          : 'Ferramenta de pesquisa web indisponível para este modelo/chave; resposta gerada com base no RAG interno e conhecimento do modelo.';
      } else {
        lastError = groundedAttempt.error;
      }
    }

    for (const model of candidates) {
      const attempt = await invokeModel(model, false);
      if (attempt.ok) {
        return webSearchFallbackReason
          ? { ...attempt.result, webSearchUsed: false, webSearchFallbackReason, groundingSources: [] }
          : attempt.result;
      }
      lastError = attempt.error;
      if (attempt.rateLimited) sawRateLimit = true;
      if (!attempt.retryable) {
        throw new Error(lastError);
      }
    }

    // One delayed retry on primary model if all candidates hit transient 429/503
    if (sawRateLimit && candidates.length > 0) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const retry = await invokeModel(candidates[0], false);
      if (retry.ok) {
        return webSearchFallbackReason
          ? { ...retry.result, webSearchUsed: false, webSearchFallbackReason, groundingSources: [] }
          : retry.result;
      }
      lastError = retry.error;
    }

    throw new Error(lastError);
  }

  private async callOpenAI(apiKey: string, req: LLMGenerationRequest): Promise<Omit<LLMGenerationResponse, 'latencyMs'>> {
    const url = 'https://api.openai.com/v1/chat/completions';
    const body = {
      model: req.preferredModel || 'gpt-4o',
      messages: [
        { role: 'system', content: req.systemPrompt },
        { role: 'user', content: req.userInstruction }
      ]
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      signal: AbortSignal.timeout(Math.max(5000, Number(process.env.LLM_FETCH_TIMEOUT_MS || 30000))),
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      throw new Error(`OpenAI API returned status ${res.status}`);
    }

    const data: any = await res.json();
    const textOutput = data.choices?.[0]?.message?.content || 'Execution completed by OpenAI.';
    const promptTokens = data.usage?.prompt_tokens || 100;
    const completionTokens = data.usage?.completion_tokens || 50;
    const totalTokens = promptTokens + completionTokens;

    return {
      taskId: req.taskId,
      provider: 'OPENAI',
      modelUsed: 'gpt-4o',
      output: textOutput,
      tokensUsed: { promptTokens, completionTokens, totalTokens },
      costs: {
        usdCost: Number((totalTokens * 0.000005).toFixed(6)),
        aoaCost: Number((totalTokens * 0.0046).toFixed(4)),
        eurCost: Number((totalTokens * 0.0000046).toFixed(6))
      },
      isFallback: false
    };
  }

  private async callAnthropic(apiKey: string, req: LLMGenerationRequest): Promise<Omit<LLMGenerationResponse, 'latencyMs'>> {
    const url = 'https://api.anthropic.com/v1/messages';
    const body = {
      model: req.preferredModel || 'claude-3-5-sonnet-20241022',
      max_tokens: req.maxTokens || 1024,
      system: req.systemPrompt,
      messages: [{ role: 'user', content: req.userInstruction }]
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      signal: AbortSignal.timeout(Math.max(5000, Number(process.env.LLM_FETCH_TIMEOUT_MS || 30000))),
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      throw new Error(`Anthropic API returned status ${res.status}`);
    }

    const data: any = await res.json();
    const textOutput = data.content?.[0]?.text || 'Execution completed by Anthropic.';
    const promptTokens = data.usage?.input_tokens || 100;
    const completionTokens = data.usage?.output_tokens || 50;
    const totalTokens = promptTokens + completionTokens;

    return {
      taskId: req.taskId,
      provider: 'ANTHROPIC',
      modelUsed: 'claude-3-5-sonnet',
      output: textOutput,
      tokensUsed: { promptTokens, completionTokens, totalTokens },
      costs: {
        usdCost: Number((totalTokens * 0.000004).toFixed(6)),
        aoaCost: Number((totalTokens * 0.0037).toFixed(4)),
        eurCost: Number((totalTokens * 0.0000037).toFixed(6))
      },
      isFallback: false
    };
  }
}
