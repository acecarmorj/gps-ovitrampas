import test from "node:test";
import assert from "node:assert/strict";
import { analyzeEggImage } from "../src/lib/eggCounter.js";
import {
  classificarCandidatos,
  avaliarCalibracao,
  detectarMarcacoesColoridas,
} from "../src/lib/eggReview.js";
function imagem(
  L,
  { horizontal = false, grupo = false, vizinhos = false } = {},
) {
  const w = 500,
    h = 500,
    a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < a.length; i += 4) a.set([170, 150, 110, 255], i);
  const pontos = grupo
    ? [
        [230, 240],
        [230 + L * 0.25, 240],
      ]
    : vizinhos
      ? [
          [230, 240],
          [230 + L * 0.5, 240],
        ]
      : [
          [130, 140],
          [300, 300],
        ];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (
        pontos.some(
          ([cx, cy]) =>
            ((x - cx) / (horizontal ? L / 2 : L / 5)) ** 2 +
              ((y - cy) / (horizontal ? L / 5 : L / 2)) ** 2 <=
            1,
        )
      )
        a.set([12, 12, 12, 255], (y * w + x) * 4);
  return { a, w, h };
}
for (const L of [24, 60, 100])
  for (const horizontal of [false, true]) {
    test(`zoom ${L}px, ovos ${horizontal ? "deitados" : "em pé"} preservados`, () => {
      const { a, w, h } = imagem(L, { horizontal });
      const r = analyzeEggImage(a, w, h, 45, {
        comprimentoReferencia: L,
        revisarGrupos: true,
      });
      assert.equal(r.candidates.length, 2);
      assert.equal(
        classificarCandidatos(r.candidates, {
          referencias: [L, L, L],
        }).markers.filter((m) => m.status === "included").length,
        2,
      );
    });
    test(`grupo de ovos de ${L}px ${horizontal ? "deitados" : "em pé"} permanece pendente sem divisão inventada`, () => {
      const { a, w, h } = imagem(L, { horizontal, grupo: true });
      const r = analyzeEggImage(a, w, h, 45, {
        comprimentoReferencia: L,
        revisarGrupos: true,
      });
      assert.equal(r.candidates.length, 1);
      assert.equal(r.candidates[0].aglomerado, true);
      assert.equal(
        classificarCandidatos(r.candidates, { referencias: [L, L, L] })
          .markers[0].status,
        "pending",
      );
    });
  }
test("ovos grandes próximos não são apagados pela supressão de duplicatas", () => {
  const { a, w, h } = imagem(100, { vizinhos: true });
  assert.equal(
    analyzeEggImage(a, w, h, 45, {
      comprimentoReferencia: 100,
      revisarGrupos: true,
    }).candidates.length,
    2,
  );
});
test("referências de tamanho incompatíveis não ativam calibração automática", () => {
  assert.equal(avaliarCalibracao([10, 40, 42]).comprimento, null);
  assert.ok(avaliarCalibracao([10, 40, 42]).aviso);
  assert.equal(avaliarCalibracao([38, 40, 42]).comprimento, 40);
});
test("círculos azuis da interface são identificados como possível marcação prévia", () => {
  const a = new Uint8ClampedArray(100 * 4);
  for (let i = 0; i < a.length; i += 4) a.set([180, 150, 120, 255], i);
  assert.equal(detectarMarcacoesColoridas(a), false);
  a.set([0, 150, 220, 255], 0);
  assert.equal(detectarMarcacoesColoridas(a), true);
});
