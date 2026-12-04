# Alterações

## v1.0.0-rc.1

- Descoberta em Portugal com Para ti, catálogo geral, pesquisas guardadas e preferências locais.
- Organização de favoritos, candidaturas, entrevistas e notas, com histórico, CSV e cópias JSON.
- Termos de utilização, informação de privacidade e contacto oficial de apoio, remoções e segurança.
- Retirada persistente de anúncios e limpeza das referências locais ao sincronizar, com preservação de notas e histórico.
- Explorar distingue o total publicado das vagas carregadas e apresenta o total filtrado quando disponível, mantendo 75/150 vagas por página.
- O hero da página inicial tem uma entrada sequencial por sessão com suporte a movimento reduzido.
- A migração D1 `0012_publication_statistics.sql` prepara os totais do catálogo publicado. Aplicar antes de servir a candidata.
- CI, configuração dedicada do plano gratuito, verificação de dependências e procedimento de publicação e reversão.

Funcionalidades e design congelados até ao lançamento da Beta. Os resultados e as condições de lançamento estão na [checklist](docs/RELEASE_CHECKLIST.md).

## v0.4.0

- Revisão de segurança, modo Profile First, classificação portuguesa, optimização de catálogo e preparação de infraestrutura.
- [Relatório Sprint 4](docs/SPRINT_4.md) · [Descoberta por perfil](docs/PROFILE_FIRST.md)
