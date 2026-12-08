import React, { useMemo, useState, useRef } from "react";
import { filaPalhetas } from "../../lib/eggReview";
import { getAgente, temAcessoEquipe } from "../../lib/acessoEquipe";
import { AssistenteContadorOvos } from "./AssistenteContadorOvos";
import { IdentificadorEspecies } from "./IdentificadorEspecies";
import { FotosSalvasScreen } from "./FotosSalvasScreen";
import "./laboratorio-tablet.css";
export function LaboratorioFila({
  armadilhas = [],
  campanhaNova,
  leiturasCampanha = [],
  salvarLeituraCampanha,
  onLeituraConcluida,
}) {
  const [id, setId] = useState(""),
    [ovos, setOvos] = useState(""),
    [foto, setFoto] = useState(null),
    [laudo, setLaudo] = useState(null),
    [conferida, setConferida] = useState(false),
    [salvas, setSalvas] = useState([]),
    [busca, setBusca] = useState(""),
    [mostrarLidas, setMostrarLidas] = useState(false),
    [contador, setContador] = useState(false),
    [fotos, setFotos] = useState(false),
    [especies, setEspecies] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [erro, setErro] = useState("");
  const lock = useRef(false);
  const fila = useMemo(
    () =>
      filaPalhetas(armadilhas, leiturasCampanha).map((p) => ({
        ...p,
        lida: p.lida || salvas.includes(p.id),
      })),
    [armadilhas, leiturasCampanha, salvas],
  );
  const alvo = fila.find((p) => p.id === id),
    pendentes = fila.filter((p) => !p.lida),
    visiveis = fila.filter(
      (p) =>
        (mostrarLidas || !p.lida) &&
        `${p.armadilha.numero} ${p.codigo}`
          .toLowerCase()
          .includes(busca.toLowerCase()),
    );
  function escolher(p) {
    if (
      (ovos !== "" || foto) &&
      id !== p.id &&
      !window.confirm(
        "Trocar de palheta e descartar esta contagem ainda não salva?",
      )
    )
      return;
    setId(p.id);
    setOvos("");
    setFoto(null);
    setLaudo(null);
    setConferida(false);
    setErro("");
  }
  async function salvar(proxima) {
    if (lock.current || !alvo) return;
    setErro("");
    if (!temAcessoEquipe() || !getAgente()) {
      setErro("Entre com seu nome e a senha da equipe.");
      return;
    }
    const qtd = Number(ovos);
    if (ovos === "" || !Number.isSafeInteger(qtd) || qtd < 0 || !conferida) {
      setErro(
        "Confira e informe uma contagem inteira, inclusive para zero ovos.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const nova = await salvarLeituraCampanha({
        armadilhaId: alvo.armadilha.id,
        numeroArmadilha: alvo.armadilha.numero,
        numeroPalheta: alvo.codigo,
        ovos: qtd,
        tecnicoNome: getAgente(),
        fotoPalhetaDataUrl: foto,
        laudoAuditoria: laudo
          ? { ...laudo, final: qtd }
          : { metodo: "contagem-direta-conferida", final: qtd, revisada: true },
      });
      setSalvas((v) => [...v, alvo.id]);
      setMsg(
        `Leitura salva! OV-${alvo.armadilha.numero} · ${alvo.palheta}: ${qtd} ovos.`,
      );
      setOvos("");
      setFoto(null);
      setLaudo(null);
      setConferida(false);
      const next = proxima ? pendentes.find((p) => p.id !== id) : null;
      setId(next?.id || "");
      onLeituraConcluida?.(nova);
    } catch (e) {
      setErro(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="lab-page">
      <div className="lab-wrap">
        <div className="lab-row">
          <div>
            <p className="lab-help">Laboratório · {campanhaNova.nome}</p>
            <h1 className="lab-heading">Conferir, contar e seguir.</h1>
            <p className="lab-help">
              {pendentes.length} palhetas aguardando leitura ·{" "}
              {fila.filter((p) => p.lida).length} já lidas
            </p>
          </div>
          <details>
            <summary className="lab-button">Outras ferramentas</summary>
            <div className="lab-tools">
              <button className="lab-button" onClick={() => setFotos(true)}>
                Fotos deste ciclo
              </button>
              <button
                className="lab-button"
                onClick={() => setEspecies((v) => !v)}
              >
                Identificar espécie
              </button>
            </div>
          </details>
        </div>
        {msg && (
          <div className="lab-success" role="status">
            {msg}
          </div>
        )}
        {erro && (
          <div className="lab-warning" role="alert">
            {erro}
          </div>
        )}
        {especies ? (
          <section className="lab-panel">
            <button className="lab-button" onClick={() => setEspecies(false)}>
              Voltar à contagem
            </button>
            <IdentificadorEspecies />
          </section>
        ) : (
          <div className="lab-workflow">
            <section className="lab-panel">
              <h2 style={{ fontWeight: 800, fontSize: 19 }}>
                1. Escolha a palheta
              </h2>
              <p className="lab-help">
                Palhetas desta campanha (indica quando o campo ainda não confirmou o recolhimento).
              </p>
              <label className="lab-label" htmlFor="buscar-palheta">
                Buscar número da OV
              </label>
              <input
                className="lab-input"
                id="buscar-palheta"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                inputMode="numeric"
                placeholder="Ex.: 01"
                style={{ width: "100%", fontSize: 17 }}
              />
              <label
                className="lab-help"
                style={{ display: "block", margin: "15px 0" }}
              >
                <input
                  type="checkbox"
                  checked={mostrarLidas}
                  onChange={(e) => setMostrarLidas(e.target.checked)}
                />
                Mostrar também as já lidas
              </label>
              <div className="lab-grid">
                {visiveis.map((p) => (
                  <button
                    className="lab-button lab-point"
                    key={p.id}
                    aria-pressed={id === p.id}
                    disabled={busy}
                    onClick={() => escolher(p)}
                  >
                    <strong style={{ display: "block" }}>
                      OV-{p.armadilha.numero} · {p.palheta}
                    </strong>
                    <small>
                      {p.codigo} ·{" "}
                      {p.lida ? "Já lida · recontar" : "Aguardando leitura"}
                      {!p.emCampo && " · campo ainda não confirmou"}
                    </small>
                  </button>
                ))}
              </div>
              {!visiveis.length && (
                <p className="lab-empty lab-help">
                  {pendentes.length
                    ? "Nenhuma palheta corresponde à busca."
                    : "Todas as palhetas disponíveis foram lidas."}
                </p>
              )}
            </section>
            <section className="lab-panel">
              {alvo ? (
                <>
                  <div className="lab-row">
                    <h2 style={{ fontSize: 24, fontWeight: 850 }}>
                      OV-{alvo.armadilha.numero} · Palheta {alvo.palheta}
                    </h2>
                    <span className="lab-help">{alvo.codigo}</span>
                  </div>
                  <p className="lab-help">{alvo.armadilha.bairro}</p>
                  {alvo.lida && (
                    <p className="lab-warning">
                      Recontagem: a leitura anterior será preservada.
                    </p>
                  )}
                  <h3 className="lab-label">2. Conte e confira</h3>
                  <button
                    className="lab-button lab-primary"
                    style={{ width: "100%" }}
                    disabled={busy}
                    onClick={() => setContador(true)}
                  >
                    Contar ovos por foto
                  </button>
                  {foto && (
                    <img
                      className="lab-preview"
                      src={foto}
                      alt={`Palheta ${alvo.codigo} conferida`}
                    />
                  )}
                  <label className="lab-label" htmlFor="ovos-revisados">
                    Quantidade de ovos — contagem da lupa ou foto revisada
                  </label>
                  <div className="lab-row">
                    <input
                      className="lab-input"
                      id="ovos-revisados"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      placeholder="Informe a contagem"
                      value={ovos}
                      disabled={busy}
                      style={{ flex: 1, minWidth: 100 }}
                      onChange={(e) => {
                        setOvos(e.target.value);
                        setConferida(false);
                        if (laudo)
                          setLaudo({ ...laudo, ajustePosterior: true });
                      }}
                    />
                    <button
                      className="lab-button"
                      disabled={busy}
                      onClick={() => {
                        setOvos("0");
                        setConferida(false);
                      }}
                    >
                      Negativa · 0
                    </button>
                  </div>
                  <label
                    className="lab-help"
                    style={{ display: "block", marginTop: 20 }}
                  >
                    <input
                      type="checkbox"
                      checked={conferida}
                      disabled={busy || ovos === ""}
                      onChange={(e) => setConferida(e.target.checked)}
                    />
                    Conferi a identificação da palheta e a contagem.
                  </label>
                  <h3 className="lab-label">3. Salve a leitura</h3>
                  <button
                    className="lab-button lab-primary"
                    style={{ width: "100%", marginBottom: 10 }}
                    disabled={busy || !conferida || ovos === ""}
                    onClick={() => void salvar(true)}
                  >
                    {busy ? "Salvando…" : "Salvar e abrir a próxima palheta"}
                  </button>
                  <button
                    className="lab-button"
                    style={{ width: "100%" }}
                    disabled={busy || !conferida || ovos === ""}
                    onClick={() => void salvar(false)}
                  >
                    Salvar leitura
                  </button>
                </>
              ) : (
                <div className="lab-empty">
                  <h2 className="lab-heading">Selecione uma palheta na fila</h2>
                  <p className="lab-help">
                    A identificação será preenchida automaticamente. Você pode
                    usar a foto ou informar a contagem da lupa.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
        {contador && alvo && (
          <AssistenteContadorOvos
            fotoInicial={foto}
            onFechar={() => setContador(false)}
            onConfirmar={(q, f, _markers, l) => {
              setOvos(String(q));
              setFoto(f);
              setLaudo(l);
              setConferida(true);
              setContador(false);
            }}
          />
        )}
        {fotos && (
          <FotosSalvasScreen
            leituras={leiturasCampanha}
            onFechar={() => setFotos(false)}
          />
        )}
      </div>
    </div>
  );
}
