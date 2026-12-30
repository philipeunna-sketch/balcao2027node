import {fetchAiProvider,getAiProviderConnection,type AiProviderConnection} from "./ai-integrator-config";

type ObjectValue=Record<string,unknown>;
type Schema=ObjectValue;
type TextPart={type:"text";text:string}|{type:"image";url:string;detail?:"auto"|"low"|"high"};
type TextMessage={role:"user"|"assistant"|"system"|"developer";parts:TextPart[]};
type TextResult={text:string;sources:string[];provider:AiProviderConnection["provider"]};
const providerLabel={openai:"OpenAI",gemini:"Gemini",tokenshop:"TokenShop"} as const;
const obj=(value:unknown):ObjectValue=>value!==null&&typeof value==="object"&&!Array.isArray(value)?value as ObjectValue:{};
const array=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const str=(value:unknown)=>typeof value==="string"?value:"";
const number=(value:unknown)=>typeof value==="number"&&Number.isFinite(value)?value:undefined;

function textSchema(body:ObjectValue){
 const format=obj(obj(body.text).format);
 if(!Object.keys(format).length)return null;
 if(format.type!=="json_schema"||!Object.keys(obj(format.schema)).length)throw new Error("O formato de resposta solicitado não é suportado pelo integrador de IA.");
 return {name:str(format.name)||"resposta",schema:obj(format.schema)};
}

function safeImageUrl(raw:unknown){
 try{
  const parsed=new URL(str(raw));
  if(parsed.protocol!=="https:"||parsed.username||parsed.password||(parsed.port&&parsed.port!=="443")||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(parsed.hostname)||/\.(?:local|localhost|internal|test|invalid|onion)$/i.test(parsed.hostname))throw Error();
  return parsed.toString();
 }catch{throw new Error("A análise de imagem exige uma URL HTTPS pública, sem credenciais. A foto não foi ignorada.");}
}

function messagesFrom(body:ObjectValue):TextMessage[]{
 const messages:TextMessage[]=[];
 if(typeof body.instructions==="string"&&body.instructions.trim())messages.push({role:"system",parts:[{type:"text",text:body.instructions}]});
 if(typeof body.input==="string"){messages.push({role:"user",parts:[{type:"text",text:body.input}]});return messages;}
 if(!Array.isArray(body.input))throw new Error("Entrada de texto da IA inválida.");
 for(const raw of body.input){
  const item=obj(raw);
  if(item.role!=="user"&&item.role!=="assistant"&&item.role!=="system"&&item.role!=="developer")throw new Error("A modalidade de mensagem da IA não é suportada.");
  const parts:TextPart[]=[];
  if(typeof item.content==="string")parts.push({type:"text",text:item.content});
  else for(const c of array(item.content)){
   const part=obj(c);
   if(part.type==="input_text"||part.type==="output_text")parts.push({type:"text",text:str(part.text)});
   else if(part.type==="input_image"){
    const detail=part.detail==="high"||part.detail==="low"?part.detail:"auto";
    parts.push({type:"image",url:safeImageUrl(part.image_url),detail});
   }else throw new Error("A modalidade de conteúdo da IA não é suportada por este recurso.");
  }
  if(!parts.length)throw new Error("A IA recebeu uma mensagem sem conteúdo.");
  if(item.role!=="user"&&parts.some(part=>part.type==="image"))throw new Error("Imagens são aceitas somente em mensagens de usuário.");
  messages.push({role:item.role,parts});
 }
 if(!messages.some(m=>m.role==="user"))throw new Error("A IA recebeu uma solicitação sem mensagem de usuário.");
 return messages;
}

/** Validate all constraints used in this application's strict JSON schemas,
 * including lengths / bounds which some remote APIs do not enforce. No
 * provider substitution, schema coercion, silent partial output, or repair. */
