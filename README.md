<p align="center">
  <img src="apps/web/public/branding/logo.png" alt="EntreVagas" width="260">
</p>

<h1 align="center">EntreVagas</h1>
<p align="center"><strong>Descobre. Organiza. Avança.</strong></p>

![React](https://img.shields.io/badge/React-UI-149ECA) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6) ![Cloudflare](https://img.shields.io/badge/Cloudflare-Pages%20%2B%20Workers%20%2B%20D1-F48120) ![Estado](https://img.shields.io/badge/estado-candidata%20a%20lan%C3%A7amento-245749)

O EntreVagas ajuda a descobrir oportunidades em Portugal, guardar vagas e acompanhar candidaturas. É um projeto independente, gratuito e sem conta. O domínio oficial é [entrevagas.app](https://entrevagas.app). O código está público para avaliação do projeto. A Beta ainda não foi lançada e o catálogo de produção continua fechado.

## Capturas

Interface atual executada localmente com anúncios sintéticos.

![Página inicial em tema claro](docs/assets/entrevagas-inicio.png)

| Explorar · Tema claro                                                                       | Explorar · Tema escuro no telemóvel                                                               |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| <img src="docs/assets/entrevagas-explorar.png" alt="Explorar vagas em desktop" width="680"> | <img src="docs/assets/entrevagas-explorar-mobile.png" alt="Explorar vagas em mobile" width="250"> |

## Funcionalidades

- Pesquisa e filtros sobre o catálogo português, com páginas carregadas a pedido e ligações para as fontes. As vagas remotas internacionais exigem elegibilidade para Portugal e seleção explícita.
- Total de vagas publicadas e indicação das vagas carregadas. O total filtrado aparece quando é possível determiná-lo com os resultados já obtidos.
- Página inicial com revelação sequencial na primeira visita da sessão e apresentação imediata com movimento reduzido.
- Exploração imediata, perfil opcional, descoberta «Para ti», afinidade calculada localmente e pesquisas guardadas.
- Favoritos, candidaturas manuais ou a partir de vagas, notas, entrevistas e histórico de estados.
- Importação e exportação JSON do espaço pessoal e exportação CSV das candidaturas.

## Arquitetura

```mermaid
flowchart LR
    Browser["React · Vite"] -->|"mesma origem · pesquisa paginada"| Pages["Cloudflare Pages"]
    Browser <-->|"espaço pessoal"| Local["IndexedDB · Dexie"]
    Pages -->|"service binding"| Worker["Worker privado · Hono"]
    Worker --> D1["D1 · catálogo e índice FTS"]
    Worker --> Memory["Durable Object · cache volátil"]
    Import["Importação incremental e snapshots"] --> D1
```

O monorepo reúne `apps/web`, `apps/worker` e os contratos TypeScript e Zod em `packages/shared`. A interface usa Tailwind, Radix e Lucide. A base usa SQL com migrações versionadas. [Arquitetura](docs/ARCHITECTURE.md)

## Fontes

| Fonte                       | Estado para a v1.0                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| OkEmprego                   | Integração implementada para os metadados factuais e ligação canónica. Publicação dependente da validação técnica da importação. |
| Bons Empregos               | Apresentação paginada implementada. Ativação condicionada à validação da retenção em memória e do tratamento de retiradas.       |
| ITJobs                      | Autorização da API e sincronização local confirmadas. Falta fechar a retenção aplicável à recuperação D1.                        |
| Jobicy                      | Integração implementada e uso documentado. Ativação depende do ensaio final.                                                     |
| Jooble Portugal e Remote OK | Opcionais e desligadas.                                                                                                          |
| IEFP e BEP                  | Fora da versão inicial.                                                                                                          |

[Matriz de fontes](docs/SOURCE_COMPLIANCE.md) · [Perímetro de publicação](docs/PUBLICATION_PERIMETER.md)

## Instalação local

Requer Node.js 22.13+ ou 24 LTS, npm e Git. O importador OkEmprego usa também cURL.

```bash
npm ci
npm run dev
```

Abrir [http://127.0.0.1:5173](http://127.0.0.1:5173). O Worker local usa a porta 8787 e o Vite encaminha `/api`. A instalação começa com um catálogo vazio. `npm run db:migrate:local` aplica as migrações. A candidata requer `0012_publication_statistics.sql` antes de servir os totais do catálogo publicado. `npm run sync:local` e `npm run sync:okemprego` consultam fontes externas e são opcionais. Para chaves locais, usar `apps/worker/.dev.vars`, ignorado pelo Git, conforme o [guia de acesso](docs/SOURCE_ACCESS_GUIDE.md).

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install --only-shell chromium
npm run test:e2e
```

A validação local passou 110 testes Vitest e 44 Playwright, com seis cenários de captura opcionais ignorados. O workflow versionado executa a suite completa e não faz deploy. A candidata da Beta mantém paginação de 75/150 e congela funcionalidades e design até ao lançamento. O contador leu 39 linhas por pedido no D1 local com catálogos sintéticos de 10 000 e 15 000 vagas e três fontes persistentes autorizadas. A atualização das estatísticas durante as sincronizações requer limitar a cadência diária antes da abertura. A projeção para 200 utilizadores/dia e as medições locais estão na [validação Free](docs/FREE_TIER_VALIDATION.md#impacto-da-migração-0012-na-beta).

## Privacidade e contacto

As preferências, pesquisas guardadas, notas, favoritos e candidaturas ficam no navegador. Os termos e filtros de uma pesquisa são enviados ao servidor apenas para devolver os resultados correspondentes. A afinidade é calculada no dispositivo sobre as vagas carregadas. [Política de Privacidade](docs/PRIVACY.md) · [Termos de Utilização](docs/TERMS.md)

[contacto@entrevagas.app](mailto:contacto@entrevagas.app) · [Segurança](SECURITY.md) · [Alterações](CHANGELOG.md) · [Estado do lançamento](docs/RELEASE_CHECKLIST.md)
