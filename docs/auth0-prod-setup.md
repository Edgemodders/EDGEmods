# Setting up Auth0 for the live site

The owner's checklist for the **production** Auth0 tenant, the one players sign in with on https://edgemods.ai. Every value on this page is the production one: nothing here needs changing from the development guide. The development tenant (`edgemods-dev`, [Auth0 setup](auth0-setup.html)) stays as it is, for the website on the PC.

Written 2026-12-19 and checked against Auth0's docs that day. Google's and Amazon's screens change their names now and then: if a menu name here does not match, look for the nearest one.

It takes about an hour, plus waiting for DNS and for Amazon to answer the SES request.

**Secrets stay out of chats and git.** Client secrets go straight from the dashboard into `/etc/edgemods.env` on the server, typed in by you. Domains and client ids are not secret: those you can share with Claude.

## Before you start

| What | Why |
|---|---|
| You can add DNS records for `edgemods.ai` | The login domain (step 2) and Amazon SES (step 3) each need records |
| The privacy and terms pages are agreed (MD5) | Google's consent screen (step 4) asks for their addresses, `https://edgemods.ai/privacy` and `https://edgemods.ai/terms` |
| A notepad for the values that are not secret | The tenant domain and the client ids, to check the settings file at the end |

## What you will make

| Where | What | Used for |
|---|---|---|
| Auth0 | The tenant `edgemods` | Players' accounts, kept apart from the development tenant and from TheLostRealms |
| Auth0 + DNS | The login domain `login.edgemods.ai` | The sign-in page on EDGEmods' own name |
| Amazon SES + Auth0 | Email from `no-reply@edgemods.ai` | Sign-up checks and password resets. Auth0's built-in email is for testing only |
| Google Cloud | The project "EDGEmods", its consent screen and an OAuth client | Sign in with Google, showing EDGEmods' name |
| GitHub | The OAuth App "EDGEmods" | Sign in with GitHub. Modders must, to publish |
| Auth0 | The applications "EDGEmods website", "EDGEmods server", "EDGEmods for VS Code", "EDGEmods in game", and the API "EDGEmods API" | The same five as on the development tenant |
| The server | The sign-in lines in `/etc/edgemods.env` | What the website reads when it starts |

## 1. The tenant

1. Sign in at https://manage.auth0.com. Tenant menu (top left) › **Create tenant**.
2. **Tenant domain:** `edgemods`. If it is taken, pick another and note it.
3. **Region:** the US, as the development tenant. It cannot be changed later.
4. **Environment tag:** Production.
5. In the new tenant, **Settings** › **General**:

   | Field | Value |
   |---|---|
   | Friendly name | `EDGEmods` |
   | Logo URL | `https://edgemodders.github.io/EDGEmods/assets/brand/icon.png` |
   | Support email | an address you read |

The tenant's own domain is now `edgemods.us.auth0.com` (or the name you got). Write it down: it goes in the settings file as the **management domain**.

## 2. The login domain