function schemaMatches(value:unknown,schema:Schema,depth=0):boolean{
 if(depth>40)return false;
 if(Array.isArray(schema.enum)&&!schema.enum.some(entry=>Object.is(entry,value)))return false;
 const types=Array.isArray(schema.type)?schema.type:[schema.type];
 const validType=(t:unknown)=>t==="null"?value===null:t==="string"?typeof value==="string":t==="boolean"?typeof value==="boolean":t==="integer"?typeof value==="number"&&Number.isSafeInteger(value):t==="number"?typeof value==="number"&&Number.isFinite(value):t==="object"?value!==null&&typeof value==="object"&&!Array.isArray(value):t==="array"?Array.isArray(value):false;
 if(!types.some(validType))return false;
 if(typeof value==="string"){
  const len=Array.from(value).length;
  if(typeof schema.minLength==="number"&&len<schema.minLength||typeof schema.maxLength==="number"&&len>schema.maxLength)return false;
 }
 if(typeof value==="number"&&((typeof schema.minimum==="number"&&value<schema.minimum)||(typeof schema.maximum==="number"&&value>schema.maximum)))return false;
 if(Array.isArray(value)){
  if(typeof schema.minItems==="number"&&value.length<schema.minItems||typeof schema.maxItems==="number"&&value.length>schema.maxItems)return false;
  const sub=obj(schema.items);
  if(!Object.keys(sub).length||!value.every(v=>schemaMatches(v,sub,depth+1)))return false;
 }else if(value!==null&&typeof value==="object"){
  const actual=obj(value),properties=obj(schema.properties);
  const allowed=Object.keys(properties);
  if(Array.isArray(schema.required)&&schema.required.some(k=>typeof k!=="string"||!Object.prototype.hasOwnProperty.call(actual,k)))return false;
  if(schema.additionalProperties===false&&Object.keys(actual).some(k=>!allowed.includes(k)))return false;
  for(const key of allowed)if(Object.prototype.hasOwnProperty.call(actual,key)&&!schemaMatches(actual[key],obj(properties[key]),depth+1))return false;
 }
 return true;
}

function structuredText(raw:string,schema:Schema|null,provider:AiProviderConnection["provider"]){
 if(!schema)return raw.trim();
 // Compatible providers may wrap the whole JSON in one Markdown fence.
 // Strip only an enclosing fence, never extract a partial object.
 const text=raw.trim().replace(/^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i,"$1");
 let parsed:unknown;
 try{parsed=JSON.parse(text);}catch{throw new Error(`${providerLabel[provider]} retornou JSON inválido; nenhum resultado foi aplicado. Verifique o modelo principal.`);}
 if(!schemaMatches(parsed,schema))throw new Error(`${providerLabel[provider]} retornou dados fora do formato esperado; nenhum resultado foi aplicado.`);
 return JSON.stringify(parsed);
}

// Gemini's API implements a subset of JSON Schema. Retain only supported
// keywords in the remote schema, and enforce the complete original locally.
function geminiSchema(schema:Schema):Schema{
 const result:ObjectValue={};
 for(const key of ["type","enum","minimum","maximum","minItems","maxItems","required","additionalProperties","description"]){if(Object.hasOwn(schema,key))result[key]=schema[key];}
 if(schema.properties)result.properties=Object.fromEntries(Object.entries(obj(schema.properties)).map(([k,v])=>[k,geminiSchema(obj(v))]));
 if(schema.items)result.items=geminiSchema(obj(schema.items));
 return result;
}

function schemaInstruction(schema:Schema){
 return "\nRetorne SOMENTE um JSON válido, sem comentários ou explicações, exatamente de acordo com este esquema. Valide campos obrigatórios, tipos, limites, enumerações e propriedades adicionais. Esquema JSON:\n"+JSON.stringify(schema);
}

function outputBudget(body:ObjectValue){
 const requested=number(body.max_output_tokens);
 return requested?Math.max(1,Math.min(16000,Math.floor(requested))):1800;
}
function openAIReasoning(model:string,body:ObjectValue){
 if(!/^(?:gpt-5(?:[.\-]|$)|o[134](?:-|$))/i.test(model)||!body.reasoning)return {};
 const effort=obj(body.reasoning).effort;
 // The OpenAI o-series and older GPT-5 family do not universally accept
 // "none". Omit that optional preference instead of overriding the model.
 if(effort==="none"&&!/^gpt-5\.[2-9]/i.test(model))return {};
 return {reasoning:body.reasoning};
}

function isSearchTool(body:ObjectValue){
 return Array.isArray(body.tools)&&body.tools.length===1&&obj(body.tools[0]).type==="web_search";
}

