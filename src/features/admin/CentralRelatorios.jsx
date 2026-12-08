import React, { useMemo, useState, useEffect } from 'react';
import { Download, Calendar } from 'lucide-react';
import {
  adaptarArmadilhasParaCiclo,
  calcularMetricasCiclo,
  CICLO_SEMANA_1,
  CICLO_SEMANA_2,
  CICLO_ID_ATUAL,
  CICLO_ID_ANTERIOR
} from '../../lib/ciclosOvitrampas';
import { FAIXAS_RISCO, faixaDeOvos, temLeitura, agruparPorPoligono, montarRotulosOvos, mesclarCiclos, metricasAmbas, idvDe } from '../../lib/mapaPoligonos';
import { gerarPdfMapaCalor } from '../../lib/pdfMapaCalor';
import { gerarRelatorioSesRjLimpo, prepararDadosCampanhaParaPdf } from '../../lib/pdfRelatorioSesRjLimpo';
import { gerarRelatorioEntomologicoLimpo } from '../../lib/pdfRelatorioEntomologicoLimpo';
import { gerarPdfTabelaContaOvos } from '../../lib/pdfRelatorioContaOvos';
import { temAcessoEquipe } from '../../lib/acessoEquipe';
import { carregarCampanha, dadosDaCampanha } from '../../lib/campanhaStore';

/**
 * Central de relatorios: preto no branco; cor so nas faixas de risco (azul, verde, amarelo, laranja, vermelho).
 */
