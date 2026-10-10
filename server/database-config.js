export function getPostgresOptions(connectionString, env = process.env) {
  const mode = env.DATABASE_TLS_MODE || "legacy";
  if (!["legacy", "verify-full", "disable"].includes(mode)) {
    throw new Error("DATABASE_TLS_MODE must be legacy, verify-full or disable.");
  }
  const ca = env.PGSSL_CA?.replace(/\\n/g, "\n");
  const verify = mode === "verify-full" || env.PGSSL_REJECT_UNAUTHORIZED === "true" || Boolean(ca);
  const disabled = mode === "disable" || env.PGSSLMODE === "disable";
  if (disabled && verify) {
    throw new Error("Database TLS verification conflicts with disabled TLS.");
  }
  if (verify || mode === "disable") {
    const url = new URL(connectionString);
    if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("Invalid PostgreSQL URL protocol.");
    // pg parses URI SSL options after constructor options. Verification must win.
    const negotiation = url.searchParams.get("sslnegotiation");
    for (const key of [...url.searchParams.keys()]) {
      if (["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat", "sslnegotiation"].includes(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    return {
      connectionString: url.toString(),
      ssl: verify ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : false,
      ...(verify && negotiation ? { sslnegotiation: negotiation } : {}),
    };
  }
  // Keep existing deployments compatible until their database CA is confirmed.
  return { connectionString, ssl: disabled ? false : { rejectUnauthorized: false } };
}
