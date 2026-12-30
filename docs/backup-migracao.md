# Backup e Migração — implementação de 25/11/2026

## Alterações

- `app/admin/backup-manager.tsx`: três exportações independentes, progresso, histórico persistente, links, tokens revogáveis, configuração de origens, prévia e confirmação de importação.
- `app/admin/backup-legacy.tsx`: preservação do acesso aos pacotes da versão anterior.
- `lib/backup-v2.ts`: geração paginada, checkpoints privados no R2, lease no D1, arquivos finais persistentes por multipart, SHA-256, ZIPs de fonte e mídia.
- `lib/backup-http.ts` e `worker/index.ts`: endpoints autenticados, CORS por origem exata, downloads sem regenerar arquivos, gerenciamento e retomada.
- `lib/backup-import-v2.ts`: prévia JSON e mídia, URL com allowlist e sem redirects, sanitização, preservação de IDs, backup de segurança, importação JSON transacional e prevenção de duplicação.
- `lib/database-json-export.ts`: estrutura dinâmica, defaults, exclusão de credenciais e metadados de autenticação do próprio backup.
- `lib/backup-format.ts`: validação de limites ZIP, CRC, cabeçalhos, nomes, sobreposição e caminhos.
- `scripts/prepare-backup-source.mjs`, `vite.config.ts`, `package.json`, `.gitignore`: snapshot da fonte no build, disponível apenas no servidor. Exclui ambientes reais, chaves, dependências instaladas e caches.
- `db/schema.ts`, migration `0034_broad_pet_avengers.sql` e metadados Drizzle: tabela `backup_history` e dois índices. Não modifica tabelas nem registros de negócio existentes.
- `types/cloudflare-runtime.d.ts`: suporte ao upload condicional sem sobrescrever mídia concorrente.
- `tests/backup-v2.test.mjs`: testes isolados de geração, consumo autenticado, ZIP, importação, rollback e segurança.

## Endpoints

Todos exigem sessão administrativa ou token de exportação temporário, salvo OPTIONS autorizado.

- `/db/exportacao`: último JSON concluído do administrador autorizado.
- `/db/exportacao/download`: download desse JSON.
- `/db/exportacao/{id}`: versão específica, `?volume=0` para selecionar volume.
- `/db/exportacao/manifest`: metadados reais e localização dos volumes disponíveis.
- `/db/exportacao/projeto.zip`: primeiro volume do último projeto exportado.
- `/db/exportacao/midias.zip`: primeiro volume da última exportação de mídia.
- `/api/admin/migration`: histórico, geração, configuração e gerenciamento; exclusivo de administradores.

Os downloads retornam 404 quando não há exportação concluída para a credencial. O manifesto informa `pending` para tipos ainda não gerados. Tokens são apresentados uma vez; somente seu hash fica persistido. URLs do manifesto não propagam credenciais: o consumidor deve usar o cabeçalho Authorization.

## Preservação dos dados

Exportações somente consultam tabelas da aplicação. São gravados metadados na nova tabela `backup_history` e arquivos no prefixo privado `_private_exports/`. Nenhuma importação/restauração foi executada no banco de produção durante o desenvolvimento. Testes de alteração de registros usam SQLite isolado e armazenamento de teste.

## Validação executada

Os testes geraram arquivos reais em `outputs/backup-verification/`: JSON, ZIP de fonte e ZIP de mídia. Os bytes foram lidos novamente, interpretados e verificados por tamanho, CRC e SHA-256. A base isolada permaneceu igual antes/depois da exportação. Downloads autenticados, CORS, revogação, mídias importadas, IDs/FKs, prevenção de repetição e rollback em conflito UNIQUE foram verificados. O teste da exportação dinâmica usa 55 tabelas e 445 registros de fixture, sem escrever na origem. Esses números não representam o banco de produção.

## Limites reais

- A exportação é uma leitura paginada durante um intervalo, não um snapshot transacional global. Mudanças de contagem/estrutura interrompem a geração; atualizações simultâneas sem mudança de contagem podem aparecer no arquivo.
- Cloudflare `waitUntil` não é fila durável. Checkpoints sobrevivem a interrupções; tarefas pendentes são retomadas por acessos ao site/painel. Sem tráfego, uma tarefa interrompida aguarda novo acesso. Não foi provisionada infraestrutura adicional.
- ZIPs são STORE (sem compressão), divididos em volumes de aproximadamente 16 MiB. Uploads acima de 8 MiB são divididos em partes com SHA-256 e mapeamento de offset; a remontagem está descrita no manifesto. Mídias externas não são baixadas sem autorização específica.
- O importador JSON integrado suporta até 20 MiB e 200 alterações em uma transação. Volumes maiores são exportáveis, mas exigem importador no destino. SQL recebido não é executado. Ciclos de FK, tabelas desconhecidas e campos incompatíveis geram relatório e bloqueiam a operação.
- O importador de mídia aceita arquivos inteiros do ZIP, preserva nomes e aceita repetição apenas com hash idêntico. Não sobrescreve mídias existentes diferentes. A remontagem automática de vídeos repartidos não está implementada. URLs absolutas da origem não são reescritas automaticamente; referências relativas preservam o caminho no destino.
- Restauração substitui apenas tabelas compatíveis contidas no JSON; administradores, autenticação e integrações existentes permanecem protegidos. Não é clonagem irrestrita do banco de autenticação. Contas importadas sem senha exigem redefinição pelo fluxo do portal.
- O código de origem exportado não inclui secrets, arquivos do ambiente, Git interno ou uploads; estes últimos são exportados separadamente. Não há execução automática de fonte recebida.
- A interface não foi validada no navegador: a revisão automática bloqueou a abertura da prévia por limite de uso. A geração autenticada com dados de produção não foi executada nesta sessão; não há comprovação de um novo arquivo de produção gerado.
