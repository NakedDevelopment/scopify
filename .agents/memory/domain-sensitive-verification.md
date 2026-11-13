---
name: Domain-sensitive page verification
description: Verify hostname-dependent UI on real preview and published domains, not only localhost.
---

Verify hostname-dependent pages using their actual development and published hostnames. A successful HTML response or localhost screenshot is not enough.

**Why:** The imported Homeowner page treated unrecognized hosts as architect white-label sites. Localhost screenshots passed, but the published Replit hostname switched the page to a failed CRM lookup and an unavailable screen despite HTTP 200.

**How to apply:** When migrating or changing domains, check browser-visible host classification as well as server routing. Preserve custom architect-domain behavior; do not bypass the live CRM safety gate to make a marketplace page render.