function openAIResponse(payload:ObjectValue,web:boolean):{text:string;sources:string[]}{
 const output=array(payload.output).map(obj),content=output.flatMap(item=>array(item.content).map(obj));
 if(payload.status==="incomplete"||payload.status==="failed"||payload.status==="cancelled")throw new Error("A resposta da OpenAI ficou incompleta ou falhou. Nenhum resultado parcial foi utilizado.");
 if(content.some(item=>item.type==="refusal"))throw new Error("A OpenAI recusou a solicitação.");
 const text=str(payload.output_text)||content.filter(item=>item.type==="output_text").map(item=>str(item.text)).join("");
 if(!text.trim())throw new Error("A OpenAI respondeu sem conteúdo de texto. Confira o acesso ao modelo principal.");
 if(web&&!output.some(item=>item.type==="web_search_call"))throw new Error("O modelo selecionado não executou uma pesquisa web verificável.");
 const sources=output.flatMap(item=>array(obj(item.action).sources)).concat(content.flatMap(item=>array(item.annotations))).map(item=>str(obj(item).url)).filter(Boolean);
 return {text,sources};
}

function geminiResponse(payload:ObjectValue,web:boolean):{text:string;sources:string[]}{
 if(obj(payload.promptFeedback).blockReason)throw new Error("O Gemini bloqueou a solicitação.");
 const candidate=obj(array(payload.candidates)[0]);
 if(candidate.finishReason&&candidate.finishReason!=="STOP")throw new Error("O Gemini interrompeu ou bloqueou a resposta. Nenhum resultado parcial foi utilizado.");
 const text=array(obj(candidate.content).parts).map(obj).filter(part=>part.thought!==true).map(part=>str(part.text)).join("");
 if(!text.trim())throw new Error("O Gemini respondeu sem conteúdo de texto. Confira o acesso ao modelo principal.");
 const metadata=obj(candidate.groundingMetadata);
 const sources=array(metadata.groundingChunks).map(item=>str(obj(obj(item).web).uri)).filter(Boolean);
 if(web&&!sources.length)throw new Error("O Gemini não retornou fontes verificáveis para a busca.");
 return {text,sources};
}

function tokenShopResponse(payload:ObjectValue):{text:string;sources:string[]}{
 const first=obj(array(payload.choices)[0]),message=obj(first.message);
 if(first.finish_reason&&first.finish_reason!=="stop")throw new Error("O modelo TokenShop não concluiu a resposta de texto.");
 if(message.refusal||array(message.tool_calls).length)throw new Error("O modelo TokenShop não retornou uma resposta textual utilizável.");
 const text=typeof message.content==="string"?message.content:array(message.content).map(item=>str(obj(item).text)).join("");
 if(!text.trim())throw new Error("TokenShop não retornou texto. Confira se o modelo selecionado permite geração textual.");
 return {text,sources:[]};
}

