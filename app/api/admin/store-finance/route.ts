import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import {getAdminStoreFinance} from "../../../../db/admin-store-finance";
import {AdminStoreFinanceError,requestAdminStoreContract,setAdminStoreAccess} from "../../../../db/store-subscriptions";
import {virtualStorePlans,type StorePlanCode} from "../../../../db/stores";
import {adminHistoryActor,recordUserHistoryEvent} from "../../../../db/user-history";
import {SITE_URL} from "../../../../lib/site-url";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
function selector(rawStore:unknown,rawUser:unknown){
 const storeId=typeof rawStore==="string"&&rawStore.trim()?rawStore.trim():undefined;
 const userId=rawUser===null||rawUser===undefined||rawUser===""?undefined:Number(rawUser);
 if(storeId&&!/^[a-z0-9_-]{1,180}$/i.test(storeId)||userId!==undefined&&(!Number.isSafeInteger(userId)||userId<=0))throw new AdminStoreFinanceError("Seleção inválida.");
 return {storeId,userId};
}
function errorResponse(error:unknown){return error instanceof AdminStoreFinanceError?json({error:error.message},error.status):json({error:"Não foi possível carregar ou atualizar o financeiro da loja."},503);}
export async function GET(request:Request){
 try{if(!await getAdminFromRequest(request))return json({error:"Acesso não autorizado."},401);const q=new URL(request.url).searchParams;return json(await getAdminStoreFinance(selector(q.get("storeId"),q.get("userId"))));}
 catch(error){return errorResponse(error);}
}
export async function POST(request:Request){
 try{
  const origin=request.headers.get("origin");if(!origin||(origin!==new URL(request.url).origin&&origin!==SITE_URL))return json({error:"Origem não autorizada."},403);
  const admin=await getAdminFromRequest(request);if(!admin)return json({error:"Acesso não autorizado."},401);
  const body=await request.json().catch(()=>null);if(!body||typeof body!=="object")return json({error:"Dados inválidos."},400);
  const selected=selector(body.storeId,body.userId);if(selected.userId===undefined)return json({error:"Selecione o anunciante."},400);
  let result;
  if(body.action==="contract"||body.action==="renew"){
   if(typeof body.planCode!=="string"||!Object.hasOwn(virtualStorePlans,body.planCode))return json({error:"Plano inválido."},400);
   result=await requestAdminStoreContract({action:body.action,userId:selected.userId,storeId:selected.storeId,planCode:body.planCode as StorePlanCode});
  }else if(body.action==="set-access"){
   if(!selected.storeId||typeof body.active!=="boolean")return json({error:"Selecione a loja e o estado do acesso."},400);
   result=await setAdminStoreAccess({storeId:selected.storeId,userId:selected.userId,active:body.active});
  }else return json({error:"Ação inválida."},400);
  let historyWarning:string|undefined;
  if(result.changed){
   const detail=body.action==="set-access"?(body.active?"Acesso da loja reativado no período vigente.":"Acesso da loja suspenso; contratos preservados."):body.planCode==="store-free"?"Plano gratuito da loja habilitado, sem cobrança.":`${body.action==="renew"?"Renovação":"Contratação"} da loja — ${virtualStorePlans[body.planCode as StorePlanCode].name}; fatura pendente, sem pagamento iniciado.`;
   try{await recordUserHistoryEvent({userId:selected.userId,type:body.action==="set-access"?"store_access_updated":body.action==="renew"?"store_renewal_requested":"store_contract_requested",detail,actor:adminHistoryActor(admin)});}
   catch{historyWarning="Alteração realizada; não foi possível registrar o evento no histórico.";}
  }
  return json({...await getAdminStoreFinance({storeId:result.storeId,userId:selected.userId}),...result,historyWarning});
 }catch(error){return errorResponse(error);}
}
export const dynamic="force-dynamic";
