"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Bot, CheckCircle2, KeyRound, Layers, RefreshCw, ShieldCheck } from "lucide-react";
import { ContentEditorHeader, ContentEditorFooter, scrollContentTop } from "./content-editor-page";
import "./ai-integrator.css";

export type AIProviderId = "openai" | "gemini" | "tokenshop";
type TestedModel = { model: string; testedAt: string };
type Provider = {
  id: AIProviderId;
  configured: boolean;
  keyHint?: string;
  model: string;
  allowedModels: string[];
  baseUrl?: string;
  legacy?: boolean;
  testedAt?: string|null;
  testedModels?: TestedModel[];
};
export type AIIntegratorState = {
  primary: AIProviderId;
  primaryModel: string;
  explicitPrimary: boolean;
  primaryReady?: boolean;
  providers: Provider[];
  encryptionReady: boolean;
  chatEnabled: boolean;
  chatPrompt: string;
};
type AIProviderModel = {id:string;name?:string};
type Draft = { apiKey:string; baseUrl:string; model:string; allowedModels:string[] };
type ApiResult = Partial<AIIntegratorState> & {error?:string;models?:AIProviderModel[];ok?:boolean;saved?:boolean;model?:string};
const providers: {id:AIProviderId;name:string;description:string;special:string}[] = [
  {id:"openai",name:"OpenAI",description:"API oficial da OpenAI",special:"Pesquisa na web depende de modelo compatível e fontes verificáveis. A edição de imagens usa a chave da OpenAI e o modelo de imagens próprio."},
  {id:"gemini",name:"Google Gemini",description:"API do Google AI Studio",special:"Pesquisa na web requer grounding do Google e fontes verificáveis. A voz de ligações usa o Gemini TTS especializado. A edição de imagens exige OpenAI."},
  {id:"tokenshop",name:"Token Shop",description:"Endpoint HTTPS compatível com OpenAI",special:"A compatibilidade de texto não garante pesquisa na web, voz, imagens ou ferramentas nativas. Neste integrador, Token Shop não suporta busca de ofertas com fontes verificáveis nem análise de fotos."}
];
const nameOf=(id:AIProviderId)=>providers.find(p=>p.id===id)?.name||id;
const emptyDraft=(p?:Provider):Draft=>({apiKey:"",baseUrl:p?.baseUrl||"",model:p?.model||"",allowedModels:p?.allowedModels?.length?[...p.allowedModels]:p?.model?[p.model]:[]});
const tested=(p:Provider|undefined,model:string)=>p?.testedModels?.find(item=>item.model===model);
function isState(value:ApiResult):value is AIIntegratorState {
  return Array.isArray(value.providers)&&typeof value.primary==="string"&&typeof value.encryptionReady==="boolean"&&typeof value.chatEnabled==="boolean";
}
async function request(body?:Record<string,unknown>):Promise<ApiResult> {
  const response=await fetch("/api/admin/ai-integrator",body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),cache:"no-store"}:{cache:"no-store"});
  const data=await response.json().catch(()=>({})) as ApiResult;
  if(!response.ok){
    const suppliedKey=typeof body?.apiKey==="string"?body.apiKey:"";
    const message=typeof data.error==="string"?data.error:"Não foi possível concluir a operação.";
    throw new Error(suppliedKey?message.replaceAll(suppliedKey,"[chave oculta]"):message);
  }
  return data;
}
function formatDate(value?:string|null){
  if(!value)return "";
  const date=new Date(value);
  return Number.isFinite(date.getTime())?date.toLocaleString("pt-BR"):"";
}
export function aiChatIsReady(state:AIIntegratorState) {
  const p=state.providers.find(provider=>provider.id===state.primary);
  const model=state.primaryModel||p?.model||"";
  if(typeof state.primaryReady==="boolean")return state.chatEnabled&&state.primaryReady;
  return Boolean(state.chatEnabled&&p?.configured&&model&&(!state.explicitPrimary||(p.allowedModels.includes(model)&&tested(p,model))));
}

