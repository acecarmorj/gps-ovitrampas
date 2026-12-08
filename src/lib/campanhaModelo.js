// Regras compartilhadas pelo aplicativo e pelo servidor. Não usa dados históricos.
export const DIAS_EXPOSICAO = 5;
export const RAIO_CONFIRMACAO = 30;
export const OVOS_MIN_RAIO = 51;
export const temRaioPorOvos = (ovos) =>
  ovos != null && Number.isFinite(Number(ovos)) && Number(ovos) >= OVOS_MIN_RAIO;
export const MINUTOS_DESFAZER = 5;
export const TIPOS_OPERACAO = ["instalar", "trocar", "retirar"];
export const MOTIVO_TROCA_ENDERECO = "A armadilha trocou de endereço";
export const normalizarPonto = (n) =>
  String(n ?? "")
    .replace(/^(?:OV|ARM|P)[-_ ]*/i, "")
    .trim()
    .padStart(2, "0");
export const dataBrasil = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
    new Date(d),
  );
export function distanciaMetros(a, b) {
  if (
    !a ||
    !b ||
    ![a.latitude, a.longitude, b.latitude, b.longitude].every(
      (v) => typeof v === "number" && Number.isFinite(v),
    )
  )
    return Infinity;
  const rad = Math.PI / 180;
  const x =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
export function estadoPonto(
  campanha,
  ponto,
  eventos = [],
  leituras = [],
  agora = Date.now(),
) {
  const lista = eventos
    .filter((e) => e.campanhaId === campanha?.id && e.armadilhaId === ponto.id)
    .sort((a, b) => a.versao - b.versao);
  const anulados = new Set(
    lista
      .filter((e) => ["desfazer", "corrigir"].includes(e.tipo))
      .map((e) => e.dados.eventoId),
  );
  const operacoes = lista.filter(
    (e) => TIPOS_OPERACAO.includes(e.tipo) && !anulados.has(e.id),
  );
  const mudanca = [...operacoes]
    .reverse()
    .find((e) => e.dados?.novoEndereco)?.dados?.novoEndereco;
  const pontoEfetivo = mudanca
    ? {
        ...ponto,
        moradorNome:
          mudanca.moradorNome || ponto.moradorNome || ponto.morador_nome || "",
        morador_nome:
          mudanca.moradorNome || ponto.morador_nome || ponto.moradorNome || "",
        rua: mudanca.rua || ponto.rua || "",
        numeroImovel:
          mudanca.numeroImovel ||
          ponto.numeroImovel ||
          ponto.numero_imovel ||
          "",
        numero_imovel:
          mudanca.numeroImovel ||
          ponto.numero_imovel ||
          ponto.numeroImovel ||
          "",
        ...(Number.isFinite(Number(mudanca.latitude)) &&
        Number.isFinite(Number(mudanca.longitude)) &&
        Number(mudanca.latitude) !== 0 &&
        Number(mudanca.longitude) !== 0
          ? {
              latitude: Number(mudanca.latitude),
              longitude: Number(mudanca.longitude),
              precisaoGps: mudanca.accuracy ?? ponto.precisaoGps,
            }
          : {}),
        enderecoAlterado: true,
        enderecoAnterior: mudanca.anterior || null,
      }
    : ponto;
  const instalacao = operacoes.find((e) => e.tipo === "instalar");
  const troca = operacoes.find((e) => e.tipo === "trocar");
  const retirada = operacoes.find((e) => e.tipo === "retirar");
  const ultima = operacoes.at(-1) || null;
  const ler = (palheta) =>
    leituras
      .filter(
        (l) =>
          l.campanhaId === campanha?.id &&
          l.armadilhaId === ponto.id &&
          l.palheta === palheta,
      )
      .sort((a, b) => b.versao - a.versao)[0] || null;
  const leituraA = ler("A"),
    leituraB = ler("B");
  const acao = !instalacao
    ? "instalar"
    : !troca
      ? "trocar"
      : !retirada
        ? "retirar"
        : null;
  const inicioExposicao = troca?.ocorridoEm || instalacao?.ocorridoEm;
  // Datas operacionais no fuso do município: a instalação é D0.
  const prevista = inicioExposicao
    ? new Date(`${dataBrasil(inicioExposicao)}T12:00:00-03:00`)
    : null;
  if (prevista)
    prevista.setUTCDate(prevista.getUTCDate() + Number(campanha.diasExposicao));
  const previstaDia = prevista ? dataBrasil(prevista) : null;
  const hoje = dataBrasil(agora);
  const podeAgir = Boolean(
    campanha?.ativa &&
    hoje >= campanha.inicio &&
    (acao === "instalar" || (acao && hoje >= previstaDia)),
  );
  const vistoriaLiberada = Boolean(retirada && leituraA && leituraB);
  return {
    ponto: pontoEfetivo,
    versao: lista.at(-1)?.versao || 0,
    instalacao,
    troca,
    retirada,
    ultima,
    acao,
    previstaDia,
    podeAgir,
    atrasada: Boolean(
      acao && acao !== "instalar" && previstaDia && hoje > previstaDia,
    ),
    leituraA,
    leituraB,
    ovosA: leituraA?.ovos ?? null,
    ovosB: leituraB?.ovos ?? null,
    ovosTotal:
      leituraA || leituraB
        ? (leituraA?.ovos ?? 0) + (leituraB?.ovos ?? 0)
        : null,
    vistoriaLiberada,
    visitas: lista.filter((e) => e.tipo === "vistoria"),
    ocorrencias: lista.filter((e) => e.tipo === "ocorrencia"),
  };
}
export function motivoEvento(
  campanha,
  ponto,
  eventos,
  leituras,
  evento,
  agora = Date.now(),
) {
  if (!campanha?.ativa) return "Esta campanha não está aberta para trabalho.";
  if (
    !ponto ||
    evento.campanhaId !== campanha.id ||
    evento.armadilhaId !== ponto.id
  )
    return "Campanha ou armadilha inválida.";
  if (!evento.id || !String(evento.agente || "").trim())
    return "Identifique o agente antes de confirmar.";
  const data = Date.parse(evento.ocorridoEm);
  if (!Number.isFinite(data) || data > agora + 5 * 60000)
    return "Confira a data e a hora do aparelho.";
  if (dataBrasil(data) < campanha.inicio)
    return "A campanha ainda não começou nesta data.";
  const s = estadoPonto(campanha, ponto, eventos, leituras, data);
  if (evento.versao !== s.versao + 1)
    return "Esta armadilha foi atualizada em outro aparelho. Sincronize e confira a próxima ação.";
  const dados = evento.dados || {};
  if (TIPOS_OPERACAO.includes(evento.tipo)) {
    if (s.acao !== evento.tipo)
      return "Esta etapa já foi registrada ou ainda não é a próxima ação.";
    if (!s.podeAgir)
      return `A próxima visita está prevista para ${s.previstaDia || campanha.inicio}.`;
    const pos = dados.posicao;
    const proximo =
      pos &&
      Number.isFinite(pos.accuracy) &&
      pos.accuracy >= 0 &&
      pos.accuracy <= 35 &&
      distanciaMetros(pos, s.ponto) <= RAIO_CONFIRMACAO;
    if (!proximo && !String(dados.justificativa || "").trim())
      return "Fora da proximidade ou com GPS impreciso: informe o motivo da confirmação manual.";
    if (dados.justificativa === MOTIVO_TROCA_ENDERECO) {
      const ne = dados.novoEndereco || {};
      if (
        !String(ne.moradorNome || "").trim() ||
        !String(ne.rua || "").trim() ||
        !String(ne.numeroImovel || "").trim()
      )
        return "Informe morador, rua e número do novo endereço da armadilha.";
    }
  } else if (evento.tipo === "desfazer" || evento.tipo === "corrigir") {
    const alvo = s.ultima;
    if (!alvo || alvo.id !== dados.eventoId)
      return "Só é possível desfazer a última ação de campo.";
    if (
      evento.tipo === "corrigir" &&
      String(dados.justificativa || "").trim().length < 10
    )
      return "Explique o motivo da correção em pelo menos dez caracteres.";
    if (
      evento.tipo === "desfazer" &&
      (alvo.agente !== evento.agente ||
        data - Date.parse(alvo.ocorridoEm) > MINUTOS_DESFAZER * 60000 ||
        data < Date.parse(alvo.ocorridoEm))
    )
      return "O agente pode desfazer sua ação por até cinco minutos.";
    if (
      (alvo.tipo === "trocar" && s.leituraA) ||
      (alvo.tipo === "retirar" && s.leituraB)
    )
      return "A palheta já recebeu leitura no laboratório. Solicite a correção ao administrador.";
    if (s.visitas.length)
      return "Já há vistorias vinculadas. Solicite a correção ao administrador.";
  } else if (evento.tipo === "vistoria") {
    if (!s.vistoriaLiberada)
      return "A vistoria será liberada após a retirada final e a leitura das duas palhetas.";
    if (
      !String(dados.imovel || "").trim() ||
      !["Vistoriado", "Fechado", "Recusa"].includes(dados.resultado)
    )
      return "Informe o imóvel e o resultado da visita.";
    if (!Array.isArray(dados.checklist))
      return "Confira o registro da vistoria.";
    if (!dados.posicao && !String(dados.justificativa || "").trim())
      return "Informe o motivo do registro de vistoria sem GPS.";
  } else if (evento.tipo === "ocorrencia") {
    if (!String(dados.ocorrencia || "").trim())
      return "Selecione a ocorrência.";
  } else return "Ação desconhecida.";
  if (s.ultima && data < Date.parse(s.ultima.ocorridoEm))
    return "A data desta ação é anterior à última visita.";
  return null;
}
export function motivoLeitura(campanha, ponto, eventos, leituras, leitura) {
  if (
    !campanha?.ativa ||
    !ponto ||
    leitura.campanhaId !== campanha.id ||
    leitura.armadilhaId !== ponto.id
  )
    return "Campanha ou armadilha inválida.";
  if (!["A", "B"].includes(leitura.palheta)) return "Escolha a palheta A ou B.";
  if (!Number.isSafeInteger(leitura.ovos) || leitura.ovos < 0)
    return "A contagem precisa ser um número inteiro igual ou maior que zero.";
  if (
    !leitura.id ||
    !String(leitura.tecnicoNome || "").trim() ||
    !Number.isFinite(Date.parse(leitura.lidaEm))
  )
    return "Informe o técnico e a data da leitura.";
  const s = estadoPonto(campanha, ponto, eventos, leituras);
  const recolhimento = leitura.palheta === "A" ? s.troca : s.retirada;
  // O laboratório trabalha desde a abertura da campanha (inclusive para testes).
  // Se o campo já confirmou o recolhimento, a leitura não pode ser anterior a ele.
  if (
    recolhimento &&
    Date.parse(leitura.lidaEm) < Date.parse(recolhimento.ocorridoEm)
  )
    return "A leitura não pode ser anterior ao recolhimento.";
  const anterior = leitura.palheta === "A" ? s.leituraA : s.leituraB;
  if (leitura.versao !== (anterior?.versao || 0) + 1)
    return "A contagem foi atualizada em outro aparelho. Sincronize antes de salvar a recontagem.";
  return null;
}
