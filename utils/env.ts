/**
 * Trim whitespace from an env-var value.
 *
 * `vercel env pull` occasionally leaves a trailing "\n" in the pulled values
 * (e.g. VITE_BACKEND_URL="…/api\n"), which, when Vite inlines it, bakes
 * URLs like ".../api%0A/mot-history/…" that 404 at Supabase's router.
 *
 * All VITE_* reads for URLs / keys should go through this helper.
 */
export const envTrim = (v: string | undefined | null): string => (v ?? '').trim();
