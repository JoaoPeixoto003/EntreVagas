# Revisão para futura abertura do repositório

Em 3 de dezembro de 2026, a árvore de partida estava limpa no commit `552ce07`. A revisão local incluiu seis commits alcançáveis, incluindo refs locais, remotas já disponíveis e reflogs, os blobs sem referência presentes no clone e os ficheiros candidatos da árvore de trabalho. Compararam-se em memória as duas chaves de fontes configuradas localmente, padrões de tokens, segredos Cloudflare, credenciais em URLs e nomes de ficheiros privados. A revisão não encontrou essas chaves, tokens reais, bases de dados, `.env` reais, `.dev.vars`, correspondência privada, cookies ou dumps versionados pelos padrões verificados. Os URLs com credenciais eram fixtures. Os identificadores D1 e Access sinalizados nos ficheiros versionados pertencem a configurações de desenvolvimento ou testes. `.env.example` contém nomes e exemplos vazios. As novas imagens foram captadas com a rede externa bloqueada e fixtures sintéticas.

## Antes de tornar público

- O histórico contém um endereço pessoal de autor ou committer e o endereço Gmail dedicado anteriormente divulgado. O responsável deve confirmar se aprova a divulgação histórica. Para excluir os endereços, preparar uma cópia pública sanitizada com autoria aprovada e mantê-la separada do histórico privado. Qualquer reescrita do repositório original requer autorização própria.
- Verificar manualmente logs e artefactos do Actions, releases, issues, pull requests, wiki, anexos e integração Pages no GitHub privado. Esses elementos não fazem parte do clone revisto. O workflow versionado usa permissões de leitura e não faz deploy. Manter `artifacts/` privado, incluindo autenticação Wrangler e capturas anteriores.
- O projeto ainda não tem licença própria publicada. O responsável deve decidir se pretende disponibilizar apenas o código para consulta ou licenciá-lo para reutilização. Confirmar também a autoria e a autorização pública do logótipo, cursores e capturas. As ofertas e marcas de terceiros ficam fora de qualquer licença do código.
- A pasta pública `third-party/` inclui os avisos de Inter (OFL 1.1) e Lucide/Feather (ISC/MIT) e a atribuição da CAOP2025 à Direção-Geral do Território (CC BY 4.0), com a transformação para tabela de concelhos. As licenças de ferramentas de desenvolvimento não implicam que essas ferramentas façam parte do bundle. Confirmar o conteúdo efetivamente entregue e os avisos correspondentes antes de redistribuir o bundle.
- Repetir a verificação de segredos e revisão de imagens sobre o conjunto exato a publicar. A análise local por padrões reduz o risco e tem cobertura limitada a objetos presentes no clone e formatos reconhecidos.

## Repositório público

O código está disponível para avaliação. O projeto continua sem licença de reutilização própria. Os avisos dos componentes de terceiros mantêm-se nos respetivos ficheiros.

Os runbooks públicos usam referências genéricas aos recursos. O registo privado local conserva as versões anteriores necessárias à operação. O histórico anterior à sanitização continua a incluir o email pessoal de autoria, o antigo Gmail dedicado e identificadores operacionais do piloto. Algumas ferramentas de ensaio também referenciam o destino dedicado para manter a verificação de origem.
