import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

export interface AuthSession {
  userId: string;
  phone: string;
  token: string;
  provider: 'mock' | 'firebase' | 'backend';
}

export interface AuthProvider {
  readonly name: 'mock' | 'firebase' | 'backend';
  sendOtp(phone: string): Promise<{ verificationId: string; demoOtp?: string | null }>;
  verifyOtp(verificationId: string, otp: string, phone: string, name?: string): Promise<AuthSession>;
  signOut(): Promise<void>;
}

const AUTH_TOKEN_KEY = 'arthsaathi_auth_token_v1';

export async function saveAuthToken(token: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(AUTH_TOKEN_KEY, token);
      }
      return;
    }
    await SecureStore.setItemAsync(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore in test env
  }
}

export async function clearAuthToken(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
      }
      return;
    }
    await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function getStoredAuthToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(AUTH_TOKEN_KEY);
      }
      return null;
    }
    return await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Default offline-friendly MockAuthProvider.
 * Accepts any 10-digit Indian mobile number and OTP "123456".
 */
export class MockAuthProvider implements AuthProvider {
  readonly name = 'mock' as const;

  async sendOtp(phone: string): Promise<{ verificationId: string; demoOtp?: string | null }> {
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length !== 10) {
      throw new Error('INVALID_PHONE');
    }
    return { verificationId: `mock_verif_${cleaned}`, demoOtp: '123456' };
  }

  async verifyOtp(_verificationId: string, otp: string, phone: string): Promise<AuthSession> {
    if (otp.trim() !== '123456') {
      throw new Error('INVALID_OTP');
    }
    const cleaned = phone.replace(/\D/g, '');
    const session: AuthSession = {
      userId: `user_${cleaned}`,
      phone: cleaned,
      token: `mock_jwt_${cleaned}_${Date.now()}`,
      provider: 'mock',
    };
    await saveAuthToken(session.token);
    return session;
  }

  async signOut(): Promise<void> {
    await clearAuthToken();
  }
}

/**
 * Optional FirebaseAuthProvider (requires @react-native-firebase/auth + Expo Dev Build).
 * Not enabled by default so the MVP runs out-of-the-box in Expo Go.
 */
export class FirebaseAuthProvider implements AuthProvider {
  readonly name = 'firebase' as const;

  async sendOtp(_phone: string): Promise<{ verificationId: string }> {
    throw new Error(
      'FirebaseAuthProvider requires @react-native-firebase/auth in an Expo Dev Build. Set EXPO_PUBLIC_USE_MOCKS=true to use MockAuthProvider.',
    );
  }

  async verifyOtp(_verificationId: string, _otp: string, _phone: string): Promise<AuthSession> {
    throw new Error('FirebaseAuthProvider requires an Expo Dev Build.');
  }

  async signOut(): Promise<void> {
    await clearAuthToken();
  }
}

/**
 * BackendAuthProvider: server-issued, single-use, rate-limited OTP verified by the FastAPI backend,
 * which returns a signed JWT. When the server has no SMS gateway configured (OTP_DELIVERY=demo),
 * the random one-time code is returned so evaluators can log in without a real SIM.
 */
export class BackendAuthProvider implements AuthProvider {
  readonly name = 'backend' as const;
  private readonly apiUrl: string;

  constructor(apiUrl: string) {
    this.apiUrl = apiUrl.replace(/\/$/, '');
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const resp = await fetch(`${this.apiUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      let detail = `HTTP_${resp.status}`;
      try {
        const data = (await resp.json()) as { detail?: unknown };
        if (typeof data.detail === 'string') detail = data.detail;
      } catch {
        // ignore
      }
      const err = new Error(detail) as Error & { status?: number };
      err.status = resp.status;
      throw err;
    }
    return (await resp.json()) as T;
  }

  async sendOtp(phone: string): Promise<{ verificationId: string; demoOtp?: string | null }> {
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length !== 10) {
      throw new Error('INVALID_PHONE');
    }
    const res = await this.post<{ demo_otp?: string | null }>('/auth/request-otp', { phone: cleaned });
    return { verificationId: `backend_${cleaned}`, demoOtp: res.demo_otp ?? null };
  }

  async verifyOtp(
    _verificationId: string,
    otp: string,
    phone: string,
    name?: string,
  ): Promise<AuthSession> {
    const cleaned = phone.replace(/\D/g, '');
    const res = await this.post<{ user_id: string; phone: string; access_token: string }>(
      '/auth/verify',
      { phone: cleaned, otp: otp.trim(), name: name?.trim() || undefined },
    );
    await saveAuthToken(res.access_token);
    return { userId: res.user_id, phone: res.phone, token: res.access_token, provider: 'backend' };
  }

  async signOut(): Promise<void> {
    await clearAuthToken();
  }
}

export function isRemoteMode(): boolean {
  return process.env.EXPO_PUBLIC_USE_MOCKS === 'false';
}

export function getApiUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');
  // On a physical phone in Expo Go, localhost refers to the phone itself.
  // Automatically resolve localhost/127.0.0.1 to the dev machine's Metro host IP.
  if (Platform.OS !== 'web' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(raw)) {
    const hostUri =
      Constants.expoConfig?.hostUri ??
      (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
        .manifest2?.extra?.expoGo?.debuggerHost;
    const hostIp = hostUri?.split(':')[0];
    if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
      return raw.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)/, `$1${hostIp}`);
    }
  }
  return raw;
}

export function getAuthProvider(): AuthProvider {
  return isRemoteMode() ? new BackendAuthProvider(getApiUrl()) : new MockAuthProvider();
}
