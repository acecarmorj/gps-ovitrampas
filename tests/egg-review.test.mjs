import test from "node:test";
import assert from "node:assert/strict";
import {
  classificarCandidatos,
  mesclarSugestoesIA,
  resumoRevisao,
  filaPalhetas,
} from "../src/lib/eggReview.js";
const c = (x, length, area, extra = {}) => ({
  x,
  y: 50,
  radius: 4,
  score: 0.85,
  area,
  bbox: {
    minX: x - 3,
    maxX: x + 3,
    minY: 50 - length / 2,
    maxY: 50 + length / 2 - 1,
  },
  source: "automatic",
  ...extra,
});
test("pontinhos menores que referência são excluídos, ovo de tamanho compatível permanece", () => {
  const r = classificarCandidatos([c(10, 4, 8), c(40, 20, 85)], {
    referencias: [20, 21, 19],
  });
  assert.equal(r.descartados.length, 1);
  assert.equal(resumoRevisao(r.markers).total, 1);
});
test("sem calibração candidatos exigem revisão; grupos não viram múltiplos ovos aceitos", () => {
  const r = classificarCandidatos([c(10, 20, 85)]);
  assert.equal(resumoRevisao(r.markers).total, 0);
  assert.equal(resumoRevisao(r.markers).pendentes, 1);
  assert.equal(
    classificarCandidatos([c(10, 20, 85, { parteDeAglomerado: 3 })], {
      referencias: [20],
    }).markers[0].status,
    "pending",
  );
});
test("recorte exclui os candidatos de fora", () => {
  assert.equal(
    classificarCandidatos([c(10, 20, 85), c(70, 20, 85)], {
      roi: { x: 50, y: 0, w: 50, h: 100 },
    }).markers.length,
    1,
  );
});
test("IA não aumenta total por união: discordâncias e novas sugestões ficam pendentes", () => {
  const a = { ...c(10, 20, 85), id: "a", status: "included" };
  const r = mesclarSugestoesIA([a], [{ x: 80, y: 50 }], 20);
  assert.deepEqual(resumoRevisao(r), { total: 0, pendentes: 2 });
});
test("correções humanas são preservadas na conferência IA", () => {
  const a = { ...c(10, 20, 85), id: "a", status: "included", revisado: true };
  assert.equal(resumoRevisao(mesclarSugestoesIA([a], [], 20)).total, 1);
});
test("fila põe palhetas ainda não confirmadas no campo depois das confirmadas", () => {
  const fila = filaPalhetas(
    [
      { id: "p1", numero: "01", palhetasRecolhidas: ["A", "B"], campoConfirmado: { A: false, B: false } },
      { id: "p2", numero: "02", palhetasRecolhidas: ["A", "B"], campoConfirmado: { A: true, B: false } },
    ],
    [],
  );
  assert.deepEqual(fila.map((p) => p.codigo), ["02A", "01A", "01B", "02B"]);
  assert.deepEqual(fila.map((p) => p.emCampo), [true, false, false, false]);
});
test("fila inclui apenas A/B recolhidas e põe as já lidas no fim", () => {
  const fila = filaPalhetas(
    [
      { id: "p1", numero: "01", palhetasRecolhidas: ["A", "B"] },
      { id: "p2", numero: "02", palhetasRecolhidas: ["A"] },
    ],
    [{ armadilhaId: "p1", numeroPalheta: "01A" }],
  );
  assert.deepEqual(
    fila.map((p) => p.codigo),
    ["01B", "02A", "01A"],
  );
});
