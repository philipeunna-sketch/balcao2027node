# Exportação JSON — Backup e Migração

O botão principal “Gerar exportação JSON” descobre as tabelas da aplicação no banco atual, lê os registros em lotes de 200 e prepara um único arquivo JSON para download. O painel apresenta quantidade de tabelas, registros e bytes e oferece baixar novamente sem repetir consultas.

O arquivo mantém nomes de tabelas/colunas, IDs, chaves primárias, relacionamentos declarados, tabelas vazias e valores não secretos. Exclui tabelas internas do SQLite/provedor, colunas de autenticação, senhas, hashes de senha, tokens e chaves de API. Configurações secretas mantêm sua identificação, com valor nulo. Campos JSON aninhados e URLs com credenciais também são tratados. Inclui referências de mídia, sem incorporar os binários.

O novo fluxo usa exclusivamente SELECT e PRAGMA de consulta. Não cria registros de histórico ou bloqueio no banco, não executa migrações nem altera/exclui dados. A autenticação também tem uma leitura sem inicialização de tabelas. A manutenção automática não é acionada pela rota JSON.

A exportação é feita durante um intervalo, não em snapshot transacional. Alterações na quantidade de registros interrompem o processo com erro em vez de oferecer um arquivo incompleto. O importador existente continua aceitando ZIP; o JSON não é anunciado como um pacote de restauração automática.

## Arquivos

- `lib/database-json-export.ts`: descoberta, paginação, metadados e remoção de credenciais.
- `lib/database-json-download.ts`: montagem do arquivo e validação das contagens.
- `app/api/admin/backups/json/route.ts`: acesso administrativo, respostas privadas sem cache.
- `app/admin/backup-manager.tsx`: progresso, criação e download do JSON.
- `db/admin-auth.ts`, `worker/index.ts`: autenticação e fluxo sem escritas.
- `tests/database-json-export.test.mjs`: teste de arquivo, conteúdo, autorização, paginação e imutabilidade.

## Verificação

`npm run typecheck`, `npm run build` e `node --test tests/*.test.mjs`: aprovados, 43 testes.

O teste específico utiliza SQLite com o esquema real e dados de teste: 54 tabelas e 445 registros; gerou um arquivo de 83.298 bytes em disco e o reabriu com JSON.parse. Confere relacionamentos, tabela vazia, chave primária composta, mais de duas páginas, remoção de segredos, bloqueio de acesso sem sessão, erro em contagem divergente e igualdade integral do banco antes/depois. O arquivo temporário de teste é removido após as verificações.

A exportação dos dados de produção exige sessão administrativa válida. O teste automatizado não equivale a uma exportação do banco de produção.
