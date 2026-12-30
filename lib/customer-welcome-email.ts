import {escapeEmail} from "./transactional-templates";
import {SITE_URL} from "./site-url";
import {usableImportEmail} from "./customer-import";

export const welcomeLoginUrl=SITE_URL+"/entrar";
export const welcomeResetUrl=SITE_URL+"/recuperar-senha";
export type WelcomeCopy={subject:string;message:string};
export type WelcomeRecipient={name:string;email:string};
export const defaultWelcomeCopy:WelcomeCopy={
 subject:"Bem-vindo ao Jornal Balcão!",
 message:"Sua conta no Jornal Balcão está pronta. Acesse o portal para pesquisar anúncios, cadastrar suas ofertas e acompanhar suas publicações. Se precisar de ajuda, nossa equipe estará à disposição.\n\nAtenciosamente,\nEquipe Jornal Balcão"
};
export function validWelcomeEmail(value:unknown):value is string{
 return typeof value==="string"&&usableImportEmail(value)&&!/[\r\n<>;,]/.test(value)&&!/\.(?:invalid|test|localhost|local|example)$/i.test(value);
}
export function normalizeWelcomeCopy(subject:unknown,message:unknown):WelcomeCopy{
 if(typeof subject!=="string"||!subject.trim()||subject.length>150||/[\r\n\u0000-\u001f<>]/.test(subject))throw Error("Informe um assunto válido, de uma linha.");
 if(typeof message!=="string"||!message.trim()||message.length>3000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/.test(message))throw Error("Informe uma mensagem de texto válida, de até 3.000 caracteres.");
 // The trusted access block is rendered separately and never authored by AI.
 // Do not permit external login URLs, codes or inline passwords in this template.
 const content=subject+"\n"+message;
 if(/https?:\/\/|www\.|(?:senha|password|c[oó]digo de acesso|c[oó]digo de verifica[cç][aã]o)\s*[:=]\s*\S|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(content))throw Error("Remova endereços externos, e-mails e credenciais do texto. Os dados de acesso são incluídos automaticamente.");
 return {subject:subject.trim(),message:message.trim()};
}
export function renderCustomerWelcome(recipient:WelcomeRecipient,copy:WelcomeCopy){
 const clean=normalizeWelcomeCopy(copy.subject,copy.message);
 if(!validWelcomeEmail(recipient.email))throw Error("O cadastro não possui um e-mail válido para envio.");
 const name=recipient.name.trim().slice(0,120)||"anunciante";
 const text=`Olá, ${name}!\n\n${clean.message}\n\nSEUS DADOS DE ACESSO\nE-mail: ${recipient.email}\nEntrar na conta: ${welcomeLoginUrl}\nEsqueceu a senha ou precisa criar uma nova? ${welcomeResetUrl}\n\nPor segurança, não enviamos senhas por e-mail. Se você não reconhece esta conta, desconsidere a mensagem.`;
 const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0;background:#f4f5f7;font-family:Arial,sans-serif;color:#182333"><div style="max-width:600px;margin:24px auto;background:white;padding:28px;border-top:4px solid #d71920"><img src="${escapeEmail(SITE_URL)}/logo-balcao.jpg" width="190" alt="Jornal Balcão" style="display:block;max-width:100%;height:auto"><h2 style="color:#d71920">Bem-vindo ao Jornal Balcão!</h2><p>Olá, ${escapeEmail(name)}!</p><div style="font-size:16px;line-height:1.7;white-space:pre-wrap">${escapeEmail(clean.message)}</div><div style="margin:24px 0;padding:18px;background:#f8f9fb;border:1px solid #e4e7eb;border-radius:7px"><h3 style="margin:0 0 10px">Seus dados de acesso</h3><p><strong>E-mail:</strong> ${escapeEmail(recipient.email)}</p><p><a href="${escapeEmail(welcomeLoginUrl)}" style="display:inline-block;padding:12px 18px;background:#d71920;color:white;text-decoration:none;border-radius:5px">Acessar minha conta</a></p><p>Esqueceu a senha ou precisa criar uma nova? <a href="${escapeEmail(welcomeResetUrl)}">Definir ou recuperar senha</a>.</p></div><p style="font-size:12px;color:#667085">Por segurança, não enviamos senhas por e-mail. Se você não reconhece esta conta, desconsidere a mensagem.</p><hr><p style="font-size:13px">Jornal Balcão · Anunciou, vendeu!<br>(31) 3330-9600</p></div></body></html>`;
 return {...clean,text,html};
}
