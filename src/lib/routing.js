import { useState, useEffect } from "react";

/**
 * Normaliza caminhos URL para as rotas canônicas do sistema
 * Igual ao padrão de rotas do MOTOJA
 */
export function normalizePath(pathname) {
  const clean = (pathname || "/").replace(/\/+$/, "") || "/";
  if (["/laboratorio", "/lab", "/ovos"].includes(clean)) return "/laboratorio";
  if (["/admin", "/administrador", "/painel"].includes(clean)) return "/admin";
  if (
    [
      "/campo",
      "/instalar",
      "/agente",
      "/acao",
      "/larissa",
      "/plano",
      "/plano-de-acao",
      "/bloqueio",
      "/app-agente",
      "/vistoria",
      "/mapa",
      "/acompanhamento",
      "/rotas",
      "/calor",
      "/mapa-calor",
      "/planejamento",
      "/cenario-ideal",
      "/ideal",
      "/publico",
      "/transparencia",
      "/portal",
    ].includes(clean)
  )
    return "/campo";
  return "/guia";
}

/**
 * Hook para sincronizar navegação com a barra de endereços do navegador (SPA)
 */
export function useAppPath() {
  const [path, setPath] = useState(() => {
    if (typeof window === "undefined") return "/guia";
    const next = normalizePath(window.location.pathname);
    const current =
      (window.location.pathname || "/").replace(/\/+$/, "") || "/";
    if (next !== current && window.history?.replaceState) {
      window.history.replaceState(
        {},
        "",
        next + window.location.search + window.location.hash,
      );
    }
    return next;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onPop = () => {
      const next = normalizePath(window.location.pathname);
      const current =
        (window.location.pathname || "/").replace(/\/+$/, "") || "/";
      if (next !== current && window.history?.replaceState) {
        window.history.replaceState(
          {},
          "",
          next + window.location.search + window.location.hash,
        );
      }
      setPath(next);
    };

    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = (to) => {
    const next = normalizePath(to);
    if (typeof window !== "undefined" && window.history?.pushState) {
      if (next !== path) {
        window.history.pushState({}, "", next);
      }
    }
    setPath(next);
  };

  return { path, navigate };
}
