import { ParsedVoiceIntent, parseVoiceTranscriptMock } from '../core';
import { Platform } from 'react-native';
import { getStoredAuthToken } from './auth';

/** Returned when audio could not be transcribed: the UI then asks the user to type the amount. */
function unrecognized(
  language: 'en' | 'kn',
  reason: 'mic' | 'unclear' | 'offline' | 'auth',
  detail?: string,
): ParsedVoiceIntent {
  const msg = {
    en: {
      mic: '(Microphone unavailable - please enter the amount or tap a sample phrase)',
      unclear: '(Could not hear clearly - please enter the amount or try again)',
      offline: detail
        ? `(${detail})`
        : '(Speech service unavailable - please enter the amount manually)',
      auth: '(Please log in via OTP first to use voice transcription)',
    },
    kn: {
      mic: '(ಮೈಕ್ ಲಭ್ಯವಿಲ್ಲ - ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ ಅಥವಾ ಮಾದರಿ ವಾಕ್ಯ ಆಯ್ಕೆಮಾಡಿ)',
      unclear: '(ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ - ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ ಅಥವಾ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ)',
      offline: detail ? `(${detail})` : '(ಧ್ವನಿ ಸೇವೆ ಲಭ್ಯವಿಲ್ಲ - ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ)',
      auth: '(ಧ್ವನಿ ಸೇವೆ ಬಳಸಲು ಮೊದಲು OTP ಮೂಲಕ ಲಾಗಿನ್ ಆಗಿ)',
    },
  }[language][reason];
  return {
    transcript: msg,
    type: 'expense',
    amountPaise: null,
    category: 'other_expense',
    paymentMode: 'cash',
    confidence: 0,
    needsManualReview: true,
  } as ParsedVoiceIntent;
}

export const VOICE_SAMPLE_PHRASES = [
  'Petrol ge nooru ippathu rupayi kharchu aayitu',
  'Swiggy payout 950 bandide',
  'Nanna ivattina earning 850 rupees',
  'Evening earnings 650 cash',
] as const;

export interface VoicePipelineService {
  readonly mode: 'mock' | 'remote';
  parseAudio(audioUri: string | null, language: 'en' | 'kn'): Promise<ParsedVoiceIntent>;
  parseText(transcript: string): Promise<ParsedVoiceIntent>;
}

let mockPhraseCursor = 0;

export class MockVoicePipelineService implements VoicePipelineService {
  readonly mode = 'mock' as const;

  async parseAudio(_audioUri: string | null, _language: 'en' | 'kn'): Promise<ParsedVoiceIntent> {
    const phrase = VOICE_SAMPLE_PHRASES[mockPhraseCursor % VOICE_SAMPLE_PHRASES.length];
    mockPhraseCursor += 1;
    return parseVoiceTranscriptMock(phrase);
  }

  async parseText(transcript: string): Promise<ParsedVoiceIntent> {
    return parseVoiceTranscriptMock(transcript);
  }
}

export class RemoteVoicePipelineService implements VoicePipelineService {
  readonly mode = 'remote' as const;
  private readonly apiUrl: string;
  private readonly fallback = new MockVoicePipelineService();

  constructor(apiUrl: string) {
    this.apiUrl = apiUrl.replace(/\/$/, '');
  }

  async parseAudio(audioUri: string | null, language: 'en' | 'kn'): Promise<ParsedVoiceIntent> {
    if (!audioUri) return unrecognized(language, 'mic');
    try {
      const token = await getStoredAuthToken();
      const formData = new FormData();
      formData.append('language', language);
      if (Platform.OS === 'web') {
        // Browser recordings are blob: URLs (usually audio/webm from MediaRecorder).
        const blob = await (await fetch(audioUri)).blob();
        const mime = (blob.type || 'audio/webm').split(';')[0];
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        formData.append('audio', new Blob([blob], { type: mime }), `recording.${ext}`);
      } else {
        formData.append('audio', {
          uri: audioUri,
          name: 'recording.m4a',
          type: 'audio/m4a',
        } as unknown as Blob);
      }

      const response = await fetch(`${this.apiUrl}/voice/parse`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      if (!response.ok) {
        let detail: string | undefined;
        try {
          const errBody = (await response.json()) as { detail?: unknown };
          if (typeof errBody.detail === 'string') detail = errBody.detail;
        } catch {
          // ignore
        }
        console.warn('Voice parse failed with HTTP', response.status, detail);
        if (response.status === 401) return unrecognized(language, 'auth');
        return unrecognized(language, response.status === 422 ? 'unclear' : 'offline', detail);
      }

      const data = (await response.json()) as {
        transcript: string;
        type: 'income' | 'expense';
        amount_paise: number | null;
        category: ParsedVoiceIntent['category'];
        payment_mode: 'cash' | 'upi';
        confidence: number;
      };

      return {
        transcript: data.transcript,
        type: data.type,
        amountPaise: data.amount_paise,
        category: data.category,
        paymentMode: data.payment_mode,
        confidence: data.confidence,
        needsManualReview: data.amount_paise === null || data.confidence < 0.65,
      };
    } catch (err) {
      console.warn('Voice parse exception:', err);
      return unrecognized(language, 'offline');
    }
  }

  async parseText(transcript: string): Promise<ParsedVoiceIntent> {
    try {
      const token = await getStoredAuthToken();
      if (!token) return this.fallback.parseText(transcript);
      const response = await fetch(`${this.apiUrl}/voice/parse-text`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ transcript }),
      });
      if (!response.ok) return this.fallback.parseText(transcript);
      const data = (await response.json()) as {
        transcript: string;
        type: 'income' | 'expense';
        amount_paise: number | null;
        category: ParsedVoiceIntent['category'];
        payment_mode: 'cash' | 'upi';
        confidence: number;
      };
      return {
        transcript: data.transcript,
        type: data.type,
        amountPaise: data.amount_paise,
        category: data.category,
        paymentMode: data.payment_mode,
        confidence: data.confidence,
        needsManualReview: data.amount_paise === null || data.confidence < 0.65,
      };
    } catch {
      return this.fallback.parseText(transcript);
    }
  }
}

export function getVoicePipelineService(): VoicePipelineService {
  const useMocks = process.env.EXPO_PUBLIC_USE_MOCKS !== 'false';
  const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';
  return useMocks ? new MockVoicePipelineService() : new RemoteVoicePipelineService(apiUrl);
}
