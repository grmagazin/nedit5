/**
 * localGeminiClient.ts
 * 100% Local-First, Client-Side Gemini API helper.
 *
 * - User API keys are stored ONLY in the user's browser localStorage ('gemini_api_key').
 * - Zero backend servers, zero server storage, zero telemetry proxies.
 * - @google/genai is lazy-loaded only when the user explicitly triggers an AI action.
 */

export const LOCAL_GEMINI_KEY_STORAGE_KEY = 'gemini_api_key';
export const GEMINI_KEY_CHANGED_EVENT = 'nedit_gemini_key_changed';

export function getLocalGeminiApiKey(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return (window.localStorage.getItem(LOCAL_GEMINI_KEY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveLocalGeminiApiKey(rawKey: string): string {
  const cleanKey = rawKey.trim();
  if (!cleanKey) return '';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCAL_GEMINI_KEY_STORAGE_KEY, cleanKey);
      window.dispatchEvent(new CustomEvent(GEMINI_KEY_CHANGED_EVENT, { detail: { hasKey: true } }));
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
  return cleanKey;
}

export function deleteLocalGeminiApiKey(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LOCAL_GEMINI_KEY_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(GEMINI_KEY_CHANGED_EVENT, { detail: { hasKey: false } }));
    }
  } catch {
    // ignore
  }
}

export class MissingLocalApiKeyError extends Error {
  constructor(message = 'No local Gemini API key saved on this device.') {
    super(message);
    this.name = 'MissingLocalApiKeyError';
  }
}

export interface LocalGeminiTextOptions {
  prompt: string;
  systemInstruction?: string;
  apiKey?: string;
  signal?: AbortSignal;
}

export async function generateTextWithLocalGemini(
  options: LocalGeminiTextOptions
): Promise<string> {
  const { prompt, systemInstruction, apiKey, signal } = options;

  if (!prompt || !prompt.trim()) {
    throw new Error('Prompt is required.');
  }

  const resolvedKey = (apiKey || getLocalGeminiApiKey()).trim();
  if (!resolvedKey) {
    throw new MissingLocalApiKeyError(
      'No local Gemini API key found. Enter your personal Gemini API key to run AI generation (stored only in this browser).'
    );
  }

  if (signal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }

  const { GoogleGenAI } = await import('@google/genai');

  if (signal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }

  const ai = new GoogleGenAI({ apiKey: resolvedKey });
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config:
      typeof systemInstruction === 'string' && systemInstruction.trim()
        ? { systemInstruction }
        : undefined,
  });

  if (signal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }

  return (response.text || '').trim();
}

export interface LocalGeminiImageOptions {
  prompt: string;
  aspectRatio?: string;
  style?: string;
  apiKey?: string;
}

export async function generateImageWithLocalGemini(
  options: LocalGeminiImageOptions
): Promise<{ imageUrl: string; model: string; aspectRatio: string }> {
  const { prompt, aspectRatio = '1:1', style, apiKey } = options;

  const resolvedKey = (apiKey || getLocalGeminiApiKey()).trim();
  if (!resolvedKey) {
    throw new MissingLocalApiKeyError(
      'No local Gemini API key found. Add your personal Gemini API key locally to generate images, or use AI Demo Studio.'
    );
  }

  let styledPrompt = prompt.trim();
  if (!styledPrompt) {
    throw new Error('Prompt is required.');
  }
  if (style && style !== 'None' && style !== 'Auto') {
    styledPrompt = `${styledPrompt}, ${style} style, high quality visual composition`;
  }

  const validAspectRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
  const finalAspect = validAspectRatios.includes(aspectRatio) ? aspectRatio : '1:1';

  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: resolvedKey });

  const response = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-image',
    contents: {
      parts: [{ text: styledPrompt }],
    },
    config: {
      imageConfig: {
        aspectRatio: finalAspect as any,
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      const mimeType = part.inlineData.mimeType || 'image/png';
      return {
        imageUrl: `data:${mimeType};base64,${part.inlineData.data}`,
        model: 'gemini-3.1-flash-lite-image',
        aspectRatio: finalAspect,
      };
    }
  }

  throw new Error('No image data returned from Gemini model.');
}
