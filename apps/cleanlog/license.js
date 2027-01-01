/* Sitter Log Pro license keys: ECDSA P-256 signatures checked offline with the public key below.
   Key format: SL1.<key id, 8 chars>.<signature base64url>, at most 100 characters (Payhip's limit for uploaded keys).
   The signature covers the app id too, so a Clean Log key doesn't unlock Tutor Log.
   Browser: window.SitterLicense. Node 20+: module.exports (uses globalThis.crypto.subtle). */
(function (root) {
  "use strict";
  // Replace with the public key printed by tools/make_keys.mjs --init (the private key stays with Stephen).
  const PUBLIC_JWK = { kty: "EC", crv: "P-256", x: "REPLACE_ME", y: "REPLACE_ME" };

  const subtle = () => (globalThis.crypto && globalThis.crypto.subtle);

  function b64urlToBytes(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = typeof atob === "function" ? atob(s) : Buffer.from(s, "base64").toString("binary");
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function verify(key, jwk, appId) {
    jwk = jwk || PUBLIC_JWK;
    appId = appId || (root.SitterProfile && root.SitterProfile.id) || "sitterlog";
    if (typeof key !== "string") return null;
    const parts = key.trim().split(".");
    if (parts.length !== 3 || parts[0] !== "SL1") return null;
    if (!subtle() || jwk.x === "REPLACE_ME") return null;
    try {
      const pub = await subtle().importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      const ok = await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, pub, b64urlToBytes(parts[2]),
        new TextEncoder().encode(appId + "." + parts[0] + "." + parts[1]));
      if (!ok) return null;
      return /^[A-Za-z0-9_-]{8}$/.test(parts[1]) ? { k: parts[1] } : null;
    } catch (e) {
      return null;
    }
  }

  const api = { verify, PUBLIC_JWK };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SitterLicense = api;
})(typeof window !== "undefined" ? window : this);
