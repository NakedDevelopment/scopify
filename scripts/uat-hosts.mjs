// Local UAT must not call Mike Sweebe's production hosts or Netlify.
const REFUSED_HOSTS = [
  "app.scopifyapp.com",
  "os.scopifyapp.com",
  "img.scopifyapp.com",
  "beta.scopifyapp.com",
  "scopifyapp.com",
  "sweebearchitecture.com",
];

export function isRefusedHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return false;
  if (host === "netlify.app" || host === "netlify.com" || host.endsWith(".netlify.app") || host.endsWith(".netlify.com")) {
    return true;
  }
  return REFUSED_HOSTS.some((refused) => host === refused || host.endsWith(`.${refused}`));
}

export function assertSafeUatBase(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("UAT base is not a URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("UAT base must be http(s)");
  }
  if (isRefusedHost(url.hostname)) {
    throw new Error(`UAT refuses host ${url.hostname}`);
  }
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost" && url.hostname !== "::1") {
    throw new Error("UAT only runs against localhost");
  }
}
