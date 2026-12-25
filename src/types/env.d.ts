// Secrets are not in wrangler.jsonc, so they are declared by hand.
interface CloudflareEnv {
  AUTH_SECRET: string;
  /** Public address of the site, used in emails. */
  SITE_URL: string;
  RESEND_API_KEY?: string;
  /** For example: Be you. <citas@example.com> */
  EMAIL_FROM?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}