export function CentralRelatorios({
  armadilhas = [],
  armadilhasBrutas = [],
  todasLeituras = [],
  campanhaAtiva,
  fundoMapa,
  onMudarFundoMapa,
  isDemo = false,
  campanhasNovas = [],
  leiturasPorCampanha = {},
  pontosPorCampanha = {}
}) {
  const baseBruta = armadilhasBrutas && armadilhasBrutas.length > 0 ? armadilhasBrutas : armadilhas;
  const [ocupado, setOcupado] = useState(null);
  const [campanhaRelatorio, setCampanhaRelatorio] = useState(
    () => (campanhasNovas.find((c) => c.ativa) || campanhasNovas[0])?.id || campanhaAtiva || CICLO_ID_ANTERIOR
  );

  // Com campanhas novas cadastradas, a escolha é feita pelos botões abaixo.
  useEffect(() => {
    if (campanhasNovas.length > 0) {
      const existe =
        campanhaRelatorio === CICLO_ID_ANTERIOR ||
        campanhasNovas.some((c) => c.id === campanhaRelatorio);
      if (!existe) {
        const padrao = (campanhasNovas.find((c) => c.ativa) || campanhasNovas[0])?.id;
        if (padrao) setCampanhaRelatorio(padrao);
      }
    } else if (campanhaAtiva) {
      setCampanhaRelatorio(campanhaAtiva);
    }
  }, [campanhaAtiva, campanhasNovas, campanhaRelatorio]);

  const campanhaNovaSel = campanhasNovas.find((c) => c.id === campanhaRelatorio) || null;

  // Garante que campanhas novas (ativas ou encerradas) carreguem seu snapshot real do servidor se ainda não estiver em memória.
  useEffect(() => {
    if (!campanhaNovaSel?.id) return;
    carregarCampanha(campanhaNovaSel.id).catch(() => {});
  }, [campanhaNovaSel?.id]);

  // Campanha nova usa só as próprias leituras; as antigas nunca entram.
  const leiturasBrutas = useMemo(() => {
    if (!campanhaNovaSel) return todasLeituras;
    const daProp = leiturasPorCampanha[campanhaNovaSel.id];
    if (Array.isArray(daProp) && daProp.length > 0) return daProp;
    const doStore = dadosDaCampanha(campanhaNovaSel.id)?.leituras;
    return Array.isArray(doStore) ? doStore : [];
  }, [campanhaNovaSel, leiturasPorCampanha, todasLeituras]);

  const cadastroRelatorio = campanhaNovaSel ? pontosPorCampanha[campanhaRelatorio] : baseBruta;
  const { armadilhasLimpa: base, leiturasLimpa: leiturasRel } = useMemo(
    () => prepararDadosCampanhaParaPdf(cadastroRelatorio, leiturasBrutas, campanhaRelatorio),
    [cadastroRelatorio, leiturasBrutas, campanhaRelatorio]
  );

  const rotuloCampanha = campanhaNovaSel ? campanhaNovaSel.nome : undefined;

  const ciclos = useMemo(() => {
    const A = adaptarArmadilhasParaCiclo(base, leiturasRel, CICLO_SEMANA_1, campanhaRelatorio);
    const B = adaptarArmadilhasParaCiclo(base, leiturasRel, CICLO_SEMANA_2, campanhaRelatorio);
    return { A, B, mA: calcularMetricasCiclo(A), mB: calcularMetricasCiclo(B) };
  }, [base, leiturasRel, campanhaRelatorio]);

  const executar = async (chave, fn) => {
    try {
      setOcupado(chave);
      await fn();
    } catch (e) {
      console.error(e);
      alert('Não foi possível gerar este relatório. Tente novamente.');
    } finally {
      setOcupado(null);
    }
  };

  // Sempre os tres: Ciclo A, Ciclo B e Ambas, num unico arquivo
  const mapaPdf = () =>
    executar('mapa', () => {
      const AB = mesclarCiclos(ciclos.A, ciclos.B);
      return gerarPdfMapaCalor({
        secoes: [
          { armadilhas: ciclos.A, grupos: agruparPorPoligono(ciclos.A), metricas: ciclos.mA, ciclo: 'A' },
          { armadilhas: ciclos.B, grupos: agruparPorPoligono(ciclos.B), metricas: ciclos.mB, ciclo: 'B' },
          { armadilhas: AB, grupos: agruparPorPoligono(AB), metricas: metricasAmbas(AB), ciclo: 'Ambas' }
        ],
        territorioLabel: 'Todo o município',
        fundo: fundoMapa,
        estilo: 'nevoeiro',
        rotulos: montarRotulosOvos(ciclos.A, ciclos.B),
        isDemo,
        rotuloCampanha
      });
    });

  const contagemFaixas = (lista) =>
    FAIXAS_RISCO.map((f) => ({ ...f, n: lista.filter((a) => faixaDeOvos(a.ultimosOvos).id === f.id && (f.id !== 'sem_leitura' ? temLeitura(a) : !temLeitura(a))).length }));

  const botao = (chave, rotulo, onClick) => (
    <button
      type="button"
      onClick={onClick}
      disabled={ocupado !== null || !cadastroRelatorio || (chave !== 'conta-ovos' && base.length === 0)}
      className="px-3 py-1.5 text-xs font-bold rounded-lg border border-black bg-white text-black hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1.5"
    >
      <Download size={13} />
      {ocupado === chave ? 'Gerando...' : rotulo}
    </button>
  );

  const bloco = (titulo, descricao, acoes, aviso) => (
    <div className="border border-slate-300 rounded-xl bg-white p-4 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-black text-black">{titulo}</div>
        <div className="text-xs text-slate-600 mt-0.5">{descricao}</div>
        {aviso && <div className="text-[11px] font-semibold text-black mt-1">{aviso}</div>}
      </div>
      <div className="flex flex-wrap gap-2">{acoes}</div>
    </div>
  );

  const linhaCiclo = (nome, m, lista) => (
    <div className="border border-slate-300 rounded-xl bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-sm font-black text-black">{nome}</div>
        <div className="text-xs text-slate-600">
          {!cadastroRelatorio ? 'Dados da campanha indisponíveis' : m.total === 0
            ? 'Sem instalações registradas'
            : `${m.totalLidas} de ${m.total} palhetas lidas${m.totalLidas < m.total ? ' (parcial)' : ' (completo)'}`}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2 text-center">
        {[
          ['Ovos', m.totalOvos],
          ['IPO', m.totalLidas > 0 ? `${m.ipo.toFixed(1).replace('.', ',')}%` : '-'],
          ['IDO', m.totalLidas > 0 ? m.ido.toFixed(1).replace('.', ',') : '-'],
          ['IDV', m.totalLidas > 0 ? idvDe(m).toFixed(1).replace('.', ',') : '-']
        ].map(([t, v]) => (
          <div key={t}>
            <div className="text-[10px] font-bold uppercase text-slate-500">{t}</div>
            <div className="text-lg font-black text-black">{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {contagemFaixas(lista).map((f) => (
          <span key={f.id} className="flex items-center gap-1 text-[11px] text-slate-700">
            <i className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: f.cor }} />
            {f.label}: <b className="text-black">{f.n}</b>
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto w-full p-3 sm:p-5 flex flex-col gap-4 text-black">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-black leading-tight">Relatórios</h1>
          <p className="text-xs text-slate-600">PDF em A4, preto no branco; a cor aparece só nos mapas, gráficos e faixas de risco.</p>
        </div>
        <div className="flex items-center gap-1 text-xs font-bold">
          <span className="text-slate-600 mr-1">Mapas dos PDFs:</span>
          {[['vetorial', 'Mapa'], ['satelite', 'Satélite']].map(([k, r]) => (
            <button
              key={k}
              type="button"
              onClick={() => onMudarFundoMapa && onMudarFundoMapa(k)}
              className={`px-3 py-1.5 rounded-lg border ${fundoMapa === k ? 'bg-black text-white border-black' : 'bg-white text-slate-700 border-slate-300'}`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* SELEÇÃO DO CICLO DOS RELATÓRIOS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-300 rounded-xl p-3.5">
        <div>
          <span className="text-xs font-black text-black block">Ciclo dos Dados para Emissão de Relatórios:</span>
          <span className="text-[11px] text-slate-600">
            {campanhaNovaSel
              ? `${campanhaNovaSel.nome} — ${campanhaNovaSel.ativa ? 'campanha em andamento' : 'campanha encerrada'}; só as leituras desta campanha entram no relatório`
              : campanhaRelatorio === CICLO_ID_ATUAL
                ? 'Novo Ciclo (2026/2027) — Monitoramento epidemiológico em andamento'
                : 'Ciclo Anterior (Ano Passado) — Dados oficiais consolidados de Setembro/2026 (Preservados)'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-slate-300 shrink-0">
          {campanhasNovas.length === 0 && (
            <button
              type="button"
              onClick={() => setCampanhaRelatorio(CICLO_ID_ATUAL)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                campanhaRelatorio === CICLO_ID_ATUAL ? 'bg-black text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Novo Ciclo (2026/2027)
            </button>
          )}
          {campanhasNovas.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCampanhaRelatorio(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                campanhaRelatorio === c.id ? 'bg-black text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {c.nome}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCampanhaRelatorio(CICLO_ID_ANTERIOR)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              campanhaRelatorio === CICLO_ID_ANTERIOR ? 'bg-black text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Ano Passado (Set/2026)
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        {linhaCiclo('Ciclo A', ciclos.mA, ciclos.A)}
        {linhaCiclo('Ciclo B', ciclos.mB, ciclos.B)}
      </div>

      {isDemo && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-center gap-2.5 text-amber-900 text-xs">
          <span className="text-base">⚠️</span>
          <div>
            <span className="font-bold">Modo Demonstração Ativo:</span> Todos os relatórios gerados nesta tela receberão automaticamente a <b>marca d'água "VERSÃO DEMONSTRAÇÃO"</b> e terão todos os endereços e nomes de moradores anonimizados com <b>XXX</b>.
          </div>
        </div>
      )}

      {bloco(
        'Relatório técnico SES-RJ',
        'Documento oficial para a Secretaria de Estado de Saúde: indicadores, gráficos de Ciclo A, B e Ambas, mapas de calor da cidade e dos distritos e inventário anônimo.',
        botao('ses', 'Baixar PDF', () =>
          executar('ses', () => gerarRelatorioSesRjLimpo(base, leiturasRel, { fundo: fundoMapa, isDemo, campanha: campanhaRelatorio, rotuloCampanha, diasExposicao: campanhaNovaSel?.diasExposicao }))
        ),
        isDemo ? 'Versão Demonstração: Marca d\'água de fundo e dados anonimizados.' : 'Anônimo: sem nomes de moradores nem endereços.'
      )}

      {bloco(
        'Mapa de calor por quarteirão',
        'Mapa do município com quarteirões coloridos, ampliação da sede, mapa de calor em nevoeiro e tabela das armadilhas.',
        botao('mapa', 'Baixar PDF (A, B e Ambas)', mapaPdf),
        isDemo ? 'Versão Demonstração: Marca d\'água no fundo da página.' : 'Uso interno.'
      )}

      {bloco(
        'Relatório de resultados (consolidado)',
        'Mesmo conteúdo do relatório SES-RJ (indicadores, gráficos de Ciclo A, B e Ambas e mapas de calor da cidade e dos distritos), com as armadilhas identificadas por OV-NN.',
        botao('consolidado', 'Baixar PDF', () =>
          executar('consolidado', () => gerarRelatorioSesRjLimpo(base, leiturasRel, { fundo: fundoMapa, variante: 'resultados', isDemo, campanha: campanhaRelatorio, rotuloCampanha, diasExposicao: campanhaNovaSel?.diasExposicao }))
        ),
        isDemo ? 'Versão Demonstração: Marca d\'água no fundo da página.' : 'Uso interno.'
      )}

      {bloco(
        'Relatório entomológico detalhado',
        'Uma linha por armadilha: morador e endereço (com o acesso da equipe), palheta e ovos de A e de B, situação.',
        botao('entomologico', 'Baixar PDF', () =>
          executar('entomologico', () => gerarRelatorioEntomologicoLimpo(cadastroRelatorio, leiturasRel, { isDemo, campanha: campanhaRelatorio, rotuloCampanha }))
        ),
        isDemo
          ? 'Versão Demonstração: Nomes e endereços anonimizados com XXX e marca d\'água no fundo.'
          : temAcessoEquipe()
            ? 'Uso interno: contém nome e endereço de moradores. Não enviar para fora.'
            : 'Uso interno. Sem o "Acesso da equipe" (tela inicial), nomes e endereços saem em branco.'
      )}

      {bloco(
        'Tabela de Coordenadas para Conta Ovos - 56 Armadilhas',
        'Tabela oficial em A4 paisagem com todas as 56 ovitrampas de Carmo-RJ (sede e distritos): dados cadastrais, endereço, bairro, quarteirão e coordenadas completas prontas para cópia/colagem no sistema Conta Ovos (Fiocruz/MS).',
        botao('conta-ovos', 'Baixar PDF', () =>
          executar('conta-ovos', () => gerarPdfTabelaContaOvos(cadastroRelatorio, { isDemo, campanha: campanhaRelatorio }))
        ),
        isDemo
          ? 'Versão Demonstração: Endereços e moradores substituídos por XXX com marca d\'água no fundo.'
          : 'Padrão oficial WGS-84 / SIRGAS 2000 com timbres da Prefeitura e Vigilância Ambiental.'
      )}

      {!campanhaNovaSel && campanhaRelatorio === CICLO_ID_ANTERIOR && (
        <>
          {bloco(
            'Plano Operacional Completo Revisado - 8 Páginas (Técnico Oficial)',
            'Versão técnica aprofundada: matriz de priorização e buffers locais (100m, 80m, 50m, 30m), programação semanal dos 10 agentes, mapas de calor dos dois ciclos (1.017 e 2.665 ovos) com polígonos dos quarteirões Q-xx nas cores das microáreas, Anexo A com as 56 ovitrampas e referências do MS.',
            <a
              href="/PLANO_DE_ACAO_OPERACIONAL_OVITRAMPAS_CARMO_RJ_REVISADO.pdf"
              download="PLANO_DE_ACAO_OPERACIONAL_OVITRAMPAS_CARMO_RJ_REVISADO.pdf"
              className="px-3 py-1.5 text-xs font-bold rounded-lg border border-red-700 bg-red-700 text-white hover:bg-red-800 flex items-center gap-1.5 shadow-xs"
            >
              <Download size={13} />
              Baixar PDF Revisado (8 Págs)
            </a>,
            'Oficial: 8 páginas completas com mapas dos dois ciclos, polígonos Q-xx e assinatura institucional da Vigilância em Saúde.'
          )}

          {bloco(
            'Plano Operacional Resumido de Campo - 2 Páginas (Ação Rápida)',
            'Guia prático para prancheta: distribuição diária dos 10 agentes, alvos de segunda a sexta com endereços e moradores, checklist dos 5 passos e mapas de nevoeiro térmico da sede e distritos.',
            <a
              href="/PLANO_DE_ACAO_OPERACIONAL_OVITRAMPAS_CARMO_RJ.pdf"
              download="PLANO_DE_ACAO_OPERACIONAL_OVITRAMPAS_CARMO_RJ.pdf"
              className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-900 bg-slate-900 text-white hover:bg-slate-800 flex items-center gap-1.5 shadow-xs"
            >
              <Download size={13} />
              Baixar PDF de Campo (2 Págs)
            </a>,
            'Oficial: 2 páginas A4 compactas prontas para impressão rápida.'
          )}
        </>
      )}
    </div>
  );
}
