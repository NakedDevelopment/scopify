---
name: Preview browser redirect caching
description: Screenshot browser can retain permanent redirects after server-side fixes.
---

Preview screenshots can retain a cached permanent redirect between captures even after the server route is fixed.

**Why:** A fixed route returned HTTP 200 through the shared proxy while repeated captures of its original URL still reported a redirect loop; a fresh query string rendered the corrected page.

**How to apply:** When proxy requests and screenshots disagree after a redirect fix, check for browser redirect caching before changing working server routes again. Validate the corrected page with a fresh query string. Prefer temporary redirects for development-only routing.
