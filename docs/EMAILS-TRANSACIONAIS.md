# E-mails transacionais — SendPulse

No painel administrativo, abra Configurações gerais → E-mails transacionais.

## SMTP

Configure login e senha da área SMTP da SendPulse e remetente autorizado. O host é fixo em smtp-pulse.com. Porta 587 usa STARTTLS obrigatório; 465 usa TLS desde a conexão. Salve antes de enviar o teste. Senha vazia numa edição mantém a senha anterior. A senha é criptografada com AES-GCM usando a chave de servidor SEO_ENCRYPTION_KEY já utilizada pelo projeto; nunca é retornada à interface. Configurações antigas são preservadas até salvar.

Com o serviço ativo, o cadastro concluído aciona a confirmação de cadastro e as boas-vindas. Nos classificados, há modelos para cadastro, publicação, exclusão, finalização e destaque. O destaque é comunicado quando o anúncio está publicado com destaque ativo. A finalização corresponde à mudança de status para retirado ou expirado. Desativado, preserva o comportamento anterior. O teste é uma ação administrativa explícita e pode enviar mesmo com o serviço desativado.

## Modelos

19 modelos padrão ficam disponíveis para edição de assunto, pré-cabeçalho, mensagem, botão, URL HTTPS e estado ativo. As edições são persistidas por código em portal_settings, sob chaves privadas, sem migração ou alteração de registros de usuários/anúncios. Modelos sem integração automática são identificados na interface. Não há disparo retroativo ao ativar o serviço.

O editor converte texto e variáveis permitidas em HTML responsivo; HTML digitado é escapado. Prévia isolada em iframe sandbox, com dados de exemplo e largura desktop/mobile. O teste usa o conteúdo atual do editor; salvar é uma ação separada. Carregar padrão altera apenas o editor até salvar.

Rotas administrativas: GET/POST/PUT /api/admin/smtp-settings e GET/POST /api/admin/email-templates. Mutações exigem sessão administrativa e origem igual à do site.

## Limites da entrega

Este incremento não implementa fila persistente, webhooks, métricas de entrega, histórico de envios nem disparos para os 12 modelos identificados como disponíveis apenas para edição e teste. A aceitação SMTP não é confirmação de entrega. Não foram fornecidas credenciais SendPulse ou destinatário autorizado para teste real nesta sessão; conectividade e envio real em produção permanecem não verificados. O transporte existente do Worker usa cloudflare:sockets; o adaptador Node usa Nodemailer.

## Validação

TypeScript e build de produção; testes de templates, substituição/escape, rejeição de variáveis proibidas, persistência simulada, autenticação/origem das rotas, AES-GCM, omissão da senha nas respostas e protocolo SMTP simulado (STARTTLS antes de autenticar). A suíte de regressão do projeto também é executada.
