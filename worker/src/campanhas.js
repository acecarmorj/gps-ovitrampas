import {
  estadoPonto,
  motivoEvento,
  motivoLeitura,
} from "../../src/lib/campanhaModelo.js";
const mapCampanha = (r) => ({
  id: r.id,
  nome: r.nome,
  inicio: r.inicio,
  diasExposicao: r.dias_exposicao,
  ativa: Boolean(r.ativa),
  criadaEm: r.criada_em,
  criadaPor: r.criada_por,
  encerradaEm: r.encerrada_em ?? null,
  encerradaPor: r.encerrada_por ?? null,
  encerramentoMotivo: r.encerramento_motivo ?? null,
});
const lerPayloads = (results) =>
  (results || []).map((r) => JSON.parse(r.payload_json));
async function snapshot(db, id) {
  const [e, l, a] = await Promise.all([
    db
      .prepare(
        "SELECT payload_json FROM campanha_eventos WHERE campanha_id=? ORDER BY armadilha_id,versao",
      )
      .bind(id)
      .all(),
    db
      .prepare(
        "SELECT payload_json FROM campanha_leituras WHERE campanha_id=? ORDER BY armadilha_id,palheta,versao",
      )
      .bind(id)
      .all(),
    db
      .prepare(
        "SELECT armadilha_id AS armadilhaId, agente FROM campanha_atribuicoes WHERE campanha_id=?",
      )
      .bind(id)
      .all(),
  ]);
  return {
    eventos: lerPayloads(e.results),
    leituras: lerPayloads(l.results),
    atribuicoes: a.results || [],
  };
}
export async function apiCampanhas(request, env, responder) {
  const url = new URL(request.url),
    partes = url.pathname.split("/").filter(Boolean);
  if (partes.length === 2 && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT * FROM campanhas ORDER BY criada_em DESC",
    ).all();
    return responder({ campanhas: results.map(mapCampanha) });
  }
  const body =
    request.method === "POST" ? await request.json().catch(() => null) : null;
  if (request.method === "POST" && !body)
    return responder({ message: "Solicitação inválida." }, 400);
  if (partes.length === 2 && request.method === "POST") {
    if (
      !String(body.nome || "").trim() ||
      !String(body.agente || "").trim() ||
      body.diasExposicao !== 5 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.inicio || "") ||
      !Number.isFinite(Date.parse(body.inicio)) ||
      new Date(body.inicio + "T12:00:00Z").toISOString().slice(0, 10) !==
        body.inicio
    )
      return responder(
        {
          message:
            "Informe o nome, o início válido e o responsável. O prazo é de cinco dias por palheta.",
        },
        400,
      );
    const ativa = await env.DB.prepare(
      "SELECT id FROM campanhas WHERE ativa=1",
    ).first();
    if (ativa)
      return responder(
        {
          message:
            "Já existe uma campanha aberta. Consulte-a antes de abrir outra.",
        },
        409,
      );
    const id = "ciclo_" + crypto.randomUUID().replaceAll("-", "");
    try {
      await env.DB.prepare(
        "INSERT INTO campanhas(id,nome,inicio,dias_exposicao,ativa,criada_em,criada_por) VALUES(?,?,?,?,1,?,?)",
      )
        .bind(
          id,
          String(body.nome).trim().slice(0, 100),
          body.inicio,
          5,
          new Date().toISOString(),
          String(body.agente).trim().slice(0, 60),
        )
        .run();
    } catch {
      return responder(
        {
          message: "Outra campanha foi aberta neste instante. Atualize a tela.",
        },
        409,
      );
    }
    return responder(
      {
        campanha: mapCampanha(
          await env.DB.prepare("SELECT * FROM campanhas WHERE id=?")
            .bind(id)
            .first(),
        ),
      },
      201,
    );
  }
  const row = await env.DB.prepare("SELECT * FROM campanhas WHERE id=?")
    .bind(partes[2] || "")
    .first();
  if (!row) return responder({ message: "Campanha não encontrada." }, 404);
  const campanha = mapCampanha(row);
  if (partes.length === 3 && request.method === "GET")
    return responder({ campanha, ...(await snapshot(env.DB, campanha.id)) });
  if (request.method !== "POST")
    return responder({ message: "Rota não encontrada." }, 404);
  if (!campanha.ativa && !["eventos", "leituras"].includes(partes[3]))
    return responder({ message: "Esta campanha já foi encerrada." }, 409);
  const rota = partes[3];
  if (rota === "atribuicoes") {
    if (!Array.isArray(body.atribuicoes) || body.atribuicoes.length > 56)
      return responder({ message: "Atribuições inválidas." }, 400);
    const { results: pontos } = await env.DB.prepare(
      "SELECT id FROM traps",
    ).all();
    const ids = new Set(pontos.map((p) => p.id));
    if (
      body.atribuicoes.some(
        (a) =>
          !ids.has(a.armadilhaId) ||
          typeof a.agente !== "string" ||
          a.agente.length > 60,
      )
    )
      return responder(
        { message: "Confira as armadilhas e os nomes dos agentes." },
        400,
      );
    if (body.atribuicoes.length)
      await env.DB.batch(
        body.atribuicoes.map((a) =>
          env.DB.prepare(
            "INSERT INTO campanha_atribuicoes(campanha_id,armadilha_id,agente) VALUES(?,?,?) ON CONFLICT(campanha_id,armadilha_id) DO UPDATE SET agente=excluded.agente",
          ).bind(campanha.id, a.armadilhaId, a.agente.trim()),
        ),
      );
    return responder({ ok: true });
  }
  if (!["eventos", "leituras", "encerrar"].includes(rota))
    return responder({ message: "Rota não encontrada." }, 404);
  const snap = await snapshot(env.DB, campanha.id);
  if (rota === "encerrar") {
    const forcar = body.forcar === true,
      motivo = String(body.motivo || "").trim().slice(0, 300),
      agente = String(body.agente || "").trim().slice(0, 60);
    if (forcar && (motivo.length < 10 || !agente))
      return responder(
        {
          message:
            "Para encerrar sem completar, informe seu nome e o motivo (mínimo de 10 letras).",
        },
        400,
      );
    const { results: pontos } = await env.DB.prepare(
      "SELECT * FROM traps",
    ).all();
    if (
      !forcar &&
      pontos.some(
        (p) =>
          !estadoPonto(campanha, p, snap.eventos, snap.leituras)
            .vistoriaLiberada,
      )
    )
      return responder(
        {
          message:
            "Conclua as retiradas e as leituras das duas palhetas em todas as armadilhas antes de encerrar a campanha.",
        },
        409,
      );
    // Os dados da campanha permanecem; apenas deixa de aceitar novos registros de campo.
    await env.DB.prepare(
      "UPDATE campanhas SET ativa=0, encerrada_em=?, encerrada_por=?, encerramento_motivo=? WHERE id=? AND ativa=1",
    )
      .bind(
        new Date().toISOString(),
        agente || null,
        forcar ? motivo : null,
        campanha.id,
      )
      .run();
    return responder({ ok: true });
  }
  const item = body.item;
  if (
    !item ||
    item.campanhaId !== campanha.id ||
    typeof item.id !== "string" ||
    item.id.length > 100 ||
    JSON.stringify(item).length > 400000
  )
    return responder({ message: "Registro inválido." }, 400);
  const tabela = rota === "eventos" ? "campanha_eventos" : "campanha_leituras";
  const anterior = await env.DB.prepare(
    `SELECT payload_json FROM ${tabela} WHERE id=?`,
  )
    .bind(item.id)
    .first();
  if (anterior)
    return anterior.payload_json === JSON.stringify(item)
      ? responder({ ok: true, id: item.id })
      : responder(
          { message: "Identificador já utilizado por outro registro." },
          409,
        );
  if (!campanha.ativa)
    return responder({ message: "Esta campanha já foi encerrada." }, 409);
  const ponto = await env.DB.prepare("SELECT * FROM traps WHERE id=?")
    .bind(item.armadilhaId || "")
    .first();
  const motivo =
    rota === "eventos"
      ? motivoEvento(campanha, ponto, snap.eventos, snap.leituras, item)
      : motivoLeitura(campanha, ponto, snap.eventos, snap.leituras, item);
  if (motivo) return responder({ message: motivo }, 409);
  try {
    const estado = estadoPonto(campanha, ponto, snap.eventos, snap.leituras);
    const nLeituras = snap.leituras.filter(
      (l) => l.armadilhaId === ponto.id,
    ).length;
    let result;
    if (rota === "eventos")
      result = await env.DB.prepare(
        `INSERT INTO campanha_eventos(id,campanha_id,armadilha_id,versao,tipo,ocorrido_em,payload_json)
   SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM campanhas WHERE id=? AND ativa=1)
   AND COALESCE((SELECT MAX(versao) FROM campanha_eventos WHERE campanha_id=? AND armadilha_id=?),0)=?
   AND (SELECT COUNT(*) FROM campanha_leituras WHERE campanha_id=? AND armadilha_id=?)=?`,
      )
        .bind(
          item.id,
          campanha.id,
          item.armadilhaId,
          item.versao,
          item.tipo,
          item.ocorridoEm,
          JSON.stringify(item),
          campanha.id,
          campanha.id,
          ponto.id,
          item.versao - 1,
          campanha.id,
          ponto.id,
          nLeituras,
        )
        .run();
    else
      result = await env.DB.prepare(
        `INSERT INTO campanha_leituras(id,campanha_id,armadilha_id,palheta,versao,payload_json)
   SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM campanhas WHERE id=? AND ativa=1)
   AND COALESCE((SELECT MAX(versao) FROM campanha_eventos WHERE campanha_id=? AND armadilha_id=?),0)=?
   AND COALESCE((SELECT MAX(versao) FROM campanha_leituras WHERE campanha_id=? AND armadilha_id=? AND palheta=?),0)=?`,
      )
        .bind(
          item.id,
          campanha.id,
          item.armadilhaId,
          item.palheta,
          item.versao,
          JSON.stringify(item),
          campanha.id,
          campanha.id,
          ponto.id,
          estado.versao,
          campanha.id,
          ponto.id,
          item.palheta,
          item.versao - 1,
        )
        .run();
    if (!result.meta.changes)
      return responder(
        {
          message:
            "Os dados mudaram durante a confirmação. Sincronize e confira novamente.",
        },
        409,
      );
  } catch (error) {
    if (String(error).includes("UNIQUE"))
      return responder(
        {
          message:
            "Outro aparelho já atualizou esta armadilha. Sincronize e confira o registro.",
        },
        409,
      );
    throw error;
  }
  return responder({ ok: true, id: item.id });
}
