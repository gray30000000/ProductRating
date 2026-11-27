# Product Rating

An Angular web app for rating products and sharing the ratings with friends.

- **Scan to rate**: scan a barcode with the phone camera, take a photo, give it 1–5 stars and a note.
  Food products are filled in automatically from [Open Food Facts](https://world.openfoodfacts.org).
- **Scan or search to look up**: scan a barcode (or search by name, brand, barcode or note) to find a rating you made before.
- **Groups**: create a group, share the invite code or link, and everyone in it sees each other's ratings,
  with averages per product and a "top rated" list for the group.
- Works on phones (add it to your home screen) and desktops. Hosted as a static site on GitHub Pages.

## How it works

GitHub Pages only serves static files, so the data lives in a free [Supabase](https://supabase.com) project
that the app talks to directly from the browser:

| Piece | Where |
| --- | --- |
| Accounts | Supabase Auth, email login link or code (no passwords) |
| Products, ratings, groups | Supabase Postgres ([`supabase/schema.sql`](supabase/schema.sql)) |
| Photos | Supabase Storage, private `photos` bucket, shrunk to ≤1280px JPEG before upload |
| Who can see what | Postgres row level security: your ratings and photos are visible to you and people who share a group with you. Products (name, brand, barcode) are shared by everyone so ratings line up. |

The Supabase publishable (anon) key is embedded in the site. That's how Supabase is designed to be used:
the key only grants what the security policies in `schema.sql` allow.

Barcode scanning uses the browser's built-in `BarcodeDetector` where it exists (Chrome on Android, macOS)
and falls back to [ZXing](https://github.com/zxing-js/browser) elsewhere (iPhone Safari, Windows, Firefox).
The camera needs HTTPS, which GitHub Pages provides (and `localhost` is allowed for development).

## Setup

### 1. Create the Supabase project (free)

1. Sign up at [supabase.com](https://supabase.com) and create a new project.
2. Open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), and run it.
   This creates the tables, security policies and the `photos` storage bucket.
3. **Authentication → URL Configuration**:
   - **Site URL**: your GitHub Pages address, e.g. `https://<your-user>.github.io/<repo-name>/`
   - **Redirect URLs**: add the same address and `http://localhost:4200/`
4. *(Recommended)* **Authentication → Emails → Templates**: in both **Magic Link** and **Confirm signup**, add
   `<p>Or enter this code: {{ .Token }}</p>`. Then people can sign in by typing the code, which is handy when
   the email opens in a different browser than the app (for example on iPhone, if the app is on the home screen).
5. *(Optional)* Supabase's built-in email sender is limited to a few emails per hour. For more users,
   set up your own SMTP under **Authentication → Emails → SMTP Settings**.
6. Copy the **Project URL** and the **publishable key** (called *anon public* key in older projects) from
   **Project Settings → API Keys** / **Data API**.

### 2. Run locally

Put the two values in [`src/environments/environment.ts`](src/environments/environment.ts), then:

```powershell
npm install
npm start
```

Open http://localhost:4200. To test the camera on your phone, it has to be served over HTTPS, so deploying
to GitHub Pages is the easiest way.

### 3. Deploy to GitHub Pages

1. Push this folder to a GitHub repository (branch `main`).
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Either commit the values in `environment.ts`, or keep that file empty and add **repository variables**
   `SUPABASE_URL` and `SUPABASE_KEY` under **Settings → Secrets and variables → Actions → Variables**.
4. Push to `main` (or run the workflow by hand from the **Actions** tab). The site appears at
   `https://<your-user>.github.io/<repo-name>/`.

The app uses hash URLs (`…/#/groups`) so links and page reloads work on GitHub Pages without server-side routing.

### 4. Install it on your phone

The app is a Progressive Web App (manifest, icons and an Angular service worker), so it can be installed
and opens full-screen like a normal app:

- **Android (Chrome)**: open the site, then tap **Install app** in the banner or ⋮ menu.
- **iPhone (Safari)**: open the site, tap **Share → Add to Home Screen**.

On iPhone, an installed app keeps its own storage, so a login link from the email opens in Safari instead of
the app. Sign in by typing the code from the email instead (see setup step 1.4 for adding the code to the email).

When a new version is deployed, the installed app shows an **Update** banner the next time it's opened.

The logo source is [`public/icons/icon.svg`](public/icons/icon.svg).

## Project layout

```
src/app/
  core/        Supabase client, auth, data access, photo upload, barcode helpers
  shared/      barcode scanner, star rating, photo, icons
  pages/       my ratings (search + scan), rate, product, groups, group, join link, account, login, setup
supabase/schema.sql   database, security policies and storage bucket
.github/workflows/deploy.yml   builds and publishes to GitHub Pages
```

Built with Angular 21 (standalone components, signals, zoneless). Angular 21 is used because it still supports
Node 20; with Node 22+ you can `ng update` to newer versions.
