/**
 * Response headers for criteria G11. The script nonce is per request, so
 * the policy is built in middleware rather than as a static `next.config`
 * header. Next reads `content-security-policy` from the forwarded request
 * and stamps that nonce onto its own scripts.
 */

const NONCE_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export const REFERRER_POLICY = "no-referrer";
export const FRAME_OPTIONS = "DENY";
/** Two years, as Vercel sends by default. Browsers ignore it over plain HTTP. */
export const STRICT_TRANSPORT_SECURITY = "max-age=63072000";
/** The app uses none of these, so no page or embedded script may ask. */
export const PERMISSIONS_POLICY = [
  "camera=()",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "browsing-topics=()",
].join(", ");

/** 16 random bytes, base64, which is the nonce shape Next accepts. */
export function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function contentSecurityPolicy(options: {
  nonce: string;
  supabaseUrl: string | undefined;
  development: boolean;
}): string {
  if (!NONCE_PATTERN.test(options.nonce)) {
    throw new Error("CSP nonce is not url-safe base64.");
  }
  const connect = new Set<string>(["'self'"]);
  const supabase = connectOrigin(options.supabaseUrl);
  if (supabase) {
    connect.add(supabase.http);
    connect.add(supabase.websocket);
  }
  const script = [
    "'self'",
    `'nonce-${options.nonce}'`,
    "'strict-dynamic'",
    ...(options.development ? ["'unsafe-eval'"] : []),
  ];
  return [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${[...connect].join(" ")}`,
    // pdf.js reads a chosen statement PDF in a worker served from this site.
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
  ].join("; ");
}

export function applySecurityHeaders(
  response: { headers: { set(name: string, value: string): void } },
  csp: string,
): void {
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Referrer-Policy", REFERRER_POLICY);
  response.headers.set("X-Frame-Options", FRAME_OPTIONS);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Strict-Transport-Security", STRICT_TRANSPORT_SECURITY);
  response.headers.set("Permissions-Policy", PERMISSIONS_POLICY);
  // A page this app opens, or that opens it, gets no handle to the window.
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
}

function connectOrigin(
  supabaseUrl: string | undefined,
): { http: string; websocket: string } | undefined {
  if (!supabaseUrl) return undefined;
  try {
    const url = new URL(supabaseUrl);
    if (url.origin === "null") return undefined;
    const websocket = `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`;
    return { http: url.origin, websocket };
  } catch {
    return undefined;
  }
}
