// Secrets are not in wrangler.jsonc, so they are declared by hand.
interface CloudflareEnv {
  AUTH_SECRET: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}
