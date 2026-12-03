# Publicação controlada · v1.0.0-rc.1

Procedimento de **produção pública** preparado em 1 de dezembro de 2026. Para o piloto privado usar o [ensaio Cloudflare dedicado](CONTROLLED_TRIAL.md). A execução depende da aprovação do proprietário e da [lista de critérios](RELEASE_CHECKLIST.md).

| Recurso                    | Nome pretendido                                                           |
| -------------------------- | ------------------------------------------------------------------------- |
| Repositório GitHub público | EntreVagas, na conta do proprietário                                      |
| Cloudflare Pages           | entrevagas, endereço esperado https://entrevagas.app                      |
| Worker                     | entrevagas-catalog-production, privado por service binding Pages |
| D1                         | entrevagas-catalog-production                                             |
| Ambiente protegido GitHub  | catalog-production                                                        |

Confirmar a disponibilidade dos nomes, os planos gratuitos, a conta, o primeiro histórico a publicar e a aprovação da política de privacidade. O contacto oficial é `contacto@entrevagas.app`. Antes do primeiro push, usar `git status --short --ignored`, `git diff --cached --name-only` e, quando existir, verificar o histórico de commits. Excluir credenciais, .dev.vars, ambientes privados, configurações geradas, backups pessoais, exports, bases Wrangler, dumps e capturas locais. Usar o lockfile com `npm ci`. O desenvolvimento usa a base local.

## Limites gratuitos consultados em 1 de dezembro de 2026

| Serviço             | Limite relevante                                                                                                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workers HTTP e Cron | 100 000 pedidos HTTP/dia, 10 ms de CPU por pedido HTTP ou execução Cron e 50 subpedidos por invocação.                                                                                                           |
| D1                  | 5 milhões de linhas lidas e 100 mil escritas por dia. 500 MB por base, 5 GB por conta e 50 consultas por invocação. Até 100 parâmetros e 100 000 bytes por instrução. Escritas em índices contam para o consumo. |
| Pages               | 500 builds por mês, uma build concorrente e 20 minutos de limite por build.                                                                                                                                      |
| Durable Objects     | SQLite disponível no Free. 100 000 pedidos e 13 000 GB-s por dia, sujeitos aos limites da conta.                                                                                                                 |
| GitHub Actions      | Runners standard em repositórios públicos são gratuitos. O agendamento pode atrasar ou descartar execuções sob carga. Corre na branch predefinida e pode ser desativado após inatividade.                        |

