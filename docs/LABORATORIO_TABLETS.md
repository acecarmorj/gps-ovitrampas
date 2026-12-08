# Laboratório simplificado para tablets

Implementado em 05/11/2026, após o início da publicação do novo ciclo pelo Claude. As alterações estão na mesma pasta e precisam entrar na próxima compilação/publicação. Não alteram dados de produção nem exigem migração adicional.

## Alterações
- `LaboratorioFila.jsx`: fila apenas de palhetas recolhidas, A/B separadas, busca, pendentes primeiro, recontagens em opção secundária, contagem explícita e salvar/abrir próxima. Zero precisa ser informado e conferido.
- `AssistenteContadorOvos.jsx`: revisão por foto, recorte, medição de três ovos como referência, inclusão/exclusão, desfazer, zoom e conferência final. Marcação duvidosa não entra no total. IA aponta divergências sem acrescentar candidatos automaticamente.
- `src/lib/eggReview.js`: regras puras de revisão. Sem três referências, candidatos automáticos exigem revisão humana. Pontinhos muito menores são separados e podem ser exibidos/restaurados. Escores não são apresentados como probabilidades.
- A rotina base `eggCounter.js` foi preservada. A nova camada filtra seus candidatos. O recorte filtra a área de interesse sem mudar a escala do detector.
- `LaboratorioScreen.jsx` encaminha a campanha nova para a fila e conserva a tela legada como fallback.
- `src/App.jsx` recebeu apenas `palhetasRecolhidas` nos pontos fornecidos ao laboratório, para permitir ler A e B independentemente.
- `laboratorio-tablet.css`: foto e controles lado a lado em paisagem larga; empilhados em retrato. Botões de pelo menos 52 pixels CSS.

## Testes
`npm test` inclui seis testes adicionais de tamanho, dúvidas, recorte, divergências IA, correções humanas e fila. `npm run build` verifica a compilação. `tests/campanha-browser.mjs` cobre o fluxo completo e quatro viewports de tablets, incluindo upload de imagem sintética e medição de três ovos: 800×1340, 1340×800, 800×1280, 1280×800. A imagem sintética tem três elipses grandes e três pontinhos menores; a revisão calibrada resulta em três candidatos incluídos.

As dimensões são emulações de área CSS; os modelos exatos de Samsung não foram informados. É necessário conferir a experiência física nos dois aparelhos e medir precisão usando fotografias reais com contagem humana revisada. Os testes sintéticos não estabelecem taxa de acerto em palhetas reais.

Fotos, referências e decisões de revisão são específicas da imagem. A calibração não é reutilizada silenciosamente entre fotos com ampliação diferente. O acesso à IA continua opcional e somente é acionado pelo usuário.

## Para Claude
Revisar o diff mais recente antes de publicar. Rodar `npm test`, `npm run build` e `npm exec --yes --package=playwright -- node tests/campanha-browser.mjs`. Publicar o `dist` recém-compilado, preservando as mudanças do novo ciclo. Não reaplicar migrações nem modificar o banco por causa destas melhorias de interface. Backups dos arquivos anteriores estão em `backups/antes_laboratorio_*.zip`.

## Ajuste posterior: zoom e grupos (05/11/2026)

O detector agora recebe o comprimento calibrado ANTES da segmentação. Limites de tamanho, vizinhança e contraste espacial acompanham a ampliação. O filtro de ranhuras não considera amostras dentro do próprio ovo como evidência de sulcos repetidos. A direção vertical não é exigida quando há calibração válida. Ovos vizinhos deixam de ser suprimidos usando uma distância excessiva.

No modo de revisão, não se utiliza a antiga divisão automática de manchas em partes iguais. Grupos permanecem regiões pendentes. O técnico pode selecionar um grupo detectado ou delimitar uma região com o botão Revisar grupo, ampliar, marcar cada ovo distinguível e concluir o grupo. A contagem final é bloqueada enquanto o grupo estiver em revisão. Marcações anteriores na área são substituídas com histórico para desfazer, evitando dupla contagem. As coordenadas e os grupos revisados são guardados no laudo.

Capturas com círculos azuis/verdes são sinalizadas. Elas não são usadas como contagem verdadeira nem como fotos originais sem interferências. Foram arquivadas as cinco imagens recebidas em backups/calibracao_zoom_*/ para diagnóstico local; não publicar essas referências como assets do site. Diagnóstico em output/novo_ciclo_validacao/diagnostico_referencias_zoom.json. As medidas exploratórias desse diagnóstico não são calibração humana validada, e os totais antigos 134/148 não são alvos de ajuste.

Os testes agora abrangem 31 casos: inclui ovos sintéticos de 24, 60 e 100 pixels, em pé/deitados, grupos encostados, vizinhos, referências incompatíveis e marcações coloridas. O script de navegador também exercita a separação explícita de um grupo no tablet. Ainda não há contagem humana independente das fotos originais para medir taxa de acerto real.
