import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  estadoPonto,
  motivoEvento,
  motivoLeitura,
  temRaioPorOvos,
} from "../src/lib/campanhaModelo.js";
import worker from "../worker/src/index.js";
const p = { id: "p1", numero: "01", latitude: -21.93, longitude: -42.6 };
const c = {
  id: "novo",
  nome: "Campanha teste",
  inicio: "2026-11-01",
  diasExposicao: 5,
  ativa: true,
};
const location = { latitude: p.latitude, longitude: p.longitude, accuracy: 10 };
const ev = (tipo, versao, data, dados = {}) => ({
  id: crypto.randomUUID(),
  campanhaId: c.id,
  armadilhaId: p.id,
  versao,
  tipo,
  agente: "Agente teste",
  ocorridoEm: data,
  dados: { posicao: location, ...dados },
});
const a = ev("instalar", 1, "2026-11-02T11:00:00Z");
const troca = ev("trocar", 2, "2026-11-07T11:00:00Z");
const retirada = ev("retirar", 3, "2026-11-12T11:00:00Z");
const leitura = (palheta, ovos, versao = 1) => ({
  id: crypto.randomUUID(),
  campanhaId: c.id,
  armadilhaId: p.id,
  numeroArmadilha: p.numero,
  palheta,
  ovos,
  versao,
  tecnicoNome: "Técnico teste",
  lidaEm: "2026-11-13T12:00:00Z",
});
test("campanha nova começa vazia mesmo com ovos e palheta antigos no cadastro", () => {
  const s = estadoPonto(
    c,
    {
      ...p,
      palheta: "01B",
      ultimosOvos: 300,
      ovosSem1: 100,
      ovosTotal: 400,
      historicoPalhetas: [{}],
    },
    [],
    [leitura("A", 999)],
    Date.parse("2026-11-02T12:00:00Z"),
  );
  assert.equal(s.acao, "instalar");
  assert.equal(s.instalacao, undefined);
  assert.equal(s.ovosTotal, 999);
  const antigo = { ...leitura("A", 999), campanhaId: "2025_2026" };
  assert.equal(estadoPonto(c, p, [], [antigo]).ovosTotal, null);
});
test("instalação é D0 e troca fica prevista cinco dias depois no fuso de Carmo", () => {
  const s = estadoPonto(c, p, [a], [], Date.parse("2026-11-06T22:00:00Z"));
  assert.equal(s.previstaDia, "2026-11-07");
  assert.equal(s.podeAgir, false);
  assert.equal(
    estadoPonto(c, p, [a], [], Date.parse("2026-11-07T11:00:00Z")).podeAgir,
    true,
  );
  const noite = { ...a, ocorridoEm: "2026-11-03T01:30:00Z" };
  assert.equal(estadoPonto(c, p, [noite], []).previstaDia, "2026-11-07");
});
test("troca tardia reinicia prazo real da B, sem encurtar a exposição", () => {
  const tardia = { ...troca, ocorridoEm: "2026-11-09T11:00:00Z" };
  assert.equal(estadoPonto(c, p, [a, tardia], []).previstaDia, "2026-11-14");
});
test("não permite pular etapa, confirmar duas vezes ou trocar antes do prazo", () => {
  assert.match(
    motivoEvento(c, p, [], [], troca, Date.parse("2026-11-20")),
    /atualizada/,
  );
  assert.match(
    motivoEvento(
      c,
      p,
      [a],
      [],
      { ...troca, ocorridoEm: "2026-11-03T12:00:00Z" },
      Date.parse("2026-11-20"),
    ),
    /prevista/,
  );
  assert.match(
    motivoEvento(
      c,
      p,
      [a],
      [],
      { ...a, id: "repetida" },
      Date.parse("2026-11-20"),
    ),
    /atualizada/,
  );
});
test("GPS ausente ou distante exige justificativa, sem impedir trabalho manual", () => {
  const manual = ev("instalar", 1, "2026-11-02T11:00:00Z", { posicao: null });
  assert.match(
    motivoEvento(c, p, [], [], manual, Date.parse("2026-11-20")),
    /motivo/,
  );
  manual.dados.justificativa = "GPS indisponível no endereço conferido";
  assert.equal(
    motivoEvento(c, p, [], [], manual, Date.parse("2026-11-20")),
    null,
  );
});
test("troca de endereço exige morador, rua e número, atualiza o ponto e reverte no desfazer", () => {
  const novaPos = { latitude: -21.9312, longitude: -42.6015, accuracy: 9 };
  const invalida = ev("instalar", 1, "2026-11-02T11:00:00Z", {
    posicao: novaPos,
    justificativa: "A armadilha trocou de endereço",
    novoEndereco: { moradorNome: "Maria", rua: "", numeroImovel: "10" },
  });
  assert.match(
    motivoEvento(c, p, [], [], invalida, Date.parse("2026-11-20")),
    /morador, rua e número/,
  );
  const valida = ev("instalar", 1, "2026-11-02T11:00:00Z", {
    posicao: novaPos,
    justificativa: "A armadilha trocou de endereço",
    novoEndereco: {
      moradorNome: "Maria Souza",
      rua: "Rua Nova",
      numeroImovel: "55",
      latitude: novaPos.latitude,
      longitude: novaPos.longitude,
      accuracy: novaPos.accuracy,
    },
  });
  assert.equal(
    motivoEvento(c, p, [], [], valida, Date.parse("2026-11-20")),
    null,
  );
  const atualizado = estadoPonto(c, p, [valida], []);
  assert.equal(atualizado.ponto.rua, "Rua Nova");
  assert.equal(atualizado.ponto.numeroImovel, "55");
  assert.equal(atualizado.ponto.moradorNome, "Maria Souza");
  assert.equal(atualizado.ponto.latitude, novaPos.latitude);
  assert.equal(atualizado.ponto.longitude, novaPos.longitude);
  assert.equal(atualizado.ponto.enderecoAlterado, true);
  // Na etapa seguinte no novo endereço, o GPS do ponto já é o novo (sem precisar justificativa manual).
  const trocaNoNovo = ev("trocar", 2, "2026-11-07T11:00:00Z", {
    posicao: novaPos,
  });
  assert.equal(
    motivoEvento(c, p, [valida], [], trocaNoNovo, Date.parse("2026-11-20")),
    null,
  );
  // Ao desfazer, o ponto volta ao endereço original.
  const undo = ev("desfazer", 2, "2026-11-02T11:03:00Z", {
    eventoId: valida.id,
  });
  const revertido = estadoPonto(c, p, [valida, undo], []);
  assert.equal(revertido.ponto.latitude, p.latitude);
  assert.equal(revertido.ponto.enderecoAlterado, undefined);
});
test("raios de 100 m e 200 m no mapa aparecem somente para 51–100 e >100 ovos", () => {
  for (const qtd of [null, 0, 1, 20, 50]) {
    assert.equal(temRaioPorOvos(qtd), false);
  }
  for (const qtd of [51, 60, 100, 140, 200]) {
    assert.equal(temRaioPorOvos(qtd), true);
  }
});
test("desfazer tem janela de cinco minutos e mantém trilha de auditoria", () => {
  const undo = ev("desfazer", 2, "2026-11-02T11:04:00Z", { eventoId: a.id });
  assert.equal(
    motivoEvento(c, p, [a], [], undo, Date.parse("2026-11-20")),
    null,
  );
  assert.equal(estadoPonto(c, p, [a, undo], []).acao, "instalar");
  assert.match(
    motivoEvento(
      c,
      p,
      [a],
      [],
      { ...undo, ocorridoEm: "2026-11-02T11:06:00Z" },
      Date.parse("2026-11-20"),
    ),
    /cinco minutos/,
  );
});
test("admin pode corrigir depois da janela, mas não apaga coleta já lida", () => {
  const corrigir = ev("corrigir", 3, "2026-11-10T12:00:00Z", {
    eventoId: troca.id,
    justificativa: "Confirmação realizada por engano",
  });
  assert.equal(
    motivoEvento(c, p, [a, troca], [], corrigir, Date.parse("2026-11-20")),
    null,
  );
  assert.match(
    motivoEvento(
      c,
      p,
      [a, troca],
      [leitura("A", 0)],
      corrigir,
      Date.parse("2026-11-20"),
    ),
    /laboratório/,
  );
});
test("laboratório trabalha desde a abertura da campanha; zero é leitura válida", () => {
  // Liberado antes de o campo confirmar troca ou retirada (inclusive para testes).
  assert.equal(motivoLeitura(c, p, [], [], leitura("A", 0)), null);
  assert.equal(motivoLeitura(c, p, [a], [], leitura("A", 0)), null);
  assert.equal(motivoLeitura(c, p, [a, troca], [], leitura("A", 0)), null);
  assert.equal(motivoLeitura(c, p, [a, troca], [], leitura("B", 0)), null);
  // Depois de o campo confirmar o recolhimento, a leitura não pode ser anterior a ele.
  assert.match(
    motivoLeitura(c, p, [a, troca], [], {
      ...leitura("A", 0),
      lidaEm: "2000-01-01T00:00:00.000Z",
    }),
    /anterior/,
  );
  assert.equal(
    motivoLeitura(c, p, [a, troca, retirada], [], leitura("B", 0)),
    null,
  );
  for (const n of [-1, 1.5, NaN])
    assert.match(
      motivoLeitura(c, p, [a, troca], [], leitura("A", n)),
      /inteiro/,
    );
});
test("vistoria requer campo encerrado e resultados A e B; leitura ausente não vira zero", () => {
  const lA = leitura("A", 0),
    lB = leitura("B", 5);
  assert.equal(
    estadoPonto(c, p, [a, troca, retirada], [lA]).vistoriaLiberada,
    false,
  );
  assert.equal(estadoPonto(c, p, [a, troca, retirada], [lA]).ovosB, null);
  const s = estadoPonto(c, p, [a, troca, retirada], [lA, lB]);
  assert.equal(s.vistoriaLiberada, true);
  assert.equal(s.ovosTotal, 5);
  const recontagem = { ...lB, id: "recontagem", versao: 2, ovos: 3 };
  assert.equal(
    estadoPonto(c, p, [a, troca, retirada], [lA, lB, recontagem]).ovosTotal,
    3,
  );
});
function ambiente() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(
    "CREATE TABLE traps(id TEXT PRIMARY KEY,numero TEXT,latitude REAL,longitude REAL); CREATE TABLE readings(id TEXT PRIMARY KEY,ovos INTEGER); INSERT INTO readings VALUES('antiga',123);",
  );
  sqlite.exec(
    readFileSync(
      new URL("../worker/migrations/0006_campanhas_campo.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(
    readFileSync(
      new URL(
        "../worker/migrations/0007_campanha_encerramento.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  sqlite
    .prepare("INSERT INTO traps VALUES(?,?,?,?)")
    .run(p.id, p.numero, p.latitude, p.longitude);
  const db = {
    prepare(sql) {
      let args = [];
      return {
        bind(...vals) {
          args = vals;
          return this;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...args) };
        },
        async first() {
          return sqlite.prepare(sql).get(...args) || null;
        },
        async run() {
          const r = sqlite.prepare(sql).run(...args);
          return { success: true, meta: { changes: Number(r.changes) } };
        },
      };
    },
    async batch(items) {
      sqlite.exec("BEGIN");
      try {
        const r = await Promise.all(items.map((s) => s.run()));
        sqlite.exec("COMMIT");
        return r;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return { sqlite, env: { DB: db, TEAM_KEY: "TEST_ONLY_NOT_A_REAL_SECRET" } };
}
test("API real: autenticação, campanha, visitas idempotentes, laboratório e histórico preservado", async () => {
  const { env, sqlite } = ambiente();
  async function request(path, body, key = env.TEAM_KEY) {
    const res = await worker.fetch(
      new Request("https://test/api/campanhas" + path, {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json", "X-Team-Key": key },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: res.status, data: await res.json() };
  }
  assert.equal((await request("", null, "wrong")).status, 401);
  const now = new Date(),
    inicio = new Date(now.getTime() - 20 * 86400000).toISOString().slice(0, 10);
  const created = await request("", {
    nome: "Novo ciclo teste",
    inicio,
    diasExposicao: 5,
    agente: "Coordenação teste",
  });
  assert.equal(created.status, 201);
  const campanhaId = created.data.campanha.id;
  assert.equal(
    (
      await request("", {
        nome: "Duplicada",
        inicio,
        diasExposicao: 5,
        agente: "Coordenação teste",
      })
    ).status,
    409,
  );
  const map = (e, days) => ({
    ...e,
    campanhaId,
    ocorridoEm: new Date(now.getTime() - days * 86400000).toISOString(),
  });
  const install = map(a, 12),
    swap = map(troca, 6),
    finish = map(retirada, 0);
  for (const e of [install, swap, finish]) {
    const r = await request(`/${campanhaId}/eventos`, { item: e });
    assert.equal(r.status, 200, JSON.stringify(r));
  }
  assert.equal(
    (await request(`/${campanhaId}/eventos`, { item: swap })).status,
    200,
  );
  assert.equal(
    (
      await request(`/${campanhaId}/eventos`, {
        item: { ...finish, id: "another" },
      })
    ).status,
    409,
  );
  for (const palheta of ["A", "B"]) {
    const l = {
      ...leitura(palheta, 0),
      campanhaId,
      lidaEm: new Date().toISOString(),
    };
    const r = await request(`/${campanhaId}/leituras`, { item: l });
    assert.equal(r.status, 200, JSON.stringify(r));
  }
  const state = await request("/" + campanhaId);
  assert.equal(state.data.eventos.length, 3);
  assert.equal(state.data.leituras.length, 2);
  assert.deepEqual(
    { ...sqlite.prepare("SELECT * FROM readings").get() },
    { id: "antiga", ovos: 123 },
  );
  assert.equal((await request(`/${campanhaId}/encerrar`, {})).status, 200);
  const fechada = await request("/" + campanhaId);
  assert.equal(fechada.data.campanha.ativa, false);
  assert.equal(fechada.data.campanha.encerramentoMotivo, null);
  assert.equal(
    (await request(`/${campanhaId}/eventos`, { item: install })).status,
    200,
  );
  assert.equal(
    (
      await request(`/${campanhaId}/eventos`, {
        item: { ...install, id: "novo-pos-encerramento" },
      })
    ).status,
    409,
  );
  sqlite.close();
});
test("API: encerrar campanha de teste sem completar exige motivo, preserva dados e libera nova campanha", async () => {
  const { env, sqlite } = ambiente();
  async function request(path, body) {
    const res = await worker.fetch(
      new Request("https://test/api/campanhas" + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          "X-Team-Key": env.TEAM_KEY,
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: res.status, data: await res.json() };
  }
  const inicio = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const abrir = (nome) =>
    request("", { nome, inicio, diasExposicao: 5, agente: "Coordenação" });
  const teste = (await abrir("Ciclo de demonstração")).data.campanha.id;
  const instalar = {
    ...ev("instalar", 1, new Date(Date.now() - 86400000).toISOString()),
    campanhaId: teste,
  };
  assert.equal(
    (await request(`/${teste}/eventos`, { item: instalar })).status,
    200,
  );
  // Encerramento normal continua exigindo ciclo completo.
  assert.equal((await request(`/${teste}/encerrar`, {})).status, 409);
  // Forçar sem motivo ou sem agente é recusado.
  assert.equal(
    (
      await request(`/${teste}/encerrar`, {
        forcar: true,
        motivo: "curto",
        agente: "Coordenação",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(`/${teste}/encerrar`, {
        forcar: true,
        motivo: "campanha de teste dos tablets",
      })
    ).status,
    400,
  );
  assert.equal((await abrir("Oficial")).status, 409);
  assert.equal(
    (
      await request(`/${teste}/encerrar`, {
        forcar: true,
        motivo: "campanha de teste dos tablets",
        agente: "Coordenação",
      })
    ).status,
    200,
  );
  const snap = await request("/" + teste);
  assert.equal(snap.data.campanha.ativa, false);
  assert.equal(snap.data.campanha.encerradaPor, "Coordenação");
  assert.equal(
    snap.data.campanha.encerramentoMotivo,
    "campanha de teste dos tablets",
  );
  assert.ok(snap.data.campanha.encerradaEm);
  assert.equal(snap.data.eventos.length, 1);
  assert.equal(
    (await request(`/${teste}/encerrar`, { forcar: true, motivo: "repetido agora", agente: "X" })).status,
    409,
  );
  assert.equal((await abrir("Oficial")).status, 201);
  sqlite.close();
});
test("prepararDadosCampanhaParaPdf: isola campanha nova de Set/2026, preserva zero, mantém não lidas como null, aplica recontagem e mapeia OV-01 a OV-09", async () => {
  const { registerHooks } = await import("node:module");
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith(".") && !/\.(m?js|json)$/.test(specifier)) {
        return nextResolve(specifier + ".js", context);
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.endsWith(".json")) {
        return {
          format: "module",
          source: `export default ${readFileSync(new URL(url), "utf8")};`,
          shortCircuit: true,
        };
      }
      const loaded = nextLoad(url, context);
      if (loaded.source) {
        const txt =
          typeof loaded.source === "string"
            ? loaded.source
            : Buffer.from(loaded.source).toString("utf8");
        if (txt.includes("import.meta.env.")) {
          return {
            ...loaded,
            source: txt.replaceAll("import.meta.env.", "import.meta.env?."),
          };
        }
      }
      return loaded;
    },
  });
  const { prepararDadosCampanhaParaPdf } = await import(
    "../src/lib/pdfRelatorioSesRjLimpo.js"
  );
  const { adaptarArmadilhasParaCiclo, CICLO_SEMANA_1, CICLO_SEMANA_2 } =
    await import("../src/lib/ciclosOvitrampas.js");

  // Armadilhas OV-01 a OV-09 sujas com dados legados de Set/2026
  const armadilhasLegadas = Array.from({ length: 9 }, (_, i) => {
    const num = String(i + 1).padStart(2, "0");
    return {
      id: `trap_${num}`,
      numero: i % 2 === 0 ? num : Number(i + 1),
      bairro: "Centro",
      status: "analisada",
      palheta: `${num}B`,
      ultimosOvos: 150 + i,
      ultimos_ovos: 150 + i,
      ovosSem1: 80 + i,
      ovosSem2: 70 + i,
      ovosTotal: 150 + 2 * i,
      historicoPalhetas: [
        { palhetaAnterior: `${num}A`, ovosCicloAnterior: 80 + i },
      ],
    };
  });

  const leiturasMistas = [
    // Leitura antiga de Set/2026 que NÃO deve entrar na campanha nova
    {
      id: "old_01A",
      campanhaId: "2025_2026",
      numeroArmadilha: "01",
      numeroPalheta: "01A",
      ovos: 200,
      versao: 1,
      lidaEm: "2026-09-20T10:00:00Z",
    },
    // OV-01 palheta A: zero ovos confirmado pelo laboratório na campanha nova
    {
      id: "new_01A",
      campanhaId: "camp_2026_11",
      armadilhaId: "trap_01",
      numeroArmadilha: "OV-01",
      numeroPalheta: "01A",
      palheta: "A",
      ovos: 0,
      versao: 1,
      lidaEm: "2026-11-05T10:00:00Z",
    },
    // OV-02 palheta A: primeira leitura (18 ovos) e recontagem versao 2 (42 ovos)
    {
      id: "new_02A_v1",
      campanhaId: "camp_2026_11",
      armadilhaId: "trap_02",
      numeroArmadilha: "2",
      numeroPalheta: "02A",
      palheta: "A",
      ovos: 18,
      versao: 1,
      lidaEm: "2026-11-05T10:00:00Z",
    },
    {
      id: "new_02A_v2",
      campanhaId: "camp_2026_11",
      armadilhaId: "trap_02",
      numeroArmadilha: "02",
      numeroPalheta: "02A",
      palheta: "A",
      ovos: 42,
      versao: 2,
      lidaEm: "2026-11-05T09:00:00Z", // mesmo com timestamp anterior, versao > 1 prevalece
    },
    // OV-09 palheta B lida via armadilhaId sem numeroArmadilha explícito
    {
      id: "new_09B",
      campanhaId: "camp_2026_11",
      armadilhaId: "trap_09",
      palheta: "B",
      ovos: 15,
      versao: 1,
      lidaEm: "2026-11-10T14:00:00Z",
    },
  ];

  const { armadilhasLimpa, leiturasLimpa } = prepararDadosCampanhaParaPdf(
    armadilhasLegadas,
    leiturasMistas,
    "camp_2026_11",
  );

  // 1. Nenhuma armadilha herda status, ultimosOvos, ovosSem1 ou ovosSem2 de Set/2026
  assert.equal(armadilhasLimpa.length, 9);
  for (const a of armadilhasLimpa) {
    assert.equal(a.status, "instalada");
    assert.equal(a.ultimosOvos, null);
    assert.equal(a.ultimos_ovos, null);
    assert.equal(a.ovosSem1, null);
    assert.equal(a.ovosSem2, null);
    assert.equal(a.ovosTotal, null);
    assert.deepEqual(a.historicoPalhetas, []);
  }

  // 2. Leituras filtradas apenas da campanha selecionada, com recontagem resolvida
  assert.equal(leiturasLimpa.length, 3);

  const cicloA = adaptarArmadilhasParaCiclo(
    armadilhasLimpa,
    leiturasLimpa,
    CICLO_SEMANA_1,
    "camp_2026_11",
  );
  const cicloB = adaptarArmadilhasParaCiclo(
    armadilhasLimpa,
    leiturasLimpa,
    CICLO_SEMANA_2,
    "camp_2026_11",
  );
  const porNumA = new Map(cicloA.map((a) => [Number(a.numero), a]));
  const porNumB = new Map(cicloB.map((b) => [Number(b.numero), b]));

  // 3. OV-01 a OV-09 mapeadas corretamente
  for (let n = 1; n <= 9; n++) {
    assert.ok(porNumA.has(n), `OV-0${n} presente no Ciclo A`);
    assert.ok(porNumB.has(n), `OV-0${n} presente no Ciclo B`);
  }

  // 4. Zero ovos confirmado pelo laboratório é mantido como 0 (e não null)
  assert.equal(porNumA.get(1).ultimosOvos, 0);
  assert.equal(porNumA.get(1).status, "analisada");

  // 5. Recontagem (versao > 1) prevalece sobre versão anterior
  assert.equal(porNumA.get(2).ultimosOvos, 42);
  assert.equal(porNumA.get(2).status, "analisada");

  // 6. Palhetas não lidas ficam sem leitura (null, não viram zero falso)
  for (let n = 3; n <= 9; n++) {
    assert.equal(porNumA.get(n).ultimosOvos, null, `OV-0${n} A deve ser null`);
    assert.equal(porNumA.get(n).status, "instalada");
  }
  for (let n = 1; n <= 8; n++) {
    assert.equal(porNumB.get(n).ultimosOvos, null, `OV-0${n} B deve ser null`);
    assert.equal(porNumB.get(n).status, "instalada");
  }
  // OV-09 B foi lida com 15 ovos
  assert.equal(porNumB.get(9).ultimosOvos, 15);
  assert.equal(porNumB.get(9).status, "analisada");
});
