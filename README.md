# Evergreen Greetings

A responsive, personalized Christmas and New Year greeting card built with plain HTML, CSS, and JavaScript. No build step, paid API, account, or external asset is required for the card and demo editor. Money gifts are demo-only until a real backend and approved payment provider are configured.

## Run locally

1. Keep `index.html`, `style.css`, and `script.js` together in the same folder.
2. Open `index.html` in Chrome, Edge, or another modern browser.
3. The public greeting is the default view. Select **Create a greeting** to open the separate editor.
4. Edit the recipient, message, sender, and occasion. The card preview and share link update as you type. Select **Copy** to copy the link.
5. Open `index.html?order=1` to preview and, when online, submit the customer order form through the configured Apps Script endpoint.

Clipboard access can be restricted when a page is opened as a local file. If automatic copying is unavailable, the editor explains how to copy the selected link manually. A published HTTPS link supports the standard clipboard API in current browsers.

## Customer orders and private Google Sheet

The order form is available at `?order=1` (for example, `index.html?order=1`). It collects the customer/contact and card details needed to fulfill an order, supports an optional gift-note field, and labels every money-gift choice **DEMO ONLY**. A demo selection is only recorded as a requested preview: it never changes the payment status and never represents money paid or transferred.

`script.js` is configured with the supplied Apps Script `/exec` endpoint. If you deploy a replacement endpoint, update the `ORDER_ENDPOINT` constant near the top of that file with its HTTPS `/exec` URL. The endpoint URL is public configuration, not a credential. The spreadsheet ID remains in Apps Script Script Properties; never place it or private credentials in frontend code. If the endpoint is unavailable or invalid, the form must not report a saved order.

The browser posts form data in the request body to a hidden response frame. Apps Script validates and sanitizes the input, writes the row, flushes the sheet, reads back the matching submission and its saved Order ID, and only then sends confirmation. Because Google redirects and nests Apps Script HTML in a sandboxed frame, the response page carries a safely serialized JSON payload and posts it from `window.top` to the fixed website origin `https://arsalbbutt467-design.github.io`. Google may serve the response from a generated `*-script.googleusercontent.com` host, so the page validates that HTTPS Google Apps Script host pattern and the active submission key rather than relying on one fixed generated hostname. It accepts success only with the expected response shape and a verified-format Order ID. This avoids cross-origin response reads while still requiring a correlated server confirmation. The page shows an order ID as saved only after that confirmation. This confirms an order request was recorded; it does not confirm payment or delivery, and no email receipt is sent. A timeout is reported as unconfirmed, not successful. For troubleshooting, browser-console and Apps Script execution logs record response stages and validation flags only; they do not include customer fields, Submission Key values, or Order ID values. Avoid `fetch` with `no-cors`: its opaque response cannot confirm a sheet write.

The Apps Script source is [apps-script/Code.gs](./apps-script/Code.gs). Configure Google Sheets and deploy the Web App:

