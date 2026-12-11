# Architect photos and cost audits

`img.scopifyapp.com` still points at Netlify. The bytes were not in the archive. This team does not pull them. Mike exports the two Netlify blob stores himself and hands over a folder or a zip. Nobody on this team requests `img.scopifyapp.com`, `*.netlify.app`, or any other production host to fetch them.

## What the export must contain

```
architect-images/<key>
cost-audits/<key>
manifest.sha256
```

`<key>` is the object key inside that store, for example `architect-images/123456/hero.jpg` or `cost-audits/<deal-or-audit-id>`. A zip of that tree is accepted. A single wrapping directory inside the zip is accepted when the two store directories are inside it.

`manifest.sha256` is one file per line:

```
<64 hex characters><two spaces><store>/<key>
```

Every file under the two stores must be listed, and every listed file must be present. The import checks SHA-256 before it writes anything.

## How to verify

Dry-run (no writes):

```
node scripts/import-blobs.mjs /path/to/export
```

The script prints the count for each store, `manifest: ok` or the mismatches, and `dry-run: no writes`. A bad manifest exits non-zero.

`--apply` writes into the blob store this process already uses: Replit Object Storage when `REPL_ID` or `REPLIT_DEPLOYMENT` is set and `BLOBS_BACKEND` is not `disk`, otherwise files under `BLOBS_DIR` (default `.data/blobs`). It does not call Netlify. It does not take a URL. An argument that contains `http:`, `https:`, `netlify`, or `scopifyapp.com` is refused.

Public reads are `GET` and `HEAD /img/{contactId}/{hero|p1|p2|p3}.{ext}` from the `architect-images` store. The extension allowlist is jpg, jpeg, png, and webp. The content type comes from the extension. `..` is rejected. A missing key is JSON 404. The route does not need a session. Cost-audit objects are stored and are not served on `/img/...`.

## URLs already stored in HubSpot

`upload-image.mjs` writes the public URL `${IMAGE_BASE_URL}/img/${key}?v=${timestamp}`. `IMAGE_BASE_URL` defaults to `https://img.scopifyapp.com`. Those URLs are already on the contact. After a CNAME move they hit this app. Until the export is applied to the production bucket, they 404.

Applying Mike's export to the production bucket, and moving the `img` CNAME, are blocked and need John's go-ahead. A local `--apply` against `.data/blobs` is the only write this package performs.
