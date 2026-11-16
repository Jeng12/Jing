import { AiError, AskOptions, getJson, kindForStatus, postJson } from './aiTypes';

// Direct HTTPS calls to the Gemini API (generateContent) with the user's own key.
// Field names follow the API's discovery document (revision 20261113).

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';
/** Tried in order; if none works, the key's own model list is used to find a Flash model. */
const PREFERRED_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest'];

const BLOCKED_FINISH = ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY', 'LANGUAGE'];

/** The model that last answered, kept for this app session so later requests go straight to it. */
let workingModel: string | null = null;
export const lastGeminiModel = () => workingModel;

interface ApiError {
  code?: number;
  message?: string;
  status?: string;
}

interface GenerateResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  error?: ApiError;
}

/** How the JSON shape is requested. Google deprecated responseJsonSchema for responseFormat in 2026. */
type JsonMode = 'responseFormat' | 'responseJsonSchema' | 'promptOnly';
const JSON_MODES: JsonMode[] = ['responseFormat', 'responseJsonSchema', 'promptOnly'];

function generationConfig(schema: object | undefined, mode: JsonMode): object {
  const base = { maxOutputTokens: 16384 };
  if (!schema) return base;
  if (mode === 'responseFormat') return { ...base, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } } };
  if (mode === 'responseJsonSchema') return { ...base, responseMimeType: 'application/json', responseJsonSchema: schema };
  return { ...base, responseMimeType: 'application/json' };
}

const describe = (status: number, err: ApiError | undefined, model: string) =>
  [`HTTP ${status}`, err?.status, model].filter(Boolean).join(' · ');

/** The request was rejected because of how the JSON format was asked for, so another way may work. */
const isFormatRejection = (status: number, message: string) =>
  status === 400 && /response_?format|response_?json_?schema|responseMimeType|schema|unknown name|invalid json payload/i.test(message);

/** The model name does not exist (any more) or cannot be used for generateContent. */
const isModelUnavailable = (status: number, message: string) =>
  status === 404 || (status === 400 && /model.*(not found|not supported|is not available|deprecated|retired)/i.test(message));

/** Flash models this key can call, best first: stable before preview, newest version first. */
async function listFlashModels(apiKey: string): Promise<string[]> {
  const { status, json } = await getJson(`${API_ROOT}/models?pageSize=200`, { 'x-goog-api-key': apiKey });
  if (status >= 300) return [];
  const models = ((json as { models?: { name?: string; supportedGenerationMethods?: string[] }[] })?.models ?? [])
    .filter(m => m.supportedGenerationMethods?.includes('generateContent'))
    .map(m => (m.name ?? '').replace(/^models\//, ''))
    .filter(name => /flash/i.test(name) && !/lite|image|tts|audio|live|embed|robotics|computer/i.test(name));
  const version = (name: string) => Number((name.match(/(\d+(?:\.\d+)?)/) ?? ['0'])[0]);
  const unstable = (name: string) => (/preview|exp/i.test(name) ? 1 : 0);
  return models.sort((a, b) => unstable(a) - unstable(b) || version(b) - version(a));
}

interface Attempt {
  status: number;
  json: GenerateResponse;
}

async function call(apiKey: string, model: string, body: object, keyInQuery = false): Promise<Attempt> {
  const url = `${API_ROOT}/models/${model}:generateContent${keyInQuery ? `?key=${encodeURIComponent(apiKey)}` : ''}`;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (!keyInQuery) headers['x-goog-api-key'] = apiKey;
  const { status, json } = await postJson(url, headers, body);
  return { status, json: (json ?? {}) as GenerateResponse };
}

function readAnswer(response: GenerateResponse): string {
  if (response.promptFeedback?.blockReason) throw new AiError('refusal', response.promptFeedback.blockReason);
  const candidate = response.candidates?.[0];
  if (!candidate) throw new AiError('refusal', 'No answer');
  const finish = candidate.finishReason ?? '';
  if (BLOCKED_FINISH.includes(finish)) throw new AiError('refusal', finish);
  if (finish === 'MAX_TOKENS') throw new AiError('truncated', 'Reply cut off');
  // Thought summaries, when present, are marked and are not part of the answer.
  const text = (candidate.content?.parts ?? [])
    .filter(part => !part.thought && typeof part.text === 'string')
    .map(part => part.text)
    .join('');
  if (!text.trim()) throw new AiError('bad_request', 'Empty reply', finish || undefined);
  return text;
}

function errorFor(attempt: Attempt, model: string): AiError {
  const err = attempt.json.error;
  const message = err?.message ?? `HTTP ${attempt.status}`;
  const detail = describe(attempt.status, err, model);
  // An invalid key comes back as 400 INVALID_ARGUMENT with an "API key" message.
  if (attempt.status === 400 && /api key/i.test(message)) return new AiError('auth', message, detail);
  if (/location is not supported/i.test(message)) return new AiError('bad_request', message, detail);
  return new AiError(kindForStatus(attempt.status), message, detail);
}

export async function askGemini({ apiKey, system, messages, schema }: AskOptions): Promise<string> {
  const contents = messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const bodyFor = (mode: JsonMode) => ({
    systemInstruction: {
      parts: [
        {
          text:
            mode === 'promptOnly' && schema
              ? `${system}\n\nReply with only a JSON object that matches this JSON Schema:\n${JSON.stringify(schema)}`
              : system,
        },
      ],
    },
    contents,
    generationConfig: generationConfig(schema, mode),
  });

  const tried = new Set<string>();
  let queue = workingModel ? [workingModel, ...PREFERRED_MODELS] : [...PREFERRED_MODELS];
  let listed = false;
  let lastError: AiError | null = null;

  while (queue.length) {
    const model = queue.shift() as string;
    if (tried.has(model)) continue;
    tried.add(model);

    for (const mode of schema ? JSON_MODES : (['responseFormat'] as JsonMode[])) {
      let attempt = await call(apiKey, model, bodyFor(mode));
      const message = attempt.json.error?.message ?? '';
      // Some reports say new "AQ." keys are refused in the header by some setups; try the query form once.
      if (attempt.status === 401 && /ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(message)) {
        attempt = await call(apiKey, model, bodyFor(mode), true);
      }
      if (attempt.status < 300) {
        workingModel = model;
        return readAnswer(attempt.json);
      }
      const errMessage = attempt.json.error?.message ?? '';
      lastError = errorFor(attempt, model);
      if (schema && isFormatRejection(attempt.status, errMessage)) continue; // next JSON mode
      if (isModelUnavailable(attempt.status, errMessage)) break; // next model
      throw lastError;
    }

    if (!queue.length && !listed) {
      listed = true;
      queue = (await listFlashModels(apiKey)).filter(m => !tried.has(m)).slice(0, 3);
    }
  }
  throw lastError ?? new AiError('bad_request', 'No Gemini model is available for this key');
}