1. **Branding** › **Custom Domains**. Enter `login.edgemods.ai`, pick **Auth0-managed certificates**, **Add Domain**. Auth0 may ask for a credit card on file to verify the tenant first; it is not charged (unverified on 2026-12-19: Auth0's docs do not say).
2. Auth0 shows a **CNAME** value. At your DNS host for `edgemods.ai`, add:

   | Record type | Name | Value |
   |---|---|---|
   | CNAME | `login` (that is, `login.edgemods.ai`) | the value Auth0 shows |

   Leave any proxy off on this record (Cloudflare's orange cloud, for example), and no CNAME flattening: Auth0 stays on "pending" with either. Keep the record for good: Auth0 renews the certificate through it.
3. Back in Auth0, **Verify**. It may take a few minutes. When it says ready, switch on **Use Custom Domain in Emails** on the same page.

From here on, Google and GitHub send people back to `https://login.edgemods.ai/login/callback`.

## 3. Email through Amazon SES

On the AWS account the server is on, in one region (the server's region is simplest):

1. **Amazon SES** › **Identities** › **Create identity** › **Domain**: `edgemods.ai`. SES shows DNS records (DKIM CNAMEs). Add them at your DNS host and wait until the domain shows **Verified**.
2. **Request production access** (SES › **Account dashboard**). Until Amazon agrees, SES only sends to addresses you verified yourself. Say it is for sign-up and password-reset emails of a website with accounts. Amazon answers within about a day.
3. **IAM** › **Users** › **Create user** `edgemods-auth0-email`, no console access. Give it only this policy:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": ["ses:SendEmail", "ses:SendRawEmail"], "Resource": "*" }
     ]
   }
   ```

   Then **Security credentials** › **Create access key** (for an application outside AWS). Keep the **Access key ID** and **Secret access key** open for the next step only.
4. In Auth0: **Branding** › **Email Provider** › **Use my own email provider** on › **Amazon Web Services**:

   | Field | Value |
   |---|---|
   | From | `no-reply@edgemods.ai` |
   | Access Key Id, Secret Access Key | from step 3 |
   | Region | the SES region from step 1 |

   **Save**, then **Send Test Email** to yourself.

The site can be tested before Amazon grants production access: emails then reach only addresses you verified in SES.

## 4. Sign-in methods

### Email and password

1. **Authentication** › **Database** › `Username-Password-Authentication` (a new tenant has it).
2. **Disable sign ups:** off. **Requires username:** off. **Password policy:** Good or stronger.

### Google

Auth0's developer keys do not work with a login domain, so the live site needs its own.

In the Google Cloud console (https://console.cloud.google.com):

1. Make a new project, `EDGEmods`.
2. **Google Auth Platform** › **Branding**:

   | Field | Value |
   |---|---|
   | App name | `EDGEmods` |
   | User support email | an address you read |
   | App logo | `docs/assets/brand/icon.png` from this repo (a logo means Google checks the branding; you can add it later) |
   | Application home page | `https://edgemods.ai` |
   | Privacy policy | `https://edgemods.ai/privacy` |
   | Terms of service | `https://edgemods.ai/terms` |
   | Authorized domains | `edgemods.ai` |
   | Developer contact | an address you read |

3. **Audience:** **External**. When the site is ready to open, **Publish app** (in testing, only listed test users can sign in).
4. **Data access:** only `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`. Nothing else: these need no review by Google.
5. **Clients** › **Create client** › **Web application**:

   | Field | Value |
   |---|---|
   | Name | `EDGEmods sign-in` |
   | Authorized JavaScript origins | `https://login.edgemods.ai` |
   | Authorized redirect URIs | `https://login.edgemods.ai/login/callback` |

   **Create**. Copy the **Client ID** and **Client secret**.

Then in Auth0: **Authentication** › **Social** › **google-oauth2**. Paste the **Client ID** and **Client Secret**. Attributes: **Email address** and **Profile**. **Save**.

### GitHub

On GitHub, in the Edgemodders organisation: **Settings** › **Developer settings** › **OAuth Apps** › **New OAuth App** (https://github.com/organizations/Edgemodders/settings/applications):

| Field | Value |
|---|---|
| Application name | `EDGEmods` |
| Homepage URL | `https://edgemods.ai` |
| Application description | `Sign in to EDGEmods, the EDGE mod registry for Cyberpunk 2077.` |
| Authorization callback URL | `https://login.edgemods.ai/login/callback` |
| Enable Device Flow | Off |

**Register application**. Copy the **Client ID**. **Generate a new client secret** and copy it at once: GitHub shows it only once. Optional: upload `docs/assets/brand/icon.png` as its logo.

This is not the EDGEmods GitHub App for Add a mod ([GitHub App setup](github-app-setup.html)): that one is separate, and stays separate.

Then in Auth0: **Authentication** › **Social** › **Create Connection** › **GitHub**:

1. Paste the **Client ID** and **Client Secret**.
2. **Attributes:** tick **Email address**.
3. **Permissions:** tick **read:user** only. Nothing else: signing in must never grant access to anyone's repositories.
4. **Sync user profile attributes at each login:** on. **Create**.

## 5. The website application

1. **Applications** › **Applications** › **Create Application**. **Name:** `EDGEmods website`. **Type:** Regular Web Applications. **Create**. Skip the quick start.
2. **Settings** tab:

   | Field | Value |
   |---|---|
   | Allowed Callback URLs | `https://edgemods.ai/auth/callback` |
   | Allowed Logout URLs | `https://edgemods.ai/` |
   | Allowed Web Origins | empty |
   | Allowed Origins (CORS) | empty |
   | Application Login URI | empty |

3. Same tab, **Advanced Settings** › **Grant Types**: **Authorization Code** only.
4. **Credentials** tab: **Authentication Method** Client Secret (Post), the default.
5. **Connections** tab: `Username-Password-Authentication`, `google-oauth2` and `github` on; anything else off.
6. **Save**. Keep the **Client ID** and **Client Secret** for step 11.

## 6. The EDGEmods API

1. **Applications** › **APIs** › **Create API**.

   | Field | Value |
   |---|---|
   | Name | `EDGEmods API` |
   | Identifier | `https://edgemods.ai/api` (exactly this: the same as on the development tenant; it cannot be changed later) |
   | JSON Web Token profile | Auth0 |
   | Signing algorithm | RS256 |

2. Its **Settings** tab:

   | Field | Value |
   |---|---|
   | Maximum access token lifetime | `3600` |
   | Allow offline access | on |
   | RBAC | off |
   | Allow Skipping User Consent | on |
   | Application Access Policy, User-Delegated Access | Per-app authorization |

3. **Save**. (Its **Application Access** tab is used in steps 8 and 9.)

## 7. The server's access to the Management API

1. **Applications** › **Applications** › **Create Application**. **Name:** `EDGEmods server`. **Type:** Machine to Machine Applications. **Create**.
2. **Select an API:** Auth0 Management API. **Permissions:** only `read:users`, `update:users` and `delete:users`. **Authorize**.
3. Keep its **Client ID** and **Client Secret** for step 11. This secret can change every account, so it goes nowhere but `/etc/edgemods.env`.

## 8. The VS Code extension's application

1. **Applications** › **Applications** › **Create Application**. **Name:** `EDGEmods for VS Code`. **Type:** Native. **Create**. Skip the quick start.
2. **Settings** tab:

   | Field | Value |
   |---|---|
   | Allowed Callback URLs | `https://edgemods.ai/auth/vscode` |
   | Allowed Logout URLs | empty |
   | Allowed Web Origins | empty |
   | Allowed Origins (CORS) | empty |
   | Allow Refresh Token Rotation | on |
   | Rotation Overlap Period | `60` |
   | Set Idle Refresh Token Lifetime | on, `2592000` |
   | Set Maximum Refresh Token Lifetime | on, `31557600` |

3. Same tab, **Advanced Settings** › **Grant Types**: **Authorization Code** and **Refresh Token** only.
4. **Connections** tab: `Username-Password-Authentication`, `google-oauth2` and `github` on.
5. **Save**. Copy the **Client ID** (not secret).
6. **Applications** › **APIs** › `EDGEmods API` › **Application Access**: `EDGEmods for VS Code` › **Edit** › **Grant Access** under **User-Delegated Access**. **Save**.

## 9. The in-game application

1. **Applications** › **Applications** › **Create Application**. **Name:** `EDGEmods in game`. **Type:** Native. **Create**. Skip the quick start.
2. **Settings** tab: every **Application URIs** field empty. Refresh tokens as in step 8: rotation on, overlap `60`, idle `2592000`, maximum `31557600`.
3. Same tab, **Advanced Settings** › **Grant Types**: **Device Code** and **Refresh Token** only, then that panel's own **Save**. If **Device Code** is greyed out, switch on **Advanced Settings** › **OAuth** › **OIDC Conformant** first.
4. **Connections** tab: `Username-Password-Authentication`, `google-oauth2` and `github` on.
5. **Save**. Copy the **Client ID** (not secret).
6. **Applications** › **APIs** › `EDGEmods API` › **Application Access**: `EDGEmods in game` › **Edit** › **Grant Access** under **User-Delegated Access**. **Save**.

## 10. The login page's look

**Branding** › **Universal Login** › **Customization Options**:

| Field | Value |
|---|---|
| Logo URL | `https://edgemodders.github.io/EDGEmods/assets/brand/icon.png` |
| Primary color | `#fcee0a` |
| Page background color | `#08090d` |

Leave **Security** › **Attack Protection** as it comes.

## 11. The settings on the server

On the server, `sudo nano /etc/edgemods.env`, and fill the accounts part. Make the session secret on the server with `openssl rand -base64 48`.

```ini
EDGEMODS_AUTH0_DOMAIN=login.edgemods.ai
EDGEMODS_AUTH0_MANAGEMENT_DOMAIN=edgemods.us.auth0.com
EDGEMODS_AUTH0_CLIENT_ID=the website application's client id (step 5)
EDGEMODS_AUTH0_CLIENT_SECRET=the website application's client secret (step 5)
EDGEMODS_AUTH0_AUDIENCE=https://edgemods.ai/api
EDGEMODS_AUTH0_EXTENSION_CLIENT_ID=the VS Code application's client id (step 8)
EDGEMODS_AUTH0_REDNODE_CLIENT_ID=the in-game application's client id (step 9)
EDGEMODS_AUTH0_MANAGEMENT_CLIENT_ID=the server application's client id (step 7)
EDGEMODS_AUTH0_MANAGEMENT_CLIENT_SECRET=the server application's client secret (step 7)
EDGEMODS_SESSION_SECRET=the value from openssl
EDGEMODS_ADMINS=the email you sign in with (verified by Auth0)
```

| Line | Watch for |
|---|---|
| `EDGEMODS_AUTH0_DOMAIN` | The login domain, never the tenant's own domain, once step 2 says ready |
| `EDGEMODS_AUTH0_MANAGEMENT_DOMAIN` | The tenant's own domain from step 1, never the login domain: Auth0's Management API answers only there |
| `EDGEMODS_AUTH0_AUDIENCE` | Exactly `https://edgemods.ai/api`, as in step 6 |
| `EDGEMODS_ADMINS` | An email Auth0 has verified. On the development tenant a GitHub sign-in's email came through as not verified, so sign in as admin with Google or email |

Then `sudo systemctl restart edgemods` and `journalctl -u edgemods -n 20 --no-pager`. It should say `Sign-in: on, with login.edgemods.ai; come back to https://edgemods.ai/auth/callback`, with no lines under it about Auth0.

## 12. Then tell Claude

Say it is done, with the tenant domain if it is not `edgemods.us.auth0.com`, and the three client ids if you like (they are not secret). Then, once the site is on https://edgemods.ai ([deploy](deploy.html), step 4), sign in yourself with Google, GitHub and email; only you can.
