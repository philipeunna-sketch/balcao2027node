// Authorized administrative correction, scoped to the verified original CEMIG record.
// Separate from schema migrations and the report template; raw event logs remain untouched.
export async function applyCemigAdjustment(db:any){
 const marker='admin-cemig-29444-20261110-v1',id='8f571515-2ac9-4e37-8602-23a1f67c716f';
 if(await db.prepare('SELECT id FROM portal_banner_pro_archive WHERE id=?').bind(marker).first())return;
 const target=await db.prepare("SELECT id FROM portal_banners_pro WHERE id=? AND deleted_at IS NULL AND json_extract(payload,'$.pi')='29444' AND lower(json_extract(payload,'$.targetUrl')) LIKE 'https://www.cemig.com.br/%'").bind(id).first();if(!target)return;
 const now=new Date().toISOString(),reason='Atualização administrativa solicitada pelo responsável pelo Jornal Balcão em 10/11/2026; totais informados, sem alteração dos eventos originais.';
 await db.batch([
 db.prepare("INSERT OR IGNORE INTO portal_banner_pro_archive(id,kind,payload,archived_at) SELECT ?,'administrative_adjustment',json_object('bannerId',id,'before',json(payload),'source','administrative_update','reason',?,'delivered',210344,'clicks',44,'contracted',164286),? FROM portal_banners_pro WHERE id=?").bind(marker+':audit',reason,now,id),
 db.prepare("UPDATE portal_banners_pro SET payload=json_set(payload,'$.name','Banner CEMIG','$.advertiser','Companhia Energética de Minas Gerais — CEMIG','$.contractedImpressions',164286,'$.administrativeImpressions',210344,'$.administrativeClicks',44,'$.administrativeReason',?,'$.administrativeUpdatedAt',?,'$.administrativeSource','administrative_update'),updated_at=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM portal_banner_pro_archive WHERE id=?)").bind(reason,now,now,id,marker),
 db.prepare("INSERT OR IGNORE INTO portal_banner_pro_archive(id,kind,payload,archived_at) VALUES(?,'administrative_adjustment_applied',?,?)").bind(marker,JSON.stringify({bannerId:id,source:'administrative_update'}),now)
 ]);
}