export default function AIIntegrator({onBack,onUpdate}:{onBack:()=>void;onUpdate?:(state:AIIntegratorState)=>void}){
  const [state,setState]=useState<AIIntegratorState|null>(null);
  const [selected,setSelected]=useState<AIProviderId>("openai");
  const [draft,setDraft]=useState<Draft>(emptyDraft);
  const [models,setModels]=useState<AIProviderModel[]>([]);
  const [modelsLoaded,setModelsLoaded]=useState(false);
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState("carregar");
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [chatEnabled,setChatEnabled]=useState(true);
  const [chatPrompt,setChatPrompt]=useState("");
  const current=state?.providers.find(p=>p.id===selected);
  const modelTest=tested(current,draft.model);
  const persistedDraft=emptyDraft(current);
  const credentialChanged=Boolean(draft.apiKey||draft.baseUrl!==persistedDraft.baseUrl);
  const dirty=Boolean(credentialChanged||draft.model!==persistedDraft.model||JSON.stringify([...draft.allowedModels].sort())!==JSON.stringify([...persistedDraft.allowedModels].sort()));
  const locked=Boolean(busy);
  const needsNewKey=Boolean(selected==="tokenshop"&&current?.configured&&draft.baseUrl.trim()!==persistedDraft.baseUrl);
  const hasCredential=Boolean(draft.apiKey.trim()||(current?.configured&&!needsNewKey));
  const validBase=selected!=="tokenshop"||/^https:\/\/[^\s]+$/i.test(draft.baseUrl.trim());
  const hasValidModel=Boolean(draft.model&&draft.allowedModels.includes(draft.model));
  const canSave=Boolean(state?.encryptionReady&&hasCredential&&validBase&&hasValidModel);
  const active=state?.providers.find(p=>p.id===state.primary);
  const activeModel=state?.primaryModel||active?.model||"";
  const primaryReady=state?.primaryReady??Boolean(active?.configured&&activeModel&&(!state?.explicitPrimary||(active.allowedModels.includes(activeModel)&&tested(active,activeModel))));
  const modelRows=useMemo(()=>{
    const merged=new Map<string,AIProviderModel>();
    for(const m of models)if(typeof m.id==="string"&&m.id)merged.set(m.id,m);
    for(const id of draft.allowedModels)if(!merged.has(id))merged.set(id,{id});
    return [...merged.values()].filter(m=>!query||((m.name||"")+" "+m.id).toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
  },[models,draft.allowedModels,query]);

  function applyState(data:AIIntegratorState,provider=selected,resetDraft=false,updateChat=false){
    setState(data);onUpdate?.(data);
    if(resetDraft)setDraft(emptyDraft(data.providers.find(p=>p.id===provider)));
    if(updateChat){setChatEnabled(data.chatEnabled);setChatPrompt(data.chatPrompt||"");}
  }
  useEffect(()=>{
    let alive=true;
    void request().then(data=>{
      if(!alive)return;
      if(!isState(data))throw new Error("Não foi possível carregar as informações dos provedores.");
      setSelected(data.primary);applyState(data,data.primary,true,true);
    }).catch(e=>{if(alive)setError(e instanceof Error?e.message:"Falha ao carregar.");}).finally(()=>{if(alive)setBusy("");});
    return()=>{alive=false;};
  // Initial load only; saving refreshes this state explicitly.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  function choose(id:AIProviderId){
    if(locked||id===selected)return;
    if(dirty&&!window.confirm("Descartar as alterações ainda não salvas neste provedor?"))return;
    setSelected(id);setDraft(emptyDraft(state?.providers.find(p=>p.id===id)));setModels([]);setModelsLoaded(false);setQuery("");setNotice("");setError("");
  }
  function reset(){
    if(locked)return;
    setDraft(emptyDraft(current));setModels([]);setModelsLoaded(false);setNotice("");setError("");scrollContentTop();
  }
  function cancel(){
    if(locked)return;
    if((dirty||chatEnabled!==state?.chatEnabled||chatPrompt!==(state?.chatPrompt||""))&&!window.confirm("Sair sem salvar as alterações?"))return;
    onBack();scrollContentTop();
  }
  function changeCredential(value:string,key:boolean){
    setDraft(d=>({...d,[key?"apiKey":"baseUrl"]:value}));
    setModels([]);setModelsLoaded(false);setQuery("");setNotice("");setError("");
  }
  function toggleModel(id:string){
    if(!draft.allowedModels.includes(id)&&draft.allowedModels.length>=100){setError("Selecione até 100 modelos.");return;}
    setDraft(d=>{
      const next=d.allowedModels.includes(id)?d.allowedModels.filter(x=>x!==id):[...d.allowedModels,id];
      return {...d,allowedModels:next,model:next.includes(d.model)?d.model:(next[0]||"")};
    });
  }
  const operation=async(action:string,handler:()=>Promise<void>)=>{
    if(locked)return;
    setBusy(action);setNotice("");setError("");
    try{await handler();}catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir.");}
    finally{setBusy("");}
  };
  async function fetchModels(){
    await operation("modelos",async()=>{
      const data=await request({action:"models",provider:selected,apiKey:draft.apiKey.trim()||undefined,baseUrl:selected==="tokenshop"?draft.baseUrl.trim():undefined});
      const rows=Array.isArray(data.models)?data.models.filter(m=>typeof m.id==="string"&&m.id):[];
      setModels(rows);setModelsLoaded(true);setNotice(rows.length?rows.length+" modelos encontrados. Marque os que deseja habilitar.":"Nenhum modelo foi retornado pelo provedor.");
    });
  }
  async function save(e:FormEvent){
    e.preventDefault();if(!canSave)return;
    await operation("salvar",async()=>{
      const result=await request({action:"save",provider:selected,apiKey:draft.apiKey.trim()||undefined,baseUrl:selected==="tokenshop"?draft.baseUrl.trim():undefined,model:draft.model,allowedModels:draft.allowedModels});
      if(!isState(result))throw new Error("Resposta inválida ao salvar.");
      applyState(result,selected,true);setNotice("Provedor salvo. Teste o modelo para habilitá-lo como principal.");
    });
  }
  async function test(){
    if(!current?.configured||dirty||!draft.model)return;
    await operation("testar",async()=>{
      const result=await request({action:"test",provider:selected,model:draft.model});
      if(result.ok!==true)throw new Error("O teste não confirmou uma resposta válida.");
      const updated=await request();if(!isState(updated))throw new Error("Falha ao consultar o resultado salvo do teste.");
      applyState(updated);setNotice(result.saved?"Modelo validado com uma resposta de texto. As capacidades especializadas não foram testadas.":"Resposta de texto recebida, mas o teste não foi registrado. Salve a configuração atual antes de testar novamente.");
    });
  }
  async function makePrimary(){
    if(!current?.configured||dirty||!modelTest)return;
    await operation("principal",async()=>{
      const result=await request({action:"primary",provider:selected,model:draft.model});
      if(!isState(result))throw new Error("Não foi possível confirmar o modelo principal.");
      applyState(result,selected,true);setNotice(nameOf(selected)+" · "+draft.model+" definido como principal.");
    });
  }
  async function saveChat(e:FormEvent){
    e.preventDefault();
    await operation("atendimento",async()=>{
      const result=await request({action:"chat",chatEnabled,chatPrompt});
      if(!isState(result))throw new Error("Não foi possível confirmar a configuração.");
      applyState(result,selected,false,true);setNotice("Configuração de atendimento salva.");
    });
  }
  const editorActions={formId:"ai-provider-form",saveLabel:busy==="salvar"?"Salvando…":"Salvar provedor",onCancel:cancel,busy:locked,saveDisabled:!canSave};
  return <section className="admin-section content-editor-page ai-integrator-page" aria-labelledby="ai-provider-form-title">
    <ContentEditorHeader {...editorActions} title="AI Integrador" description="Configure as APIs, habilite os modelos permitidos e escolha um modelo principal após testá-lo." backLabel="Configurações gerais"/>
    {notice&&<p className="ai-integrator-notice success" role="status">{notice}</p>}
    {error&&<p className="ai-integrator-notice failure" role="alert">{error}</p>}
    {busy==="carregar"&&<p role="status">Carregando provedores…</p>}
    {state&&!state.encryptionReady&&<p className="ai-integrator-notice failure" role="alert">O servidor ainda não possui armazenamento seguro de credenciais configurado. Não informe novas chaves até a configuração estar pronta.</p>}
    <div className="ai-integrator-summary"><ShieldCheck size={21} aria-hidden="true"/><div><b>Provedor principal</b><p>{active?.configured?nameOf(active.id)+" · "+(activeModel||"Modelo não definido"):"Nenhum provedor configurado"}</p>{active?.configured&&!state?.explicitPrimary&&<small>Integração anterior preservada. Salve e teste antes de mudar o principal.</small>}{active?.configured&&!primaryReady&&<small>O modelo principal não está validado na configuração atual. Salve e teste o modelo antes de utilizá-lo.</small>}</div></div>
    {state&&<>
      <div className="ai-provider-grid" role="group" aria-label="Selecionar provedor">
        {providers.map(item=>{const p=state.providers.find(row=>row.id===item.id);return <button key={item.id} type="button" disabled={locked} aria-pressed={selected===item.id} className="ai-provider-option" onClick={()=>choose(item.id)}><Bot size={23} aria-hidden="true"/><span><strong>{item.name}</strong><small>{item.description}</small><span className="ai-provider-status">{p?.configured?"Configurado":"Não configurado"}{state.primary===item.id&&p?.configured?" · Principal":""}</span></span></button>})}
      </div>
      <form id="ai-provider-form" className="content-editor-form" onSubmit={save}>
        <div className="ai-integrator-layout">
          <div className="ai-integrator-stack">
            <section className="content-editor-card"><header><h2><KeyRound size={18} aria-hidden="true"/> Credenciais de {nameOf(selected)}</h2><p>As chaves salvas não são exibidas. Deixe vazio para manter a chave existente.</p></header>
              {selected==="tokenshop"&&<label>URL base da API HTTPS<input type="url" required disabled={locked||!state.encryptionReady} value={draft.baseUrl} placeholder="https://api.exemplo.com/v1" autoComplete="off" onChange={e=>changeCredential(e.target.value,false)}/><small>Informe apenas o endereço da API, sem credenciais ou parâmetros.</small></label>}
              {needsNewKey&&<p>Informe uma nova chave para o novo endereço. A chave existente não será enviada para outra URL.</p>}
              <label>Chave da API<input type="password" disabled={locked||!state.encryptionReady} autoComplete="new-password" value={draft.apiKey} placeholder={current?.configured?"•••• · Chave configurada":"Informe a chave do provedor"} onChange={e=>changeCredential(e.target.value,true)}/></label>
              <p>{current?.configured?"Existe uma chave cadastrada.":"Nenhuma chave cadastrada."}</p>
              {state.primary===selected&&active?.configured&&<small>Alterar a chave ou remover o modelo principal pode suspender a IA até um novo teste válido.</small>}
              <button type="button" className="soft-button ai-integrator-fetch" disabled={locked||!hasCredential||!validBase||!state.encryptionReady} onClick={()=>void fetchModels()}><RefreshCw size={16} aria-hidden="true"/>{busy==="modelos"?"Consultando modelos…":"Buscar lista de modelos"}</button>
            </section>
            <section className="content-editor-card"><header><h2><Layers size={18} aria-hidden="true"/> Modelos permitidos</h2><p>Marque vários modelos e escolha qual deles será o padrão desse provedor.</p></header>
              <label>Pesquisar modelo<input disabled={locked} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Digite o nome do modelo"/></label>
              <div className="ai-model-list" role="group" aria-label="Selecionar modelos permitidos">
                {modelRows.map(m=><label key={m.id} className="ai-model-option"><input type="checkbox" disabled={locked} checked={draft.allowedModels.includes(m.id)} onChange={()=>toggleModel(m.id)}/><span><strong>{m.name||m.id}</strong>{m.name&&m.name!==m.id&&<small>{m.id}</small>}</span>{!credentialChanged&&tested(current,m.id)&&<span className="ai-tested-label">Testado</span>}</label>)}
                {!modelRows.length&&<p>{modelsLoaded?"Nenhum modelo corresponde à busca.":"Busque a lista de modelos do provedor."}</p>}
              </div>
              <small>{draft.allowedModels.length} de até 100 modelos selecionados</small>
              <label>Modelo padrão do provedor<select required disabled={locked||!draft.allowedModels.length} value={draft.model} onChange={e=>setDraft(d=>({...d,model:e.target.value}))}><option value="">Selecione o modelo padrão</option>{draft.allowedModels.map(id=><option key={id} value={id}>{id}</option>)}</select></label>
            </section>
          </div>
          <aside className="ai-integrator-stack">
            <section className="content-editor-card"><header><h2>Status e teste</h2><p>Salve e valide o modelo padrão para torná-lo principal.</p></header>
              <div className="ai-integrator-state"><small>Modelo selecionado</small><strong>{draft.model||"Não selecionado"}</strong><span className={modelTest&&!dirty?"ai-integrator-tested":"ai-integrator-untested"}>{dirty?"Alterações não salvas":modelTest?"Texto testado em "+formatDate(modelTest.testedAt):"Não testado"}</span></div>
              <p>Um teste é uma chamada real de texto e pode consumir créditos da API.</p>
              <button type="button" className="soft-button" disabled={locked||!current?.configured||dirty||!draft.model} onClick={()=>void test()}>{busy==="testar"?"Testando…":"Testar modelo salvo"}</button>
              <button type="button" className="primary-button" disabled={locked||dirty||!modelTest||(state.primary===selected&&activeModel===draft.model&&state.explicitPrimary)} onClick={()=>void makePrimary()}><CheckCircle2 size={16} aria-hidden="true"/> {state.primary===selected&&activeModel===draft.model&&state.explicitPrimary?"Modelo principal atual":"Definir como principal"}</button>
              <button type="button" className="soft-button" disabled={locked||!dirty} onClick={reset}>Descartar mudanças do provedor</button>
            </section>
            <section className="content-editor-card"><header><h2>Capacidades</h2><p>O catálogo não comprova todas as funções de cada modelo.</p></header><p>{providers.find(p=>p.id===selected)?.special}</p><small>Teste validado significa somente que houve uma resposta de texto. Recursos de voz, pesquisa e imagens continuam dependentes de suporte específico.</small><small>As solicitações e os conteúdos usados pela IA são processados pelo provedor selecionado. Confira a política de dados do provedor antes de ativá-lo.</small></section>
          </aside>
        </div>
        <ContentEditorFooter {...editorActions}/>
      </form>
      <form className="content-editor-form ai-integrator-chat" onSubmit={saveChat}>
        <section className="content-editor-card"><header><h2>Atendimento com IA no site</h2><p>Preserve as preferências de atendimento e as instruções do assistente.</p></header>
          <label className="ai-integrator-check"><input type="checkbox" checked={chatEnabled} disabled={locked} onChange={e=>setChatEnabled(e.target.checked)}/><span>Ativar atendimento com IA no site</span></label>
          <label>Instruções do atendente com IA<textarea rows={5} maxLength={4000} value={chatPrompt} disabled={locked} placeholder="Ex.: Atenda de forma objetiva, priorize anúncios de Belo Horizonte e oriente o visitante a criar uma conta." onChange={e=>setChatPrompt(e.target.value)}/></label>
          <small>Estas instruções complementam as regras de segurança. O atendimento depende de uma integração de texto disponível.</small>
          <div className="content-editor-actions"><button type="submit" className="primary-button" disabled={locked}>{busy==="atendimento"?"Salvando…":"Salvar atendimento"}</button></div>
        </section>
      </form>
    </>}
  </section>;
}
