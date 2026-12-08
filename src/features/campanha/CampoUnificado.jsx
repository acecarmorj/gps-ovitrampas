import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  estadoPonto,
  distanciaMetros,
  RAIO_CONFIRMACAO,
  MINUTOS_DESFAZER,
  MOTIVO_TROCA_ENDERECO,
  temRaioPorOvos,
} from "../../lib/campanhaModelo";
import {
  confirmarEvento,
  getDadosCampanhas,
  sincronizarCampanhas,
} from "../../lib/campanhaStore";
import { getAgente } from "../../lib/acessoEquipe";
import { playSuccessSound } from "../../lib/soundAlert";
import { MapaCampanha } from "./MapaCampanha";
import { baixarMapasCampanha } from "../../lib/mapasCampanhaOffline";
import "./campanha.css";

const TITULOS = {
  instalar: "Confirmei a instalação da palheta A",
  trocar: "Recolhi a A e coloquei a palheta B",
  retirar: "Recolhi a palheta B e encerrei",
};
const ETAPAS_BADGE = {
  instalar: "Etapa 1 de 3 · Instalação A",
  trocar: "Etapa 2 de 3 · Troca A → B",
  retirar: "Etapa 3 de 3 · Retirada final B",
};
const MOTIVOS_MANUAIS = [
  "Estou no endereço, mas o GPS está impreciso",
  "Sem sinal de GPS neste local",
  "Ponto conferido pela identificação da armadilha",
  MOTIVO_TROCA_ENDERECO,
];
const ROTULO_ACAO = {
  instalar: "instalação A",
  trocar: "troca A→B",
  retirar: "retirada B",
  vistoria: "vistoria",
  ocorrencia: "ocorrência",
  desfazer: "desfazer",
};
const OCORRENCIAS = [
  "Imóvel fechado",
  "Ausência do responsável",
  "Recusa",
  "Armadilha seca",
  "Armadilha tombada",
  "Armadilha danificada",
  "Palheta danificada",
  "Armadilha desaparecida",
];
const CHECKLIST = [
  "Caixas d’água e reservatórios",
  "Tonéis, tambores e bebedouros",
  "Vasos e recipientes pequenos",
  "Calhas, ralos e piscinas",
  "Pneus e materiais acumulados",
  "Quintal e terrenos",
  "Morador orientado",
];
const fmt = (d) =>
  d ? new Date(d + "T12:00:00-03:00").toLocaleDateString("pt-BR") : "—";
const horaSync = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

function descreverEstadoSync({
  online,
  erro,
  pendentes,
  conflitos,
  recusados,
  enviando,
  ultimaSync,
  pontos,
}) {
  if (conflitos > 0) {
    const quais = (recusados || [])
      .map((q) => {
        const pt = (pontos || []).find((x) => x.id === q.item?.armadilhaId);
        const idPonto = pt
          ? `OV-${pt.numero}`
          : q.item?.numeroArmadilha
            ? `OV-${q.item.numeroArmadilha}`
            : q.item?.armadilhaId || "Ponto";
        const tipo =
          ROTULO_ACAO[q.item?.tipo] ||
          q.item?.tipo ||
          (q.item?.palheta ? `palheta ${q.item.palheta}` : "registro");
        return q.erro ? `${idPonto} (${tipo}: ${q.erro})` : `${idPonto} (${tipo})`;
      })
      .join(" · ");
    return {
      tom: "erro",
      titulo: `${conflitos} registro(s) recusado(s) pela central`,
      detalhe: quais
        ? `Atenção da coordenação: ${quais}. O registro continua guardado no aparelho.`
        : "Avise a coordenação. O registro continua guardado no aparelho.",
      acao: Boolean(online && pendentes > 0),
    };
  }
  if (!online) {
    return {
      tom: "aviso",
      titulo: "Sem internet — o trabalho continua salvo neste aparelho",
      detalhe:
        pendentes > 0
          ? `${pendentes} aguardando envio quando o sinal voltar.`
          : "",
      acao: false,
    };
  }
  if (enviando) {
    return {
      tom: "aviso",
      titulo: "Enviando…",
      detalhe:
        pendentes > 0 ? `${pendentes} aguardando envio neste aparelho.` : "",
      acao: false,
    };
  }
  if (erro) {
    return {
      tom: "aviso",
      titulo: "Central indisponível agora",
      detalhe:
        pendentes > 0
          ? `${pendentes} registro(s) seguem salvos neste aparelho. Nada foi perdido.`
          : "Os dados seguem salvos neste aparelho. O app tenta de novo sozinho.",
      acao: true,
    };
  }
  if (pendentes > 0) {
    return {
      tom: "aviso",
      titulo: `${pendentes} aguardando envio`,
      detalhe: "Salvo neste aparelho.",
      acao: true,
    };
  }
  return {
    tom: "ok",
    titulo: "Tudo enviado",
    detalhe: ultimaSync ? `Atualizado às ${horaSync(ultimaSync)}` : "",
    acao: false,
  };
}

