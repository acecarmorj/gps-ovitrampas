import { getAgente, getChaveEquipe, URL_API_EQUIPE } from "./acessoEquipe";
import { estadoPonto, motivoEvento, motivoLeitura } from "./campanhaModelo";
const KEY = "ovitrampas_campanhas_v1";
const EMPTY = {
  campanhas: [],
  snapshots: {},
  fila: [],
  erro: null,
  ultimaSync: null,
};
const listeners = new Set();
let atual = { ...EMPTY },
  carregado = false,
  dbPromise;
let serial = Promise.resolve();
const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("ovitrampas_campanhas_v1")
    : null;
const emit = () => {
  listeners.forEach((f) => f());
  window.dispatchEvent(new Event("ovitrampas_campanha_update"));
};
export const observarCampanha = (f) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export const getDadosCampanhas = () => atual;
function db() {
  if (!dbPromise)
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open("ovitrampas_campanhas", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("dados");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  return dbPromise;
}
async function ler() {
  try {
    const database = await db();
    const result = await new Promise((resolve, reject) => {
      const r = database.transaction("dados").objectStore("dados").get(KEY);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    if (result) return result;
  } catch {
    /* usa espelho local */
  }
  try {
    return JSON.parse(localStorage.getItem(KEY)) || structuredClone(EMPTY);
  } catch {
    return structuredClone(EMPTY);
  }
}
async function salvar(valor) {
  let gravou = false;
  try {
    const database = await db();
    await new Promise((resolve, reject) => {
      const tx = database.transaction("dados", "readwrite");
      tx.objectStore("dados").put(valor, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    gravou = true;
  } catch {
    /* espelho abaixo */
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(valor));
    gravou = true;
  } catch {
    /* IndexedDB pode ter salvo */
  }
  if (!gravou)
    throw new Error(
      "Não foi possível salvar no aparelho. Libere espaço antes de confirmar.",
    );
  atual = valor;
  carregado = true;
  emit();
  channel?.postMessage("update");
}
function exclusivo(fn) {
  const run = async () => {
    atual = await ler();
    carregado = true;
    return fn();
  };
  const task = () =>
    navigator.locks ? navigator.locks.request(KEY, run) : run();
  const result = serial.then(task, task);
  serial = result.catch(() => {});
  return result;
}
if (channel)
  channel.onmessage = () => {
    void exclusivo(async () => {
      emit();
    });
  };
export async function iniciarCampanhas() {
  if (!carregado) await exclusivo(async () => emit());
}
async function api(path, body) {
  const control = new AbortController(),
    timer = setTimeout(() => control.abort(), 12000);
  try {
    const res = await fetch(`${URL_API_EQUIPE}/api/campanhas${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Team-Key": getChaveEquipe(),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: control.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(
        data.message ||
          (res.status === 404
            ? "A atualização do serviço do novo ciclo ainda não foi publicada."
            : `Não foi possível consultar o novo ciclo (${res.status}).`),
      );
      e.status = res.status;
      throw e;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
export function dadosDaCampanha(id) {
  const base = atual.snapshots[id] || {
    eventos: [],
    leituras: [],
    atribuicoes: [],
  };
  const pendentes = atual.fila.filter(
    (q) => q.item.campanhaId === id && q.estado === "pendente",
  );
  const mesclar = (rows, rota) => [
    ...new Map(
      [
        ...rows,
        ...pendentes.filter((q) => q.rota === rota).map((q) => q.item),
      ].map((item) => [item.id, item]),
    ).values(),
  ];
  return {
    ...base,
    eventos: mesclar(base.eventos, "eventos"),
    leituras: mesclar(base.leituras, "leituras"),
  };
}
export const campanhaAtiva = () => atual.campanhas.find((c) => c.ativa) || null;
let sincronizacaoAtual = null;
export function sincronizarCampanhas() {
  if (!navigator.onLine || !getChaveEquipe()) return Promise.resolve();
  if (sincronizacaoAtual) return sincronizacaoAtual;
  // A rede nunca segura a trava de gravação local: confirmar continua imediato
  // mesmo quando a central está lenta ou sem sinal.
  sincronizacaoAtual = (async () => {
    try {
      const { campanhas } = await api("");
      const ids = new Set(
        [
          campanhas.find((c) => c.ativa)?.id,
          ...atual.fila
            .filter((q) => q.estado === "pendente")
            .map((q) => q.item.campanhaId),
        ].filter(Boolean),
      );
      const snapshots = {};
      for (const id of ids) snapshots[id] = await api("/" + id);
      await exclusivo(async () => {
        atual.campanhas = campanhas;
        Object.assign(atual.snapshots, snapshots);
        await salvar(atual);
      });
      const fila = atual.fila.filter((q) => q.estado === "pendente");
      for (const q of fila) {
        const bloqueado = atual.fila.some(
          (x) =>
            x.item.id !== q.item.id &&
            x.estado === "erro" &&
            x.item.campanhaId === q.item.campanhaId &&
            x.item.armadilhaId === q.item.armadilhaId,
        );
        let erro = bloqueado
          ? "Há um registro anterior desta armadilha que precisa de conferência."
          : null;
        if (!erro)
          try {
            await api(`/${q.item.campanhaId}/${q.rota}`, { item: q.item });
          } catch (e) {
            if (e.status === 400 || e.status === 409) erro = e.message;
            else throw e;
          }
        await exclusivo(async () => {
          const local = atual.fila.find((x) => x.item.id === q.item.id);
          if (!local || local.estado !== "pendente") return;
          if (erro) {
            local.estado = "erro";
            local.erro = erro;
          } else {
            local.estado = "enviado";
            local.enviadoEm = new Date().toISOString();
            const snap = (atual.snapshots[q.item.campanhaId] ||= {
              eventos: [],
              leituras: [],
              atribuicoes: [],
            });
            const lista = q.rota === "eventos" ? snap.eventos : snap.leituras;
            if (!lista.some((x) => x.id === q.item.id)) lista.push(q.item);
          }
          await salvar(atual);
        });
      }
      for (const id of ids) snapshots[id] = await api("/" + id);
      await exclusivo(async () => {
        Object.assign(atual.snapshots, snapshots);
        atual.erro = null;
        atual.ultimaSync = new Date().toISOString();
        await salvar(atual);
      });
    } catch (e) {
      await exclusivo(async () => {
        atual.erro = e.message;
        await salvar(atual);
      });
    }
  })().finally(() => {
    sincronizacaoAtual = null;
  });
  return sincronizacaoAtual;
}
export async function abrirCampanha({ nome, inicio }) {
  if (!getAgente()) throw new Error("Entre com seu nome e a senha da equipe.");
  await api("", { nome, inicio, diasExposicao: 5, agente: getAgente() });
  await sincronizarCampanhas();
}
export async function carregarCampanha(id) {
  return exclusivo(async () => {
    atual.snapshots[id] = await api("/" + id);
    await salvar(atual);
  });
}
// Com { motivo } encerra mesmo sem completar (teste ou interrompida); os dados ficam preservados.
export async function encerrarCampanha(id, { motivo } = {}) {
  await api(
    `/${id}/encerrar`,
    motivo
      ? { forcar: true, motivo, agente: getAgente() }
      : { agente: getAgente() },
  );
  await sincronizarCampanhas();
}
async function enfileirar(rota, ponto, criar) {
  return exclusivo(async () => {
    const campanha = campanhaAtiva();
    if (!campanha)
      throw new Error(
        "O administrador precisa abrir a campanha antes do trabalho.",
      );
    if (!getAgente() || !getChaveEquipe())
      throw new Error("Entre com seu nome e a senha da equipe.");
    if (
      atual.fila.some(
        (q) =>
          q.estado === "erro" &&
          q.item.campanhaId === campanha.id &&
          q.item.armadilhaId === ponto.id,
      )
    )
      throw new Error(
        "Existe um registro desta armadilha aguardando conferência no administrador.",
      );
    const dados = dadosDaCampanha(campanha.id);
    const s = estadoPonto(campanha, ponto, dados.eventos, dados.leituras);
    const item = criar(campanha, s);
    const motivo =
      rota === "eventos"
        ? motivoEvento(campanha, ponto, dados.eventos, dados.leituras, item)
        : motivoLeitura(campanha, ponto, dados.eventos, dados.leituras, item);
    if (motivo) throw new Error(motivo);
    await salvar({
      ...atual,
      fila: [...atual.fila, { rota, item, estado: "pendente" }],
    });
    return item;
  });
}
export async function confirmarEvento(ponto, tipo, dados = {}) {
  const item = await enfileirar("eventos", ponto, (campanha, s) => ({
    id: crypto.randomUUID(),
    campanhaId: campanha.id,
    armadilhaId: ponto.id,
    versao: s.versao + 1,
    tipo,
    agente: getAgente(),
    ocorridoEm: new Date().toISOString(),
    dados,
  }));
  void sincronizarCampanhas();
  return item;
}
export async function registrarLeituraCampanha(ponto, info) {
  const item = await enfileirar("leituras", ponto, (campanha, s) => ({
    id: crypto.randomUUID(),
    campanhaId: campanha.id,
    armadilhaId: ponto.id,
    numeroArmadilha: ponto.numero,
    palheta: info.palheta,
    versao: ((info.palheta === "A" ? s.leituraA : s.leituraB)?.versao || 0) + 1,
    ovos: Number(info.ovos),
    tecnicoNome: getAgente(),
    lidaEm: new Date().toISOString(),
    laudoAuditoria: info.laudoAuditoria || null,
  }));
  void sincronizarCampanhas();
  return item;
}
// O registro recusado permanece no histórico local; apenas deixa de bloquear novas confirmações.
export async function reconhecerConflito(id) {
  await exclusivo(async () => {
    const q = atual.fila.find((q) => q.item.id === id);
    if (q?.estado === "erro") {
      q.estado = "conferido";
      q.conferidoPor = getAgente();
      q.conferidoEm = new Date().toISOString();
      await salvar(atual);
    }
  });
}
