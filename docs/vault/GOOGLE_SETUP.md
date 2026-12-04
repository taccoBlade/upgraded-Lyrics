# Google Cloud & Google Drive Setup Guide (PROJECT VAULT)

Follow these exact steps to grant GATEKEEP **read-only access to a single dedicated Google Drive folder** on the **free Standard Tier** with zero billing required.

> [!CAUTION]
> **Never paste your service account JSON key or private key into chat, and never commit `.env.local` or key files to GitHub.**

---

## Step 1: Create a Google Cloud Project

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Sign in with the Google account that owns your 4 TB Google Drive.
3. In the top bar, click the **Select a project** dropdown (next to the Google Cloud logo).
4. In the modal, click **NEW PROJECT** (top-right).
5. Fill in:
   - **Project name:** `gatekeep-vault`
   - **Organization / Location:** Leave as **No organization** (or your default).
6. Click **CREATE**.
7. Wait for the notification, then click **SELECT PROJECT** (or pick `gatekeep-vault` from the top bar dropdown).

---

## Step 2: Confirm Free-Tier & Billing Configuration

1. In the left navigation menu (hamburger icon `≡`), click **Billing**.
2. Confirm that **no billing account is linked** (or do not link one).
   - Google Drive API v3 Standard Tier does **not** require a billing account or credit card.
   - Keeping billing unlinked guarantees **$0.00** unexpected charges.

---

## Step 3: Enable Google Drive API v3

1. In the top search bar of Google Cloud Console, type **`Google Drive API`** and press Enter.
2. Click **Google Drive API** in the Marketplace/API results.
3. Click the blue **ENABLE** button.
4. Confirm the API status shows **API Enabled**.

---

## Step 4: Create a Dedicated Service Account (Read-Only Auth)

1. In the left navigation menu, go to **IAM & Admin** → **Service Accounts** (or search `Service Accounts` in the top bar).
2. Click **+ CREATE SERVICE ACCOUNT** at the top.
3. Fill in **Service account details**:
   - **Service account name:** `gatekeep-vault-reader`
   - **Service account ID:** `gatekeep-vault-reader` (auto-filled)
   - **Description:** `Read-only access to GATEKEEP_VAULT Drive folder`
4. Click **CREATE AND CONTINUE**.
5. **Grant this service account access to project:** Leave blank (do **not** add project-wide IAM roles) and click **CONTINUE**.
6. **Grant users access to this service account:** Leave blank and click **DONE**.
7. On the Service Accounts list, **copy the Email address** of `gatekeep-vault-reader` (it looks like `gatekeep-vault-reader@gatekeep-vault.iam.gserviceaccount.com`). You will need this in Step 6.

### Create the JSON Key
8. Click on the `gatekeep-vault-reader@...` email to open its details page.
9. Click the **KEYS** tab at the top.
10. Click **ADD KEY** → **Create new key**.
11. Select **JSON** and click **CREATE**.
12. Your browser will download a `.json` file (e.g. `gatekeep-vault-xxxx.json`). Move it to a safe local folder **outside** the git repository (e.g., `C:\Users\saumy\.secrets\gatekeep-vault.json`).

