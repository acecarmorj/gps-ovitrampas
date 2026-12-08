# Novo ciclo de ovitrampas

Implementação na pasta `F:\02_SAUDE_E_ACE\GPS_OVITRAMPAS`.

## Operação

- O administrador abre a campanha com nome e data de início. O identificador é criado no servidor.
- Os 56 pontos e endereços corrigidos são reaproveitados. Não é necessário cadastrar novos moradores.
- Cada ponto começa sem instalação, ovos ou visitas do ciclo anterior.
- O agente confirma instalação A, troca A/B e retirada B. O prazo é de cinco dias de calendário após a instalação efetiva de cada palheta, no fuso America/Sao_Paulo. A data da instalação é D0; o aplicativo mostra a data prevista.
- A orientação do prazo vem da Nota Técnica nº 3/2025-CGARB/DEDT/SVSA/MS, item 4.19: https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/a/arboviroses/notas-tecnicas/nota-tecnica-no-3-2025-cgarb-dedt-svsa-ms
- GPS a até 30 metros, com precisão de até 35 metros, sugere o ponto. O agente confirma a identidade. Seleção manual exige justificativa quando a proximidade não puder ser utilizada.
- Ocorrências não avançam as etapas. O agente pode desfazer sua última confirmação por cinco minutos; a coordenação pode registrar uma correção justificada, preservando a auditoria. Coletas já lidas são protegidas contra anulação.
- O laboratório fica disponível desde a abertura da campanha, com as 56 armadilhas e as palhetas A e B, inclusive para testes. As palhetas que o campo ainda não confirmou aparecem marcadas ("campo ainda não confirmou") e depois das confirmadas. Se o campo já confirmou o recolhimento, a leitura não pode ser anterior a ele. O contador por foto, as fotos locais e a identificação de espécies permanecem disponíveis. Recontagens mantêm as leituras anteriores.
- A vistoria de cada ponto fica disponível após a retirada final e os resultados A/B. Ausência de leitura não equivale a zero. O mapa desenha 200 metros nos pontos positivos, usando os resultados da campanha selecionada.
- Quando todas as retiradas terminarem e houver resultado liberado, o campo abre automaticamente a aba de ovos/vistoria. Cada ponto ainda sem resultado continua sinalizado como pendente de laboratório.
- Instalação, troca, retirada, ocorrências, correções, contagens e visitas registram autoria e datas. As visitas de vistoria incluem referência do imóvel, resultado e checklist.
- Distribuição de pontos usa o nome com que o agente entrou no aplicativo. Sem distribuição, os pontos são compartilhados.
- As campanhas anteriores ficam no Administrador > Histórico e relatórios anteriores. `/acao`, `/plano` e `/mapa` levam ao campo unificado. `/demo` deixa de existir e volta ao guia.

## Persistência e isolamento

As tabelas legadas `traps`, `readings` e `historical_readings` não são substituídas nem zeradas. A migração `worker/migrations/0006_campanhas_campo.sql` acrescenta campanhas, eventos, leituras e atribuições em tabelas separadas.

A fila local usa IndexedDB e espelho em localStorage. As chamadas de rede não bloqueiam a gravação local. Identificadores estáveis tornam os reenvios idempotentes. Versões e condições no INSERT detectam concorrência entre aparelhos e entre campo/laboratório. Registros recusados permanecem na auditoria local e aparecem para conferência no administrador.

O acesso da equipe usa a autenticação já existente. Não foram criados novos perfis individuais de autorização. As fotos continuam no aparelho, conforme o comportamento anterior.

## Verificação

- `npm test`: regras do ciclo e contrato do Worker com SQLite temporário, incluindo preservação de dados antigos.
- `npm run build`: compilação de produção.
- `npm exec --yes --package=playwright -- node tests/campanha-browser.mjs`: fluxo em Chrome separado, viewport 390×844 e banco temporário. Verifica GPS, botão visível, rede lenta, confirmação offline, reabertura, sincronização idempotente, A/B, leitura zero, vistoria 200 m e remoção do demo. Não utiliza a chave real nem grava em produção.
- `wrangler deploy --config worker/wrangler.toml --dry-run`: empacotamento do Worker, sem publicação.
- Imagens de validação em `output/novo_ciclo_validacao/`, fora do versionamento.

## Publicação

A conta OAuth disponível inicialmente nesta máquina não possui o Worker `ovitrampas-api` nem o banco `ovitrampas-gps-db`. Não publicar em outra conta e não criar substitutos para contornar esse acesso. É necessário autenticar a conta responsável pelo projeto.

Na conta correta, verificar o vínculo do banco `7f230c39-789f-416d-95fd-4e22e7fd5d69` antes de publicar:

1. Exportar o banco oficial para `backups/`.
2. Executar somente a migração adicional `0006_campanhas_campo.sql` no banco remoto. Não reaplicar migrações antigas sem conferir o estado de `d1_migrations`.
3. Publicar o Worker preservando `TEAM_KEY`.
4. Conferir que a API autenticada `/api/campanhas` responde sem alterar registros legados.
5. Publicar `dist` no projeto Pages existente `gps-ovitrampas`.
6. Conferir os arquivos publicados e as contagens históricas antes/depois.
7. Abrir a campanha pelo administrador, com a data real de início. Não registrar instalações ou contagens fictícias em produção.

A implementação local não abre automaticamente uma campanha oficial nem gera registros de trabalho de campo.

## Perfil de conexão

Foi preparado o perfil nomeado `ovitrampas`, usando `wrangler auth create ovitrampas --browser=false --scopes account:read user:read workers:write d1:write pages:write`. A autorização depende de interação do responsável na conta correta. Os comandos de publicação devem usar `--profile ovitrampas`; não é necessário substituir o perfil padrão nem mudar o acesso de outros projetos.

Se a autorização expirar, repetir a criação desse perfil e fornecer o novo link ao responsável. Antes de qualquer publicação, `wrangler d1 list --profile ovitrampas --json` deve incluir o banco oficial esperado.
