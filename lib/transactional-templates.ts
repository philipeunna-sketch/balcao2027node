export type EmailTemplate={code:string;name:string;subject:string;preheader:string;body:string;buttonLabel:string;buttonUrl:string;active:boolean;updatedAt?:string};
export const emailVariables=['cliente.nome','cliente.email','cliente.telefone','anuncio.id','anuncio.titulo','anuncio.categoria','anuncio.valor','anuncio.status','anuncio.url','pagamento.valor','pagamento.status','pagamento.data','site.nome','site.url','site.logo','site.telefone'];
const accountTemplates: EmailTemplate[] = [
  {
    code: "usuario_boas_vindas",
    name: "Boas-vindas",
    subject: "Boas-vindas ao Jornal Balcão!",
    preheader: "Veja como criar seu primeiro anúncio.",
    body: "Olá, {{cliente.nome}}!\n\nQue bom ter você nos classificados do Jornal Balcão! Para criar seu primeiro anúncio, escolha a categoria, descreva o que deseja anunciar e adicione as fotos.",
    buttonLabel: "Criar meu anúncio",
    buttonUrl: "{{site.url}}/anunciar",
    active: true,
  },
  {
    code: "usuario_confirmacao",
    name: "Cadastro de novo usuário",
    subject: "Seu cadastro no Jornal Balcão está concluído",
    preheader: "Confira o e-mail de acesso à sua conta.",
    body: "Olá, {{cliente.nome}}!\n\nSua conta foi criada com o e-mail {{cliente.email}}. Use esse endereço para entrar no painel, consultar seus dados e acompanhar seus anúncios.",
    buttonLabel: "Acessar minha conta",
    buttonUrl: "{{site.url}}/minha-conta",
    active: true,
  },
  {
    code: "anuncio_criado",
    name: "Anúncio cadastrado",
    subject: "Recebemos seu anúncio “{{anuncio.titulo}}”",
    preheader: "Acompanhe a situação do seu anúncio no painel.",
    body: "Olá, {{cliente.nome}}!\n\nRecebemos o anúncio “{{anuncio.titulo}}” na categoria {{anuncio.categoria}}. Situação atual: {{anuncio.status}}. Você pode acompanhar as próximas etapas em Meus anúncios.",
    buttonLabel: "Acompanhar meu anúncio",
    buttonUrl: "{{site.url}}/minha-conta/anuncios",
    active: true,
  },
  {
    code: "anuncio_publicado",
    name: "Anúncio publicado",
    subject: "Seu anúncio “{{anuncio.titulo}}” está no ar",
    preheader: "Abra a página do anúncio para conferir ou compartilhar.",
    body: "Olá, {{cliente.nome}}!\n\nO anúncio “{{anuncio.titulo}}” já está disponível nos classificados do Jornal Balcão. Confira a publicação e compartilhe o link com quem possa se interessar.",
    buttonLabel: "Ver anúncio publicado",
    buttonUrl: "{{anuncio.url}}",
    active: true,
  },
  {
    code: "anuncio_excluido",
    name: "Anúncio excluído",
    subject: "Seu anúncio “{{anuncio.titulo}}” foi excluído",
    preheader: "A exclusão do anúncio foi concluída.",
    body: "Olá, {{cliente.nome}}!\n\nO anúncio “{{anuncio.titulo}}” foi excluído do Jornal Balcão. Se você tiver dúvidas sobre a exclusão, fale com a nossa equipe pelo telefone {{site.telefone}}.",
    buttonLabel: "Acessar minha conta",
    buttonUrl: "{{site.url}}/minha-conta",
    active: true,
  },
  {
    code: "anuncio_finalizado",
    name: "Anúncio finalizado",
    subject: "A publicação de “{{anuncio.titulo}}” foi encerrada",
    preheader: "O anúncio saiu da lista de ofertas ativas.",
    body: "Olá, {{cliente.nome}}!\n\nA publicação de “{{anuncio.titulo}}” foi finalizada. O anúncio saiu da lista de ofertas ativas e você pode consultar o registro em Meus anúncios.",
    buttonLabel: "Consultar meus anúncios",
    buttonUrl: "{{site.url}}/minha-conta/anuncios",
    active: true,
  },
  {
    code: "destaque_ativado",
    name: "Anúncio destacado",
    subject: "Seu anúncio “{{anuncio.titulo}}” está em destaque",
    preheader: "O destaque já está ativo nos classificados.",
    body: "Olá, {{cliente.nome}}!\n\nO destaque de “{{anuncio.titulo}}” foi ativado. Acesse a publicação para ver como ela aparece para os leitores do Jornal Balcão.",
    buttonLabel: "Ver anúncio em destaque",
    buttonUrl: "{{anuncio.url}}",
    active: true,
  },
];
export const automaticEmailCodes = accountTemplates.map(template => template.code);
export function variablesForTemplate(code: string) {
  if (!automaticEmailCodes.includes(code)) return emailVariables;
  return emailVariables.filter(variable => variable.startsWith('cliente.') || variable.startsWith('site.') ||
    (!code.startsWith('usuario_') && variable.startsWith('anuncio.')));
}
const otherEvents = [
  ["usuario_recuperacao", "Recuperação de acesso", "Acesse a página de login e solicite a recuperação de acesso."],
  ["anuncio_pendente", "Anúncio em análise", "Seu anúncio {{anuncio.titulo}} aguarda análise."],
  ["anuncio_aprovado", "Anúncio aprovado", "Seu anúncio {{anuncio.titulo}} foi aprovado. Consulte o painel para verificar as próximas etapas."],
  ["anuncio_rejeitado", "Anúncio recusado", "Seu anúncio {{anuncio.titulo}} não foi aprovado. Consulte o painel."],
  ["anuncio_atualizado", "Anúncio atualizado", "As alterações de {{anuncio.titulo}} foram salvas."],
  ["anuncio_expirando", "Anúncio próximo do vencimento", "Seu anúncio {{anuncio.titulo}} está próximo do vencimento."],
  ["anuncio_expirado", "Anúncio expirado", "Seu anúncio {{anuncio.titulo}} expirou."],
  ["pagamento_confirmado", "Pagamento confirmado", "Pagamento de {{pagamento.valor}} confirmado."],
  ["pagamento_pendente", "Pagamento pendente", "Pagamento de {{pagamento.valor}} pendente."],
  ["contato_recebido", "Contato recebido", "Recebemos sua mensagem. Nossa equipe retornará o contato."],
  ["admin_novo_usuario", "Novo usuário", "Novo usuário: {{cliente.nome}} — {{cliente.email}}."],
  ["admin_novo_anuncio", "Novo anúncio para análise", "Novo anúncio: {{anuncio.titulo}}. Situação: {{anuncio.status}}."],
];
export const defaultEmailTemplates: EmailTemplate[] = [...accountTemplates, ...otherEvents.map(([code, name, body]) => ({
  code, name, subject: name + " — Jornal Balcão", preheader: name, body: "Olá, {{cliente.nome}}!\n\n" + body,
  buttonLabel: "Acessar minha conta", buttonUrl: "{{site.url}}/entrar", active: true,
}))];
export function escapeEmail(value:string){return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
export function validateEmailTemplate(raw:unknown):EmailTemplate {
 const t=raw as EmailTemplate;
 if(!t || !/^[a-z][a-z0-9_]{2,70}$/.test(t.code||''))throw new Error('Código de template inválido.');
 for(const key of ['name','subject','preheader','body','buttonLabel','buttonUrl'] as const){if(typeof t[key]!=='string'||t[key].length>(key==='body'?20000:500))throw new Error('Conteúdo inválido ou muito longo.');}
 if(!t.name.trim()||!t.subject.trim()||!t.body.trim()||/[\r\n]/.test(t.subject))throw new Error('Preencha nome, assunto e mensagem; o assunto deve ter uma linha.');
 for(const text of [t.subject,t.preheader,t.body,t.buttonUrl]){for(const m of text.matchAll(/{{\s*([^{}]+?)\s*}}/g))if(!emailVariables.includes(m[1]))throw new Error('Variável não permitida: '+m[1]);if(/{{|}}/.test(text.replace(/{{\s*([^{}]+?)\s*}}/g,'')))throw new Error('Variável incompleta.');}
 const url=t.buttonUrl.replace('{{site.url}}','https://jornalbalcao.com.br').replace('{{anuncio.url}}','https://jornalbalcao.com.br/anuncios');
 if(url && !/^https:\/\//.test(url))throw new Error('O botão deve usar uma URL HTTPS.');
 return {...Object.fromEntries(['code','name','subject','preheader','body','buttonLabel','buttonUrl'].map(k=>[k,(t as unknown as Record<string,string>)[k]])),active:t.active===true,updatedAt:new Date().toISOString()} as EmailTemplate;
}
export function renderEmailTemplate(t:EmailTemplate,values:Record<string,string>){
 const fill=(text:string)=>text.replace(/{{\s*([^{}]+?)\s*}}/g,(_,key)=>{if(!(key in values))throw new Error('Variável sem valor: '+key);return String(values[key]);});
 const subject=fill(t.subject).replace(/[\r\n]+/g,' '),body=fill(t.body),url=fill(t.buttonUrl);
 if(url&&!/^https:\/\//.test(url))throw new Error('URL do botão inválida.');
 const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0;background:#f4f5f7;font-family:Arial,sans-serif;color:#182333"><div style="max-width:600px;margin:24px auto;background:white;padding:28px;border-top:4px solid #df1422"><span style="display:none">${escapeEmail(fill(t.preheader))}</span><h2>Jornal Balcão</h2><div style="font-size:16px;line-height:1.7;white-space:pre-wrap">${escapeEmail(body)}</div>${url&&t.buttonLabel?`<p><a style="display:inline-block;padding:14px 20px;background:#df1422;color:#fff;text-decoration:none;border-radius:8px" href="${escapeEmail(url)}">${escapeEmail(t.buttonLabel)}</a></p>`:''}<hr><p style="font-size:13px">Jornal Balcão — Anunciou, Vendeu!<br>(31) 3330-9600</p></div></body></html>`;
 return {subject,html,text:body+(url?'\n'+url:'')};
}
export function sampleEmailValues(siteUrl:string):Record<string,string>{return {'cliente.nome':'Cliente de exemplo','cliente.email':'cliente@example.com','cliente.telefone':'(31) 99999-9999','anuncio.id':'EXEMPLO','anuncio.titulo':'Anúncio de exemplo','anuncio.categoria':'Imóveis','anuncio.valor':'R$ 100,00','anuncio.status':'Em análise','anuncio.url':siteUrl+'/anuncios','pagamento.valor':'R$ 100,00','pagamento.status':'Exemplo','pagamento.data':'Data de exemplo','site.nome':'Jornal Balcão','site.url':siteUrl,'site.logo':siteUrl+'/logo-balcao.jpg','site.telefone':'(31) 3330-9600'};}
