# Deploying Ancient Herbs to a public URL

This app is a Node (Express) server + PostgreSQL database, so it needs a host
that runs both. The repo includes a **Render blueprint** (`render.yaml`) that
provisions the web service and the database together.

## Deploy on Render (recommended, mostly clicks)

1. Go to **https://render.com** and sign up / log in (you can sign in with GitHub).
2. Click **New +** (top right) → **Blueprint**.
3. **Connect your GitHub** if asked, and pick the repository
   **`poojarad/ancient-herbs-ecommerce-site`**.
4. Render reads `render.yaml` and shows it will create:
   - a **web service** named `ancient-herbs`, and
   - a **PostgreSQL database** named `ancient-herbs-db`.
   Click **Apply** (free plan is pre-selected).
5. Wait a few minutes for the first build. When it finishes, your store is live at
   a URL like **`https://ancient-herbs.onrender.com`**.
   - The app creates its tables and seeds the catalogue automatically on first start.

### Set up your owner login (required for the back office)

The back office is protected, so after the first deploy add three environment
variables so you can sign in as the owner:

1. On Render, open the **ancient-herbs** web service → **Environment** (left menu).
2. Add these (click **Add Environment Variable** for each), then **Save changes**
   (Render redeploys automatically):
   - `ADMIN_EMAIL` → the email you'll sign in with (e.g. `you@yourstore.com`)
   - `ADMIN_PASSWORD` → a strong password
   - `JWT_SECRET` → any long random string (e.g. mash the keyboard for 40+ chars)
3. After it redeploys, open your store, click the **account icon** (top-right),
   sign in with that email/password, and the **Back office** tab appears.

Customers don't need any of this — they just click the account icon and
**Create account** to register, then shop.

That's it — share your store URL and anyone can register and buy.

### Good to know about the free plan
- The web service **sleeps after ~15 minutes idle**; the first visit after that
  takes ~30–60 seconds to wake, then it's fast. Upgrading the service removes this.
- Render's **free database expires after ~30 days**. For an ongoing store, upgrade
  the database to a paid plan (your data and settings stay).

## Alternative: Railway

1. Go to **https://railway.app**, **New Project → Deploy from GitHub repo** and pick
   this repository.
2. In the project, **New → Database → PostgreSQL**.
3. On the app service → **Variables**, add `DATABASE_URL` set to the Postgres
   service's connection string (Railway exposes it as a reference), and
   `PAYMENT_PROVIDER=mock`. Set the start command to `npm --prefix server start`.
4. Deploy; Railway gives you a public domain under **Settings → Networking**.

## Environment variables the app reads

| Variable | Purpose | Default |
|----------|---------|---------|
| `DATABASE_URL` | PostgreSQL connection string | local Docker URL |
| `PORT` | Port to listen on | provided by the host |
| `PAYMENT_PROVIDER` | `mock`, `stripe`, or `razorpay` | `mock` |
| `DATABASE_SSL` | set `true` if your host needs SSL and the URL omits `sslmode=require` | off |

## Payments (Stripe)

The checkout uses a **mock** provider by default (no real money). To take **real
payments** via Stripe Checkout — customers pay on Stripe's hosted page, no card
details touch your site:

1. Create a free account at **https://stripe.com**.
2. Dashboard → **Developers → API keys** → copy the **Secret key** (`sk_test_...`).
3. On Render → **ancient-herbs** service → **Environment**, add and save:
   - `PAYMENT_PROVIDER` = `stripe`
   - `STRIPE_SECRET_KEY` = your secret key
4. Test on the live site: Checkout sends you to Stripe; pay with test card
   **4242 4242 4242 4242**, any future expiry, any CVC. You return to the store
   and the order shows **paid**.
5. Recommended for reliability: **Developers → Webhooks → Add endpoint** at
   `https://<your-app>.onrender.com/api/webhooks/stripe` for event
   `checkout.session.completed`, and put its signing secret (`whsec_...`) in a
   `STRIPE_WEBHOOK_SECRET` env var.

Amounts are charged in **AED**. To go live (real money), activate your Stripe
account (business/KYC) and use the live `sk_live_...` key.

## Other integrations

Courier automation (Shiprocket), WhatsApp notifications, and mobile apps are
separate integrations that each require their own accounts.
