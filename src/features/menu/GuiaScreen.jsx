import React from "react";
import {
  Navigation,
  FlaskConical,
  ShieldCheck,
  ArrowUpRight,
  RefreshCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AcessoEquipe } from "../../components/AcessoEquipe";
import { DevCredit } from "../../components/DevCredit";
import "../campanha/campanha.css";
export function GuiaScreen({
  onNavegar,
  campanha,
  totalArmadilhas,
  syncInfo,
  onForcarSync,
  isMuted,
  onToggleMute,
}) {
  const modulos = [
    {
      rota: "/campo",
      icon: Navigation,
      titulo: "Trabalho de campo",
      descricao:
        "Instalar, trocar e retirar palhetas. Depois, consultar os ovos e registrar as vistorias no raio de 200 metros.",
      tag: "Um app para todo o ciclo",
    },
    {
      rota: "/laboratorio",
      icon: FlaskConical,
      titulo: "Laboratório de ovos",
      descricao:
        "Receber as palhetas recolhidas e lançar as contagens do novo ciclo.",
      tag: "Resultados da campanha",
    },
    {
      rota: "/admin",
      icon: ShieldCheck,
      titulo: "Administrador",
      descricao:
        "Acompanhar as visitas do dia, os resultados do laboratório e o histórico das campanhas.",
      tag: "Coordenação e histórico",
    },
  ];
  return (
    <div className="ciclo-page">
      <div className="ciclo-wrap" style={{ maxWidth: 760 }}>
        <header style={{ padding: "15px 0 10px" }}>
          <div className="ciclo-row">
            <span className="ciclo-eyebrow">
              Vigilância entomológica · Carmo RJ
            </span>
            <button
              className="ciclo-button"
              aria-label={isMuted ? "Ativar som" : "Silenciar som"}
              onClick={onToggleMute}
            >
              {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
          </div>
          <h1 className="ciclo-title" style={{ fontSize: 35 }}>
            GPS Ovitrampas
          </h1>
          <p className="ciclo-muted">
            {totalArmadilhas} pontos fixos. Do trabalho de campo à ação no
            território.
          </p>
        </header>
        <section className="ciclo-card" style={{ background: "#eaf5ee" }}>
          <div className="ciclo-eyebrow">Campanha em campo</div>
          <h2 style={{ fontSize: 20, fontWeight: 800, margin: "6px 0" }}>
            {campanha?.nome || "Novo ciclo em preparação"}
          </h2>
          <p className="ciclo-muted">
            {campanha
              ? "5 dias após cada instalação ou troca. Acompanhe a data prevista de cada ponto."
              : "Os endereços estão preservados. A coordenação abre a campanha no administrador."}
          </p>
          <button className="ciclo-link" onClick={onForcarSync}>
            <RefreshCw
              size={13}
              style={{ display: "inline", marginRight: 5 }}
            />
            {syncInfo.totalPendentes
              ? `${syncInfo.totalPendentes} registros aguardando envio`
              : syncInfo.isOnline
                ? "Atualizar com a central"
                : "Dados disponíveis neste aparelho"}
          </button>
        </section>
        <nav aria-label="Módulos do aplicativo">
          {modulos.map(({ rota, icon: Icon, titulo, descricao, tag }) => (
            <button
              key={rota}
              onClick={() => onNavegar(rota)}
              className="ciclo-card"
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              <div className="ciclo-row">
                <span className="ciclo-pill">{tag}</span>
                <Icon size={24} />
              </div>
              <h2
                style={{ fontSize: 21, fontWeight: 800, margin: "12px 0 6px" }}
              >
                {titulo}{" "}
                <ArrowUpRight size={17} style={{ display: "inline" }} />
              </h2>
              <p className="ciclo-muted">{descricao}</p>
            </button>
          ))}
        </nav>
        <footer style={{ textAlign: "center", padding: "20px 0" }}>
          <AcessoEquipe />
          <p className="ciclo-muted" style={{ margin: "15px 0" }}>
            Prefeitura Municipal de Carmo · Vigilância em Saúde Ambiental
          </p>
          <DevCredit />
        </footer>
      </div>
    </div>
  );
}
