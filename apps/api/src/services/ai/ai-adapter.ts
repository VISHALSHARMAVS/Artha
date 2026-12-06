export interface AiNarrativeRequest {
  sanitizedQuestion: string;
  deterministicHeadline: string;
  deterministicSummary: string;
  minimizedContext: Record<string, number | string | boolean>;
}

export interface AiNarrativeAdapter {
  readonly providerName: string;
  generateNarrative(req: AiNarrativeRequest): Promise<string>;
}

export class MockDeterministicAdapter implements AiNarrativeAdapter {
  readonly providerName = 'deterministic-mock';

  async generateNarrative(req: AiNarrativeRequest): Promise<string> {
    return `${req.deterministicHeadline}. ${req.deterministicSummary}`;
  }
}

export class OpenAiCompatibleAdapter implements AiNarrativeAdapter {
  readonly providerName: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(config: { apiKey: string; baseUrl?: string; model?: string }) {
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
    this.model = config.model || 'gpt-4o-mini';
    this.providerName = `openai-compatible:${this.model}`;
  }

  async generateNarrative(req: AiNarrativeRequest): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          max_tokens: 220,
          messages: [
            {
              role: 'system',
              content:
                'You are Artha Personal CFO. Rephrase the provided deterministic verdict clearly in 2-3 sentences for an Indian user. NEVER invent or alter any rupee amounts or percentages.',
            },
            {
              role: 'user',
              content: JSON.stringify(req),
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        return `${req.deterministicHeadline}. ${req.deterministicSummary}`;
      }
      const json = (await res.json()) as any;
      const text = json?.choices?.[0]?.message?.content;
      return typeof text === 'string' && text.trim()
        ? text.trim()
        : `${req.deterministicHeadline}. ${req.deterministicSummary}`;
    } catch {
      return `${req.deterministicHeadline}. ${req.deterministicSummary}`;
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createAiAdapter(): AiNarrativeAdapter {
  const apiKey = process.env.AI_API_KEY?.trim();
  if (apiKey) {
    return new OpenAiCompatibleAdapter({
      apiKey,
      baseUrl: process.env.AI_BASE_URL,
      model: process.env.AI_MODEL,
    });
  }
  return new MockDeterministicAdapter();
}
