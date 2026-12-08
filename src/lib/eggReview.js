// Classificação operacional de candidatos. Os escores não representam probabilidade clínica.
const median = (a) => {
  const s = [...a].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
export function avaliarCalibracao(referencias = []) {
  const validas = referencias
    .filter((v) => Number.isFinite(v) && v >= 6)
    .sort((a, b) => a - b);
  if (validas.length < 3) return { comprimento: null, aviso: null };
  const mediana = median(validas);
  if (validas[0] < mediana * 0.55 || validas.at(-1) > mediana * 1.7)
    return {
      comprimento: null,
      aviso:
        "As medidas são muito diferentes. Meça três ovos isolados, sem incluir grupos ou fibras.",
    };
  return { comprimento: mediana, aviso: null };
}
export function detectarMarcacoesColoridas(rgba) {
  let coloridos = 0,
    total = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i],
      g = rgba[i + 1],
      b = rgba[i + 2];
    total++;
    if (
      (b > r + 35 && g > r + 25 && b > 80) ||
      (g > r + 40 && g > b + 10 && g > 90)
    )
      coloridos++;
  }
  return total > 0 && coloridos / total > 0.002;
}
export function classificarCandidatos(
  candidatos,
  { referencias = [], roi = null } = {},
) {
  const { comprimento } = avaliarCalibracao(referencias);
  const incluidos = [],
    duvidas = [],
    descartados = [];
  for (const c of candidatos) {
    if (
      roi &&
      (c.x < roi.x || c.y < roi.y || c.x > roi.x + roi.w || c.y > roi.y + roi.h)
    )
      continue;
    const b = c.bbox;
    const longo = b
      ? Math.max(b.maxX - b.minX + 1, b.maxY - b.minY + 1)
      : 2 * (c.rx || c.radius || 0);
    const pequeno =
      comprimento &&
      (longo < comprimento * 0.45 ||
        c.area < comprimento * comprimento * 0.045);
    const motivo = pequeno
      ? "Muito menor que os ovos de referência"
      : !comprimento
        ? "Sem referência de tamanho"
        : c.aglomerado || c.parteDeAglomerado
          ? "Possível grupo de ovos"
          : longo < comprimento * 0.7 || longo > comprimento * 1.65
            ? "Tamanho diferente da referência"
            : c.score < 0.58
              ? "Formato ou contraste exige revisão"
              : null;
    const m = {
      ...c,
      id: c.id || `auto-${Math.round(c.x * 2)}-${Math.round(c.y * 2)}`,
      status: pequeno ? "excluded" : motivo ? "pending" : "included",
      motivo,
    };
    (pequeno ? descartados : motivo ? duvidas : incluidos).push(m);
  }
  return { markers: [...incluidos, ...duvidas], descartados, comprimento };
}
export function mesclarSugestoesIA(markers, pontos, comprimento = 14) {
  const saida = markers.map((m) => ({ ...m })),
    usados = new Set();
  for (const m of saida) {
    let melhor = -1,
      dist = Math.max(3, comprimento * 0.45);
    pontos.forEach((p, i) => {
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (!usados.has(i) && d < dist) {
        melhor = i;
        dist = d;
      }
    });
    if (melhor >= 0) {
      usados.add(melhor);
      m.concordaIA = true;
    } else if (!m.revisado && m.source !== "manual") {
      m.status = "pending";
      m.motivo = "O detector e a IA divergem";
    }
  }
  pontos.forEach((p, i) => {
    if (!usados.has(i))
      saida.push({
        ...p,
        id: `ia-${i}-${Math.round(p.x)}-${Math.round(p.y)}`,
        source: "ia",
        status: "pending",
        motivo: "Sugestão adicional da IA",
        radius: comprimento / 2,
      });
  });
  return saida;
}
export function resumoRevisao(markers) {
  return {
    total: markers.filter((m) => m.status === "included").length,
    pendentes: markers.filter((m) => m.status === "pending").length,
  };
}
export function filaPalhetas(armadilhas, leituras) {
  return armadilhas
    .flatMap((a) => {
      const palhetas = a.palhetasRecolhidas || [
        String(a.palhetaRecolhida || a.palheta).slice(-1),
      ];
      return palhetas
        .filter((p) => ["A", "B"].includes(p))
        .map((p) => {
          const codigo = String(a.numero).padStart(2, "0") + p;
          const anteriores = leituras.filter(
            (l) =>
              l.armadilhaId === a.id &&
              String(l.numeroPalheta).toUpperCase() === codigo,
          );
          return {
            id: a.id + "-" + p,
            armadilha: a,
            palheta: p,
            codigo,
            lida: anteriores.length > 0,
            emCampo: a.campoConfirmado ? Boolean(a.campoConfirmado[p]) : true,
          };
        });
    })
    .sort(
      (a, b) =>
        Number(a.lida) - Number(b.lida) ||
        Number(!a.emCampo) - Number(!b.emCampo) ||
        Number(a.armadilha.numero) - Number(b.armadilha.numero) ||
        a.palheta.localeCompare(b.palheta),
    );
}