> [!WARNING]
> **If you see `iam.disableServiceAccountKeyCreation` ("An organisation policy that blocks service accounts key creation"):**
> - **Fastest fix (if you used a work/school/org account):** Switch to your personal `@gmail.com` account (with **No organization**) in Google Cloud Console and create the project there — personal Gmail projects do not enforce this policy.
> - **Alternative (if your project must stay in an organization):** Skip Service Account keys and use **OAuth 2.0 Client ID + Refresh Token** (`drive.readonly` scope) instead:
>   1. In Google Cloud Console, go to **APIs & Services → OAuth consent screen** → choose **External** (or **Internal** if Workspace) → fill App name `GATEKEEP VAULT` & your email → **Save and Continue** → add scope `https://www.googleapis.com/auth/drive.readonly` → add your Google email under **Test users** → **Save**.
>   2. Go to **APIs & Services → Credentials → + CREATE CREDENTIALS → OAuth client ID** → Application type: **Web application** → Name: `gatekeep-vault-oauth` → Authorized redirect URI: `https://developers.google.com/oauthplayground` → **CREATE**. Copy **Client ID** and **Client Secret**.
>   3. Open [Google OAuth Playground](https://developers.google.com/oauthplayground/), click the **⚙ Gear icon** (top-right) → check **Use your own OAuth credentials** → paste your Client ID & Client Secret.
>   4. In Step 1 on the left, enter `https://www.googleapis.com/auth/drive.readonly` → **Authorize APIs** → sign in and allow.
>   5. In Step 2, click **Exchange authorization code for tokens** → copy the **`Refresh token`**.
>   6. Put `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REFRESH_TOKEN` in `.env.local` instead of the service account variables.

---

## Step 5: Create the Dedicated Google Drive Music Folder

1. Open [Google Drive](https://drive.google.com/) in the same Google account.
2. Click **+ New** (top-left) → **New folder**.
3. Name it **`GATEKEEP_VAULT`** and click **Create**.
4. Open **`GATEKEEP_VAULT`** and organize artist/album subfolders inside it (nested folders are supported), e.g.:
   - `AP Dhillon/`
   - `The Weeknd/`
   - `Central Cee/`
   - `Arijit Singh/`
   - `Nanku/`
   - `Frank Ocean/`
   - `Karan Aujla/`
   - `Other Artists/`

---

## Step 6: Share ONLY `GATEKEEP_VAULT` with the Service Account

1. Go back to **My Drive**, right-click **`GATEKEEP_VAULT`** (or click the `⋮` menu on it).
2. Click **Share** → **Share**.
3. In the **Add people, groups, and calendar events** field, paste the service account email from Step 4 (`gatekeep-vault-reader@gatekeep-vault.iam.gserviceaccount.com`).
4. Change the role dropdown on the right from **Editor** to **Viewer** (critical: read-only).
5. **Uncheck** "Notify people" (service accounts cannot receive emails).
6. Click **Share** (or **Send**).

> [!IMPORTANT]
> Because only `GATEKEEP_VAULT` is shared, the service account **cannot** see or read any other file or folder in your personal 4 TB Google Drive.

---

## Step 7: Obtain the Folder ID

1. Double-click **`GATEKEEP_VAULT`** in Google Drive to open it.
2. Look at your browser's address bar. The URL will look like:
   `https://drive.google.com/drive/folders/1AbCDeFgHiJkLmNoPqRsTuVwXyZ012345`
3. Copy the string after `/folders/` — e.g. `1AbCDeFgHiJkLmNoPqRsTuVwXyZ012345`. That is your **`GOOGLE_DRIVE_VAULT_FOLDER_ID`**.

---

## Step 8: Configure Secure Backend Environment Variables

Open (or create) `.env.local` in `c:\Users\saumy\Downloads\IDEA03\.env.local` (verify `.env.local` is in `.gitignore`). Add these server-only variables (never prefix with `NEXT_PUBLIC_`):

```env
# Google Drive VAULT (Server-only)
GOOGLE_DRIVE_VAULT_FOLDER_ID="your-folder-id-from-step-7"
GOOGLE_SERVICE_ACCOUNT_EMAIL="gatekeep-vault-reader@gatekeep-vault.iam.gserviceaccount.com"
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"

# Optional: Owner user ID (Supabase auth.users.id) for VAULT admin routes
VAULT_OWNER_USER_ID="your-supabase-user-uuid"
```

- Open the downloaded `.json` key file in Notepad/VS Code:
  - Copy `"client_email"` → `GOOGLE_SERVICE_ACCOUNT_EMAIL`
  - Copy `"private_key"` (including `-----BEGIN PRIVATE KEY-----` and `\n` escapes) → `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- For Vercel (later, when deploying): add the exact same variables in **Vercel Dashboard → Project → Settings → Environment Variables** (Production/Preview as needed).

---

## Step 9: Verify API Connectivity

Once you have added the variables to `.env.local` and uploaded 1–20 test audio files into `GATEKEEP_VAULT`, let me know. In **Phase 2**, we will run a local server-side verification script/endpoint that:
1. Mints a read-only OAuth2 token using `https://www.googleapis.com/auth/drive.readonly`.
2. Lists only the contents of `GOOGLE_DRIVE_VAULT_FOLDER_ID`.
3. Confirms zero access to files outside that folder and zero billing/quota errors.
