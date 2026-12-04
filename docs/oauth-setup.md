# Google and GitHub sign-in setup

OmniLab uses two OAuth apps. Create them under accounts you control. Keep client secrets in Render environment settings, never in Git or chat.

## GitHub

Create a GitHub OAuth app at https://github.com/settings/applications/new.

- Application name: OmniLab
- Homepage URL: `https://omnilab-bk8q.onrender.com/`
- Authorization callback URL: `https://omnilab-bk8q.onrender.com/accounts/github/login/callback/`

Copy its client ID and client secret into Render as `OMNILAB_GITHUB_CLIENT_ID` and `OMNILAB_GITHUB_CLIENT_SECRET`.

## Google

Create a Google Cloud OAuth client of type **Web application**. Configure the OAuth consent screen for OmniLab.

- Authorized JavaScript origin: `https://omnilab-bk8q.onrender.com`
- Authorized redirect URI: `https://omnilab-bk8q.onrender.com/accounts/google/login/callback/`

Copy its client ID and client secret into Render as `OMNILAB_GOOGLE_CLIENT_ID` and `OMNILAB_GOOGLE_CLIENT_SECRET`. If the consent screen remains in testing mode, add your test Google account as a test user. Google may require further consent-screen review before public use.

## Release check

After the account PR merges, deploy it and run database migrations (`python manage.py migrate`) against the durable `DATABASE_URL`. Save the four OAuth environment settings and deploy again. Check one marked test login through each provider, then confirm the dashboard loads and sign-out works. Leave the public chemistry lab available without an account.

An existing password account with the same email does not auto-link to a social identity. Sign in with its password; linking can be added after a separate proof-of-control flow.
