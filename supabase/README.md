# Payment backend architecture (not deployed)

This repository currently has no payment backend. The public site is static, the Apps Script endpoint only records order requests, and the optional money-gift flow is a browser-local demo. This document describes the trust boundaries for future work; it does not enable checkout or payout.

## Keep the two systems separate

### System A: purchase a greeting card

The customer pays Evergreen Greetings. Use a server-only `card_orders` record and `card_payment_events` ledger (or an equivalently private schema) separate from the existing Apps Script order-request sheet. The backend must:

1. Validate form fields and choose product price/currency from a server-controlled, owner-approved catalog. Never accept a total or payment status from the browser.
2. Generate the order ID and idempotency key on the server, create a hosted checkout session, and save its provider reference against that order before returning the checkout URL.
3. Verify the provider's signature over the raw webhook body. Verify expected merchant/account, event, reference, amount, and currency before atomically recording payment. Treat browser redirects as display-only; they cannot mark an order paid.
4. Deduplicate provider event IDs and payment references. Keep `payment_status` (for example `unpaid`, `pending`, `paid`, `failed`, `refunded`) separate from fulfillment `order_status` (`new`, `processing`, `completed`, `cancelled`).
5. Synchronize only confirmed order details/status to the private Google Sheet. Never put secrets, payment credentials, or webhook trust in GitHub Pages or a public Apps Script endpoint.

### System B: money gift intended for a recipient

This is not card-sale revenue. The gift editor, `localStorage`, and “paid/claimed (DEMO)” selections are untrusted simulations and must not be sent to a payment endpoint. Keep this feature **DEMO ONLY** until a provider confirms in writing that it supports the sender-funded model, required countries/currencies, recipient onboarding/KYC, compliant third-party disbursements, refunds, and applicable legal obligations.

The existing migration `migrations/20261215000000_money_gifts.sql` is an inactive schema prototype for a future gift system. No functions, provider, authentication flow, email verification, or payout integration have been deployed. Do not apply it to production. In particular, its SQL functions only protect state transitions when called by a trusted server; the migration alone does not authenticate recipients or verify provider events.

If a suitable provider is approved, gift records, payment events, claims, and payout events must be stored separately from `card_orders`. Recipient details and amounts stay server-side; links may carry only unguessable IDs. Verify recipient identity and provider onboarding on the backend, lock rows for claims, and use durable unique event/payout idempotency keys. A claim is not a completed transfer; only a verified provider payout event may show a transfer as completed.

## Provider findings and adapter boundary

Do not assume Stripe is eligible: Pakistan is not on Stripe's published standard payments account availability list. Safepay documents hosted merchant checkout, server API authentication, and HMAC-signed webhooks, and its pricing page publishes domestic card pricing of 2.9% + PKR 30 with an additional 0.3% for international cards. The documentation reviewed does not confirm this merchant's approval, USD settlement, the exact enabled methods for this business, or a recipient-payout/marketplace product. Safepay is therefore only a possible **System A** candidate after written provider confirmation; its merchant instant payout is not evidence of third-party gift payout capability. Lemon Squeezy's prohibited-products guidance includes design services, so do not treat it as available without explicit approval. Other providers remain unverified.

Keep all future providers behind backend adapters such as:

- `createMerchantCheckout(order)` / `verifyMerchantWebhook(rawBody, headers)` for System A.
- Separate `createGiftCheckout(gift)` / `verifyGiftPaymentWebhook(...)` and `createRecipientPayout(...)` / `verifyPayoutWebhook(...)` for System B, only if provider eligibility is confirmed.

Never share status transitions or ledgers between those adapters. Select payment methods only from the provider account's actual production configuration and confirmation, not a hardcoded list in the frontend.

## Hosting and secrets

- GitHub Pages remains a public frontend only. A serverless backend such as Supabase Edge Functions may be evaluated for server-side logic, but a free tier is subject to quotas and plan changes. Check [Supabase pricing](https://supabase.com/pricing) before choosing it.
- Put production secrets in the chosen backend's secret manager. `.env.example` is a names-only template and is not loaded by the current project. `.env` files are ignored by Git.
- Do not collect card numbers, CVV, passwords, bank details, or payout credentials. Use the provider's hosted checkout and hosted recipient onboarding.
- Do not expose a Supabase service-role key. Public database access should be denied by default; only authenticated server functions may update payment states.
- Keep admin operations in the private Google Sheet until secure server-side admin authentication is implemented.

## What remains before real payments

1. Obtain written Safepay confirmation for the Pakistan business, digital greeting-card service, buyer countries, charge and settlement currencies, available methods, fees, refunds, and production approval—or select another provider after equivalent verification.
2. Owner approves final service prices and terms. Values in the main README are proposals only and must not be used by checkout.
3. Implement and test System A backend, database schema, hosted checkout, signed webhooks, idempotency, and order-sheet synchronization in provider sandbox.
4. Keep System B disabled until a provider separately approves the recipient-payout model and eligible countries; then implement and test recipient onboarding, claim authentication, payout and refund webhooks.
5. Test duplicate requests/events, mismatched totals/currencies/references, payment pending/failure/cancellation/refund, races on claims, and verified payout success/failure before considering launch.
6. Only after sandbox tests, owner approval, provider production approval, and legal/tax review should a live configuration be considered.

No Supabase project, provider account, checkout, webhook, credential, payment, recipient verification, payout, or deployment is currently configured.
