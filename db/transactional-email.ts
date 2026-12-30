import { readPrivateSetting, writePortalSettings } from './settings';
import { defaultEmailTemplates, validateEmailTemplate, renderEmailTemplate, variablesForTemplate, type EmailTemplate } from '../lib/transactional-templates';
import { sendSmtpMessages } from './smtp';
import { SITE_URL } from '../lib/site-url';

const key = (code: string) => '_private_email_template_' + code;

async function readTemplate(template: EmailTemplate) {
  const saved: unknown = await readPrivateSetting(key(template.code));
  return saved && typeof saved === 'object' ? validateEmailTemplate(saved) : template;
}

export function readEmailTemplates() {
  return Promise.all(defaultEmailTemplates.map(readTemplate));
}

export async function saveEmailTemplate(input: unknown) {
  const template = validateEmailTemplate(input);
  if (!defaultEmailTemplates.some(t => t.code === template.code)) throw new Error('Template não encontrado.');
  const fields = [template.subject, template.preheader, template.body, template.buttonUrl];
  const allowed = variablesForTemplate(template.code);
  for (const field of fields) {
    for (const [, variable] of field.matchAll(/{{\s*([^{}]+?)\s*}}/g)) {
      if (!allowed.includes(variable)) throw new Error('Variável indisponível para este evento: ' + variable);
    }
  }
  await writePortalSettings({ [key(template.code)]: template });
  return template;
}

export type EmailEvent = { code: string; to: string; values: Record<string, string> };
const siteValues = { 'site.nome': 'Jornal Balcão', 'site.url': SITE_URL, 'site.logo': SITE_URL + '/logo-balcao.jpg', 'site.telefone': '(31) 3330-9600' };

export async function sendTransactionalEvents(events: EmailEvent[]) {
  if (!events.length) return false;
  if ((await readPrivateSetting('_private_smtp_enabled') as unknown) !== true) return null;
  const codes = new Set(events.map(event => event.code));
  const templates = await Promise.all(defaultEmailTemplates.filter(t => codes.has(t.code)).map(readTemplate));
  const messages = [];
  let invalid = false;
  for (const event of events) {
    const template = templates.find(t => t.code === event.code);
    if (!template?.active) continue;
    try {
      messages.push({ to: event.to, ...renderEmailTemplate(template, { ...siteValues, ...event.values }) });
    } catch {
      invalid = true;
      console.error('Falha ao renderizar o modelo de e-mail', event.code);
    }
  }
  if (!messages.length) return false;
  const result = await sendSmtpMessages(messages);
  return !invalid && result.sent === messages.length;
}

export function sendTransactionalEmail(code: string, to: string, values: Record<string, string>) {
  return sendTransactionalEvents([{ code, to, values }]);
}
