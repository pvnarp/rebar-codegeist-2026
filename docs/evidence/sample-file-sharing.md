Invented design page, written as a Rebar sample. Not a real system.

# Satchel: share files by link

Author: storage squad. Reviewers wanted from web, support and infra by Friday.

## Context

Customers keep emailing us 40 MB attachments, and support forwards them around by hand. Satchel is a small service inside the customer portal that lets a portal user upload a file and hand out a link to it. The first version is for portal workspaces only. About 3,100 workspaces are active in a month, and I expect around 20,000 uploads a week once it is on for everyone.

## Goals

- Upload a file of up to 2 GB from the browser and get a link in under a minute.
- The recipient needs no account.
- Links can expire and can be revoked.
- Previews for images, PDFs and office documents, so people stop downloading things just to look at them.

## Design

There are four parts: the Satchel API (a module in the portal backend), the object store (an S3-style bucket named satchel-prod), the scanner, and the preview worker.

### Upload

Uploads go straight from the browser to the object store with a presigned URL that is valid for 10 minutes, for one object key and for at most 2 GB. When the browser reports that the upload is done, the API writes a file row and returns the share link. Files can be downloaded as soon as the upload finishes, and the scan verdict arrives a few minutes later.

### Links

A link token is the file's numeric ID encoded in base 36, so links stay short enough to read out over the phone. Anyone with a link can fetch the file from the public download endpoint at /d/{token}, with no sign-in. The bucket itself is private, and every download is streamed through the API after it checks the link. Owners can set an expiry of 1, 7 or 30 days. Expiry is enforced by a nightly job that deletes expired links, so a link can outlive its expiry by up to 24 hours. An owner can revoke a link at any time, and a revoked link returns 404 on the very next request. Owners can also put a password on a link. Link passwords are stored as typed so the owner can look them up later in the share dialog.

### Scanning

Every upload is queued for the virus scanner, which runs as a separate service owned by infra. The scanner reports its verdict by calling a webhook on the Satchel API, and the API marks the file clean or infected from the body of that call. Infected files are deleted and the owner gets an email.

### Previews

The preview worker converts office documents and PDFs with a headless converter, and it runs on the API hosts with the API's storage credentials. Previews are cached for 24 hours. Other files open inline from the main portal domain with whatever content type the uploader's browser sent.

## Data

| Item | Where | Kept for |
|---|---|---|
| File bytes | satchel-prod bucket | Until the owner deletes the file |
| File row (name, size, owner, workspace) | Portal database | Same as the file |
| Link row (token, expiry, password) | Portal database | Until expiry or revoke |
| Download log (token, time, IP) | Log pipeline | 30 days |

## Access

Only workspace members can upload. Workspace admins can see file names, sizes and link counts for their workspace, but cannot open file contents unless they hold the link. Support staff have no access to Satchel data in the first version.

## Rollout

Internal workspaces first, then 5% of customer workspaces, then everyone over three weeks. The kill switch is the satchel_links flag, which makes every link return 404. I would like one week of internal use before any customer sees it.

## Open questions

- Do we need a storage quota per workspace, or is storage cheap enough to skip it?
- Should previews be off for files the scanner has not seen yet?
- Download counts on the link page: wanted by sales, not designed.
- Mobile upload is untested above 500 MB.