[Workers](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limites](https://developers.cloudflare.com/d1/platform/limits/) · [D1 consumo](https://developers.cloudflare.com/d1/platform/pricing/) · [Pages](https://developers.cloudflare.com/pages/platform/limits/) · [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [GitHub cobrança](https://docs.github.com/en/actions/concepts/billing-and-usage) · [GitHub agendamento](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## Criar e migrar a base após aprovação

    npm ci
    npm exec -w @entrevagas/worker -- wrangler whoami
    npm exec -w @entrevagas/worker -- wrangler d1 create entrevagas-catalog-production

Definir `ENTREVAGAS_PRODUCTION_D1_ID` com o UUID devolvido. Definir `ENTREVAGAS_RATE_LIMIT_NAMESPACE` com um número único na conta para ativar a limitação aproximada de 150 pedidos por minuto, por IP e localização Cloudflare. O gerador exclui o ficheiro gerado do Git e protege um ficheiro local já existente.

    node scripts/configure-production.mjs
    npm exec -w @entrevagas/worker -- wrangler d1 migrations list DB --remote --config wrangler.production.local.json
    npm exec -w @entrevagas/worker -- wrangler d1 migrations apply DB --remote --config wrangler.production.local.json

Manter `BONS_ENABLED=false` até confirmar a apresentação paginada e a conservação permitida, incluindo logs, cópias e Time Travel. A configuração de desenvolvimento mantém o Object SQLite e o Cron de 30 minutos. Antes de ativar a fonte, comprovar CPU, frescura e recuperação dentro das quotas. Rever a proveniência do D1 e do Durable Object. Manter fora de persistência e logs quaisquer conteúdos da resposta temporária. Medir a disponibilidade e verificar a expiração entre crons. [Retenção Bons Empregos](SOURCE_COMPLIANCE.md#bons-empregos--retenção-cópias-e-recuperação)

Antes de ativar ITJobs em produção, obter aprovação do alcance público e da cadência, confirmar as quotas e configurar `ITJOBS_API_KEY` como segredo do Worker dedicado. A referência privada `ITJOBS_APPROVAL_REF` e `ITJOBS_INTERVAL_MINUTES=240` são configuração do Worker. Introduzir a chave por prompt interativo no ambiente já verificado. Reservar `CLOUDFLARE_D1_IMPORT_TOKEN` ao ambiente protegido do importador e limitar o token a D1 Edit. Usar variáveis Vite só para origens públicas. Jooble permanece fora dos segredos e agendamentos de produção. [Segredos do Worker](https://developers.cloudflare.com/workers/configuration/secrets/)

Com o Worker de produção já aprovado e a conta confirmada, usar `npm exec -w @entrevagas/worker -- wrangler secret put ITJOBS_API_KEY --config wrangler.production.local.json`. Verificar as origens e os nomes dos bindings sem imprimir valores. Manter diagnósticos redigidos quando um fornecedor recebe a chave no URL.

## Worker e primeira importação após aprovação

    npm exec -w @entrevagas/worker -- wrangler deploy --dry-run --config wrangler.production.local.json
    npm exec -w @entrevagas/worker -- wrangler deploy --config wrangler.production.local.json

Registar o endereço HTTPS real. Na primeira importação configurar `CLOUDFLARE_API_TOKEN` com um token de conta dedicado, com permissão **D1 Edit** limitada à conta pretendida, e `CLOUDFLARE_ACCOUNT_ID` com a conta correspondente. Esse token não precisa de permissões de deploy Worker, Pages ou GitHub.

    ENTREVAGAS_ALLOW_REMOTE_SYNC=yes npm run sync:okemprego -- --production

O importador valida país, tamanho, datas, digest, deduplicação e contagens, acumula lotes de staging privados e usa `wrangler d1 execute --remote --file`. O acionador D1 só publica um snapshot completo e mais recente. Uma consulta verifica o digest publicado e o número de referências ativas. O SQL temporário é eliminado no fim. Rever quotas depois da primeira publicação. [Importação D1](https://developers.cloudflare.com/d1/best-practices/import-export-data/)

## Pages e segurança após aprovação

O domínio público previsto é `entrevagas.app`. O endereço Pages reservado e o preview de ensaio são independentes. A CI versionada só valida. Antes de associar GitHub a Pages, confirmar manualmente as definições externas e manter desligados os builds automáticos de produção e preview até aprovação.

Escolher a branch aprovada, usar a raiz do repositório, Node 22, o comando `npm run build -w @entrevagas/web` e a pasta `apps/web/dist`. Usar o lockfile. Definir:

- `VITE_CATALOG_API_ORIGIN=` para servir o catálogo na mesma origem. Depois do build, preparar localmente o pacote Pages com `node scripts/prepare-publication-pages.mjs`.

O Worker aceita no navegador a origem exata indicada em `PUBLIC_WEB_ORIGIN`, configurável por `ENTREVAGAS_PUBLIC_WEB_ORIGIN`. A configuração de produção exige a origem registada para rotas de catálogo e admite GET e HEAD, sem credenciais, e limita tamanho e parâmetros. A limitação não impede que pedidos já admitidos contem para a quota Worker. O build inclui `_headers` com CSP, política de referenciador, restrições de frames, permissões e HTTPS. O CSP inclui recursos próprios e apenas a origem API configurada. Um preview noutra origem requer validação e configuração próprias. [Headers Pages](https://developers.cloudflare.com/pages/configuration/headers/) · [Rate Limiting API](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

## Ingestão periódica após aprovação

Jobicy usa o Cron Worker a cada quatro horas, aos 17 minutos UTC, com a janela de espera por fonte. Depois de confirmar o primeiro import local e remoto autorizado, copiar `deploy/okemprego.workflow.yml.example` para `.github/workflows/okemprego.yml`. No ambiente protegido `catalog-production` configurar:

- Secrets `CLOUDFLARE_D1_IMPORT_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`.
- Variáveis `ENTREVAGAS_PRODUCTION_D1_ID` com o UUID real e `ENTREVAGAS_RATE_LIMIT_NAMESPACE` com o namespace dedicado. Usar `ENTREVAGAS_PUBLIC_WEB_ORIGIN` para a origem HTTPS exata quando for diferente da origem pretendida.
- Variável `ENTREVAGAS_ENABLE_OKEMPREGO=true` depois da aprovação.

O workflow fixa Actions por SHA, recebe permissão de repositório apenas de leitura e mantém um único importador ativo. Tentativas às 03h27, 09h27, 15h27 e 21h27 UTC. A data de geração e o TTL do fornecedor podem resultar em snapshots iguais. O agendamento GitHub não é o mecanismo de frescura do Bons Empregos. Nenhuma credencial deve usar o prefixo VITE_.

## Ensaiar antes da abertura pública

Aplicar a migração `0008_catalog_statistics.sql` antes de publicar o Worker correspondente. Reservar quota para o cálculo inicial das estatísticas. Para restaurar um bookmark anterior à migração, repor primeiro uma versão do Worker compatível com o esquema restaurado.

1. Confirmar planos, endereço, conta, contacto e configuração real.
2. Verificar GET para `/api/health`, `/api/catalog`, `/api/sources` e `/api/jobs?view=compact&limit=200`. Conferir HTTP, contagens, CORS com o endereço Pages e recusa de escrita.
3. No build HTTPS, verificar headers reais, recursos locais, catálogo, tema, recarregamento de rotas e ausência de erros CSP.
4. Num perfil isolado, concluir acolhimento, favoritos, candidaturas, notas, pesquisa e cópias. Confirmar na rede que há apenas leituras públicas.
5. Medir Worker CPU HTTP e Cron, incidência de cache, linhas D1 lidas e escritas, erros 429 e resultados da primeira importação. Começar com tráfego controlado.
6. Registar versão Pages, Worker, data, estado das fontes e bookmark D1 anterior à execução. Rever o [resultado dos critérios](RELEASE_CHECKLIST.md).

## Falhas e rollback

- **Falha de importação ou CPU.** Desligar o agendamento e confirmar o último digest. O snapshot incompleto não é publicado. Após diagnóstico, preparar outro ficheiro validado. Um import interrompido pode deixar lotes privados de staging. Limpar apenas os tokens de execuções comprovadamente terminadas que não correspondam à publicação ativa.
- **Quota atingida.** Interromper importações, registar a quota e esperar pela janela gratuita. O catálogo pode ficar parcial ou indisponível. O espaço pessoal mantém-se acessível. Uma vaga temporária desaparece ao expirar, mesmo quando o refresh falha.
- **Rollback Pages ou Worker.** Usar o painel para promover a última versão validada. Manter a origem anterior e a compatibilidade das migrações.
- **Rollback D1.** Cancelar agendamentos primeiro. Registar o bookmark ou UTC validado. Consultar o destino com `wrangler d1 time-travel info`. Restaurar pelo painel ou `wrangler d1 time-travel restore` segundo a referência oficial. Revalidar contagens e expiração. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- **Retirada da autorização.** Desligar cron ou workflow da fonte e parar a exposição dos dados. No Bons Empregos, manter o indicador desligado. Nas outras fontes, retirar as referências e metadados abrangidos, preservando anúncios de origens ainda autorizadas. Se for urgente, suspender a API enquanto se faz a retirada. Aguardar o TTL de 30 segundos ou aplicar a invalidação de cache configurada. Confirmar o resultado pela API.

## Perímetro de publicação

Aplicar os controlos e fechar as decisões em [Perímetro de publicação](PUBLICATION_PERIMETER.md) antes de qualquer ensaio com dados reais. O pacote gerado é local. O template de Worker começa com as fontes e crons desligados. As instruções de produção abaixo exigem autorização separada.

## Receber e executar um pedido de retirada

1. Confirmar o URL, a fonte, os IDs públicos da oferta e as duplicações conhecidas. Registar o motivo e a decisão na caixa de correio operacional. O SQL contém apenas os IDs. Um novo anúncio com identificadores e URL diferentes requer nova decisão.
2. Transcrever os IDs públicos conhecidos para o comando abaixo e preparar o ficheiro privado a partir da raiz do repositório. Para Bons Empregos, usar o ID público opaco apresentado pelo catálogo.

       umask 077
       mkdir -p apps/worker/.wrangler
       node scripts/prepare-removal.mjs IDENTIFICADOR_PUBLICO > apps/worker/.wrangler/remocao.sql
       npm exec -w @entrevagas/worker -- wrangler d1 execute DB --local --file .wrangler/remocao.sql

3. Com decisão e destino remoto aprovados, repetir sobre a base dedicada usando `--remote --config wrangler.production.local.json` no lugar de `--local`. Verificar `/api/removals`, o desaparecimento na lista, pesquisa FTS e detalhe e a persistência após nova ingestão. Confirmar que os favoritos e candidaturas apresentam a referência retirada sem perder o histórico. As respostas anteriormente guardadas podem demorar até 30 segundos. Se houver urgência, suspender a exposição até confirmar.
4. Num rollback D1, exportar e guardar privadamente as tabelas `catalog_removals`, `catalog_blocked_refs` e `catalog_public_ids` antes de restaurar. Parar cron e acesso público se necessário. Depois da restauração, aplicar migrations da candidata e voltar a aplicar as decisões confirmadas antes de reabrir. A recuperação da versão dos ficheiros não retrocede a base nem desfaz a proteção de retirada.

## Publicação, previews e recuperação

Confirmar o nome do Pages na conta e manter `workers.dev`, previews do Worker e rotas públicas desativados. A configuração de produção liga Pages ao Worker pelo binding `CATALOG`. Pré-visualizações noutro domínio podem apresentar a interface sem catálogo. Para testar com dados de demonstração em preview, usar um destino dedicado aprovado, uma origem explícita e acesso controlado. A navegação SPA usa o fallback de Pages quando falta um `404.html` de raiz. A própria aplicação apresenta uma página de endereço desconhecido. No ensaio, abrir diretamente `/privacidade`, `/termos` e `/explorar`, incluindo refresh.

Os smoke tests do perímetro usam o domínio Pages aprovado. Confirmar que os pedidos diretos ao Worker falham, que o gateway recusa escrita e rotas desconhecidas, que `view=index` e lotes grandes são recusados e que `/api/temporary` devolve uma lista vazia. No piloto Access, testar também o alias e o endereço com hash sem autenticação. Rever CPU, quotas e estado da proteção antes de aumentar tráfego. O limite de cinco Cron é por conta.

Uma reversão deve manter a migration 0006 e as retiradas. A aplicação anterior à candidata pode conservar referências locais e não sincroniza as remoções. Usar rollback apenas para uma versão compatível preservando a API da lista ou avisando e protegendo o catálogo antes de o fazer. Encerrar o ensaio e registar o veredicto no [checklist](RELEASE_CHECKLIST.md).
