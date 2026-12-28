// Server-only WLG transport preparation. No document emission or issuer registration is exposed yet.
// Verified public reference: https://wlgsistemas.com.br/api-emissao-nfe
const ORIGIN = "https://fiscal.wlgsistemas.com.br";
export function wlgCredentialState(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.WLG_CLIENT_ID?.trim() && env.WLG_CLIENT_SECRET?.trim());
}
export function createWlgHomologationClient(env: NodeJS.ProcessEnv = process.env, transport: typeof fetch = fetch) {
  // Deliberate double gate. This client only authenticates; no fiscal write endpoint exists.
  if (env.WLG_HOMOLOGATION_ENABLED !== "true" || !wlgCredentialState(env)) throw Error("WLG_HOMOLOGATION_BLOCKED");
  return {
    async authenticate() {
      const response = await transport(ORIGIN + "/api/v1/auth/token", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ clientId: env.WLG_CLIENT_ID, clientSecret: env.WLG_CLIENT_SECRET }),
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw Error("WLG_AUTH_FAILED");
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("accessToken" in body) ||
          typeof body.accessToken !== "string" || !body.accessToken || body.accessToken.length > 8192 ||
          /[\r\n]/.test(body.accessToken)) throw Error("WLG_AUTH_INVALID");
      return body.accessToken;
    }
  };
}