function BarraSyncCampo({ syncInfo, pontos, onForcarSync }) {
  const store = getDadosCampanhas();
  const fila = store?.fila || [];
  const recusados =
    syncInfo?.recusados || fila.filter((q) => q.estado === "erro");
  const pendentes =
    syncInfo?.totalPendentes ??
    fila.filter((q) => q.estado === "pendente").length;
  const conflitos = syncInfo?.syncErrors ?? recusados.length;
  const online = syncInfo?.online ?? navigator.onLine;
  const erro = syncInfo?.erroSync ?? store?.erro;
  const enviando = Boolean(syncInfo?.syncInProgress);
  const ultimaSync = syncInfo?.ultimaSync ?? store?.ultimaSync;
  const estado = descreverEstadoSync({
    online,
    erro,
    pendentes,
    conflitos,
    recusados,
    enviando,
    ultimaSync,
    pontos,
  });
  const disparar = () => {
    if (onForcarSync) return onForcarSync();
    return sincronizarCampanhas();
  };
  return (
    <div
      className={`campo-sync campo-sync-${estado.tom}`}
      role="status"
      aria-live="polite"
      data-estado={estado.tom}
    >
      <div>
        <strong>{estado.titulo}</strong>
        {estado.detalhe && <small>{estado.detalhe}</small>}
      </div>
      {estado.acao && (
        <button
          type="button"
          className="ciclo-button"
          onClick={disparar}
          disabled={enviando}
        >
          Enviar agora
        </button>
      )}
    </div>
  );
}

