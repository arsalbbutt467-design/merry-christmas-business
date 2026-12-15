# Money gift backend architecture (not deployed)

The static site is currently **demo-only**. This migration is a database foundation, not a payment integration. Do not expose a Supabase service-role key in the site, commit provider secrets, or enable live checkout until the server functions and provider setup below have been reviewed and deployed.

## Proposed free-tier stack

- **Supabase Free**: PostgreSQL, Auth for verified recipient email, and Edge Functions for the trusted server boundary. The free plan currently includes a limited database and may pause inactive projects; verify quotas and current plan terms before launch.
- **Stripe Checkout + Stripe Connect**, only if Stripe approves the gift-and-payout business model in the seller's country. Checkout hosts payer entry; Connect-hosted onboarding collects recipient identity and payout details. Never request or store card numbers, CVV, passwords, or bank credentials in Evergreen Greetings.
- Keep provider integrations behind server-only adapters (create checkout, verify events, create payout, verify payout events) so another approved provider or payment method can be substituted without trusting browser state. The migration stores a provider identifier rather than making Stripe the only allowed value. The initial proposed currency is USD.

## Required server endpoints

1. `create-money-gift`: require an authenticated sender; validate recipient details, note length, currency, and amount server-side (preset cents or custom $1–$500); create a `pending` database row; create hosted checkout using the server-calculated amount and an idempotency key; persist the returned checkout-session ID; return only the hosted checkout URL. Never take a browser-supplied “paid” flag or amount as authoritative.
2. `stripe-webhook`: read the raw request body; verify `Stripe-Signature` with the server-only webhook secret and the official Stripe SDK; accept only the expected account, live/test mode, event type, gift metadata, checkout session, currency, and paid amount; invoke `record_verified_money_gift_payment` or `record_verified_money_gift_failure` only after all checks pass. The event primary key and session/payment unique constraints make retries idempotent. Return an error for mismatches so they are visible in provider logs.
3. `get-money-gift`: accept an opaque gift UUID and return only the recipient card fields and current server status needed by the UI. Never return recipient email hashes, checkout/session secrets, or payout references.
4. `claim-money-gift`: authenticate the recipient with Supabase Auth; HMAC the normalized verified email using a server-only key and compare it with `recipient_email_hmac`; require the gift to be `paid`; verify the recipient has completed that provider's onboarding; then call `claim_paid_money_gift` transactionally with the server-approved payout provider and method. This locks the gift row, permits one claim per gift, and creates a deterministic unique payout idempotency key.
5. `create-recipient-onboarding` / `send-recipient-payout`: after the claim, use provider-hosted identity/onboarding and payout APIs. Store only a provider account reference and onboarding status in `money_gift_recipient_accounts`, not bank credentials or identity documents. Never collect payout credentials in this site. Use the same persisted idempotency key on every retry, and change payout status only from verified provider events via `record_verified_money_gift_payout`. Keep gift claim status separate from payout status: `claimed` does **not** mean the payout completed.

## Trust boundaries and link rules

- The browser's `DEMO` paid selector and local storage are simulations only; users can alter both. They must never be accepted by production endpoints.
- A production share URL may contain a random gift UUID but never the amount, note, recipient email, checkout URL, payment secret, payout reference, or authorization token. Amount, note, and recipient-email HMAC stay server-side.
- Public tables have RLS enabled and no `anon`/`authenticated` access. Only server functions use the service-role credential. The SQL functions are also restricted to `service_role`; webhook signature verification must happen before calling the payment function.
- `money_gift_claims.gift_id` is the primary key, `money_gifts` locks during claim, and the payout idempotency key is unique. This prevents concurrent duplicate claims and gives payout retries a stable key.
- Use a verified account session for sender/recipient identity, rate-limit gift creation and claim attempts, validate CSRF/origin for browser endpoints, and log provider event IDs without logging secrets or full recipient details.

## Deployment checklist

1. Create a Supabase project and configure Auth email verification and redirect URLs.
2. Review and apply `migrations/20261215000000_money_gifts.sql` to a non-production project.
3. Implement and deploy the Edge Functions above. Store Supabase service role, email-HMAC, Stripe secret, and webhook-signing secrets only in Supabase Function Secrets.
4. Start with Stripe test mode and its signed test webhooks. Test mismatched amounts/sessions, duplicate event deliveries, unpaid sessions, unverified recipient email, simultaneous claims, payout retry/idempotency, and webhook failures.
5. Obtain explicit payment-provider approval for the exact gift-card/transfer flow, complete business and recipient verification, and review legal, tax, consumer-protection, refund, and chargeback obligations before any live-mode deployment.

No Supabase project, Stripe account, deployed endpoint, credentials, real checkout, or real payout is configured by this repository.
