export async function baixarMapasCampanha(pontos, onProgress) {
  if (!navigator.onLine)
    throw new Error("Conecte-se à internet para baixar os mapas.");
  const urls = new Set();
  for (const p of pontos)
    for (const z of [16, 17]) {
      const n = 2 ** z,
        rad = (p.latitude * Math.PI) / 180,
        x = Math.floor(((p.longitude + 180) / 360) * n),
        y = Math.floor(
          ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
        );
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          urls.add(
            `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y + dy}/${x + dx}`,
          );
    }
  const lista = [...urls],
    cache = await caches.open("ovitrampas-tiles-v1");
  let index = 0,
    done = 0,
    erros = 0;
  async function worker() {
    while (index < lista.length) {
      const url = lista[index++];
      try {
        if (!(await cache.match(url))) {
          const c = new AbortController(),
            t = setTimeout(() => c.abort(), 15000);
          try {
            const r = await fetch(url, { signal: c.signal });
            if (!r.ok) throw new Error();
            await cache.put(url, r);
          } finally {
            clearTimeout(t);
          }
        }
      } catch {
        erros++;
      }
      done++;
      onProgress?.(done, lista.length);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (erros)
    throw new Error(
      `${done - erros}/${lista.length} mapas salvos. Não foi possível baixar ${erros}; tente novamente para completar.`,
    );
}
