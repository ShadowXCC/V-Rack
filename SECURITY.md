# Security

## Reporting a vulnerability

Please report security issues privately through GitHub's
[security advisory form](https://github.com/ShadowXCC/V-Rack/security/advisories/new)
rather than opening a public issue.

Include what you found, how to reproduce it, and what an attacker could do with
it. You will get an acknowledgement, and credit in the fix unless you would
rather not have it.

## Scope

V-Rack is a single-tenant self-hosted application. The trust model is:

- **The database file is the trust boundary.** Anyone who can read `/data` can
  read the TOTP secret and the session secret. Protect it with filesystem
  permissions; V-Rack cannot protect you from someone who already has the file.
- **The admin account is the only privileged identity.** There are no roles and
  no second user.
- **The public site is genuinely public.** Everything not removed by the
  visibility policy is intended to be readable by anyone who can reach the port.

Interesting to us: anything that lets an unauthenticated visitor read data the
visibility policy should have hidden, perform an administrative action, or
escape the uploads directory. Also anything that makes the login rate limiting
or the account lockout ineffective.

Not in scope: the absence of HTTPS (terminate it at your reverse proxy), denial
of service through resource exhaustion on a box you control, and anything that
requires the attacker to already have the admin password.

## What the application does

- Passwords: scrypt (N=32768, r=8, p=1) via `node:crypto`, unique 16-byte salt.
- Sessions: 256-bit random tokens, stored only as SHA-256 hashes, httpOnly and
  SameSite=Lax cookies, `Secure` when the request arrived over HTTPS.
- Two-factor: RFC 6238 TOTP with a ±1 step window and single-use enforcement, so
  a code cannot be replayed inside its validity window. Checked against the
  RFC's published test vectors in CI.
- Rate limiting: in-process token bucket per address, plus escalating per-account
  lockout that survives a restart.
- Uploads: type and size checked, decoded with a pixel limit, then re-encoded to
  WebP — which drops EXIF, including GPS.
- Markdown: sanitised server-side through an allow-list; absolute URLs are
  rejected for image sources so a page cannot beacon visitors to a third party.
- Authorisation: enforced in the admin layout and independently in every
  mutation. The proxy performs a cookie-presence redirect only and is not
  relied on for access control.