export function CampoUnificado({
  campanha,
  pontos,
  eventos,
  leituras,
  muted,
  onPosicao,
  syncInfo,
  onForcarSync,
}) {
  const [agora, setAgora] = useState(Date.now()),
    [pos, setPos] = useState(null),
    [gpsErro, setGpsErro] = useState("Aguardando localização"),
    [manual, setManual] = useState(""),
    [verMapa, setVerMapa] = useState(false);
  const [motivo, setMotivo] = useState(""),
    [ocorrencia, setOcorrencia] = useState(""),
    [msg, setMsg] = useState(""),
    [erro, setErro] = useState(""),
    [salvando, setSalvando] = useState(false),
    [imovel, setImovel] = useState(""),
    [resultado, setResultado] = useState("Vistoriado"),
    [checks, setChecks] = useState([]),
    [baixando, setBaixando] = useState(false),
    [mapaStatus, setMapaStatus] = useState(""),
    [busca, setBusca] = useState(""),
    [filtroLista, setFiltroLista] = useState("todas"),
    [novoEndereco, setNovoEndereco] = useState(null),
    [modalEndereco, setModalEndereco] = useState(false),
    [draftMorador, setDraftMorador] = useState(""),
    [draftRua, setDraftRua] = useState(""),
    [draftNumero, setDraftNumero] = useState(""),
    [draftGps, setDraftGps] = useState(null),
    [gpsModalStatus, setGpsModalStatus] = useState("");
  const travado = useRef(false),
    notificado = useRef(""),
    posCallback = useRef(onPosicao);
  posCallback.current = onPosicao;
  useEffect(() => {
    const timer = setInterval(() => setAgora(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsErro("GPS indisponível. Escolha a armadilha na lista.");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const v = {
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
          capturadaEm: new Date(p.timestamp).toISOString(),
        };
        setPos(v);
        setGpsErro("");
        posCallback.current?.(v);
      },
      () =>
        setGpsErro(
          "Sem posição atual. Escolha o ponto e informe o motivo da confirmação manual.",
        ),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);
  const posAtual =
    pos && agora - Date.parse(pos.capturadaEm) < 120000 ? pos : null;
  const estados = useMemo(
    () => pontos.map((p) => estadoPonto(campanha, p, eventos, leituras, agora)),
    [campanha, pontos, eventos, leituras, agora],
  );
  const meuNome = getAgente();
  const visiveis = estados;
  const ordenados = [...visiveis].sort(
    (a, b) =>
      Number(b.atrasada) - Number(a.atrasada) ||
      distanciaMetros(posAtual, a.ponto) - distanciaMetros(posAtual, b.ponto) ||
      Number(a.ponto.numero) - Number(b.ponto.numero),
  );
  const proximos = posAtual
    ? [...visiveis].sort(
        (a, b) =>
          distanciaMetros(posAtual, a.ponto) -
          distanciaMetros(posAtual, b.ponto),
      )
    : [];
  const proximo = proximos[0];
  const auto =
    proximo &&
    posAtual?.accuracy <= 35 &&
    distanciaMetros(posAtual, proximo.ponto) <= RAIO_CONFIRMACAO
      ? proximo.ponto.id
      : "";
  const alvo = estados.find((s) => s.ponto.id === (manual || auto));
  const p = alvo?.ponto;
  const distancia = p ? distanciaMetros(posAtual, p) : Infinity;
  const exigeMotivo = !(
    posAtual &&
    posAtual.accuracy <= 35 &&
    distancia <= RAIO_CONFIRMACAO
  );
  useEffect(() => {
    if (auto && notificado.current !== auto) {
      notificado.current = auto;
      if (!muted) navigator.vibrate?.(60);
    }
  }, [auto, muted]);
  useEffect(() => {
    setMotivo("");
    setNovoEndereco(null);
    setModalEndereco(false);
    setDraftMorador("");
    setDraftRua("");
    setDraftNumero("");
    setDraftGps(null);
    setGpsModalStatus("");
    setOcorrencia("");
    setImovel("");
    setChecks([]);
    setResultado("Vistoriado");
    setErro("");
  }, [p?.id]);
  function capturarGpsModal(baseGps = null) {
    if (!navigator.geolocation) {
      setGpsModalStatus(
        baseGps
          ? "Mantida a localização GPS capturada."
          : "GPS indisponível neste aparelho. Preencha o novo endereço.",
      );
      return;
    }
    setGpsModalStatus("Capturando localização pelo GPS...");
    navigator.geolocation.getCurrentPosition(
      (geo) => {
        const v = {
          latitude: geo.coords.latitude,
          longitude: geo.coords.longitude,
          accuracy: geo.coords.accuracy,
          capturadaEm: new Date(geo.timestamp).toISOString(),
        };
        setDraftGps(v);
        setPos(v);
        setGpsErro("");
        posCallback.current?.(v);
        setGpsModalStatus("");
      },
      () => {
        setGpsModalStatus(
          baseGps
            ? "Mantida a última localização GPS capturada."
            : "Não foi possível obter o GPS agora. Você pode tentar novamente ou salvar assim.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
    );
  }
  function abrirModalTrocaEndereco() {
    const baseGps =
      novoEndereco?.latitude != null
        ? {
            latitude: novoEndereco.latitude,
            longitude: novoEndereco.longitude,
            accuracy: novoEndereco.accuracy,
            capturadaEm: novoEndereco.capturadaEm,
          }
        : posAtual;
    setDraftMorador(novoEndereco?.moradorNome || "");
    setDraftRua(novoEndereco?.rua || "");
    setDraftNumero(novoEndereco?.numeroImovel || "");
    setDraftGps(baseGps);
    setModalEndereco(true);
    capturarGpsModal(baseGps);
  }
  function fecharModalEndereco() {
    setModalEndereco(false);
    setGpsModalStatus("");
    if (motivo === MOTIVO_TROCA_ENDERECO && !novoEndereco) {
      setMotivo("");
    }
  }
  function salvarModalEndereco(e) {
    e.preventDefault();
    if (!p) return;
    const moradorNome = draftMorador.trim();
    const rua = draftRua.trim();
    const numeroImovel = draftNumero.trim();
    if (!moradorNome || !rua || !numeroImovel) return;
    const gpsFinal = draftGps || posAtual || null;
    setNovoEndereco({
      moradorNome,
      rua,
      numeroImovel,
      latitude: gpsFinal?.latitude ?? null,
      longitude: gpsFinal?.longitude ?? null,
      accuracy: gpsFinal?.accuracy ?? null,
      capturadaEm: gpsFinal?.capturadaEm ?? null,
      anterior: {
        moradorNome: p.moradorNome || p.morador_nome || "",
        rua: p.rua || "",
        numeroImovel: p.numeroImovel || p.numero_imovel || "",
        latitude: p.latitude,
        longitude: p.longitude,
      },
    });
    setMotivo(MOTIVO_TROCA_ENDERECO);
    setModalEndereco(false);
    setGpsModalStatus("");
  }
  async function executar(tipo, dados = {}) {
    if (!p || travado.current) return;
    travado.current = true;
    setSalvando(true);
    setErro("");
    setMsg("");
    try {
      await confirmarEvento(p, tipo, {
        ...dados,
        posicao: dados.posicao || posAtual,
        justificativa: motivo,
      });
      setMsg(
        tipo === "desfazer"
          ? "Ação desfeita. O histórico foi preservado."
          : tipo === "ocorrencia"
            ? "Ocorrência registrada. A visita continua pendente."
            : tipo === "vistoria"
              ? "Vistoria salva neste aparelho."
              : `OV-${p.numero}: confirmação salva neste aparelho.`,
      );
      setAgora(Date.now());
      playSuccessSound();
      if (["instalar", "trocar", "retirar"].includes(tipo)) {
        setMotivo("");
        setNovoEndereco(null);
      }
      if (tipo === "vistoria") {
        setImovel("");
        setChecks([]);
      }
    } catch (e) {
      setErro(e.message);
    } finally {
      travado.current = false;
      setSalvando(false);
    }
  }
  async function prepararMapas() {
    setBaixando(true);
    try {
      await baixarMapasCampanha(pontos, (n, total) =>
        setMapaStatus(`Salvando mapas: ${n}/${total}`),
      );
      setMapaStatus("Mapas salvos neste aparelho.");
    } catch (e) {
      setMapaStatus(e.message);
    } finally {
      setBaixando(false);
    }
  }
  if (!campanha)
    return (
      <div className="ciclo-page campo-grande">
        <div className="ciclo-wrap ciclo-empty">
          <BarraSyncCampo
            syncInfo={syncInfo}
            pontos={pontos}
            onForcarSync={onForcarSync}
          />
          <h2 className="ciclo-title">Novo ciclo em preparação</h2>
          <p>
            O administrador precisa abrir a campanha. Os endereços já estão
            cadastrados.
          </p>
        </div>
      </div>
    );
  const total = visiveis.length,
    retiradas = visiveis.filter((s) => s.retirada).length;
  const termoBusca = busca.trim().toLowerCase();
  const filtrados = ordenados.filter((s) => {
    if (filtroLista === "pendentes" && s.retirada) return false;
    if (filtroLista === "positivos" && !((s.ovosTotal ?? 0) > 0)) return false;
    if (filtroLista === "encerradas" && !s.retirada) return false;
    if (!termoBusca) return true;
    const alvoTexto = `ov-${s.ponto.numero} ${s.ponto.numero} ${s.ponto.bairro || ""} ${s.ponto.rua || ""}`.toLowerCase();
    return alvoTexto.includes(termoBusca);
  });
  const proximaPendente = ordenados.find(
    (s) => s.ponto.id !== p?.id && ((s.acao && s.podeAgir) || (s.vistoriaLiberada && s.ovosTotal > 0 && !s.visitas.length)),
  );
  const podeDesfazer =
    alvo?.ultima &&
    alvo.ultima.agente === meuNome &&
    agora - Date.parse(alvo.ultima.ocorridoEm) <= MINUTOS_DESFAZER * 60000;
  return (
    <div className="ciclo-page campo-grande">
      <div className="ciclo-wrap">
        <BarraSyncCampo
          syncInfo={syncInfo}
          pontos={pontos}
          onForcarSync={onForcarSync}
        />
        <div className="ciclo-row" style={{ marginBottom: 4 }}>
          <span className="ciclo-eyebrow">Campo · Carmo RJ</span>
          <div className="ciclo-row" style={{ gap: 6 }}>
            {meuNome && (
              <span className="ciclo-pill campo-pill-agente">
                Agente: {meuNome}
              </span>
            )}
            <span className="ciclo-pill">
              {posAtual
                ? `GPS ±${Math.round(posAtual.accuracy)} m`
                : gpsErro || "Atualizando GPS"}
            </span>
          </div>
        </div>
        <div className="ciclo-stats">
          <div className="ciclo-stat">
            <strong>
              {visiveis.filter((s) => s.instalacao).length}/{total}
            </strong>
            <span>Instalações</span>
          </div>
          <div className="ciclo-stat">
            <strong>
              {visiveis.filter((s) => s.troca).length}/{total}
            </strong>
            <span>Trocas</span>
          </div>
          <div className="ciclo-stat">
            <strong>
              {retiradas}/{total}
            </strong>
            <span>Retiradas</span>
          </div>
        </div>
        <button
          type="button"
          className={`ciclo-button campo-btn-mapa-toggle ${verMapa ? "ciclo-primary" : ""}`}
          aria-pressed={verMapa}
          onClick={() => setVerMapa((v) => !v)}
        >
          {verMapa
            ? "Ocultar mapa"
            : "Ver mapa · situação atual e raios 100/200 m"}
        </button>
        {msg && (
          <div
            role="status"
            className="ciclo-info campo-status-ok"
            style={{ background: "#e4f4e9" }}
          >
            <span>{msg}</span>
            {podeDesfazer && (
              <button
                type="button"
                className="ciclo-link"
                disabled={salvando}
                onClick={() =>
                  executar("desfazer", { eventoId: alvo.ultima.id })
                }
              >
                Desfazer
              </button>
            )}
          </div>
        )}
        {erro && (
          <div role="alert" className="ciclo-info ciclo-error">
            {erro}
          </div>
        )}
        {verMapa && (
          <MapaCampanha
            estados={visiveis}
            selecionada={p?.id}
            onSelecionar={setManual}
            posicao={posAtual}
            camada="atual"
          />
        )}
        <div className="ciclo-maincols">
          <section>
            {alvo ? (
              <article className="ciclo-card ciclo-focus">
                <div className="ciclo-row">
                  <span className="ciclo-eyebrow">
                    {manual ? "Ponto escolhido" : "Ponto próximo · confira"}
                  </span>
                  <div className="ciclo-row" style={{ gap: 8 }}>
                    {alvo.acao && (
                      <span className={`ciclo-pill campo-etapa-${alvo.acao}`}>
                        {ETAPAS_BADGE[alvo.acao]}
                      </span>
                    )}
                    {manual && (
                      <button
                        type="button"
                        className="ciclo-link"
                        onClick={() => setManual("")}
                      >
                        Usar GPS
                      </button>
                    )}
                  </div>
                </div>
                <div className="ciclo-row" style={{ alignItems: "baseline", marginTop: 4 }}>
                  <h2 className="ciclo-title" style={{ marginBottom: 0 }}>
                    OV-{p.numero}
                  </h2>
                  <span className="ciclo-muted">
                    {Number.isFinite(distancia)
                      ? `${Math.round(distancia)} m de você`
                      : "Distância indisponível"}
                  </span>
                </div>
                <p className="campo-endereco">
                  {p.rua}, {p.numeroImovel || p.numero_imovel}
                </p>
                <p className="ciclo-muted">
                  {p.moradorNome || p.morador_nome} · {p.bairro} ·{" "}
                  {p.quarteirao}
                </p>
                {p.enderecoAlterado && (
                  <span className="ciclo-pill" style={{ marginTop: 6 }}>
                    Endereço atualizado nesta campanha
                  </span>
                )}
                <a
                  className="ciclo-button campo-btn-rota"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Ver rota até o endereço
                </a>
                <>
                  {alvo.previstaDia &&
                    alvo.acao &&
                    alvo.acao !== "instalar" && (
                      <div
                        className={`ciclo-info ${alvo.atrasada ? "ciclo-warning" : ""}`}
                      >
                        {alvo.atrasada ? "Visita em atraso" : "Próxima visita"}:{" "}
                        <strong>{fmt(alvo.previstaDia)}</strong>. A contagem
                        recomeça após a troca efetiva.
                      </div>
                    )}
                  {exigeMotivo && alvo.acao && (
                    <>
                      <span className="ciclo-label" id="label-motivo-manual">
                        Confirmação manual (fora do raio GPS): toque no motivo
                      </span>
                      <div
                        className="campo-chips"
                        role="group"
                        aria-labelledby="label-motivo-manual"
                      >
                        {MOTIVOS_MANUAIS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            className="campo-chip"
                            aria-pressed={motivo === m}
                            onClick={() => {
                              if (m === MOTIVO_TROCA_ENDERECO) {
                                if (motivo === MOTIVO_TROCA_ENDERECO) {
                                  setMotivo("");
                                  setNovoEndereco(null);
                                } else {
                                  abrirModalTrocaEndereco();
                                }
                                return;
                              }
                              setNovoEndereco(null);
                              setMotivo((prev) => (prev === m ? "" : m));
                            }}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                      {motivo === MOTIVO_TROCA_ENDERECO && novoEndereco && (
                        <div className="ciclo-info campo-novo-endereco-resumo">
                          <div>
                            <strong>Novo endereço registrado:</strong>{" "}
                            {novoEndereco.rua}, {novoEndereco.numeroImovel} ·{" "}
                            {novoEndereco.moradorNome}
                            <small style={{ display: "block", marginTop: 2 }}>
                              {novoEndereco.latitude != null
                                ? `Localização GPS salva (±${Math.round(novoEndereco.accuracy || 0)} m) · toque abaixo para confirmar.`
                                : "Sem coordenadas GPS neste local · toque abaixo para confirmar."}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="ciclo-link"
                            onClick={abrirModalTrocaEndereco}
                          >
                            Editar
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {alvo.acao ? (
                    <button
                      className={`ciclo-button ciclo-primary ciclo-confirm campo-btn-${alvo.acao}`}
                      disabled={
                        salvando ||
                        !alvo.podeAgir ||
                        (exigeMotivo &&
                          (!motivo ||
                            (motivo === MOTIVO_TROCA_ENDERECO &&
                              !novoEndereco)))
                      }
                      onClick={() =>
                        executar(alvo.acao, {
                          ocorrencia: "Normal",
                          ...(motivo === MOTIVO_TROCA_ENDERECO && novoEndereco
                            ? {
                                novoEndereco,
                                posicao:
                                  novoEndereco.latitude != null
                                    ? {
                                        latitude: novoEndereco.latitude,
                                        longitude: novoEndereco.longitude,
                                        accuracy: novoEndereco.accuracy,
                                        capturadaEm: novoEndereco.capturadaEm,
                                      }
                                    : posAtual,
                              }
                            : {}),
                        })
                      }
                    >
                      {salvando
                        ? "Salvando…"
                        : alvo.podeAgir
                          ? TITULOS[alvo.acao]
                          : `Aguardar ${fmt(alvo.previstaDia || campanha.inicio)}`}
                    </button>
                  ) : (
                    !alvo.leituraA &&
                    !alvo.leituraB && (
                      <div className="ciclo-info">
                        Campo encerrado neste ponto. Aguardando resultados do
                        laboratório.
                      </div>
                    )
                  )}
                  {proximaPendente && (!alvo.acao || !alvo.podeAgir) && (
                    <button
                      type="button"
                      className="ciclo-button"
                      style={{ width: "100%", marginTop: 10 }}
                      onClick={() => setManual(proximaPendente.ponto.id)}
                    >
                      Ir para próxima pendente (OV-
                      {proximaPendente.ponto.numero})
                    </button>
                  )}
                  <details style={{ marginTop: 16 }}>
                    <summary className="campo-summary">
                      Ver as três etapas deste ponto
                    </summary>
                    {[
                      ["Palheta A instalada", alvo.instalacao],
                      ["Palheta A recolhida · B instalada", alvo.troca],
                      [
                        "Palheta B recolhida · campo encerrado",
                        alvo.retirada,
                      ],
                    ].map(([label, e]) => (
                      <div
                        className="ciclo-step"
                        data-done={Boolean(e)}
                        key={label}
                      >
                        <i />
                        <span>
                          {label}
                          {e && (
                            <small
                              className="ciclo-muted"
                              style={{ display: "block" }}
                            >
                              {new Date(e.ocorridoEm).toLocaleString("pt-BR")} ·{" "}
                              {e.agente}
                            </small>
                          )}
                        </span>
                      </div>
                    ))}
                  </details>
                  <details style={{ marginTop: 12 }}>
                    <summary className="campo-summary">
                      Registrar um problema
                    </summary>
                    <div
                      className="campo-chips"
                      role="group"
                      aria-label="Ocorrência"
                      style={{ margin: "10px 0" }}
                    >
                      {OCORRENCIAS.map((o) => (
                        <button
                          key={o}
                          type="button"
                          className="campo-chip"
                          aria-pressed={ocorrencia === o}
                          onClick={() =>
                            setOcorrencia((prev) => (prev === o ? "" : o))
                          }
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                    <button
                      className="ciclo-button"
                      disabled={salvando || !ocorrencia}
                      onClick={() => executar("ocorrencia", { ocorrencia })}
                    >
                      Salvar ocorrência e manter pendente
                    </button>
                  </details>
                  {podeDesfazer && (
                    <button
                      className="ciclo-link"
                      style={{ marginTop: 14 }}
                      disabled={salvando}
                      onClick={() =>
                        executar("desfazer", { eventoId: alvo.ultima.id })
                      }
                    >
                      Desfazer minha última confirmação
                    </button>
                  )}
                  {(alvo.leituraA || alvo.leituraB || alvo.retirada) && (
                    <div className="campo-ovos-secao">
                      <span className="ciclo-eyebrow">Ovos e vistoria</span>
                      <div className="ciclo-numbers" style={{ marginTop: 10 }}>
                        {[
                          ["Palheta A", alvo.ovosA],
                          ["Palheta B", alvo.ovosB],
                          ["Total", alvo.ovosTotal],
                        ].map(([nome, qtd]) => (
                          <div key={nome}>
                            <strong>{qtd ?? "—"}</strong>
                            <span>{nome}</span>
                          </div>
                        ))}
                      </div>
                      {!alvo.vistoriaLiberada ? (
                        <div className="ciclo-info ciclo-warning">
                          {temRaioPorOvos(alvo.ovosTotal)
                            ? "Raios de 100 m e 200 m já ativos no mapa (acima de 50 ovos). "
                            : ""}
                          {!alvo.retirada
                            ? "Conclua a retirada final da palheta B e a 2ª leitura para liberar a vistoria."
                            : "Aguardando laboratório concluir as duas palhetas para liberar a vistoria."}{" "}
                          Ausência de leitura não significa zero ovos.
                        </div>
                      ) : (
                        <>
                          <div className="ciclo-info">
                            {temRaioPorOvos(alvo.ovosTotal)
                              ? "Raio de ação: 100 m e 200 m ao redor desta armadilha (51+ ovos)."
                              : alvo.ovosTotal > 0
                                ? "Armadilha positiva sem raios no mapa (até 50 ovos)."
                                : "Nenhum ovo identificado nas duas palhetas."}{" "}
                            {alvo.visitas.length} visitas registradas neste
                            ponto.
                          </div>
                          <label
                            className="ciclo-label"
                            htmlFor="imovel-vistoria"
                          >
                            Imóvel ou referência da visita
                          </label>
                          <input
                            id="imovel-vistoria"
                            value={imovel}
                            onChange={(e) => setImovel(e.target.value)}
                            placeholder="Rua, número ou referência"
                            style={{ width: "100%" }}
                          />
                          <span
                            className="ciclo-label"
                            id="label-resultado-visita"
                          >
                            Resultado
                          </span>
                          <div
                            className="campo-chips campo-chips-3"
                            role="group"
                            aria-labelledby="label-resultado-visita"
                          >
                            {["Vistoriado", "Fechado", "Recusa"].map((o) => (
                              <button
                                key={o}
                                type="button"
                                className="campo-chip"
                                aria-pressed={resultado === o}
                                onClick={() => setResultado(o)}
                              >
                                {o}
                              </button>
                            ))}
                          </div>
                          {resultado === "Vistoriado" &&
                            CHECKLIST.map((c) => (
                              <label className="ciclo-check" key={c}>
                                <input
                                  type="checkbox"
                                  checked={checks.includes(c)}
                                  onChange={(e) =>
                                    setChecks(
                                      e.target.checked
                                        ? [...checks, c]
                                        : checks.filter((x) => x !== c),
                                    )
                                  }
                                />
                                {c}
                              </label>
                            ))}
                          {!posAtual && (
                            <>
                              <label
                                className="ciclo-label"
                                htmlFor="motivo-vistoria"
                              >
                                Motivo do registro sem GPS
                              </label>
                              <input
                                id="motivo-vistoria"
                                value={motivo}
                                onChange={(e) => setMotivo(e.target.value)}
                              />
                            </>
                          )}
                          {posAtual && distancia > 200 && (
                            <div className="ciclo-info ciclo-warning">
                              Sua posição está a {Math.round(distancia)} m da
                              armadilha, fora do raio de 200 m. Confira o imóvel
                              antes de registrar.
                            </div>
                          )}
                          <button
                            className="ciclo-button ciclo-primary ciclo-confirm"
                            disabled={
                              salvando ||
                              !imovel.trim() ||
                              (!posAtual && !motivo.trim())
                            }
                            onClick={() =>
                              executar("vistoria", {
                                imovel: imovel.trim(),
                                resultado,
                                checklist:
                                  resultado === "Vistoriado" ? checks : [],
                              })
                            }
                          >
                            Registrar visita
                          </button>
                          {alvo.visitas.length > 0 && (
                            <div className="campo-visitas-lista">
                              <span className="ciclo-label">
                                Últimas visitas neste ponto
                              </span>
                              {[...alvo.visitas]
                                .reverse()
                                .slice(0, 6)
                                .map((v) => (
                                  <div
                                    className="campo-visita-item"
                                    key={v.id}
                                  >
                                    <div>
                                      <strong>{v.dados?.imovel || "—"}</strong>
                                      <small className="ciclo-muted">
                                        {new Date(v.ocorridoEm).toLocaleString(
                                          "pt-BR",
                                          {
                                            day: "2-digit",
                                            month: "2-digit",
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          },
                                        )}{" "}
                                        · {v.agente}
                                      </small>
                                    </div>
                                    <span className="ciclo-pill">
                                      {v.dados?.resultado}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </>
              </article>
            ) : (
              <div className="ciclo-card ciclo-empty">
                <h2 style={{ fontSize: 19, fontWeight: 800 }}>
                  Selecione uma armadilha
                </h2>
                <p className="ciclo-muted">
                  Ao chegar a até 30 m, o GPS sugere o ponto. Você também pode
                  escolhê-lo na lista.
                </p>
              </div>
            )}
          </section>
          <section>
            <div className="ciclo-row" style={{ margin: "14px 0 8px" }}>
              <h2 style={{ fontSize: 16, fontWeight: 800 }}>
                Pontos da campanha
              </h2>
              <span className="ciclo-muted">
                {total - retiradas} ainda em campo
              </span>
            </div>
            <input
              type="search"
              className="campo-search"
              aria-label="Buscar armadilha na lista"
              placeholder="Buscar OV, bairro ou rua..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <div
              className="campo-chips campo-chips-4"
              role="group"
              aria-label="Filtrar pontos"
              style={{ margin: "8px 0 12px" }}
            >
              {[
                ["todas", `Todas (${ordenados.length})`],
                [
                  "pendentes",
                  `Pendentes (${ordenados.filter((s) => !s.retirada).length})`,
                ],
                [
                  "positivos",
                  `Com ovos (${ordenados.filter((s) => (s.ovosTotal ?? 0) > 0).length})`,
                ],
                ["encerradas", `Encerradas (${retiradas})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="campo-chip"
                  aria-pressed={filtroLista === id}
                  onClick={() => setFiltroLista(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="ciclo-grid">
              {filtrados.map((s) => (
                <button
                  key={s.ponto.id}
                  className="ciclo-point"
                  aria-pressed={p?.id === s.ponto.id}
                  onClick={() => setManual(s.ponto.id)}
                >
                  <strong>OV-{s.ponto.numero}</strong>
                  <small>{s.ponto.bairro}</small>
                  <small>
                    {s.ovosTotal != null
                      ? `${s.ovosTotal} ovos${!(s.leituraA && s.leituraB) ? " (parcial)" : ""}${s.retirada ? ` · ${s.visitas.length} visitas` : ` · ${s.acao === "trocar" ? "Trocar A → B" : "Retirar B"}`}`
                      : s.retirada
                        ? "Campo encerrado"
                        : s.acao === "instalar"
                          ? "Instalar palheta A"
                          : `${s.acao === "trocar" ? "Trocar A → B" : "Retirar B"} · ${fmt(s.previstaDia)}`}
                  </small>
                  {s.atrasada && (
                    <span className="ciclo-pill ciclo-warning">Atrasada</span>
                  )}
                </button>
              ))}
            </div>
            {filtrados.length === 0 && (
              <p className="ciclo-muted" style={{ textAlign: "center", padding: 16 }}>
                Nenhum ponto encontrado para este filtro.
              </p>
            )}
          </section>
        </div>
        <section className="ciclo-card">
          <h2 style={{ fontWeight: 800 }}>
            Preparar para trabalhar sem internet
          </h2>
          <p className="ciclo-muted">
            Abra o app com internet antes de sair. As confirmações ficam salvas
            no aparelho e serão enviadas quando a conexão voltar. Os mapas
            precisam ser baixados neste aparelho.
          </p>
          <button
            className="ciclo-button"
            disabled={baixando || !navigator.onLine}
            onClick={prepararMapas}
          >
            {baixando ? "Baixando mapas…" : "Baixar mapas dos 56 pontos"}
          </button>
          <p className="ciclo-muted" role="status">
            {mapaStatus}
          </p>
        </section>
      </div>
      {modalEndereco && p && (
        <div
          className="campo-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharModalEndereco();
          }}
        >
          <div
            className="campo-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-troca-endereco"
          >
            <div className="ciclo-row">
              <div>
                <span className="ciclo-eyebrow">Mudança de endereço</span>
                <h2 id="titulo-troca-endereco" className="ciclo-title" style={{ marginBottom: 2 }}>
                  Novo endereço · OV-{p.numero}
                </h2>
              </div>
              <button
                type="button"
                className="ciclo-button"
                onClick={fecharModalEndereco}
              >
                Cancelar
              </button>
            </div>
            <div className="ciclo-info">
              <strong>Cadastro anterior:</strong> {p.rua || "—"},{" "}
              {p.numeroImovel || p.numero_imovel || "S/N"} ·{" "}
              {p.moradorNome || p.morador_nome || "Morador não informado"}
            </div>
            {draftGps ? (
              <div className="ciclo-info campo-gps-ok">
                <div>
                  <strong>
                    Localização GPS capturada (±{Math.round(draftGps.accuracy)} m)
                  </strong>
                  <small style={{ display: "block" }}>
                    {draftGps.latitude.toFixed(5)},{" "}
                    {draftGps.longitude.toFixed(5)}
                  </small>
                </div>
                <button
                  type="button"
                  className="ciclo-link"
                  onClick={() => capturarGpsModal(draftGps)}
                >
                  Atualizar GPS
                </button>
              </div>
            ) : (
              <div className="ciclo-info ciclo-warning campo-gps-ok">
                <span>
                  {gpsModalStatus || "Aguardando localização pelo GPS..."}
                </span>
                <button
                  type="button"
                  className="ciclo-link"
                  onClick={() => capturarGpsModal(null)}
                >
                  Capturar GPS
                </button>
              </div>
            )}
            <form onSubmit={salvarModalEndereco} className="campo-modal-form">
              <label className="ciclo-label" htmlFor="novo-morador">
                Morador
              </label>
              <input
                id="novo-morador"
                type="text"
                value={draftMorador}
                onChange={(e) => setDraftMorador(e.target.value)}
                placeholder="Nome do morador responsável"
                required
              />
              <label className="ciclo-label" htmlFor="nova-rua">
                Rua / Logradouro
              </label>
              <input
                id="nova-rua"
                type="text"
                value={draftRua}
                onChange={(e) => setDraftRua(e.target.value)}
                placeholder="Nome da rua ou avenida"
                required
              />
              <label className="ciclo-label" htmlFor="novo-numero">
                Número
              </label>
              <input
                id="novo-numero"
                type="text"
                value={draftNumero}
                onChange={(e) => setDraftNumero(e.target.value)}
                placeholder="Ex.: 120 ou S/N"
                required
              />
              <button
                type="submit"
                className="ciclo-button ciclo-primary ciclo-confirm"
                disabled={
                  !draftMorador.trim() ||
                  !draftRua.trim() ||
                  !draftNumero.trim()
                }
              >
                Guardar novo endereço e localização
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
