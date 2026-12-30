import { NextResponse } from 'next/server';
import { adminAccess } from '../../../../lib/seo-admin';
import { createJob,getJob,advanceExport,jobSummary,download,stageImport,inspectImport,restoreStep,cleanupBackups,withBackupLock } from '../../../../lib/backup-service';
import { readPortalSettings,writePortalSettings } from '../../../../db/settings';
export const dynamic='force-dynamic';
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){try{const admin=await adminAccess(request),url=new URL(request.url),id=url.searchParams.get('id');
 if(id){const j=await getJob(id,admin.id);if(url.searchParams.has('download'))return new Response(await download(j),{headers:{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="jornal-balcao-${j.createdAt.slice(0,10)}.zip"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});return json(jobSummary(j));}
 await cleanupBackups();const s=await readPortalSettings();return json({history:((s._private_backup_history||[])as any[]).filter(h=>h.owner===admin.id),retentionHours:s._private_backup_retention_hours||24});
}catch(e){return json({error:(e as Error).message},400);}}
export async function POST(request:Request){try{const admin=await adminAccess(request),url=new URL(request.url);
 if(url.searchParams.has('entry')){const size=Number(request.headers.get('content-length'));if(size>6*1024*1024)throw new Error('Entrada muito grande.');const id=url.searchParams.get('id')||'';return await withBackupLock(id,async()=>{const j=await getJob(id,admin.id);return json(jobSummary(await stageImport(j,url.searchParams.get('entry')!,new Uint8Array(await request.arrayBuffer()))));});}
 const b=await request.json() as any;if(b.action==='create')return json(jobSummary(await createJob(admin.id,b.mode,b.type)));
 if(b.action==='retention'){const hours=Number(b.hours);if(!Number.isInteger(hours)||hours<1||hours>168)throw new Error('Retenção entre 1 e 168 horas.');await writePortalSettings({_private_backup_retention_hours:hours});return json({ok:true});}
 return await withBackupLock(b.id,async()=>{const j=await getJob(b.id,admin.id);if(b.action==='step')return json(jobSummary(await advanceExport(j,Number(b.step))));if(b.action==='inspect')return json(await inspectImport(j));if(b.action==='restore')return json(jobSummary(await restoreStep(j,b.confirm===true,b.confirmDomain===true)));throw new Error('Operação inválida.');});
}catch(e){return json({error:(e as Error).message},400);}}
