export function connectionOptions({migration = false} = {}) {
  const ssl = process.env.DATABASE_SSL === "disable" ? false : {rejectUnauthorized: true};
  return {max: migration ? 1 : 10, idle_timeout: 20, connect_timeout: 15, prepare: false, ssl, connection: {search_path: "balcao,pg_catalog"}, types: {safe_bigint: {to: 20, from: [20], serialize: String, parse: (value) => {const n=Number(value); if(!Number.isSafeInteger(n)) throw new Error("Inteiro PostgreSQL excede o limite seguro."); return n;}}}};
}
export function databaseUrl() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("Configure DATABASE_URL com a conexão PostgreSQL do Supabase.");
  const parsed = new URL(url);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) throw new Error("DATABASE_URL precisa ser PostgreSQL.");
  return url;
}
