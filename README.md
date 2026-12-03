# EntreVagas · Portugal First

**Descobre. Organiza. Avança.**

Candidata local v1.0.0-rc.1. [Relatório Sprint 5](docs/SPRINT_5.md) · [Critérios de lançamento](docs/RELEASE_CHECKLIST.md) · [Ensaio Cloudflare privado](docs/CONTROLLED_TRIAL.md)

Espaço pessoal em português de Portugal para descobrir vagas, guardar oportunidades e acompanhar candidaturas. O perfil profissional, as preferências, as notas e o histórico são guardados no IndexedDB do navegador. O projeto é gratuito e funciona sem conta.

![Página inicial do EntreVagas v1.0.0-rc.1](docs/assets/entrevagas-rc1.png)

## Começar localmente

Usa Node.js 22.13+ ou 24 LTS, npm e Git. A sincronização precisa de ligação à internet. A ingestão integral também usa cURL. O Worker, o D1 e a aplicação correm localmente.

```bash
npm ci
npm run dev
```

Abre a aplicação em [http://127.0.0.1:5173](http://127.0.0.1:5173). A [API local](http://127.0.0.1:8787/api/health) corre na porta 8787 e o Vite encaminha `/api` para o Worker. Se os dois serviços já estiverem a correr, reutiliza-os. O Playwright usa a porta 5174 num processo separado.

O arranque do Worker aplica as migrações locais pendentes. A cache de Bons Empregos começa vazia após cada reinício. Em desenvolvimento, `npm run sync:local` simula os Cron e pode preencher essa cache.

Com o servidor a correr, executa noutra consola:

```bash
npm run sync:local
```

O comando simula os Crons da Jobicy e do Bons Empregos no Wrangler. Imprime as contagens por fonte, a última sincronização e os totais ativos. O OkEmprego é atualizado separadamente com `npm run sync:okemprego`, depois de aplicar `npm run db:migrate:local` se a base ainda não tiver sido inicializada pelo Worker. Recarrega a página para ver os resultados. Uma nova instalação começa com o catálogo vazio. A configuração inicial e o espaço pessoal também funcionam nesse estado. A leitura do catálogo usa a cache temporária que o Cron tiver preenchido.

### Configuração local

OkEmprego, Bons Empregos e Jobicy funcionam sem chave de API. A ITJobs usa uma chave de leitura e a autorização registada para cache local. O ensaio Jooble é apenas de diagnóstico, sem publicação ou retenção de anúncios. Configura as chaves no ficheiro privado `apps/worker/.dev.vars`, conforme o [guia de acesso](docs/SOURCE_ACCESS_GUIDE.md). Todas as variáveis de ambiente estão descritas em [.env.example](.env.example). O identificador D1 em [wrangler.jsonc](apps/worker/wrangler.jsonc) é um valor de desenvolvimento. O Wrangler usa `apps/worker/.wrangler/state` para os dados persistentes. Se acrescentares uma migração, volta a executar `npm run db:migrate:local`.

## Desenvolvimento

| Comando                  | Resultado                                                                  |
| ------------------------ | -------------------------------------------------------------------------- |
| `npm run dev`            | Vite e Worker em paralelo                                                  |
| `npm run lint`           | ESLint                                                                     |
| `npm run typecheck`      | TypeScript estrito no frontend, no pacote partilhado e no Worker           |
| `npm run test`           | Vitest e React Testing Library, IndexedDB simulado e D1 no runtime Workers |
| `npm run test:e2e`       | Playwright com respostas de catálogo determinísticas                       |
| `npm run bench:catalog`  | Benchmark local do índice com 10 mil, 25 mil e 50 mil vagas sintéticas     |
| `npm run bench:matching` | Benchmark local de afinidade com 10 mil, 25 mil e 50 mil vagas sintéticas  |
| `npm run build`          | Build Vite e bundle Wrangler em modo dry-run                               |
| `npm run format`         | Formatação Prettier                                                        |
| `npm run format:check`   | Verificação Prettier                                                       |

Instala Chromium para os testes de ponta a ponta com `npx playwright install --only-shell chromium`. Podes instalar o navegador no próprio projeto com `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install --only-shell chromium` e executar `PLAYWRIGHT_BROWSERS_PATH=0 npm run test:e2e`.

Para repetir a revisão visual com dados isolados, usa `SPRINT4_CAPTURE=1 npm run test:e2e -- -g 'captures Sprint 4'`. As imagens ficam em `artifacts/sprint4/screens/`.

## Arquitetura e fluxos

- `apps/web` usa React, Vite, Tailwind, primitivas Radix personalizadas no padrão shadcn/ui, Lucide, React Router e Dexie. A pesquisa, os filtros e a afinidade operam sobre páginas do catálogo em memória.
- `apps/worker` usa Hono, Wrangler e D1. Um Durable Object guarda a cadência do Bons Empregos, com anúncios em memória. A API pública serve o catálogo e as métricas. A ingestão integral do OkEmprego corre num processo Node.js.
- `packages/shared` define os modelos e validadores Zod usados nos dois lados.
- `tests` contém os testes de ponta a ponta e as respetivas fixtures, que só são usadas pelos testes.

Em **Explorar**, podes guardar pesquisas para voltar a aplicar os critérios ao catálogo atual. Em **Candidaturas**, regista oportunidades manuais com ou sem ligação e acompanha o estado, as entrevistas, o próximo passo e o histórico. Usa o coração para guardar uma oportunidade nos **Favoritos**. O CSV pode ser exportado em **Candidaturas** ou **Definições**, com notas pessoais opcionais.

## Cobertura e limites

A descoberta apresenta vagas com local de trabalho em Portugal por predefinição. Vagas remotas internacionais exigem elegibilidade explícita para Portugal e um opt-in. Os filtros de distrito e concelho usam a CAOP2025. O índice é paginado e pesquisado localmente, com indicação de resultados parciais durante o carregamento. [Matriz de fontes](docs/SOURCE_COMPLIANCE.md)

O utilizador pode acompanhar uma vaga temporária do Bons Empregos através de uma referência opaca. As notas e o histórico mantêm-se, e os metadados do anúncio saem da cache dentro da validade aplicável. [Política de Privacidade](docs/PRIVACY.md) · [Termos de Utilização](docs/TERMS.md)

A versão 0.4 mantém o formato JSON v2 até 5 MB e aceita cópias v1. A importação permite substituir ou combinar dados após pré-visualização e confirmação. As datas de entrevista são apresentadas no fuso horário do navegador. O filtro salarial do catálogo usa euros anuais. A utilização do plano gratuito da Cloudflare ainda requer medição em ambiente real.

[Arquitetura](docs/ARCHITECTURE.md) · [Design](docs/DESIGN_SYSTEM.md) · [Roadmap](docs/ROADMAP.md) · [Relatório do Sprint 3A](docs/SPRINT_3A.md)

[Relatório do Sprint 3B](docs/SPRINT_3B.md) · [Guia para obter acesso a fontes](docs/SOURCE_ACCESS_GUIDE.md) · [Minutas de pedidos](docs/SOURCE_ACCESS_REQUESTS.md)

[Auditoria de segurança](docs/SECURITY_AUDIT.md) · [Desempenho](docs/PERFORMANCE_REPORT.md) · [Procedimento de publicação](docs/DEPLOYMENT_RUNBOOK.md)

## Contacto e estado da candidata

Domínio oficial [entrevagas.app](https://entrevagas.app).

[contacto@entrevagas.app](mailto:contacto@entrevagas.app) recebe pedidos de apoio, privacidade, retirada e segurança. [Política de segurança](SECURITY.md) · [Contribuir](CONTRIBUTING.md) · [Alterações](CHANGELOG.md)

O catálogo público futuro depende das verificações listadas no relatório. As capturas e medições locais estão em `artifacts/sprint5/`. [Limitações conhecidas](docs/KNOWN_LIMITATIONS.md) · [Plano gratuito](docs/FREE_TIER_VALIDATION.md)

## Preparar o repositório

O workflow versionado executa verificações locais no runner, com permissões de leitura e build Worker em dry-run. O importador OkEmprego em `deploy/` é um exemplo inativo. Antes de partilhar o repositório, verificar a árvore, o índice e o histórico local e manter fora do Git credenciais, bases de dados, backups, dumps e artefactos do piloto. As integrações e definições de publicação externas têm verificação própria no [runbook](docs/DEPLOYMENT_RUNBOOK.md).

Na preparação de 3 de dezembro, a revisão do único commit local e da árvore de trabalho não encontrou as duas chaves locais nem ficheiros privados pelos padrões verificados. Repetir a verificação antes de publicar novos commits.
