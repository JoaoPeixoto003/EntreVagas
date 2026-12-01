# Arquitetura

## Catálogo

O Worker é a fronteira de entrada de anúncios. `sources/adapters` valida a resposta específica da fonte e aplica a sua política. `normalization` converte a informação conhecida em campos partilhados e deixa os restantes a `null`. O repositório usa parâmetros SQL e grava a vaga e as referências em lote transacional. O identificador de origem é a primeira chave de deduplicação. A ligação canónica sem parâmetros de seguimento é a segunda, quando está disponível. Título, empresa e localização sustentam a leitura humana, com anúncios parecidos mantidos como processos independentes.

O D1 guarda vagas, referências, estados de sincronização e lotes temporários de publicação. O âmbito geográfico separa local de trabalho de elegibilidade remota. O índice de descoberta pagina por âmbito, data e ID. A primeira página inclui até 100 IDs de encerramentos verificados ou expirados nos últimos 30 dias. O navegador cruza essa lista pública com os favoritos guardados no dispositivo.

| Rota pública                                    | Conteúdo                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------- |
| `GET /api/health`                               | Disponibilidade do processo                                           |
| `GET /api/jobs?limit=25&cursor=…`               | Página de vagas em Portugal, até 50 itens                             |
| `GET /api/jobs?view=index&limit=500&cursor=…`   | Resumos portugueses e remotos internacionais elegíveis, até 500 itens |
| `GET /api/jobs?view=compact&limit=200&cursor=…` | Índice compacto consumido pelo frontend, até 500 itens                |
| `GET /api/jobs/:id`                             | Detalhes e estado do anúncio                                          |
| `GET /api/temporary`                            | Vagas temporárias do Bons Empregos, com prazo de expiração            |
| `GET /api/catalog`                              | Contagens agregadas por âmbito, empresa, setor, distrito e área       |
| `GET /api/sources`                              | Estado, atribuição e datas de sincronização das oito fontes           |

As páginas D1 e os detalhes permitem cache por 30 segundos, com revalidação em segundo plano durante 120 segundos no cliente. A cache de borda opcional guarda respostas canónicas durante 30 segundos. Quando o Bons Empregos está ligado, os agregados que incluem os seus dados também usam `no-store`. O navegador pede primeiro 200 resumos compactos e depois páginas de 500. A pesquisa, as preferências e a afinidade operam sobre os dados em memória. Durante a carga ou após uma falha, a interface identifica contagens parciais e permite tentar de novo. O navegador pede excertos autorizados quando é aberto um anúncio que os tem.

A entrada pública valida método, comprimento, caminho e parâmetros. Cada caminho tem os seus próprios limites e campos aceites. A taxa opcional é aplicada antes das leituras D1. A paginação limita a consulta por âmbito, data e ID. Os detalhes fechados têm resposta mínima com HTTP 410. O CSP do frontend é gerado a partir da origem de API pública autorizada no build. [Auditoria de segurança](SECURITY_AUDIT.md)

## Ingestão e limites Cloudflare

A Jobicy consulta uma página por execução, mantém checkpoints e alterna consultas autorizadas. O OkEmprego usa um processo Node.js para validar o snapshot gzip de Portugal, preparar lotes e publicar o conjunto em transação. Só um snapshot completo pode retirar vagas ausentes. O Bons Empregos separa a cache de anúncios em memória das métricas persistentes. Só o Cron pede atualização ao objeto interno, com um intervalo de pelo menos um minuto entre pedidos. A validade máxima é de uma hora e é aplicada na API e nos separadores do navegador. O modelo de produção deixa a fonte desativada enquanto se medem os limites da cache e do Worker. [Condições das fontes](SOURCE_COMPLIANCE.md) · [Procedimento de publicação](DEPLOYMENT_RUNBOOK.md)