async function execute(connection:AiProviderConnection,body:ObjectValue,web=false):Promise<TextResult>{
 if(!connection.model?.trim()||!connection.apiKey?.trim())throw new Error("AI_PROVIDER_NOT_CONFIGURED");
 const format=textSchema(body),schema=format?.schema||null;
 const messages=messagesFrom(body);
 const images=messages.flatMap(message=>message.parts).filter(part=>part.type==="image");
 const tools=array(body.tools);
 if((tools.length||body.tool_choice!==undefined||body.include!==undefined)&&!web)throw new Error("Esta operação exige ferramentas que não fazem parte da geração de texto.");
 if(web&&!isSearchTool(body))throw new Error("A ferramenta de pesquisa solicitada não é suportada.");
 let requestPath="",payload:ObjectValue={},parse:(value:ObjectValue)=>{text:string;sources:string[]};
 const max=outputBudget(body);
 if(connection.provider==="openai"){
  requestPath="/responses";
  const instruction=messages.filter(m=>m.role==="system"||m.role==="developer").flatMap(m=>m.parts.map(p=>p.type==="text"?p.text:"")).join("\n");
  const input=messages.filter(m=>m.role==="user"||m.role==="assistant").map(m=>({role:m.role,content:m.parts.map(p=>p.type==="text"?{type:m.role==="assistant"?"output_text":"input_text",text:p.text}:{type:"input_image",image_url:p.url,detail:p.detail})}));
  payload={model:connection.model,store:false,...(instruction?{instructions:instruction}:{}),input,max_output_tokens:max,...openAIReasoning(connection.model,body),...(format?{text:{format:{type:"json_schema",name:format.name,strict:true,schema}}}:{}),...(web?{tools:body.tools,tool_choice:"required",include:["web_search_call.action.sources"],max_tool_calls:Math.min(12,number(body.max_tool_calls)||12)}:{})};
  parse=value=>openAIResponse(value,web);
 }else if(connection.provider==="gemini"){
  requestPath="/models/"+encodeURIComponent(connection.model.replace(/^models\//,""))+":generateContent";
  const system=messages.filter(m=>m.role==="system"||m.role==="developer").flatMap(m=>m.parts.map(p=>p.type==="text"?p.text:"")).join("\n")+(schema?schemaInstruction(schema):"");
  const contents=messages.filter(m=>m.role!=="system"&&m.role!=="developer").map(m=>({role:m.role==="assistant"?"model":"user",parts:m.parts.map(p=>p.type==="text"?{text:p.text}:{fileData:{fileUri:p.url}})}));
  payload={contents,...(system?{systemInstruction:{parts:[{text:system}]}}:{}),generationConfig:{maxOutputTokens:max,...(schema?{responseMimeType:"application/json",responseJsonSchema:geminiSchema(schema)}:{})},...(web?{tools:[{googleSearch:{}}]}:{})};
  parse=value=>geminiResponse(value,web);
 }else{
  if(web)throw new Error("O TokenShop não oferece neste integrador uma busca web com fontes verificáveis. Escolha um modelo compatível como principal antes de pesquisar ofertas.");
  // The generic OpenAI-compatible interface does not establish vision
  // capability for all TokenShop models. Never discard the photo.
  if(images.length)throw new Error("A capacidade de analisar imagens do modelo TokenShop não está validada neste integrador. Use um provedor com análise de imagem para esta solicitação.");
  requestPath="/chat/completions";
  const system=messages.filter(m=>m.role==="system"||m.role==="developer").flatMap(m=>m.parts.map(p=>p.type==="text"?p.text:"")).join("\n")+(schema?schemaInstruction(schema):"");
  const chat=messages.filter(m=>m.role!=="system"&&m.role!=="developer").map(m=>({role:m.role,content:m.parts.map(p=>p.type==="text"?p.text:"").join("\n")}));
  payload={model:connection.model,messages:[...(system?[{role:"system",content:system}]:[]),...chat],max_tokens:max};
  parse=tokenShopResponse;
 }
 const response=await fetchAiProvider(connection,requestPath,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload),...(web?{signal:AbortSignal.timeout(100000)}:{})});
 let value:unknown;try{value=await response.json();}catch{throw new Error(`${providerLabel[connection.provider]} retornou uma resposta inválida.`);}
 const result=parse(obj(value));
 return {text:structuredText(result.text,schema,connection.provider),sources:result.sources,provider:connection.provider};
}

export async function requestAITextWithConfig(connection:AiProviderConnection,body:ObjectValue){
 return (await execute(connection,body)).text;
}
export async function requestAIText(body:ObjectValue){
 return requestAITextWithConfig(await getAiProviderConnection(),body);
}
export async function requestAIWebSearch(body:ObjectValue){
 return execute(await getAiProviderConnection(),body,true);
}
export async function testTextAIIntegration(connection:AiProviderConnection){
 const text=await requestAITextWithConfig(connection,{instructions:"Responda ao teste técnico usando exatamente o esquema JSON solicitado.",input:"Confirme que a integração está operacional.",reasoning:{effort:"none"},max_output_tokens:512,text:{format:{type:"json_schema",name:"integration_test",strict:true,schema:{type:"object",properties:{status:{type:"string",enum:["ok"]},message:{type:"string",maxLength:120}},required:["status","message"],additionalProperties:false}}}});
 const result=JSON.parse(text) as {status:"ok";message:string};
 return {ok:true,provider:connection.provider,model:connection.model,message:result.message||"Integração operacional."};
}
