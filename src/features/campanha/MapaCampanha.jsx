import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { temRaioPorOvos } from "../../lib/campanhaModelo";

const TILE_RUAS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
const TILE_SATELITE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

export function MapaCampanha({
  estados,
  selecionada,
  onSelecionar,
  posicao,
  vistoria = false,
  camada = vistoria ? "vistoria" : "operacao",
  enquadrar = false,
}) {
  const el = useRef(),
    map = useRef(),
    tile = useRef(),
    layer = useRef(),
    you = useRef();
  const [satelite, setSatelite] = useState(false);
  const cb = useRef(onSelecionar);
  cb.current = onSelecionar;
  useEffect(() => {
    const m = L.map(el.current, { center: [-21.9339, -42.6089], zoom: 14 });
    map.current = m;
    tile.current = L.tileLayer(TILE_RUAS, {
      maxZoom: 19,
      attribution: "Tiles © Esri",
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    you.current = L.layerGroup().addTo(m);
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(el.current);
    return () => {
      observer.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    if (!tile.current) return;
    tile.current.setUrl(satelite ? TILE_SATELITE : TILE_RUAS);
  }, [satelite]);
  useEffect(() => {
    if (!layer.current) return;
    layer.current.clearLayers();
    for (const s of estados) {
      const p = s.ponto;
      const modoAtual = camada === "atual";
      const resultado = camada === "ovos";
      const inspecao = camada === "vistoria";
      const temLeitura = Boolean(s.leituraA || s.leituraB);
      const ambosLidos = Boolean(s.leituraA && s.leituraB);
      const quantidade = modoAtual
        ? temLeitura
          ? s.ovosTotal
          : null
        : resultado
          ? s.ovosTotal
          : s.vistoriaLiberada
            ? s.ovosTotal
            : null;
      let color = s.retirada
        ? "#177755"
        : s.atrasada
          ? "#ab3428"
          : s.instalacao
            ? "#2266a2"
            : "#657671";
      if (resultado || inspecao || (modoAtual && temLeitura)) {
        color =
          quantidade == null
            ? "#687773"
            : quantidade === 0
              ? "#367abc"
              : quantidade <= 20
                ? "#267353"
                : quantidade <= 50
                  ? "#805d14"
                  : quantidade <= 100
                    ? "#a44c13"
                    : "#a12d35";
      }
      const label = document.createElement("div");
      label.textContent =
        p.numero +
        (quantidade != null
          ? " · " + quantidade + (!ambosLidos ? "*" : "")
          : "");
      label.style.cssText = `background:${color};color:white;border:2px solid white;border-radius:9px;padding:3px 7px;font-size:12px;font-weight:800;white-space:nowrap;box-shadow:0 2px 5px #0004`;
      const marker = L.marker([p.latitude, p.longitude], {
        icon: L.divIcon({
          html: label,
          className: "",
          iconSize: [65, 27],
          iconAnchor: [20, 14],
        }),
      }).addTo(layer.current);
      const tooltip = document.createElement("span");
      if (modoAtual) {
        tooltip.textContent = temLeitura
          ? `OV-${p.numero} · ${s.ovosTotal} ovos` +
            (ambosLidos
              ? ` (A: ${s.ovosA} + B: ${s.ovosB})`
              : ` (${s.leituraA ? `1ª leitura: ${s.ovosA}` : `2ª leitura: ${s.ovosB}`})`)
          : `OV-${p.numero} · ${s.retirada ? "Campo encerrado · aguardando laboratório" : s.instalacao ? (s.atrasada ? "Visita atrasada" : "Em campo") : "Falta instalar"}`;
      } else {
        tooltip.textContent =
          "OV-" +
          p.numero +
          (resultado || inspecao
            ? quantidade == null
              ? " · aguardando resultados"
              : " · " + quantidade + " ovos"
            : "");
      }
      marker.bindTooltip(tooltip);
      marker.on("click", () => cb.current(p.id));
      const mostrarRaios =
        (modoAtual && temRaioPorOvos(s.ovosTotal)) ||
        (inspecao && s.vistoriaLiberada && temRaioPorOvos(s.ovosTotal));
      if (mostrarRaios) {
        L.circle([p.latitude, p.longitude], {
          radius: 200,
          color,
          fillColor: color,
          weight: selecionada === p.id ? 2.5 : 1.3,
          dashArray: "6, 6",
          fillOpacity: selecionada === p.id ? 0.08 : 0.03,
          interactive: false,
        }).addTo(layer.current);
        L.circle([p.latitude, p.longitude], {
          radius: 100,
          color,
          fillColor: color,
          weight: selecionada === p.id ? 3 : 1.8,
          fillOpacity: selecionada === p.id ? 0.16 : 0.09,
          interactive: false,
        }).addTo(layer.current);
      }
    }
  }, [estados, selecionada, camada]);
  const extensao = enquadrar ? estados.map(({ponto}) => [ponto.latitude,ponto.longitude].join(",")).join(";") : "";
  useEffect(() => {
    if(!extensao || selecionada || !map.current) return;
    const coords=extensao.split(";").map((par)=>par.split(",").map(Number));
    map.current.fitBounds(coords,{padding:[30,30],maxZoom:17});
  },[extensao,selecionada]);
  useEffect(() => {
    const p = estados.find((s) => s.ponto.id === selecionada)?.ponto;
    if (p && map.current) map.current.setView([p.latitude, p.longitude], 17);
  }, [selecionada]);
  useEffect(() => {
    if (!you.current) return;
    you.current.clearLayers();
    if (posicao) {
      L.circleMarker([posicao.latitude, posicao.longitude], {
        radius: 7,
        color: "#fff",
        weight: 3,
        fillColor: "#1666ba",
        fillOpacity: 1,
      })
        .addTo(you.current)
        .bindTooltip("Sua posição");
      L.circle([posicao.latitude, posicao.longitude], {
        radius: posicao.accuracy || 0,
        weight: 1,
        color: "#1666ba",
        fillOpacity: 0.05,
      }).addTo(you.current);
    }
  }, [posicao]);
  const modoOvos = camada === "ovos" || camada === "vistoria";
  const legenda =
    camada === "atual"
      ? [
          ["#657671", "Falta instalar"],
          ["#2266a2", "Em campo"],
          ["#367abc", "0 ovos"],
          ["#267353", "1–20"],
          ["#805d14", "21–50"],
          ["#a44c13", "51–100 · raios"],
          ["#a12d35", ">100 · raios 100/200 m"],
        ]
      : modoOvos
        ? [
            ["#687773", "Aguardando"],
            ["#367abc", "0 ovos"],
            ["#267353", "1–20"],
            ["#805d14", "21–50"],
            ["#a44c13", "51–100"],
            ["#a12d35", ">100"],
          ]
        : [
            ["#657671", "Falta instalar"],
            ["#2266a2", "Em campo"],
            ["#177755", "Encerrada"],
            ["#ab3428", "Atrasada"],
          ];
  return (
    <div className="ciclo-map-wrap">
      <div className="ciclo-map-controls">
        <button
          type="button"
          className="ciclo-button"
          aria-pressed={satelite}
          onClick={() => setSatelite((v) => !v)}
        >
          {satelite ? "Ver ruas" : "Satélite"}
        </button>
        {posicao && (
          <button
            type="button"
            className="ciclo-button"
            onClick={() =>
              map.current?.setView([posicao.latitude, posicao.longitude], 17)
            }
          >
            Minha posição
          </button>
        )}
      </div>
      <div
        ref={el}
        className="ciclo-map"
        aria-label={
          vistoria
            ? "Mapa das armadilhas com raio de ação de 200 metros"
            : "Mapa dos pontos fixos do novo ciclo"
        }
      />
      <div className="ciclo-map-legend" aria-label="Legenda do mapa">
        {legenda.map(([cor, rotulo]) => (
          <span key={rotulo}>
            <i style={{ background: cor }} />
            {rotulo}
          </span>
        ))}
      </div>
    </div>
  );
}
