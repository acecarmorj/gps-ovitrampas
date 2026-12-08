import React from "react";
// Barra grande e fixa do campo: diz, sem abrir menu, se o que foi confirmado já chegou à central.
const hora = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
export function estadoSync({
  online,
  erro,
  pendentes,
  conflitos,
  enviando,
  ultimaSync,
}) {
  if (conflitos > 0)
    return {
      tom: "erro",
      titulo: `${conflitos} registro(s) recusado(s) pela central`,
      detalhe: "Avise a coordenação. O registro continua guardado no aparelho.",
    };
  if (!online)
    return {
      tom: "aviso",
      titulo: "Sem internet",
      detalhe: pendentes
        ? `${pendentes} registro(s) salvo(s) neste aparelho. Serão enviados quando o sinal voltar.`
        : "Pode continuar trabalhando: tudo fica salvo neste aparelho.",
    };
  if (enviando)
    return { tom: "aviso", titulo: "Enviando…", detalhe: "", ocupado: true };
  if (erro)
    return {
      tom: "aviso",
      titulo: "Central indisponível agora",
      detalhe: pendentes
        ? `${pendentes} registro(s) aguardando envio. Nada foi perdido.`
        : "Nada foi perdido. O app tenta de novo sozinho.",
      acao: true,
    };
  if (pendentes > 0)
    return {
      tom: "aviso",
      titulo: `${pendentes} aguardando envio`,
      detalhe: "Salvo neste aparelho.",
      acao: true,
    };
  return {
    tom: "ok",
    titulo: "Tudo enviado",
    detalhe: ultimaSync ? `Atualizado às ${hora(ultimaSync)}` : "",
  };
}
export function BarraSync({ info, onEnviar }) {
  const e = estadoSync(info);
  return (
    <div
      className={`campo-sync campo-sync-${e.tom}`}
      role="status"
      aria-live="polite"
      data-estado={e.tom}
    >
      <div>
        <strong>{e.titulo}</strong>
        {e.detalhe && <small>{e.detalhe}</small>}
      </div>
      {e.acao && (
        <button
          type="button"
          className="ciclo-button"
          onClick={onEnviar}
          disabled={info.enviando}
        >
          Enviar agora
        </button>
      )}
    </div>
  );
}
