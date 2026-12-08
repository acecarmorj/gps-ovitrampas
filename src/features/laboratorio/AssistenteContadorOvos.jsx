import React, { useState, useRef, useEffect } from "react";
import { analyzeEggImage } from "../../lib/eggCounter";
import {
  avaliarCalibracao,
  detectarMarcacoesColoridas,
  classificarCandidatos,
  mesclarSugestoesIA,
  resumoRevisao,
} from "../../lib/eggReview";
import { localizarOvosComGemini } from "../../lib/geminiEggAuditor";
import { ModalConfigChaveGemini } from "./ModalConfigChaveGemini";
import "./laboratorio-tablet.css";
const abrir = (url) =>
  new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Não foi possível abrir a foto."));
    i.src = url;
  });
function reduzir(img, max) {
  const c = document.createElement("canvas"),
    scale = Math.min(1, max / img.width, max / img.height);
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export function AssistenteContadorOvos({
  fotoInicial = null,
  onConfirmar,
  onFechar,
}) {
  const [foto, setFoto] = useState(null),
    [markers, setMarkers] = useState([]),
    [descartados, setDescartados] = useState([]),
    [refs, setRefs] = useState([]),
    [roi, setRoi] = useState(null),
    [modo, setModo] = useState("revisar"),
    [inicio, setInicio] = useState(null),
    [grupoAtivo, setGrupoAtivo] = useState(null),
    [zoom, setZoom] = useState(1),
    [sens, setSens] = useState(45),
    [busy, setBusy] = useState(false),
    [erro, setErro] = useState(""),
    [aviso, setAviso] = useState(""),
    [selecionado, setSelecionado] = useState(null),
    [revisada, setRevisada] = useState(false),
    [showExcluded, setShowExcluded] = useState(false),
    [iaInfo, setIaInfo] = useState(null),
    [chave, setChave] = useState(false),
    [historico, setHistorico] = useState([]),
    [fit, setFit] = useState(1);
  const base = useRef(null),
    fonte = useRef(null),
    canvas = useRef(null),
    scroll = useRef(null),
    galeria = useRef(null),
    camera = useRef(null),
    pointer = useRef(null),
    geracao = useRef(0),
    state = useRef();
  state.current = { markers, refs, roi };
  const resumo = resumoRevisao(markers);
  const atual = markers.find((m) => m.id === selecionado);
  const tamanho = refs.length
    ? [...refs].sort((a, b) => a - b)[Math.floor(refs.length / 2)]
    : null;
  useEffect(() => {
    if (fotoInicial) void carregar(fotoInicial);
    return () => {
      geracao.current++;
    };
  }, []);
  useEffect(() => {
    if (!scroll.current) return;
    const obs = new ResizeObserver(() => {
      if (base.current)
        setFit(
          Math.min(1, (scroll.current.clientWidth - 24) / base.current.width),
        );
    });
    obs.observe(scroll.current);
    return () => obs.disconnect();
  }, [foto]);
  function editar(next) {
    setHistorico((h) => [
      ...h.slice(-19),
      { markers, descartados, grupoAtivo },
    ]);
    setMarkers(next);
    setRevisada(false);
  }
  async function carregar(url) {
    const token = ++geracao.current;
    setBusy(true);
    setErro("");
    try {
      const img = await abrir(url);
      if (token !== geracao.current) return;
      fonte.current = reduzir(img, 2400);
      base.current = reduzir(img, 1200);
      setFoto(base.current.toDataURL("image/jpeg", 0.92));
      setRefs([]);
      setGrupoAtivo(null);
      setRoi(null);
      setZoom(1);
      setInicio(null);
      setIaInfo(null);
      setHistorico([]);
      setSelecionado(null);
      setModo("revisar");
      analisar({ referencias: [], recorte: null, anteriores: [] });
    } catch (e) {
      setErro(e.message);
    } finally {
      if (token === geracao.current) setBusy(false);
    }
  }
  function analisar({
    referencias = state.current.refs,
    recorte = state.current.roi,
    anteriores = state.current.markers,
  } = {}) {
    if (!base.current) return;
    const c = base.current,
      r = { x: 0, y: 0, w: c.width, h: c.height };
    const image = c
      .getContext("2d", { willReadFrequently: true })
      .getImageData(r.x, r.y, r.w, r.h);
    const calibracao = avaliarCalibracao(referencias);
    const result = analyzeEggImage(
      image.data,
      image.width,
      image.height,
      sens,
      { comprimentoReferencia: calibracao.comprimento, revisarGrupos: true },
    );
    const anotada = detectarMarcacoesColoridas(image.data);
    const candidates = result.candidates.map((m) => ({
      ...m,
      x: m.x + r.x,
      y: m.y + r.y,
      bbox: {
        minX: m.bbox.minX + r.x,
        maxX: m.bbox.maxX + r.x,
        minY: m.bbox.minY + r.y,
        maxY: m.bbox.maxY + r.y,
      },
    }));
    const semManuaisDuplicados = candidates.filter(
      (c) =>
        !anteriores.some(
          (m) =>
            (m.source === "manual" && Math.hypot(m.x - c.x, m.y - c.y) < 3) ||
            (m.separadoEmGrupo &&
              c.x >= m.bbox.minX &&
              c.x <= m.bbox.maxX &&
              c.y >= m.bbox.minY &&
              c.y <= m.bbox.maxY),
        ),
    );
    const review = classificarCandidatos(semManuaisDuplicados, {
      referencias,
      roi: recorte,
    });
    const todos = [...review.markers, ...review.descartados].map((orig) => {
      const m =
        anotada && orig.status === "included"
          ? {
              ...orig,
              status: "pending",
              motivo:
                "Imagem já contém marcações coloridas; confira com a foto original",
            }
          : orig;
      const prev = anteriores.find(
        (p) =>
          p.revisado &&
          p.source !== "manual" &&
          Math.hypot(p.x - m.x, p.y - m.y) < 3,
      );
      return prev ? { ...m, status: prev.status, revisado: true } : m;
    });
    const manuais = anteriores.filter(
      (m) =>
        (m.source === "manual" || m.separadoEmGrupo) &&
        (!recorte ||
          (m.x >= recorte.x &&
            m.x <= recorte.x + recorte.w &&
            m.y >= recorte.y &&
            m.y <= recorte.y + recorte.h)),
    );
    setMarkers([
      ...todos.filter((m) => m.status !== "excluded" || m.revisado),
      ...manuais,
    ]);
    setDescartados(todos.filter((m) => m.status === "excluded" && !m.revisado));
    setRevisada(false);
    setIaInfo(null);
    let minimo = 255,
      maximo = 0;
    for (let i = 0; i < image.data.length; i += 16) {
      const v = (image.data[i] + image.data[i + 1] + image.data[i + 2]) / 3;
      minimo = Math.min(minimo, v);
      maximo = Math.max(maximo, v);
    }
    setAviso(
      [
        result.warning,
        calibracao.aviso,
        anotada
          ? "Esta imagem contém marcações coloridas. Para contar novamente, prefira a foto original, sem círculos nem interface do aplicativo. Os números exibidos numa captura não validam a contagem."
          : null,
        maximo - minimo < 20
          ? "Pouca variação de imagem: confira foco e iluminação. Ausência de detecção não confirma uma palheta negativa."
          : null,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  useEffect(() => {
    const c = canvas.current,
      b = base.current;
    if (!c || !b) return;
    c.width = b.width;
    c.height = b.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(b, 0, 0);
    const escala = fit * zoom;
    [...markers, ...(showExcluded ? descartados : [])].forEach((m) => {
      if (m.status === "excluded" && !showExcluded) return;
      ctx.strokeStyle =
        m.id === selecionado
          ? "#fff"
          : m.status === "pending"
            ? "#ffb72d"
            : m.status === "excluded"
              ? "#a7a7a7"
              : "#35e3b2";
      ctx.lineWidth = (m.id === selecionado ? 3 : 1.5) / escala;
      ctx.beginPath();
      ctx.arc(m.x, m.y, Math.max(3 / escala, m.radius || 4), 0, Math.PI * 2);
      ctx.stroke();
    });
    if (roi) {
      ctx.strokeStyle = "#3cb9ff";
      ctx.lineWidth = 2 / escala;
      ctx.strokeRect(roi.x, roi.y, roi.w, roi.h);
    }
    if (inicio) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(inicio.x, inicio.y, 4 / escala, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [
    markers,
    descartados,
    showExcluded,
    selecionado,
    roi,
    inicio,
    fit,
    zoom,
    foto,
  ]);
  useEffect(() => {
    const m = markers.find((m) => m.id === selecionado);
    if (m && scroll.current) {
      scroll.current.scrollLeft =
        m.x * fit * zoom - scroll.current.clientWidth / 2;
      scroll.current.scrollTop =
        m.y * fit * zoom - scroll.current.clientHeight / 2;
    }
  }, [selecionado, zoom]);
  function toque(e) {
    const start = pointer.current;
    pointer.current = null;
    if (
      busy ||
      !base.current ||
      !start ||
      Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10
    )
      return;
    const rect = canvas.current.getBoundingClientRect(),
      x = ((e.clientX - rect.left) / rect.width) * base.current.width,
      y = ((e.clientY - rect.top) / rect.height) * base.current.height;
    if (modo === "calibrar" || modo === "recortar" || modo === "grupo") {
      if (!inicio) {
        setInicio({ x, y });
        return;
      }
      if (modo === "calibrar") {
        const len = Math.hypot(x - inicio.x, y - inicio.y);
        if (len < 6) {
          setErro("Amplie a foto e marque as duas pontas de um ovo nítido.");
          setInicio(null);
          return;
        }
        const novas = [...refs, len].slice(-5);
        setRefs(novas);
        analisar({ referencias: novas });
        if (novas.length >= 3) setModo("revisar");
      } else {
        const r = {
          x: Math.floor(Math.min(x, inicio.x)),
          y: Math.floor(Math.min(y, inicio.y)),
          w: Math.floor(Math.abs(x - inicio.x)),
          h: Math.floor(Math.abs(y - inicio.y)),
        };
        if (r.w < 20 || r.h < 20) {
          setErro("Selecione uma área maior da palheta.");
          setInicio(null);
          return;
        }
        if (modo === "grupo") {
          separarGrupo({
            id: crypto.randomUUID(),
            x: r.x + r.w / 2,
            y: r.y + r.h / 2,
            bbox: { minX: r.x, maxX: r.x + r.w, minY: r.y, maxY: r.y + r.h },
            source: "manual-group",
            aglomerado: true,
            status: "pending",
          });
          setInicio(null);
          return;
        }
        setRoi(r);
        analisar({ recorte: r });
        setModo("revisar");
      }
      setInicio(null);
      setErro("");
      return;
    }
    let near = null,
      dist = 20 / (fit * zoom);
    for (const m of [...markers, ...(showExcluded ? descartados : [])]) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < dist) {
        near = m;
        dist = d;
      }
    }
    if (modo === "adicionar") {
      if (grupoAtivo) {
        const b = grupoAtivo.bbox;
        if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) {
          setErro("Marque os ovos dentro do grupo selecionado.");
          return;
        }
      }

      editar([
        ...markers,
        {
          id: crypto.randomUUID(),
          x,
          y,
          radius: tamanho ? tamanho / 2 : 6,
          source: "manual",
          grupoId: grupoAtivo?.id || null,
          status: "included",
          revisado: true,
        },
      ]);
      return;
    }
    if (near) {
      setSelecionado(near.id);
      if (modo === "remover") decidir(near, "excluded");
    }
  }
  function decidir(m, status) {
    if (!m) return;
    const next = markers.some((v) => v.id === m.id)
      ? markers.map((v) =>
          v.id === m.id ? { ...v, status, revisado: true } : v,
        )
      : [...markers, { ...m, status, revisado: true }];
    editar(next);
    setDescartados((v) => v.filter((p) => p.id !== m.id));
    setSelecionado(
      next.find((v) => v.status === "pending" && v.id !== m.id)?.id || null,
    );
  }
  function separarGrupo(m) {
    if (!m?.bbox) return;
    const originals = markers.some((v) => v.id === m.id)
      ? markers
      : [...markers, m];
    editar(
      originals.map((v) => {
        const dentro =
          v.x >= m.bbox.minX &&
          v.x <= m.bbox.maxX &&
          v.y >= m.bbox.minY &&
          v.y <= m.bbox.maxY;
        return v.id === m.id
          ? { ...v, status: "excluded", revisado: true, separadoEmGrupo: true }
          : dentro
            ? {
                ...v,
                status: "excluded",
                revisado: true,
                substituidoPorGrupo: m.id,
              }
            : v;
      }),
    );
    const b = m.bbox,
      margin = Math.max(3, (tamanho || 14) * 0.2);
    setGrupoAtivo({
      id: m.id,
      bbox: {
        minX: Math.max(0, b.minX - margin),
        maxX: Math.min(base.current.width, b.maxX + margin),
        minY: Math.max(0, b.minY - margin),
        maxY: Math.min(base.current.height, b.maxY + margin),
      },
    });
    setModo("adicionar");
    setZoom(
      Math.max(
        zoom,
        Math.min(6, 160 / Math.max(1, b.maxY - b.minY, b.maxX - b.minX)),
      ),
    );
    setSelecionado(m.id);
    setInicio(null);
  }
  async function conferirIA() {
    if (!fonte.current) return;
    setBusy(true);
    setErro("");
    const token = geracao.current;
    try {
      const f = fonte.current;
      let image = f.toDataURL("image/jpeg", 0.92);
      const r = roi || {
        x: 0,
        y: 0,
        w: base.current.width,
        h: base.current.height,
      };
      if (roi) {
        const ratio = f.width / base.current.width,
          c = document.createElement("canvas");
        c.width = Math.round(r.w * ratio);
        c.height = Math.round(r.h * ratio);
        c.getContext("2d").drawImage(
          f,
          r.x * ratio,
          r.y * ratio,
          r.w * ratio,
          r.h * ratio,
          0,
          0,
          c.width,
          c.height,
        );
        image = c.toDataURL("image/jpeg", 0.92);
      }
      const result = await localizarOvosComGemini(
        image,
        { largura: r.w, altura: r.h },
        (n, t) => setIaInfo(`Conferindo quadro ${n}/${t}`),
      );
      if (token !== geracao.current) return;
      const points = result.pontos.map((p) => ({
        ...p,
        x: p.x + r.x,
        y: p.y + r.y,
      }));
      editar(mesclarSugestoesIA(state.current.markers, points, tamanho || 14));
      setIaInfo(
        "Divergências foram separadas para sua revisão. A IA não acrescenta ovos ao total por conta própria.",
      );
    } catch (e) {
      setErro(e.message);
      setIaInfo(null);
    } finally {
      if (token === geracao.current) setBusy(false);
    }
  }
  function concluir() {
    if (!revisada || resumo.pendentes || busy || grupoAtivo) return;
    const incluidos = markers.filter((m) => m.status === "included");
    onConfirmar?.(incluidos.length, foto, incluidos, {
      metodo: "revisao-assistida-v3-zoom",
      gruposRevisados: markers
        .filter((m) => m.separadoEmGrupo)
        .map((m) => ({
          id: m.id,
          x: m.x,
          y: m.y,
          ovos: incluidos.filter((v) => v.grupoId === m.id).length,
        })),
      final: incluidos.length,
      referenciasPx: refs,
      marcacoes: incluidos.map(({ x, y, source, grupoId }) => ({
        x,
        y,
        source,
        grupoId,
      })),
      exclusoesRevisadas: markers
        .filter((m) => m.status === "excluded" && m.revisado)
        .map(({ x, y }) => ({ x, y })),
      recorte: roi,
      sensibilidade: sens,
      revisada: true,
      descartadosPequenos: descartados.length,
      excluidosManualmente: markers.filter(
        (m) => m.status === "excluded" && m.revisado,
      ).length,
      manuais: incluidos.filter((m) => m.source === "manual").length,
      ia: iaInfo ? { conferencia: true } : null,
    });
  }
  const selecionadoMarker =
    atual || descartados.find((m) => m.id === selecionado);
  return (
    <div
      className="lab-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Conferir ovos na fotografia"
    >
      <header className="lab-row">
        <div>
          <strong style={{ fontSize: 19 }}>Conferir ovos</strong>
          <div className="lab-help">
            {foto
              ? `${resumo.total} no total provisório · ${resumo.pendentes} para revisar`
              : "Fotografe ou escolha uma imagem da palheta"}
          </div>
        </div>
        <button className="lab-button" onClick={onFechar}>
          Fechar
        </button>
      </header>
      <div className="lab-review-body">
        <div className="lab-photo" ref={scroll}>
          {foto ? (
            <canvas
              ref={canvas}
              style={{
                width: base.current ? base.current.width * fit * zoom : 0,
                height: base.current ? base.current.height * fit * zoom : 0,
              }}
              onPointerDown={(e) =>
                (pointer.current = { x: e.clientX, y: e.clientY })
              }
              onPointerUp={toque}
              onPointerCancel={() => (pointer.current = null)}
            />
          ) : (
            <div style={{ color: "white", padding: 25 }}>
              <h2 style={{ fontSize: 25 }}>Uma foto nítida da palheta</h2>
              <p>Use iluminação uniforme. Aproxime sem perder o foco.</p>
            </div>
          )}
        </div>
        <aside className="lab-controls">
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                const r = new FileReader();
                r.onload = () => void carregar(r.result);
                r.readAsDataURL(f);
              }
              e.target.value = "";
            }}
          />
          <input
            ref={galeria}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                const r = new FileReader();
                r.onload = () => void carregar(r.result);
                r.readAsDataURL(f);
              }
              e.target.value = "";
            }}
          />
          {!foto ? (
            <div className="lab-tools">
              <button
                className="lab-button lab-primary"
                onClick={() => camera.current.click()}
              >
                Tirar foto
              </button>
              <button
                className="lab-button"
                onClick={() => galeria.current.click()}
              >
                Escolher foto
              </button>
            </div>
          ) : (
            <>
              <div className="lab-tools">
                {[
                  ["revisar", "Revisar"],
                  ["adicionar", "Adicionar"],
                  ["remover", "Remover"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    className="lab-button"
                    aria-pressed={modo === id}
                    disabled={busy || Boolean(grupoAtivo)}
                    onClick={() => {
                      setModo(id);
                      setInicio(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
                <button
                  className="lab-button"
                  disabled={busy || !historico.length}
                  onClick={() => {
                    setMarkers(historico.at(-1).markers);
                    setDescartados(historico.at(-1).descartados);
                    setGrupoAtivo(historico.at(-1).grupoAtivo || null);
                    setHistorico((h) => h.slice(0, -1));
                    setRevisada(false);
                  }}
                >
                  Desfazer
                </button>
              </div>
              <div className="lab-row">
                <button
                  className="lab-button"
                  aria-label="Diminuir zoom"
                  onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
                >
                  −
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <button
                  className="lab-button"
                  aria-label="Aumentar zoom"
                  onClick={() => setZoom((z) => Math.min(6, z + 0.5))}
                >
                  +
                </button>
              </div>
              {!refs.length && (
                <p className="lab-warning">
                  Calibre o tamanho com ovos nítidos ou revise os candidatos
                  individualmente. Pontos sem referência não entram
                  automaticamente no total.
                </p>
              )}
              <div className="lab-tools">
                <button
                  className="lab-button"
                  aria-pressed={modo === "calibrar"}
                  disabled={busy || Boolean(grupoAtivo)}
                  onClick={() => {
                    setModo("calibrar");
                    setInicio(null);
                  }}
                >
                  Medir ovos ({refs.length}/3)
                </button>
                <button
                  className="lab-button"
                  aria-pressed={modo === "recortar"}
                  disabled={busy || Boolean(grupoAtivo)}
                  onClick={() => {
                    setModo("recortar");
                    setInicio(null);
                  }}
                >
                  Recortar área
                </button>
                <button
                  className="lab-button"
                  disabled={busy || Boolean(grupoAtivo)}
                  aria-pressed={modo === "grupo"}
                  onClick={() => {
                    setModo("grupo");
                    setInicio(null);
                  }}
                >
                  Revisar grupo
                </button>
              </div>
              {modo === "calibrar" && (
                <p className="lab-warning">
                  Amplie e toque nas duas pontas do comprimento de um ovo.
                  Repita em três ovos separados.{" "}
                  {inicio
                    ? "Marque a segunda ponta."
                    : "Marque a primeira ponta."}
                </p>
              )}
              {modo === "grupo" && (
                <p className="lab-warning">
                  Toque em dois cantos da região com ovos encostados. As
                  marcações dessa área serão substituídas pela sua revisão
                  individual.{" "}
                  {inicio
                    ? "Marque o segundo canto."
                    : "Marque o primeiro canto."}
                </p>
              )}
              {modo === "recortar" && (
                <p className="lab-warning">
                  Toque em dois cantos opostos da área útil, excluindo etiqueta
                  e fundo. {inicio ? "Marque o segundo canto." : ""}
                </p>
              )}
              {grupoAtivo && (
                <div className="lab-warning">
                  <strong>Marque cada ovo distinguível deste grupo</strong>
                  <p>
                    Toque uma vez no centro de cada ovo. Uma mancha sem limites
                    visíveis precisa de outra foto com mais nitidez; não estime
                    pela área.
                  </p>
                  <div className="lab-tools">
                    <button
                      className="lab-button lab-primary"
                      disabled={
                        !markers.some(
                          (m) =>
                            m.grupoId === grupoAtivo.id &&
                            m.status === "included",
                        )
                      }
                      onClick={() => {
                        setGrupoAtivo(null);
                        setModo("revisar");
                        setSelecionado(
                          markers.find((m) => m.status === "pending")?.id ||
                            null,
                        );
                      }}
                    >
                      Concluir grupo (
                      {
                        markers.filter(
                          (m) =>
                            m.grupoId === grupoAtivo.id &&
                            m.status === "included",
                        ).length
                      }{" "}
                      marcados)
                    </button>
                    <button
                      className="lab-button"
                      onClick={() => {
                        const gid = grupoAtivo.id;
                        const incluidos = markers.filter(
                          (m) => m.grupoId === gid && m.status === "included",
                        ).length;
                        if (
                          !window.confirm(
                            incluidos
                              ? `Cancelar a revisão deste grupo? Os ${incluidos} ovo(s) marcados nele serão descartados e a região deixa de contar.`
                              : "Este grupo não é de ovos? A região será descartada e deixará de aparecer para revisão.",
                          )
                        )
                          return;
                        setMarkers((ms) => ms.filter((m) => m.grupoId !== gid));
                        setGrupoAtivo(null);
                        setModo("revisar");
                        setSelecionado(
                          markers.find(
                            (m) => m.status === "pending" && m.grupoId !== gid,
                          )?.id || null,
                        );
                      }}
                    >
                      Não é grupo / Cancelar
                    </button>
                  </div>
                </div>
              )}
              {selecionadoMarker && !grupoAtivo ? (
                <div className="lab-selected">
                  <strong>
                    {selecionadoMarker.status === "pending"
                      ? "Marcação para revisar"
                      : selecionadoMarker.status === "excluded"
                        ? "Marcação descartada"
                        : "Marcação incluída"}
                  </strong>
                  <p className="lab-help">
                    {selecionadoMarker.motivo ||
                      "Confira o objeto na fotografia."}
                  </p>
                  <div className="lab-tools">
                    {selecionadoMarker.bbox && (
                      <button
                        className="lab-button"
                        disabled={busy}
                        onClick={() => separarGrupo(selecionadoMarker)}
                      >
                        Separar ovos deste grupo
                      </button>
                    )}
                    <button
                      className="lab-button lab-primary"
                      disabled={busy}
                      onClick={() => decidir(selecionadoMarker, "included")}
                    >
                      É um único ovo
                    </button>
                    <button
                      className="lab-button"
                      disabled={busy}
                      onClick={() => decidir(selecionadoMarker, "excluded")}
                    >
                      Não é ovo
                    </button>
                  </div>
                </div>
              ) : resumo.pendentes > 0 ? (
                <button
                  className="lab-button"
                  onClick={() =>
                    setSelecionado(
                      markers.find((m) => m.status === "pending").id,
                    )
                  }
                >
                  Revisar próxima dúvida ({resumo.pendentes})
                </button>
              ) : (
                <p className="lab-help">
                  Verde: incluído · Laranja: precisa de revisão
                </p>
              )}
              <details>
                <summary>Ajustes e conferência por IA</summary>
                <label className="lab-label">
                  Sensibilidade: {sens}
                  <input
                    aria-label="Sensibilidade"
                    type="range"
                    min="10"
                    max="90"
                    value={sens}
                    onChange={(e) => setSens(Number(e.target.value))}
                    style={{ width: "100%" }}
                  />
                </label>
                <button
                  className="lab-button"
                  disabled={busy || Boolean(grupoAtivo)}
                  onClick={() => analisar()}
                >
                  Reanalisar preservando correções
                </button>
                <p className="lab-help">
                  {descartados.length} pontinhos menores que a referência foram
                  descartados.
                </p>
                <label className="lab-help">
                  <input
                    type="checkbox"
                    checked={showExcluded}
                    onChange={(e) => setShowExcluded(e.target.checked)}
                  />
                  Mostrar descartados para conferir
                </label>
                <div className="lab-tools">
                  <button
                    className="lab-button"
                    disabled={busy}
                    onClick={conferirIA}
                  >
                    Conferir com IA
                  </button>
                  <button className="lab-button" onClick={() => setChave(true)}>
                    Configurar IA
                  </button>
                  <button
                    className="lab-button"
                    disabled={busy}
                    onClick={() => galeria.current.click()}
                  >
                    Outra foto
                  </button>
                </div>
                {roi && (
                  <button
                    className="lab-button"
                    disabled={busy}
                    onClick={() => {
                      setRoi(null);
                      analisar({ recorte: null });
                    }}
                  >
                    Remover recorte
                  </button>
                )}
              </details>
              {aviso && <p className="lab-warning">{aviso}</p>}
              {iaInfo && (
                <p className="lab-help" role="status">
                  {iaInfo}
                </p>
              )}
              <label
                className="lab-help"
                style={{ display: "block", marginTop: 12 }}
              >
                <input
                  type="checkbox"
                  checked={revisada}
                  disabled={busy || resumo.pendentes > 0 || Boolean(grupoAtivo)}
                  onChange={(e) => setRevisada(e.target.checked)}
                />
                Conferi a fotografia e o total, inclusive se for zero.
              </label>
              <button
                className="lab-button lab-primary lab-review-final"
                disabled={
                  busy ||
                  !revisada ||
                  resumo.pendentes > 0 ||
                  Boolean(grupoAtivo)
                }
                onClick={concluir}
              >
                Usar contagem revisada: {resumo.total}
              </button>
            </>
          )}
          {busy && (
            <p role="status" className="lab-help">
              Processando…
            </p>
          )}
          {erro && (
            <p role="alert" className="lab-warning">
              {erro}
            </p>
          )}
        </aside>
      </div>
      <ModalConfigChaveGemini aberto={chave} onFechar={() => setChave(false)} />
    </div>
  );
}