1. Create a Google spreadsheet for orders. Keep its sharing restricted to your own account and trusted administrators; do not make the sheet public.
2. Open the spreadsheet and copy its ID from the URL between `/d/` and `/edit`.
3. Visit [Google Apps Script](https://script.google.com/), create a standalone project, and replace its starter code with the complete contents of `apps-script/Code.gs`.
4. In the Apps Script project's **Project Settings → Script properties**, add `SPREADSHEET_ID` with the spreadsheet ID as its value. This ID is private configuration, not an account password.
5. Save the project. Select `setupOrderSheet` in the function list and click **Run**. Review the requested Google authorization, approve access, and confirm the private spreadsheet now has an `Orders` tab with the expected headers. Do not rename or reorder those headers.
6. Select **Deploy → New deployment → Web app**. Set **Execute as** to your account, and set access to **Anyone** if Google offers anonymous access for your account. This allows public customers to submit orders while the spreadsheet itself remains private. If anonymous access is unavailable or prohibited by your account, do not make the sheet public; use a backend that supports public submissions instead.
7. Deploy, complete any authorization prompt, and copy the Web App URL ending in `/exec`. Do not share the spreadsheet or expose its ID.
8. Confirm `ORDER_ENDPOINT` in `script.js` matches the copied HTTPS `/exec` URL. It is already set to the supplied endpoint in this project. If you deploy a different Web App, replace the value and test the site before publishing. The frontend only accepts an HTTPS URL on `script.google.com` with the expected `/macros/s/.../exec` path.
9. After you change Apps Script code, update the deployment to a new version using **Deploy → Manage deployments → Edit**. The production `/exec` URL generally remains the same.
10. Submit a test order using `?order=1` and verify the success message's order ID matches exactly one new row in the private sheet. Try the same submission again only if needed; retries with the same submission key return the existing order instead of appending a duplicate. Delete test rows manually when finished.

For the connected endpoint, also verify that required browser fields reject empty values; directly altered server values (invalid occasion, design, or gift amount) are rejected without a sheet row; a filled honeypot is rejected; and a repeated request with the same submission key and unchanged data returns the original order ID. Confirm an invalid or unavailable endpoint never displays a saved-success message.

### Order sheet and admin workflow

The script creates columns for the unique order ID and timestamp, customer and recipient details, occasion, message, sender, design, optional **DEMO ONLY** gift selection/note, payment status, order status, instructions, final delivery link, and an internal duplicate-submission key. New rows always start with **Payment Status: Not configured / Unpaid** and **Order Status: New**. A money-gift selection cannot change either status.

Review new orders in the private `Orders` tab. Update **Order Status** to `Processing` when you begin work and `Completed` after delivery. Paste the final public card link into **Final Card Delivery Link**. Do not mark an order paid based on a demo gift choice. Never enter payment-card data, CVVs, passwords, or banking details in the sheet.

The endpoint has server-side field/length/occasion/design/amount validation, formula-injection protection, a hidden honeypot, a per-email limit of three new orders per ten minutes, a script lock, and idempotent submission keys. It does not collect IP addresses or payment credentials. Since the Web App accepts public submissions, these are basic abuse controls, not a guarantee against spam; monitor Apps Script executions and the sheet.

Google Sheets and Apps Script have free usage limits that can change. Google currently documents a six-minute maximum runtime per Apps Script execution and daily service quotas; a normal order uses one short execution and one sheet append. Review the current [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas) before a high-volume launch. No payment or email service is enabled by this order workflow.

### Personalization link

The public card accepts these URL parameters:

| Parameter | Meaning | Example |
| --- | --- | --- |
| `name` | Recipient | `Emma` |
| `message` | Greeting text | `Wishing you a joyful holiday!` |
| `from` | Sender | `Arsal` |
| `theme` | `christmas` or `newyear` | `newyear` |
| `design` | One of the eight card design names | `Royal Christmas` |

Example:

```text
https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/?name=Emma&message=Merry%20Christmas&from=Arsal&theme=christmas
```

The editor uses `?editor=1`; its generated share link removes editor mode. URL values are decoded by `URLSearchParams` and rendered as text, not HTML. Spaces and punctuation are encoded in the generated URL automatically.

## Optional money gifts (DEMO only)

In the editor, turn on **Include a money gift**, choose $5, $10, $20, $50, $100, or a custom amount from $1.00–$500.00, then add a gift note. The card preview shows the selected amount and a **Receive Your Gift** button. Demo payment states let you preview pending, paid, failed, and claimed experiences. All simulated states are explicitly labeled **DEMO**; no payment is collected and no payout happens.

The demo stores the gift amount, note, and state in the current browser's local storage. A generated public link includes only a random gift ID—not the amount or note. As a result, a demo gift link can show its details only in the same browser profile that created it; another device reports that demo details are unavailable. Real sharing and claiming require the backend described in [supabase/README.md](./supabase/README.md). Local demo storage is not secure, tamper-proof, or suitable for real funds.

Provider checkout and payout options are deliberately disabled. Never treat a demo “paid” or “claimed” state as proof that money moved.

## Two separate payment systems

The application intentionally does not collect money. System A (buying a card) and System B (sending a money gift to a recipient) are separate business flows; neither can change the other's status. The order form is only an order request. Its sheet status remains **Not configured / Unpaid** until a server-side provider integration is built, approved, and verified. Gift selections remain **DEMO ONLY**.

### System A — customer buys a card

The current form captures a card order through the optional Google Apps Script endpoint. That endpoint stores an order request in a private Google Sheet; it does not calculate an approved price, create checkout, verify payment, or receive provider webhooks. GitHub Pages must never hold merchant secrets or decide that an order is paid.

For a future checkout, use a separate trusted backend endpoint that loads the price and currency from a server-controlled catalog, creates a hosted checkout session, and associates it with a unique server-generated order ID. Mark payment as successful only after verifying the provider's signed webhook and matching its amount, currency, order, and transaction identifiers. Keep card-payment events separate from order fulfillment status. Admin order review can remain in the private sheet until authenticated admin access exists.

### System B — sender-funded money gift

The gift editor and recipient claim dialog remain local browser simulations. They do not collect payment or payout details, and localStorage states are editable by the user. Never use them as payment evidence. Keep real gift payments and recipient payouts disabled unless a provider explicitly approves the exact countries, currencies, gift model, recipient verification, and disbursement path. A merchant payout to the business is not proof of a supported third-party recipient payout.

The migration in [supabase/migrations/20261215000000_money_gifts.sql](./supabase/migrations/20261215000000_money_gifts.sql) is an inactive database foundation only; it is not connected to the public site, Google Sheet, or any payment provider. Read [supabase/README.md](./supabase/README.md) for the trust boundaries and the missing implementation. No real-money gift flow is available.

### Provider research (reviewed 2026-02-13)

**Safepay is a candidate for System A only, not a confirmed choice.** Its official documentation describes server-created hosted checkout sessions, server-side API authentication, and signed webhooks using `X-SFPY-SIGNATURE`/HMAC. The checkout guide's API example uses USD, but I could not verify the supported-currency list or production settlement terms; that example does not confirm a Pakistan-based merchant can use USD checkout or settle in USD. Its public pricing page currently lists domestic card processing at **2.9% + PKR 30** per successful charge and an additional **0.3%** for international cards; wallets and Raast have separate listed rates. These are published figures, not a quote or a guarantee of availability for this business.

Safepay requires a production application and KYC approval before live payments. Its published business documents vary by entity type and include identity, business bank-account, and tax documentation. Still to confirm directly with Safepay: approval of this custom digital greeting-card service, allowed merchant country and business structure, exact enabled customer methods, charge currency, settlement currency and conversion fees, refunds/disputes, and availability/fees of each method. The available documentation reviewed does **not** establish a marketplace or recipient-payout product for System B. Do not treat Safepay's merchant instant payout as a third-party gift payout.

**Stripe is not a suitable default:** Pakistan is not on Stripe's published list of countries where a business can open a standard payments account. Do not build around Stripe Checkout or Connect unless Stripe later confirms country eligibility and approves both use cases in writing. Lemon Squeezy is also not a presumed alternative: its prohibited-products policy lists services such as design, so this greeting-card service needs explicit written approval before consideration. PayPal/Paddle availability and these precise use cases were not verified in this research; they are not offered as available methods.

Official references: [Safepay hosted checkout guide](https://safepay-docs.netlify.app/build-your-integration/express-checkout/), [Safepay webhook signature verification](https://safepay-docs.netlify.app/developers/webhooks/verify-hmac-signatures/), [Safepay production requirements](https://safepay-docs.netlify.app/payments/go-live-checklist/), [Safepay required documents](https://safepay-docs.netlify.app/setup-safepay/create-account/required-documents/), [Safepay pricing](https://safepay.pk/pricing), [Stripe global availability](https://stripe.com/global), and [Lemon Squeezy prohibited products](https://docs.lemonsqueezy.com/help/getting-started/prohibited-products).

### Suggested USD packages (proposals only; not checkout prices)

These are starting points for marketplace listings, not approved catalog values. Do not add them to checkout until you approve the service scope, provider cost, taxes, and marketplace fees.

| Tier | Suggested price | Suggested deliverables |
| --- | ---: | --- |
| Basic | $5 | One personalized card link, one theme, one text revision |
| Standard | $10 | One personalized card link, choice of Christmas or New Year, up to two text revisions |
| Premium | $20 | Two card versions (Christmas and New Year), up to three text revisions |

Safepay's listed fixed PKR 30 card fee plus percentage makes low-priced transactions sensitive to exchange rates; its international-card pricing and your settlement/FX costs need a provider quote. The package amounts above are **not final** and do not account for taxes, chargebacks, marketplace fees, or currency conversion.

### Exact setup still required

1. Contact Safepay and request written confirmation for the merchant country, legal business type, digital greeting-card service, target customer countries, USD charge/settlement currencies, enabled methods, fee schedule, refund/dispute handling, and production approval.
2. Do not enable money gifts: independently confirm whether a provider supports sender-funded gifts and compliant third-party payout in the relevant countries, including recipient KYC, fees, refunds, and legal requirements. No such provider is currently verified.
3. If System A is approved, implement a backend (for example, Supabase Edge Functions) with private environment secrets, server-calculated prices, hosted checkout, signed raw-body webhook verification, idempotent event handling, and independent order/payment statuses. Use Apps Script only for order management, not payment verification.
4. Configure and test a provider sandbox, database, webhook endpoint, and private-sheet synchronization before any live approval. The existing `.env.example` contains names only; no code currently loads it and it contains no credentials.
5. Obtain your approval before adding prices or enabling any real transaction. No account, endpoint, provider key, webhook, or deployment is configured by this repository.

Supabase may provide a free tier for an initial backend; verify current quotas, inactivity/pause behavior, and whether the chosen plan is sufficient before use at [Supabase pricing](https://supabase.com/pricing). A provider account, per-transaction fees, FX, disputes, and potential tax/compliance costs are separate.

## Publish with GitHub Pages (free)

The existing repository is [arsalbbutt467-design/merry-christmas-business](https://github.com/arsalbbutt467-design/merry-christmas-business), with the live site at [arsalbbutt467-design.github.io/merry-christmas-business](https://arsalbbutt467-design.github.io/merry-christmas-business/). Update that repository rather than creating a second one. Keep `index.html`, `style.css`, and `script.js` in the repository root, and include `README.md`, `apps-script/`, and `supabase/` so the setup and architecture links work. Apps Script code is not executed by GitHub Pages.

1. Review the files you intend to publish and make sure no `.env` file, spreadsheet ID, or private credential is included.
2. Upload or push the updated project files to the existing repository's `main` branch. Preserve the root-file and folder layout above.
3. Open the repository's **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save if Pages is not already configured that way.
4. Wait for the Pages deployment to finish. The published address is `https://arsalbbutt467-design.github.io/merry-christmas-business/`.
5. Test the public card at that address. Test the separate editor by adding `?editor=1`: `https://arsalbbutt467-design.github.io/merry-christmas-business/?editor=1`. Do not add a `/editor` path; the editor is a query-string mode.
6. Test a personalized New Year card using the public address and a query string, for example:

   ```text
   https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/?name=Zo%C3%AB%20Lee&message=Peace%20%26%20joy%20to%20you%21&from=Arsal&theme=newyear
   ```

7. Test the editor's live preview, copy link, and reset. Confirm that `style.css` and `script.js` load in browser developer tools, the console has no errors, and the card fits a narrow mobile viewport.
8. Test the order form at `?order=1`. Verify the confirmed order ID matches exactly one row in the private sheet; if using a test order, remove its row after verification. If the endpoint is unavailable, the form must report that no order is confirmed. If trying a money-gift preview, confirm the editor, card, claim dialog, and order form say **DEMO**. Demo gifts are not payments or payouts.
9. GitHub Pages updates only after changes are committed or uploaded to the repository; editing a separate local folder does not publish those changes automatically.

The local `file:///` URL is useful for previewing on your computer, but share the published HTTPS address with customers. Never add payment keys or other secrets to the GitHub repository or website files.

## Eight card designs

The gallery in `?editor=1` includes Evergreen Classic, Golden New Year, Royal Christmas, Minimal Christmas, Cute Christmas, Romantic Christmas, Winter Watercolor, and New Year Luxury. The selected design is included in personalized share links and submitted to the order form as `card_design`.

Personalized links also accept the optional `design` parameter:

```text
?name=Emma&message=Happy%20holidays&from=Arsal&theme=christmas&design=Royal%20Christmas
```

Invalid design values fall back to Evergreen Classic.

## Three demo cards

Replace `YOUR-USERNAME` and `YOUR-REPOSITORY` with your Pages address:

1. **Classic Christmas:** `?name=Emma&message=May%20your%20Christmas%20be%20filled%20with%20love%2C%20joy%2C%20and%20beautiful%20memories.&from=Arsal&theme=christmas`
2. **Warm holiday wishes:** `?name=The%20Morgan%20Family&message=Wishing%20you%20a%20cozy%20holiday%20and%20a%20bright%20year%20ahead.&from=The%20Lees&theme=christmas`
3. **New Year sparkle:** `?name=Zoe&message=May%202027%20bring%20you%20joy%2C%20adventure%2C%20and%20new%20beginnings.&from=Sam&theme=newyear`

To turn an example into a link, append its query string to your Pages address. You can also enter the details in the editor and copy the resulting link.

## Simple customer workflow

1. Share a demo or describe the available personalization options.
2. After agreeing on the order through the marketplace, collect the recipient's name, exact greeting, sender name, preferred theme, and any spelling or capitalization requirements.
3. Enter the approved details in the editor and preview the card. Confirm long messages and names with the customer.
4. Copy the generated public link, open it in a fresh browser tab, and proofread it.
5. Deliver the link through the marketplace with a brief note. When the Google Sheets order workflow is configured, its order/payment statuses are still manual; this static site does not process payments.

### Suggested service packages

Adapt package contents, turnaround, and prices to your own service. Do not promise custom features you have not agreed to provide.

- **Basic — proposed $5:** One personalized card link, one theme, and one text revision.
- **Standard — proposed $10:** One personalized card link, choice of Christmas or New Year theme, and up to two text revisions.
- **Premium — proposed $20:** Two personalized card versions, both themes, and up to three text revisions.

Prices are suggestions only, not checkout prices; confirm scope, fees, taxes, and your final pricing before offering them.

### Sample Fiverr gig description

> I will create a polished, personalized animated Christmas or New Year greeting card link for your loved ones, clients, or team. Choose a festive theme and provide your recipient name, message, and sender name. I will preview and proofread the details, then deliver a shareable link that works on mobile and desktop. Please send the exact spelling and message you want displayed. Custom artwork, music, and features beyond the listed package are not included unless agreed in advance.

### Sample delivery message

> Your personalized greeting card is ready: [paste your published card link]. I checked the recipient name, message, sender, and selected theme. Please open the link on your phone or computer and let me know through the marketplace if you need an agreed revision. Thank you, and happy holidays!

## Accessibility and compatibility

- The interface adapts for small screens and supports keyboard focus.
- The greeting text uses safe text rendering.
- Snow and decorative motion are disabled or reduced when `prefers-reduced-motion` is enabled.
- All visuals are made with CSS and text; there are no external images, fonts, or paid services.
