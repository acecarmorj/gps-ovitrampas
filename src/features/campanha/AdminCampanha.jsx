import { ResumoOperacional } from "./ResumoOperacional";
import React, { useState, useMemo } from "react";
import { estadoPonto, dataBrasil } from "../../lib/campanhaModelo";
import {
  abrirCampanha,
  encerrarCampanha,
  reconhecerConflito,
  carregarCampanha,
  confirmarEvento,
} from "../../lib/campanhaStore";
import { getAgente } from "../../lib/acessoEquipe";
import "./campanha.css";
export function AdminCampanha({
  pontos,
  dados,
  campanha,
  snapshot,
  onSelecionar,
  selecionada,
}) {
  const [nome, setNome] = useState("Novo ciclo de ovitrampas"),
    [inicio, setInicio] = useState(dataBrasil()),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [erro, setErro] = useState(""),
    [correcao, setCorrecao] = useState(""),
    [justificativa, setJustificativa] = useState(""),
    [motivoEncerramento, setMotivoEncerramento] = useState("");
  const estados = useMemo(
    () =>
      campanha
        ? pontos.map((p) =>
            estadoPonto(campanha, p, snapshot.eventos, snapshot.leituras),
          )
        : [],
    [campanha, pontos, snapshot],
  );
  const conflitos = dados.fila.filter((q) => q.estado === "erro");
  async function tarefa(fn, mensagem) {
    if (busy) return;
    setBusy(true);
    setErro("");
    setMsg("");
    try {
      await fn();
      setMsg(mensagem);
    } catch (e) {
      setErro(e.message);
    } finally {
      setBusy(false);
    }
  }
  function baixarCSV() {
    const cel = (v) => '"' + String(v ?? "").replaceAll('"', '""') + '"';
    const rows = [
      [
        "Campanha",
        "OV",
        "Rua",
        "Numero",
        "Bairro",
        "Quarteirao",
        "Instalacao A",
        "Troca A-B",
        "Retirada B",
        "Ovos A",
        "Ovos B",
        "Total ovos",
        "Vistorias",
      ],
      ...estados.map((s) => [
        campanha.nome,
        s.ponto.numero,
        s.ponto.rua,
        s.ponto.numeroImovel || s.ponto.numero_imovel || "",
        s.ponto.bairro,
        s.ponto.quarteirao,
        s.instalacao?.ocorridoEm,
        s.troca?.ocorridoEm,
        s.retirada?.ocorridoEm,
        s.ovosA,
        s.ovosB,
        s.ovosTotal,
        s.visitas.length,
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(
        ["\ufeff" + rows.map((r) => r.map(cel).join(";")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `ovitrampas_${campanha.id}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="ciclo-page">
      <div className="ciclo-wrap">
        <div className="ciclo-eyebrow">Coordenação</div>
        <h1 className="ciclo-title">Coordenação de ovitrampas</h1>

        {msg && (
          <div
            role="status"
            className="ciclo-info"
            style={{ background: "#e4f4e9" }}
          >
            {msg}
          </div>
        )}
        {erro && (
          <div role="alert" className="ciclo-info ciclo-error">
            {erro}
          </div>
        )}
        {!dados.campanhas.some((c) => c.ativa) && (
          <form
            className="ciclo-card"
            onSubmit={(e) => {
              e.preventDefault();
              void tarefa(
                () => abrirCampanha({ nome, inicio }),
                "Campanha aberta. Os agentes já podem sincronizar o aplicativo.",
              );
            }}
          >
            <h2 style={{ fontWeight: 800, fontSize: 19 }}>Abrir novo ciclo</h2>
            <label className="ciclo-label" htmlFor="nome-campanha">
              Nome da campanha
            </label>
            <input
              id="nome-campanha"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              maxLength={100}
              style={{ width: "100%" }}
            />
            <label className="ciclo-label" htmlFor="inicio-campanha">
              Data de início
            </label>
            <input
              type="date"
              id="inicio-campanha"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
              required
            />
            <p className="ciclo-info">
              Prazo: <strong>5 dias após cada instalação ou troca</strong>. A
              data efetiva é o dia zero; o app calcula a próxima visita de cada
              armadilha.
            </p>
            <button
              className="ciclo-button ciclo-primary"
              disabled={busy || !navigator.onLine || !getAgente()}
            >
              Abrir campanha com os 56 pontos
            </button>
          </form>
        )}
        {dados.campanhas.length > 0 && (
          <section className="ciclo-card">
            <label className="ciclo-label" htmlFor="campanha-admin">
              Campanha para consulta
            </label>
            <select
              id="campanha-admin"
              value={selecionada || campanha?.id || ""}
              onChange={(e) => {
                onSelecionar(e.target.value);
                void tarefa(
                  () => carregarCampanha(e.target.value),
                  "Campanha carregada.",
                );
              }}
            >
              {dados.campanhas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} · {c.ativa ? "em andamento" : "encerrada"}
                </option>
              ))}
            </select>
          </section>
        )}
        {campanha && (
          <>
            <ResumoOperacional key={campanha.id} estados={estados} campanha={campanha} snapshot={snapshot} baixarCSV={baixarCSV}/>
            <details className="admin-gestao"><summary>Gestão e auditoria da campanha</summary>
            {campanha.ativa && (
              <section className="ciclo-card">
                <h2 style={{ fontWeight: 800, fontSize: 19 }}>
                  Corrigir uma confirmação de campo
                </h2>
                <p className="ciclo-muted">
                  Anula a última confirmação, mantendo o registro original e o
                  motivo na auditoria. Etapas com leitura de laboratório ou
                  vistoria vinculada são protegidas.
                </p>
                <label className="ciclo-label" htmlFor="corrigir-ponto">
                  Armadilha
                </label>
                <select
                  id="corrigir-ponto"
                  value={correcao}
                  onChange={(e) => setCorrecao(e.target.value)}
                >
                  <option value="">Selecione</option>
                  {estados
                    .filter((s) => s.ultima)
                    .map((s) => (
                      <option value={s.ponto.id} key={s.ponto.id}>
                        OV-{s.ponto.numero} · {s.ultima.tipo}
                      </option>
                    ))}
                </select>
                <label className="ciclo-label" htmlFor="motivo-correcao">
                  Motivo da correção
                </label>
                <textarea
                  id="motivo-correcao"
                  value={justificativa}
                  onChange={(e) => setJustificativa(e.target.value)}
                  minLength={10}
                  style={{ width: "100%" }}
                />
                <button
                  className="ciclo-button"
                  disabled={
                    busy || !correcao || justificativa.trim().length < 10
                  }
                  onClick={() => {
                    const s = estados.find((s) => s.ponto.id === correcao);
                    if (
                      window.confirm(
                        `Anular a última confirmação da OV-${s.ponto.numero}? O motivo ficará registrado.`,
                      )
                    )
                      void tarefa(
                        () =>
                          confirmarEvento(s.ponto, "corrigir", {
                            eventoId: s.ultima.id,
                            justificativa,
                          }),
                        "Correção salva com histórico preservado.",
                      );
                  }}
                >
                  Anular última confirmação
                </button>
              </section>
            )}
            {estados.length > 0 && campanha.ativa && (
              <section className="ciclo-card">
                <h2 style={{ fontWeight: 800 }}>Encerramento da campanha</h2>
                <p className="ciclo-muted">
                  Depois das retiradas, leituras e vistorias, encerre para
                  permitir a abertura da próxima campanha. Os dados continuam
                  disponíveis aqui.
                </p>
                <button
                  className="ciclo-button"
                  disabled={
                    busy ||
                    !navigator.onLine ||
                    estados.some((s) => !s.vistoriaLiberada)
                  }
                  onClick={() => {
                    if (
                      window.confirm(
                        "Encerrar esta campanha? Os agentes deixarão de registrar novas visitas nela.",
                      )
                    )
                      void tarefa(
                        () => encerrarCampanha(campanha.id),
                        "Campanha encerrada e preservada para consulta.",
                      );
                  }}
                >
                  Encerrar campanha
                </button>
              </section>
            )}
            {campanha.ativa && (
              <section className="ciclo-card">
                <h2 style={{ fontWeight: 800 }}>
                  Encerrar sem completar (teste ou ciclo interrompido)
                </h2>
                <p className="ciclo-muted">
                  Use para uma campanha de teste ou interrompida. Libera a
                  abertura da campanha oficial. Todos os registros continuam
                  guardados e visíveis aqui, junto com o motivo. Não é possível
                  reabrir a campanha depois.
                </p>
                <label className="ciclo-label" htmlFor="motivo-encerramento">
                  Motivo do encerramento
                </label>
                <textarea
                  id="motivo-encerramento"
                  value={motivoEncerramento}
                  onChange={(e) => setMotivoEncerramento(e.target.value)}
                  placeholder="Ex.: campanha de teste dos tablets"
                  maxLength={300}
                  style={{ width: "100%" }}
                />
                <button
                  className="ciclo-button"
                  disabled={
                    busy ||
                    !navigator.onLine ||
                    !getAgente() ||
                    motivoEncerramento.trim().length < 10
                  }
                  onClick={() => {
                    const abertos = estados.filter(
                      (s) => !s.vistoriaLiberada,
                    ).length;
                    if (
                      window.confirm(
                        `Encerrar "${campanha.nome}" sem completar? ${abertos} de ${estados.length} armadilhas ainda não estão concluídas. Os dados serão preservados, mas os agentes não poderão mais registrar nela.`,
                      )
                    )
                      void tarefa(async () => {
                        await encerrarCampanha(campanha.id, {
                          motivo: motivoEncerramento.trim(),
                        });
                        setMotivoEncerramento("");
                      }, "Campanha encerrada e preservada para consulta.");
                  }}
                >
                  Encerrar sem completar
                </button>
              </section>
            )}
            {!campanha.ativa && campanha.encerramentoMotivo && (
              <section className="ciclo-card">
                <h2 style={{ fontWeight: 800 }}>
                  Encerrada sem completar
                </h2>
                <p className="ciclo-muted">
                  {campanha.encerradaPor ? campanha.encerradaPor + " · " : ""}
                  {campanha.encerradaEm
                    ? new Date(campanha.encerradaEm).toLocaleString("pt-BR") +
                      " · "
                    : ""}
                  {campanha.encerramentoMotivo}
                </p>
              </section>
            )}
            <section className="ciclo-card">
              <h2 style={{ fontWeight: 800 }}>
                Últimos registros e ocorrências
              </h2>
              {[...snapshot.eventos]
                .sort((a, b) => b.ocorridoEm.localeCompare(a.ocorridoEm))
                .slice(0, 50)
                .map((e) => (
                  <div className="ciclo-step" key={e.id}>
                    <span>
                      <strong>
                        OV-{pontos.find((p) => p.id === e.armadilhaId)?.numero}{" "}
                        · {e.tipo}
                      </strong>
                      <small
                        className="ciclo-muted"
                        style={{ display: "block" }}
                      >
                        {new Date(e.ocorridoEm).toLocaleString("pt-BR")} ·{" "}
                        {e.dados.justificativa
                          ? " · " + e.dados.justificativa
                          : ""}
                        {e.dados.novoEndereco
                          ? ` · Novo endereço: ${e.dados.novoEndereco.rua}, ${e.dados.novoEndereco.numeroImovel} (${e.dados.novoEndereco.moradorNome})`
                          : ""}
                        {e.dados.ocorrencia ? " · " + e.dados.ocorrencia : ""}
                        {e.tipo === "vistoria"
                          ? " · " + e.dados.imovel + " · " + e.dados.resultado
                          : ""}
                      </small>
                    </span>
                  </div>
                ))}
            </section>
            </details>
          </>
        )}
        {conflitos.length > 0 && (
          <section className="ciclo-card ciclo-error">
            <h2 style={{ fontWeight: 800 }}>
              Registros deste aparelho que precisam de conferência
            </h2>
            <p className="ciclo-muted">
              Confira o estado recebido da central. Reconhecer o conflito
              preserva o registro na auditoria local e libera uma nova tentativa
              correta.
            </p>
            {conflitos.map((q) => (
              <div className="ciclo-card" key={q.item.id}>
                <strong>
                  OV-{pontos.find((p) => p.id === q.item.armadilhaId)?.numero} ·{" "}
                  {q.item.tipo || "leitura"}
                </strong>
                <p>{q.erro}</p>
                <button
                  className="ciclo-button"
                  onClick={() =>
                    void tarefa(
                      () => reconhecerConflito(q.item.id),
                      "Conflito conferido. O registro original foi preservado.",
                    )
                  }
                >
                  Conferi com a central
                </button>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
