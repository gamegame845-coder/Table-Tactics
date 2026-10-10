import assert from "node:assert/strict";
import { test } from "node:test";
import pg from "pg";
import { getPostgresOptions } from "../server/database-config.js";

const url = "postgresql://test:dummy-password@db.example.invalid:5432/test";
const effective = (options) => new pg.Client(options).connectionParameters;

test("legacy database configuration remains compatible without opening a connection", () => {
  assert.deepEqual(getPostgresOptions(url, {}), { connectionString: url, ssl: { rejectUnauthorized: false } });
  assert.deepEqual(getPostgresOptions(url, { PGSSLMODE: "disable" }), { connectionString: url, ssl: false });
});

test("verification and trusted CA survive pg URI SSL overrides and direct negotiation", () => {
  const variants = ["ssl=0", "ssl=no-verify", "sslmode=disable", "sslmode=no-verify", "sslmode=require&uselibpqcompat=true", "sslrootcert=missing-file", "sslcert=missing-file&sslkey=missing-file", "sslnegotiation=direct"];
  for (const query of variants) {
    for (const env of [{ DATABASE_TLS_MODE: "verify-full" }, { PGSSL_REJECT_UNAUTHORIZED: "true" }, { PGSSL_CA: "trusted\\nCA" }]) {
      const options = getPostgresOptions(`${url}?${query}&application_name=table-tactics`, env);
      const parsed = effective(options);
      assert.equal(parsed.ssl.rejectUnauthorized, true, query);
      assert.equal(parsed.ssl.checkServerIdentity, undefined, "must preserve Node hostname verification");
      assert.equal(parsed.ssl.ca, env.PGSSL_CA ? "trusted\nCA" : undefined);
      assert.equal(new URL(options.connectionString).searchParams.get("application_name"), "table-tactics");
      assert.equal(parsed.host, "db.example.invalid");
      if (query === "sslnegotiation=direct") assert.equal(options.sslnegotiation, "direct");
    }
  }
});

test("explicit TLS disable is authoritative and contradictory verification fails early", () => {
  assert.equal(effective(getPostgresOptions(`${url}?sslmode=require&sslnegotiation=direct`, { DATABASE_TLS_MODE: "disable" })).ssl, false);
  for (const env of [{ DATABASE_TLS_MODE: "verify-full", PGSSLMODE: "disable" }, { DATABASE_TLS_MODE: "disable", PGSSL_REJECT_UNAUTHORIZED: "true" }, { PGSSLMODE: "disable", PGSSL_CA: "CA" }]) {
    assert.throws(() => getPostgresOptions(url, env), /conflicts/);
  }
  assert.throws(() => getPostgresOptions(url, { DATABASE_TLS_MODE: "typo" }), /DATABASE_TLS_MODE/);
  assert.throws(() => getPostgresOptions("https://db.example.invalid", { DATABASE_TLS_MODE: "verify-full" }), /protocol/);
});
