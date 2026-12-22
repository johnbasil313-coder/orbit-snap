/**
 * Orbit Snap Alpha 1.8 — Config-gated Firebase & Google Auth configuration.
 * Strictly opt-in via Vite environment variables. When unconfigured, returns
 * `configured: false` and NEVER fabricates login or cloud sync.
 */

export interface FirebaseCloudConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  googleWebClientId: string;
}

export interface CloudConfigStatus {
  configured: boolean;
  missingKeys: readonly string[];
  config: FirebaseCloudConfig | null;
}

const REQUIRED_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_GOOGLE_WEB_CLIENT_ID',
] as const;

const PLACEHOLDER_PATTERNS = [
  /^your[_-]/i,
  /^<.*>$/,
  /^replace[_-]?me/i,
  /^changeme/i,
  /example\.firebaseapp\.com$/i,
  /^todo/i,
];

function isPlaceholderConfigValue(val: string): boolean {
  return PLACEHOLDER_PATTERNS.some((re) => re.test(val));
}

export function resolveCloudConfig(
  envOverride?: Partial<Record<(typeof REQUIRED_ENV_KEYS)[number], string | undefined>>
): CloudConfigStatus {
  const source =
    envOverride ??
    ((typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string> }).env) ||
      {});

  const read = (k: (typeof REQUIRED_ENV_KEYS)[number]): string => {
    const raw = source[k];
    return typeof raw === 'string' ? raw.trim() : '';
  };

  const missing: string[] = [];
  for (const key of REQUIRED_ENV_KEYS) {
    const v = read(key);
    if (!v || isPlaceholderConfigValue(v)) missing.push(key);
  }

  if (missing.length > 0) {
    return {
      configured: false,
      missingKeys: missing,
      config: null,
    };
  }

  return {
    configured: true,
    missingKeys: [],
    config: {
      apiKey: read('VITE_FIREBASE_API_KEY'),
      authDomain: read('VITE_FIREBASE_AUTH_DOMAIN'),
      projectId: read('VITE_FIREBASE_PROJECT_ID'),
      appId: read('VITE_FIREBASE_APP_ID'),
      googleWebClientId: read('VITE_GOOGLE_WEB_CLIENT_ID'),
    },
  };
}

/** Curated optional ISO-3166-1 alpha-2 country list for Pilot profile (never required, zero analytics PII) */
export const OPTIONAL_COUNTRIES: readonly { code: string; label: string }[] = [
  { code: '', label: 'Not set (Private)' },
  { code: 'IN', label: 'India (IN)' },
  { code: 'US', label: 'United States (US)' },
  { code: 'GB', label: 'United Kingdom (GB)' },
  { code: 'DE', label: 'Germany (DE)' },
  { code: 'FR', label: 'France (FR)' },
  { code: 'CA', label: 'Canada (CA)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'JP', label: 'Japan (JP)' },
  { code: 'KR', label: 'South Korea (KR)' },
  { code: 'BR', label: 'Brazil (BR)' },
  { code: 'SG', label: 'Singapore (SG)' },
  { code: 'AE', label: 'United Arab Emirates (AE)' },
  { code: 'NL', label: 'Netherlands (NL)' },
  { code: 'SE', label: 'Sweden (SE)' },
  { code: 'ES', label: 'Spain (ES)' },
  { code: 'IT', label: 'Italy (IT)' },
  { code: 'PL', label: 'Poland (PL)' },
  { code: 'MX', label: 'Mexico (MX)' },
  { code: 'PH', label: 'Philippines (PH)' },
  { code: 'ID', label: 'Indonesia (ID)' },
];

const VALID_COUNTRY_CODES = new Set(OPTIONAL_COUNTRIES.map((c) => c.code));

export function sanitizeCountryCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().toUpperCase();
  if (clean === '') return '';
  if (VALID_COUNTRY_CODES.has(clean)) return clean;
  if (/^[A-Z]{2}$/.test(clean)) return clean;
  return '';
}