O plano gratuito documenta 10 ms de CPU para Workers HTTP e Cron, até 50 consultas D1 por invocação e 500 MB por base de dados. Uma chamada em lote conta como uma consulta para esse teto. O D1 gratuito inclui até 5 milhões de linhas lidas e 100 mil linhas escritas por dia. Os limites de páginas e verificações reduzem o trabalho por execução. É necessário medir CPU e linhas lidas num ambiente Cloudflare antes de validar esse orçamento. Se exceder o objetivo, reduzir o tamanho da página, repartir verificações ou executar a recolha num processo local de atualização. [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) · [D1](https://developers.cloudflare.com/d1/platform/limits/) · [Preços D1](https://developers.cloudflare.com/d1/platform/pricing/).

## Espaço pessoal

O React Router mantém a navegação horizontal. O IndexedDB usa o esquema v3 do Dexie. A versão 3 acrescenta IDs públicos de anúncios retirados e preserva as tabelas anteriores. A migração acrescenta tabelas para oportunidades manuais, pesquisas e eliminações, preservando as tabelas v1. As vagas manuais têm IDs `manual-<UUID>` e podem existir sem URL. Usa-se uma união de referências do espaço pessoal e referências públicas para que o esquema dos anúncios do Worker continue independente.

O estado da oportunidade acompanha o estado da candidatura quando esta existe. Favoritos são independentes. Alterações à candidatura e eventos são atómicos. Eventos novos guardam metadados de mudança e datas. Mantêm-se compatíveis os eventos e a data de entrevista v1. Os corpos das notas não são duplicados na linha temporal.

As cópias JSON v2 são validadas e podem substituir ou combinar. A leitura v1 acrescenta os campos novos com valores vazios. A combinação é determinística, transacional, usa eliminações datadas e pede escolha explícita para notas diferentes. Conflitos em pesquisas guardam a versão importada separadamente. As referências a oportunidades manuais são remapeadas em conjunto quando necessário. O CSV tem BOM UTF-8, separador ponto e vírgula e escapes para texto de folha de cálculo. Para o Bons Empregos, só se guarda uma referência opaca com as notas e os eventos pessoais. [Regras detalhadas](SPRINT_3B.md)

A leitura do IndexedDB valida os registos antes de os apresentar. Se o armazenamento estiver indisponível ou os registos tiverem problemas, a aplicação comunica o estado e mantém o acesso às páginas informativas. A validação de importação ocorre antes das escritas.

## Afinidade v2

| Dimensão           | Peso principal |
| ------------------ | -------------: |
| Função pretendida  |             25 |
| Área profissional  |             15 |
| Competências       |             25 |
| Experiência        |             15 |
| Localização        |             10 |
| Regime de trabalho |             10 |

Vínculo e setor contribuem cinco pontos cada quando configurados. O cálculo considera apenas critérios configurados. O peso total inclui critérios desconhecidos, que não pontuam e reduzem a cobertura de informação. Só se mostra um número com pelo menos dois critérios comparáveis, peso conhecido de pelo menos 25 e cobertura mínima de 60%. A percentagem mede a relevância para as preferências. O salário mantém-se como filtro.

A elegibilidade geográfica e as exclusões explícitas precedem a pontuação. Os aliases PT/EN são controlados e reconhecidos por limites de palavras. A experiência usa o campo da fonte, o título ou anos de experiência explicitamente mencionados. O painel prioriza as vagas portuguesas e a relevância da função. Exclui candidaturas registadas e conflitos explícitos de experiência e usa diversidade de empresas entre vagas comparáveis. O navegador compila um avaliador por perfil, reutiliza resultados por objeto de anúncio e avalia o catálogo em lotes curtos no painel.

## Retirada permanente na candidata

O operador executa uma retirada por D1 através do procedimento privado. A migração 0006 regista IDs retirados, guarda as chaves de origem necessárias à exclusão e retira os metadados. O snapshot exclui estas chaves dentro da publicação atómica. O navegador obtém a lista pública de IDs através de `GET /api/removals` e atualiza os registos do IndexedDB. Notas e eventos pessoais mantêm-se. [Procedimento e limites](DEPLOYMENT_RUNBOOK.md)
