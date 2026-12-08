import React, { useState, useEffect, useMemo } from "react";
import { useAppPath } from "./lib/routing";
import { Header } from "./components/Header";
import { GuiaScreen } from "./features/menu/GuiaScreen";
import { LaboratorioScreen } from "./features/laboratorio/LaboratorioScreen";
import { PainelAdminSimples } from "./features/admin/PainelAdminSimples";
import { CampoUnificado } from "./features/campanha/CampoUnificado";
import { AdminCampanha } from "./features/campanha/AdminCampanha";
import { AvisoAcessoEquipe } from "./components/AcessoEquipe";
import {
  getArmadilhas,
  getLeituras,
  onStorageUpdate,
  sincronizarDadosDoServidor,
  salvarFotoArmadilha,
} from "./lib/storage";
import {
  CICLO_AMBAS,
  CICLO_ID_ANTERIOR,
  adaptarArmadilhasParaCiclo,
} from "./lib/ciclosOvitrampas";
import {
  iniciarCampanhas,
  observarCampanha,
  getDadosCampanhas,
  dadosDaCampanha,
  sincronizarCampanhas,
  registrarLeituraCampanha,
} from "./lib/campanhaStore";
import { estadoPonto, normalizarPonto } from "./lib/campanhaModelo";
import { setMuted } from "./lib/soundAlert";
import "./features/campanha/campanha.css";
const VAZIO = { eventos: [], leituras: [], atribuicoes: [] };
export function App() {
  const { path, navigate } = useAppPath();
  const [cadastro, setCadastro] = useState(getArmadilhas),
    [leiturasAntigas, setLeiturasAntigas] = useState(getLeituras);
  const [dados, setDados] = useState(getDadosCampanhas),
    [abaAdmin, setAbaAdmin] = useState("campanha"),
    [consultaId, setConsultaId] = useState(""),
    [campanhaHistorica, setCampanhaHistorica] = useState(CICLO_ID_ANTERIOR),
    [cicloHistorico, setCicloHistorico] = useState(CICLO_AMBAS);
  const [muted, setMutedState] = useState(
      () => localStorage.getItem("ovitrampas_mudo") === "1",
    ),
    [online, setOnline] = useState(navigator.onLine),
    [sincronizando, setSincronizando] = useState(false),
    [userPos, setUserPos] = useState(null);
  const campanha = dados.campanhas.find((c) => c.ativa) || null;
  const atual = useMemo(
    () => (campanha ? dadosDaCampanha(campanha.id) : VAZIO),
    [dados, campanha],
  );
  const pontos = useMemo(
    () =>
      cadastro
        .filter(
          (p) =>
            /^\d{1,2}$/.test(p.numero) &&
            Number(p.numero) >= 1 &&
            Number(p.numero) <= 56,
        )
        .sort((a, b) => Number(a.numero) - Number(b.numero)),
    [cadastro],
  );
  const estados = useMemo(
    () =>
      campanha
        ? pontos.map((p) =>
            estadoPonto(campanha, p, atual.eventos, atual.leituras),
          )
        : [],
    [campanha, pontos, atual],
  );
  const laboratorioPontos = useMemo(
    () =>
      estados.map((s) => ({
        ...s.ponto,
        palhetasRecolhidas: ["A", "B"],
        campoConfirmado: { A: Boolean(s.troca), B: Boolean(s.retirada) },
        palheta: `${normalizarPonto(s.ponto.numero)}${s.leituraA && s.retirada ? "B" : "A"}`,
        palhetaRecolhida: `${normalizarPonto(s.ponto.numero)}${s.leituraA && s.retirada ? "B" : "A"}`,
      })),
    [estados],
  );
  // Leituras de todas as campanhas novas, no formato do mapa de calor do administrador.
  const leiturasPorCampanha = useMemo(
    () =>
      Object.fromEntries(
        dados.campanhas.map((c) => [
          c.id,
          dadosDaCampanha(c.id).leituras.map((l) => ({
            ...l,
            numeroPalheta: `${normalizarPonto(l.numeroArmadilha)}${l.palheta}`,
            cicloId: l.campanhaId,
            positiva: l.ovos > 0,
          })),
        ]),
      ),
    [dados],
  );
  const pontosPorCampanha = useMemo(
    () => Object.fromEntries(dados.campanhas.filter((c) => dados.snapshots[c.id]).map((c) => {
      const { eventos, leituras } = dadosDaCampanha(c.id);
      const pontosLocais = pontos.map((ponto) => {
        const estado = estadoPonto(c, ponto, eventos, leituras);
        return { ...estado.ponto, instaladaNaCampanha: Boolean(estado.instalacao) };
      });
      return [c.id, pontosLocais];
    })),
    [dados, pontos],
  );
  const laboratorioLeituras = useMemo(
    () =>
      atual.leituras.map((l) => ({
        ...l,
        numeroPalheta: `${normalizarPonto(l.numeroArmadilha)}${l.palheta}`,
        cicloId: l.campanhaId,
        positiva: l.ovos > 0,
      })),
    [atual],
  );
  const selecionada =
    dados.campanhas.find((c) => c.id === consultaId) ||
    campanha ||
    dados.campanhas[0] ||
    null;
  const consultaSnapshot = useMemo(
    () => (selecionada ? dadosDaCampanha(selecionada.id) : VAZIO),
    [dados, selecionada],
  );
  const armadilhasHistoricas = useMemo(
    () =>
      adaptarArmadilhasParaCiclo(
        cadastro,
        leiturasAntigas,
        cicloHistorico,
        campanhaHistorica,
      ),
    [cadastro, leiturasAntigas, cicloHistorico, campanhaHistorica],
  );
  useEffect(() => {
    setMuted(muted);
  }, [muted]);
  useEffect(() => {
    const un = observarCampanha(() => setDados({ ...getDadosCampanhas() }));
    const on = () => {
      setOnline(navigator.onLine);
      void sincronizarCampanhas();
    };
    const local = onStorageUpdate(() => {
      setCadastro(getArmadilhas());
      setLeiturasAntigas(getLeituras());
    });
    void iniciarCampanhas().then(() => sincronizarCampanhas());
    // A leitura do cadastro não altera os registros das campanhas anteriores.
    void sincronizarDadosDoServidor().then(() => {
      setCadastro(getArmadilhas());
      setLeiturasAntigas(getLeituras());
    });
    const timer = setInterval(() => void sincronizarCampanhas(), 15000);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      un();
      local();
      clearInterval(timer);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  const pendentes = dados.fila.filter((q) => q.estado === "pendente").length,
    recusados = dados.fila.filter((q) => q.estado === "erro"),
    conflitos = recusados.length;
  const syncInfo = {
    isOnline: online && !dados.erro,
    syncInProgress: sincronizando,
    totalPendentes: pendentes,
    syncErrors: conflitos,
    recusados,
    online,
    erroSync: dados.erro,
    ultimaSync: dados.ultimaSync,
  };
  async function sync() {
    setSincronizando(true);
    try {
      await sincronizarCampanhas();
    } finally {
      setSincronizando(false);
    }
  }
  async function salvarLeitura(info) {
    const ponto = pontos.find(
      (p) =>
        p.id === info.armadilhaId &&
        normalizarPonto(p.numero) === normalizarPonto(info.numeroArmadilha),
    );
    if (!ponto)
      throw new Error("Selecione uma armadilha válida da campanha atual.");
    const codigo = String(info.numeroPalheta).trim().toUpperCase();
    const numero = normalizarPonto(ponto.numero);
    if (![numero + "A", numero + "B"].includes(codigo))
      throw new Error(`A palheta deve ser ${numero}A ou ${numero}B.`);
    const palheta = codigo.at(-1),
      s = estados.find((s) => s.ponto.id === ponto.id),
      anterior = palheta === "A" ? s.leituraA : s.leituraB;
    if (
      anterior &&
      !window.confirm(
        `Esta palheta já tem ${anterior.ovos} ovos registrados. Salvar uma recontagem, preservando a leitura anterior?`,
      )
    )
      throw new Error("Recontagem cancelada.");
    const item = await registrarLeituraCampanha(ponto, {
      palheta,
      ovos: info.ovos,
      laudoAuditoria: info.laudoAuditoria,
    });
    if (info.fotoPalhetaDataUrl) {
      const salva = await salvarFotoArmadilha(item.id, info.fotoPalhetaDataUrl);
      if (!salva)
        alert(
          "A leitura foi salva. Não foi possível guardar a foto; mantenha uma cópia da imagem.",
        );
    }
    return { ...item, numeroPalheta: codigo, positiva: item.ovos > 0 };
  }
  const modulo = path.slice(1) || "guia";
  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-white text-slate-900">
      {modulo !== "guia" && (
        <Header
          abaAtual={modulo}
          onMudarAba={(id) => navigate("/" + id)}
          totalArmadilhas={pontos.length}
          isMuted={muted}
          onToggleMute={() =>
            setMutedState((v) => {
              localStorage.setItem("ovitrampas_mudo", v ? "0" : "1");
              return !v;
            })
          }
          syncInfo={syncInfo}
          onForcarSync={sync}
        />
      )}
      {modulo !== "guia" && <AvisoAcessoEquipe />}
      {modulo !== "campo" && dados.erro && (
        <div
          className="px-4 py-2 text-xs bg-amber-50 text-amber-950 border-b border-amber-200"
          role="status"
        >
          {dados.erro}{" "}
          {pendentes > 0
            ? `${pendentes} registro(s) continuam salvos neste aparelho.`
            : ""}
        </div>
      )}
      {modulo !== "campo" && conflitos > 0 && (
        <div className="px-4 py-2 text-xs bg-red-50 text-red-900" role="alert">
          {conflitos} registro(s) precisam de conferência no administrador. O
          conteúdo foi preservado.
        </div>
      )}
      <main className="flex-1 min-h-0 overflow-hidden">
        {modulo === "guia" && (
          <GuiaScreen
            onNavegar={navigate}
            totalArmadilhas={pontos.length}
            campanha={campanha}
            syncInfo={syncInfo}
            onForcarSync={sync}
            isMuted={muted}
            onToggleMute={() => setMutedState(!muted)}
          />
        )}
        {modulo === "campo" && (
          <CampoUnificado
            campanha={campanha}
            pontos={pontos}
            eventos={atual.eventos}
            leituras={atual.leituras}
            muted={muted}
            onPosicao={setUserPos}
            syncInfo={syncInfo}
            onForcarSync={sync}
          />
        )}
        {modulo === "laboratorio" &&
          (campanha && laboratorioPontos.length ? (
            <LaboratorioScreen
              key={campanha.id}
              armadilhas={laboratorioPontos}
              campanhaAtiva={campanha.id}
              campanhaNova={campanha}
              leiturasCampanha={laboratorioLeituras}
              salvarLeituraCampanha={salvarLeitura}
            />
          ) : (
            <div className="ciclo-page">
              <div className="ciclo-wrap ciclo-empty">
                <h1 className="ciclo-title">
                  Aguardando a abertura do novo ciclo
                </h1>
                <p>O administrador precisa abrir a nova campanha.</p>
              </div>
            </div>
          ))}
        {modulo === "admin" && (
          <div className="h-full flex flex-col">
            <nav className="ciclo-adminnav" aria-label="Área do administrador">
              <button
                className={`ciclo-button ${abaAdmin === "campanha" ? "ciclo-primary" : ""}`}
                onClick={() => setAbaAdmin("campanha")}
              >
                Campanhas e campo
              </button>
              <button
                className={`ciclo-button ${abaAdmin === "historico" ? "ciclo-primary" : ""}`}
                onClick={() => setAbaAdmin("historico")}
              >
                Histórico e relatórios anteriores
              </button>
            </nav>
            <div className="flex-1 min-h-0">
              {abaAdmin === "campanha" ? (
                <AdminCampanha
                  pontos={pontos}
                  dados={dados}
                  campanha={selecionada}
                  snapshot={consultaSnapshot}
                  selecionada={selecionada?.id}
                  onSelecionar={setConsultaId}
                />
              ) : (
                <PainelAdminSimples
                  armadilhas={armadilhasHistoricas}
                  armadilhasBrutas={cadastro}
                  todasLeituras={leiturasAntigas}
                  campanhasNovas={dados.campanhas}
                  leiturasPorCampanha={leiturasPorCampanha}
                  pontosPorCampanha={pontosPorCampanha}
                  cicloAtivo={cicloHistorico}
                  onMudarCiclo={setCicloHistorico}
                  campanhaAtiva={campanhaHistorica}
                  onMudarCampanha={setCampanhaHistorica}
                  userPos={
                    userPos || { latitude: -21.9339, longitude: -42.6089 }
                  }
                  outrosAgentes={[]}
                  onAtualizarArmadilhas={() => setCadastro(getArmadilhas())}
                />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
