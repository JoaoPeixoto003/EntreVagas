# EntreVagas · Sprint 5

Candidata **v1.0.0-rc.1**. O catálogo, o modo Para ti, o catálogo geral, os favoritos, as pesquisas guardadas e os fluxos de candidaturas com histórico continuam operacionais. A candidata acrescenta a informação legal, o contacto oficial, a retirada persistente, uma correção de dependência e a configuração de validação controlada. [Alterações](../CHANGELOG.md)

## Catálogo local

| Métrica                | Baseline do sprint | Sincronização final |
| ---------------------- | -----------------: | ------------------: |
| Vagas únicas ativas    |              9 675 |              10 113 |
| Vagas em Portugal      |              9 654 |              10 070 |
| Internacional elegível |                 21 |                  43 |
| Sem área identificada  |              1 065 |       1 467 (14,5%) |

Resultados reais após sincronização local em 1 de dezembro. OkEmprego tinha 9 578 vagas, snapshot gerado às 19h18 UTC e publicado localmente às 21h12. Jobicy tinha 43 vagas, sincronizadas às 21h12. Bons Empregos tinha 492 vagas em memória na confirmação final às 21h22, com validade máxima até às 22h22. Sem o feed temporário, restam 9 621 vagas contabilizadas, das quais 9 578 em Portugal. ITJobs, Jooble Portugal, BEP, IEFP e Remote OK tinham zero e continuaram pendentes. [Condições por fonte](SOURCE_COMPLIANCE.md)

| Área                     | Vagas |
| ------------------------ | ----: |
| Administração            |   137 |
| Comercial e vendas       | 1 350 |
| Design e criatividade    |    26 |
| Educação                 |    15 |
| Engenharia               |   700 |
| Finanças e contabilidade |   785 |
| Hotelaria e turismo      |   918 |
| Indústria e produção     |   384 |
| Logística e transportes  |   228 |
| Marketing e comunicação  |    99 |
| Recursos humanos         |    54 |
| Retalho                  | 1 577 |
| Saúde                    |   546 |
| Setor público            |     5 |
| Tecnologia e IT          | 1 822 |
| Sem área identificada    | 1 467 |

## Testes e operação

A baseline passou lint, TypeScript, build e 87 testes Vitest. Playwright encontrou uma falha de contraste durante a abertura do diálogo. A candidata remove a transição de opacidade do próprio diálogo. A revisão também corrigiu uma notificação que encobria ligações do rodapé em ecrãs estreitos. A validação incluiu Chrome em 320, 390, 768, 1024 e 1440 px, ambos os temas, axe, teclado e capturas reais. UI/UX Pro Max indisponível. CodeGraph usado antes e depois para seguir a API, a ingestão, o catálogo e o armazenamento local.

Passaram lint, verificação TypeScript, build, 90 testes Vitest e 41 execuções Playwright, incluindo as capturas. As verificações locais finais estão em `artifacts/sprint5/`. A política CSP passou no build servido localmente. O teste recebeu uma retirada enquanto o detalhe estava aberto, limpou a referência e preservou a candidatura, a nota e o histórico nos ensaios de armazenamento. O restauro local recuperou 9 806 linhas armazenadas numa cópia descartável. [Auditoria de segurança](SECURITY_AUDIT.md) · [Medições](PERFORMANCE_REPORT.md)

O modelo dedicado Worker/D1/Pages e os workflows estão preparados. O dry run verificou bindings e políticas usando identificadores de teste. Foram criados zero recursos remotos e o custo local foi 0 €. O endereço pretendido do projeto Pages dedicado não resolveu na consulta pública. A disponibilidade do nome e o endereço workers.dev dependem da conta. Publicação, CI hospedada, Time Travel Cloudflare, CPU, rota real, quotas, eficácia de cache e frescura em produção são **NOT RUN**. [Plano gratuito](FREE_TIER_VALIDATION.md) · [Runbook](DEPLOYMENT_RUNBOOK.md)

## Ações que exigem intervenção do proprietário

| Decisão                                              | Procedimento e resultado esperado                                                                                                                         | Bloqueia lançamento                                                                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Aprovar privacidade                                  | Identificação aprovada. Confirmar prazos, mecanismos de transferência, fundamentos e o texto legal.                                                       | Sim                                                                                                          |
| Validar enquadramento laboral e distribuição         | Obter apreciação humana do Decreto-Lei n.º 260/2009, confirmar o acesso ao terminal e validar o âmbito do catálogo paginado com as fontes ativas.         | Sim                                                                                                          |
| Aprovar o ensaio dedicado e a visibilidade do GitHub | Confirmar conta e nomes em plano gratuito e executar os passos do runbook. Escolher código privado, público ou open source. Decidir licença se aplicável. | Sim para o ensaio e lançamento. A escolha de licença é necessária se pretender conceder direitos adicionais. |
| Aprovar a abertura depois do ensaio                  | Conferir o checklist, quotas, segurança, frescura e reversão. Confirmar os URLs antes da apresentação pública.                                            | Sim                                                                                                          |
| Pedir acesso às cinco fontes pendentes               | Usar as minutas com o email oficial e manter as fontes desativadas até obter condições adequadas.                                                         | Não                                                                                                          |

[Revisão legal](LEGAL_PRIVACY_REVIEW.md) · [Checklist](RELEASE_CHECKLIST.md) · [Limitações](KNOWN_LIMITATIONS.md) · [Minutas para fontes](SOURCE_ACCESS_REQUESTS.md)

## Veredicto

**NO-GO — RELEASE BLOCKERS REMAIN.** A identificação do responsável foi aprovada após o ensaio local. A redação legal, o enquadramento, a distribuição das fontes e o ensaio Cloudflare continuam em aberto. A v1.0.0 final não foi declarada.
