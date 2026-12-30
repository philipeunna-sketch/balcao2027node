/** Idempotent CRM schema upgrade. Existing leads retain their original dates and unknown responsible user. */
export async function ensureLeadsSchema(){
 const {env}=await import("cloudflare:workers");const db=env.DB;
 await db.batch([db.prepare("CREATE TABLE IF NOT EXISTS portal_leads (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', whatsapp TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'novo', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT, customer_id INTEGER)"),db.prepare("CREATE INDEX IF NOT EXISTS portal_leads_status_updated ON portal_leads(status,updated_at)"),db.prepare("CREATE TABLE IF NOT EXISTS portal_lead_events (id TEXT PRIMARY KEY,lead_id TEXT NOT NULL,event_type TEXT NOT NULL,detail TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL)"),db.prepare("CREATE INDEX IF NOT EXISTS portal_lead_events_lead_created ON portal_lead_events(lead_id,created_at)")]);
 const columns=new Set((await db.prepare("PRAGMA table_info(portal_leads)").all<{name:string}>()).results.map(x=>x.name));
 for(const [name,type] of [["created_by","TEXT"],["customer_id","INTEGER"]]){if(columns.has(name))continue;try{await db.prepare("ALTER TABLE portal_leads ADD COLUMN "+name+" "+type).run();}catch(e){if(!/duplicate column name/i.test(String(e)))throw e;}}
 return db;
}
