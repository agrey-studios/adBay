// Privacy masking, contact similarity normalization, and SHA-256 hashing utilities

export function maskEmail(email?: string): string {
  if (!email) return '—';
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const visible = local.length <= 2 ? local[0] : `${local.slice(0, 2)}`;
  return `${visible}***@${domain}`;
}

export function maskPhone(phone?: string): string {
  if (!phone) return '—';
  const clean = phone.trim().replace(/\s+/g, '');
  if (clean.length <= 5) return '****';
  return `${clean.slice(0, 4)}****${clean.slice(-3)}`;
}

export function maskNationalId(idRef?: string): string {
  if (!idRef) return '—';
  const clean = idRef.trim();
  if (clean.length <= 4) return `****${clean}`;
  return `****${clean.slice(-4)}`;
}

export function normalizeEmailExact(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeEmailCanonical(email: string): string {
  const lower = email.trim().toLowerCase();
  const [rawLocal, rawDomain] = lower.split('@');
  if (!rawLocal || !rawDomain) return lower;
  const domain = rawDomain === 'googlemail.com' ? 'gmail.com' : rawDomain;
  const plusStripped = rawLocal.split('+')[0] || rawLocal;
  const local = domain === 'gmail.com' ? plusStripped.replace(/\./g, '') : plusStripped;
  return `${local}@${domain}`;
}

export function normalizePhoneExact(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    return `254${digits}`;
  }
  return digits;
}

export function normalizePhoneSuffix(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface ContactHashEntries {
  emailExactHash?: string;
  emailSimilarHash?: string;
  phoneExactHash?: string;
  phoneSimilarHash?: string;
}

export async function computeContactHashEntries(input: {
  email?: string;
  phone?: string;
}): Promise<ContactHashEntries> {
  const out: ContactHashEntries = {};
  if (input.email && input.email.includes('@')) {
    const exact = normalizeEmailExact(input.email);
    const canonical = normalizeEmailCanonical(input.email);
    out.emailExactHash = `em_ex_${(await sha256Hex(`email:${exact}`)).slice(0, 40)}`;
    out.emailSimilarHash = `em_sim_${(await sha256Hex(`email_sim:${canonical}`)).slice(0, 40)}`;
  }
  if (input.phone) {
    const exact = normalizePhoneExact(input.phone);
    const suffix = normalizePhoneSuffix(input.phone);
    if (exact.length >= 7) {
      out.phoneExactHash = `ph_ex_${(await sha256Hex(`phone:${exact}`)).slice(0, 40)}`;
    }
    if (suffix.length >= 7) {
      out.phoneSimilarHash = `ph_sim_${(await sha256Hex(`phone_sim:${suffix}`)).slice(0, 40)}`;
    }
  }
  return out;
}

export function generateUniqueProductPickupCode(seedPrefix = 'PK'): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let randomPart = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      randomPart += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      randomPart += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `${seedPrefix}-${randomPart}`;
}

export function maskPickupCode(code: string): string {
  const clean = code.trim().toUpperCase();
  if (clean.length <= 3) return '***';
  return `${clean.slice(0, 3)}***${clean.slice(-2)}`;
}

export async function computePickupCodeHash(
  suborderId: string,
  productId: string,
  code: string
): Promise<string> {
  return sha256Hex(`pickup:${suborderId}:${productId}:${code.trim().toUpperCase()}`);
}

export async function computeNationalIdHash(nationalId: string): Promise<string> {
  const normalized = nationalId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return sha256Hex(`natid:${normalized}`);
}
