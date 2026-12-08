-- Estruturas novas: as tabelas traps, readings e historical_readings são preservadas.
CREATE TABLE IF NOT EXISTS campanhas (
 id TEXT PRIMARY KEY, nome TEXT NOT NULL, inicio TEXT NOT NULL,
 dias_exposicao INTEGER NOT NULL DEFAULT 5 CHECK(dias_exposicao BETWEEN 1 AND 7),
 ativa INTEGER NOT NULL DEFAULT 1 CHECK(ativa IN (0,1)), criada_em TEXT NOT NULL, criada_por TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uma_campanha_ativa ON campanhas(ativa) WHERE ativa=1;
CREATE TABLE IF NOT EXISTS campanha_eventos (
 id TEXT PRIMARY KEY, campanha_id TEXT NOT NULL REFERENCES campanhas(id),
 armadilha_id TEXT NOT NULL REFERENCES traps(id), versao INTEGER NOT NULL,
 tipo TEXT NOT NULL, ocorrido_em TEXT NOT NULL, payload_json TEXT NOT NULL,
 recebido_em TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(campanha_id,armadilha_id,versao)
);
CREATE TABLE IF NOT EXISTS campanha_leituras (
 id TEXT PRIMARY KEY, campanha_id TEXT NOT NULL REFERENCES campanhas(id),
 armadilha_id TEXT NOT NULL REFERENCES traps(id), palheta TEXT NOT NULL CHECK(palheta IN ('A','B')),
 versao INTEGER NOT NULL, payload_json TEXT NOT NULL,
 recebido_em TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(campanha_id,armadilha_id,palheta,versao)
);
CREATE TABLE IF NOT EXISTS campanha_atribuicoes (
 campanha_id TEXT NOT NULL REFERENCES campanhas(id), armadilha_id TEXT NOT NULL REFERENCES traps(id),
 agente TEXT NOT NULL, PRIMARY KEY(campanha_id,armadilha_id)
);
