-- Auditoria do encerramento de campanha (inclusive teste ou interrompida). Apenas adiciona colunas;
-- nenhum dado existente e alterado.
ALTER TABLE campanhas ADD COLUMN encerrada_em TEXT;
ALTER TABLE campanhas ADD COLUMN encerrada_por TEXT;
ALTER TABLE campanhas ADD COLUMN encerramento_motivo TEXT;
