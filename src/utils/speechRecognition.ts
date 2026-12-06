/**
 * speechRecognition.ts
 * Strictly lazy-loaded browser SpeechRecognition wrapper.
 * Zero browser microphone/speech API access occurs until startSpeechSession() is called
 * from an explicit user interaction (e.g. clicking Dictate or Start Voice Command).
 */

export interface SpeechSessionOptions {
  lang?: string;
  continuous?: boolean;
  interimResults?: boolean;
  onStart?: () => void;
  onResult?: (transcript: string, isFinal: boolean) => void;
  onError?: (errorCode: string) => void;
  onEnd?: () => void;
}

export interface SpeechSessionHandle {
  stop: () => void;
  abort: () => void;
  isActive: () => boolean;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechRecognitionConstructor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  return (
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition ||
    null
  );
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

/**
 * Starts a speech recognition session on demand and guarantees full teardown
 * when stopped, errored, ended, or unmounted.
 */
export function startSpeechSession(
  options: SpeechSessionOptions = {}
): SpeechSessionHandle | null {
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) return null;

  let active = true;
  let cleanedUp = false;
  let recognition: InstanceType<SpeechRecognitionCtor> | null = new Ctor();

  const cleanupHandlers = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    active = false;
    if (recognition) {
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition = null;
    }
  };

  recognition.continuous = options.continuous ?? false;
  recognition.interimResults = options.interimResults ?? false;
  recognition.lang = options.lang || 'en-US';

  recognition.onstart = () => {
    if (!active) return;
    options.onStart?.();
  };

  recognition.onresult = (event: any) => {
    if (!active || !event?.results?.length) return;
    const latestIndex = event.results.length - 1;
    const result = event.results[latestIndex];
    const transcript = result?.[0]?.transcript || '';
    if (transcript) {
      options.onResult?.(transcript, Boolean(result.isFinal));
    }
  };

  recognition.onerror = (event: any) => {
    const errCode = event?.error || 'unknown';
    const wasActive = active;
    cleanupHandlers();
    if (wasActive) {
      options.onError?.(errCode);
    }
  };

  recognition.onend = () => {
    const wasActive = active;
    cleanupHandlers();
    if (wasActive) {
      options.onEnd?.();
    }
  };

  try {
    recognition.start();
  } catch (err) {
    cleanupHandlers();
    throw err;
  }

  return {
    stop: () => {
      if (!active) return;
      active = false;
      const instance = recognition;
      cleanupHandlers();
      if (instance) {
        try {
          instance.stop();
        } catch {
          try {
            instance.abort();
          } catch {
            // ignore teardown error
          }
        }
      }
      options.onEnd?.();
    },
    abort: () => {
      if (!active) return;
      active = false;
      const instance = recognition;
      cleanupHandlers();
      if (instance) {
        try {
          instance.abort();
        } catch {
          // ignore teardown error
        }
      }
      options.onEnd?.();
    },
    isActive: () => active,
  };
}
