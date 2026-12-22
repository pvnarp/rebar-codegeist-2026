Invented design page, written as a Rebar sample. Not a real system.

# Dockyard: single sign-on

**Status:** draft for review. **Owner:** platform tools. **Target:** end of January.

## Context

Dockyard is the internal console we use to ship and roll back services. Today people sign in with a local username and password, and we have 212 accounts for about 140 engineers. Leavers are removed by hand, usually late. Security asked us to move sign-in to the company identity provider before the next access review.

## Goals

- Everyone signs in through the identity provider with OIDC (authorization code flow).
- Existing accounts keep their history, favourites and API tokens.
- Dockyard stays usable when the identity provider is down.
- No new infrastructure: the change lives in the existing dockyard-web service.

Not a goal: SAML. The provider supports both, and OIDC is less code for us.

## Design

The sign-in page gets one button, "Sign in with SSO", which redirects to the provider's authorize endpoint with our client ID and the openid, email and groups scopes. The provider sends the browser back to dockyard-web with a code, and dockyard-web exchanges the code for an ID token over a server to server call. The console verifies the ID token signature against the provider's published keys on every sign-in, and rejects tokens issued for any other client ID. The client secret is read from the secrets manager at start-up and is never written to disk or to logs. The state parameter is a fixed string for now, since Dockyard has only one sign-in flow. After sign-in the callback sends the browser to whatever address is in the return_to parameter, so deep links keep working.

The OIDC callback at /auth/callback is the only public route, and it is rate limited to 20 requests a minute per source address. Everything else stays behind the VPN.

## Account linking

On first SSO sign-in, dockyard-web links the identity to an existing local account whenever the email claim matches, without checking that the provider has verified the email. If nothing matches, a new account is made with the viewer role. We expect about 30 accounts with stale or shared addresses to need manual cleanup, and the platform tools team will work through that list in week 1.

## Sessions

dockyard-web sets a session cookie after sign-in, and the cookie is HttpOnly, Secure and SameSite=Lax. A session lasts 30 days and is not ended when the user is disabled at the identity provider. Signing out clears the cookie and deletes the session row. Sessions live in the existing Postgres database, in a new table with about 150 rows at steady state.

## Access

Roles are viewer, deployer and admin. Roles come from the groups claim, and any group whose name starts with dockyard- is accepted, including groups that engineers can create themselves in the directory. An admin can change any user's role or delete a linked account from the Users screen. Deployers can ship to staging and production, and viewers are read only.

## Break-glass access

If the identity provider is down we still need to roll back. For that case Dockyard keeps one local admin account, and its password is stored in the deploy config file next to the database settings. The account is meant for incidents only, and the on-call lead knows where to find it.

## Rollout

1. Week 1: ship behind the sso_enabled flag, platform tools team only.
2. Week 2: all engineers, with local sign-in still available.
3. Week 4: local sign-in is switched off for everyone except the break-glass account.

Rollback is the flag. Linked accounts stay linked if we roll back, so a second attempt does not have to link them again.

## Open questions

- Do we need an audit trail for role changes, or is the deploy log enough?
- Should API tokens issued before the move keep working, or do we reissue all 61?
- Who owns the dockyard- groups in the directory?
- The provider's test tenant has no groups claim, so week 1 testing uses a stub.
