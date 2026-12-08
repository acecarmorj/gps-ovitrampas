import { LaboratorioFila } from './LaboratorioFila';
import { getAgente, temAcessoEquipe } from '../../lib/acessoEquipe';
import React, { useState, useEffect, useRef } from 'react';
import {
  FlaskConical, CheckCircle2, Plus, Minus,
  Camera, X, History, Check, Sparkles, Bot, Bug, Key, Images
} from 'lucide-react';
import {
  registrarLeituraLaboratorio,
  getLeituras,
  compressImage
} from '../../lib/storage';
import {
  CICLO_ID_ATUAL,
  CICLO_ID_ANTERIOR,
  classificarCampanhaLeitura,
  getCampanhaAtiva
} from '../../lib/ciclosOvitrampas';
import { playSuccessSound } from '../../lib/soundAlert';
import { AssistenteContadorOvos } from './AssistenteContadorOvos';
import { IdentificadorEspecies } from './IdentificadorEspecies';
import { ModalConfigChaveGemini } from './ModalConfigChaveGemini';
import { FotosSalvasScreen } from './FotosSalvasScreen';
import { faixaDeOvos } from '../../lib/mapaPoligonos';
import { Calendar } from 'lucide-react';

function LaboratorioLegado({
  armadilhas = [],
  armadilhaPreSelecionada = null,
  onLeituraConcluida,
  campanhaAtiva,
  onMudarCampanha,
  campanhaNova = null,
  leiturasCampanha = [],
  salvarLeituraCampanha
}) {
  const fileInputRef = useRef(null);

  // Aba ativa: 'palhetas' ou 'especies'
  const [abaAtiva, setAbaAtiva] = useState('palhetas');

  // Estados da leitura de palheta
  const [numeroArmadilha, setNumeroArmadilha] = useState('');
  const [armadilhaId, setArmadilhaId] = useState('');
  const [numeroPalheta, setNumeroPalheta] = useState('P-01');
  const [qtdOvos, setQtdOvos] = useState(0);
  const [fotoPalheta, setFotoPalheta] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [sucessoMsg, setSucessoMsg] = useState(null);
  const [cicloLeitura, setCicloLeitura] = useState(() => campanhaAtiva || getCampanhaAtiva());
  const [filtroCicloHistorico, setFiltroCicloHistorico] = useState('todos');

  useEffect(() => {
    if (campanhaAtiva) setCicloLeitura(campanhaAtiva);
  }, [campanhaAtiva]);

  // Assistente de IA de Ovos
  const [mostrarAssistente, setMostrarAssistente] = useState(false);
  const [laudoAuditoria, setLaudoAuditoria] = useState(null);
  const [mostrarModalChave, setMostrarModalChave] = useState(false);
  const [mostrarFotosSalvas, setMostrarFotosSalvas] = useState(false);

  // Histórico de Leituras salvas offline
  const [historicoLeituras, setHistoricoLeituras] = useState([]);

  useEffect(() => {
    setHistoricoLeituras(campanhaNova ? leiturasCampanha : getLeituras());
  }, [campanhaNova, leiturasCampanha]);

  // Armadilha pré-selecionada (se veio do mapa)
  useEffect(() => {
    if (armadilhaPreSelecionada) {
      setNumeroArmadilha(armadilhaPreSelecionada.numero);
      setArmadilhaId(armadilhaPreSelecionada.id);
      // Se a palheta foi recolhida em campo, ela tem precedência para contagem no laboratório
      setNumeroPalheta(armadilhaPreSelecionada.palhetaRecolhida || armadilhaPreSelecionada.ultimaPalheta || armadilhaPreSelecionada.palheta || 'P-01');
    }
  }, [armadilhaPreSelecionada]);

  const handleSelecionarArmadilhaExistente = (arm) => {
    setNumeroArmadilha(arm.numero);
    setArmadilhaId(arm.id);
    // Se a palheta foi recolhida em campo, ela tem precedência para contagem no laboratório
    setNumeroPalheta(arm.palhetaRecolhida || arm.ultimaPalheta || arm.palheta || 'P-01');
  };

  const ajustarOvos = (delta) => {
    setQtdOvos((prev) => Math.max(0, prev + delta));
  };

  const handleFotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 1200, 0.85);
      setFotoPalheta(compressed);
    } catch (err) {
      alert('Erro ao carregar a foto da palheta.');
    }
  };

  // Salvar Leitura (100% offline)
  const handleSalvar = async (e) => {
    e.preventDefault();

    // Obrigatorio: so lanca palheta quem entrou com NOME e SENHA da equipe (fica registrado quem lancou).
    if (!temAcessoEquipe() || !getAgente()) {
      alert('Antes de lançar palhetas, digite seu nome e a senha da equipe no aviso do topo da tela.');
      return;
    }

    if (!numeroArmadilha.trim()) {
      alert('Digite o número da OV.');
      return;
    }

    // Confirma ANTES de salvar que existe uma armadilha de verdade pra
    // receber essa leitura. Sem isso, digitar um numero que nao bate com
    // nenhuma OV cadastrada salvava a leitura "solta" - o tecnico via
    // "sucesso" na tela, mas nenhuma armadilha tinha a contagem de ovos
    // atualizada, e ninguem percebia ate o relatorio sair errado.
    const numeroDigitadoNucleo = numeroArmadilha.trim().replace(/^OV[-_ ]*/i, '').trim().toLowerCase();
    const armadilhaEncontrada = armadilhas.some(
      (a) => a.id === armadilhaId || (a.numero && a.numero.toLowerCase() === numeroDigitadoNucleo)
    );
    if (!armadilhaEncontrada && campanhaNova) { alert("Selecione uma armadilha com palheta recolhida nesta campanha."); return; }
    if (!armadilhaEncontrada) {
      const prosseguirSemMatch = window.confirm(
        `⚠️ Não encontrei nenhuma OV-${numeroArmadilha.trim().replace(/^OV[-_ ]*/i, '')} cadastrada.\n\nSe salvar assim mesmo, esta leitura NÃO vai atualizar a contagem de ovos de nenhuma armadilha - vai ficar "solta".\n\nConfira o número antes de continuar. Deseja salvar mesmo assim?`
      );
      if (campanhaNova || !prosseguirSemMatch) {
        return;
      }
    }

    setSalvando(true);
    try {
      const nova = await (salvarLeituraCampanha || registrarLeituraLaboratorio)({
        armadilhaId: armadilhaId || null,
        numeroArmadilha: numeroArmadilha.trim(),
        numeroPalheta: numeroPalheta.trim() || 'P-01',
        ovos: qtdOvos,
        cicloId: cicloLeitura,
        tecnicoNome: getAgente() || 'Laboratório Carmo',
        fotoPalhetaDataUrl: fotoPalheta,
        laudoAuditoria
      });

      playSuccessSound();
      setSucessoMsg(`Leitura salva! OV-${nova.numeroArmadilha} (${nova.numeroPalheta}): ${nova.ovos} ovos (${nova.positiva ? 'Positiva' : 'Negativa'}).`);
      setHistoricoLeituras(campanhaNova ? leiturasCampanha : getLeituras());

      // Reset. Limpa TAMBEM numero/id da armadilha e da palheta - sem isso,
      // apertar salvar de novo por engano (ou duplo toque) grava outra
      // leitura na MESMA armadilha que acabou de ser salva.
      setNumeroArmadilha('');
      setArmadilhaId('');
      setNumeroPalheta('P-01');
      setQtdOvos(0);
      setFotoPalheta(null);
      setLaudoAuditoria(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (onLeituraConcluida) {
        onLeituraConcluida(nova);
      }

      setTimeout(() => {
        setSucessoMsg(null);
      }, 4000);
    } catch (err) {
      alert(err.message || 'Erro ao salvar a leitura.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="w-full h-full bg-white text-slate-900 flex flex-col overflow-y-auto font-sans p-3 sm:p-5 select-none">
      <div className="max-w-lg mx-auto w-full space-y-3.5 pb-20">

        {/* CABEÇALHO CLEAN */}
        <div className="bg-white/95 border border-slate-200/90 rounded-3xl p-3.5 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white border border-slate-300 flex items-center justify-center">
              <FlaskConical className="w-5 h-5 text-slate-700" />
            </div>
            <div>
              <h1 className="text-sm font-black text-slate-900">Laboratório Ovitrampa</h1>
              <p className="text-[11px] text-slate-500">Contagem de ovos e identificação taxonômica</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMostrarFotosSalvas(true)}
              className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[10px] font-black flex items-center gap-1 transition-all active:scale-95"
              title="Ver e baixar as fotos de palheta guardadas neste aparelho"
            >
              <Images className="w-3 h-3" />
              <span>Fotos</span>
            </button>
            <button
              type="button"
              onClick={() => setMostrarModalChave(true)}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-slate-100 border border-slate-300 text-black text-[10px] font-black flex items-center gap-1 transition-all active:scale-95"
              title="Configurar Chave da IA Google Gemini"
            >
              <Key className="w-3 h-3" />
              <span>Chave IA</span>
            </button>
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white text-black border border-slate-300">
              ENTOMOLOGIA
            </span>
          </div>
        </div>

        {/* SELETOR DE ABA CLEAN */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-200/80 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setAbaAtiva('palhetas')}
            className={`py-2.5 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
 abaAtiva === 'palhetas'
 ? 'bg-white text-black shadow-xs'
 : 'text-slate-600 hover:text-slate-900'
 }`}
          >
            <FlaskConical className="w-4 h-4" />
            <span>Contagem de Ovos</span>
          </button>
          <button
            type="button"
            onClick={() => setAbaAtiva('especies')}
            className={`py-2.5 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
 abaAtiva === 'especies'
 ? 'bg-white text-black shadow-xs'
 : 'text-slate-600 hover:text-slate-900'
 }`}
          >
            <Bug className="w-4 h-4" />
            <span>Identificar Espécie</span>
          </button>
        </div>

        {/* ALERTA DE SUCESSO */}
        {sucessoMsg && (
          <div className="bg-black text-white px-4 py-2.5 rounded-2xl shadow-md flex items-center gap-2 text-xs font-bold animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
            <span className="flex-1">{sucessoMsg}</span>
            <button onClick={() => setSucessoMsg(null)} className="p-1 text-slate-500">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* CONTEÚDO DA ABA SELECIONADA */}
        {abaAtiva === 'especies' ? (
          <IdentificadorEspecies />
        ) : (
          <>
            {/* FORMULÁRIO RÁPIDO DE PALHETAS */}
            <form onSubmit={handleSalvar} className="bg-white border border-slate-200/90 rounded-3xl p-4 shadow-sm space-y-3.5">
              
              {campanhaNova && <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-sm"><strong>{campanhaNova.nome}</strong><p className="text-xs mt-1">Selecione a armadilha e a palheta recolhida. Resultados antigos ficam no administrador.</p></div>}
              {!campanhaNova && <>
              {/* SELEÇÃO DO CICLO EPIDEMIOLÓGICO */}
              <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-slate-700" />
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block leading-tight">
                      Ciclo da Leitura
                    </span>
                    <span className="text-xs font-black text-slate-900">
                      {cicloLeitura === CICLO_ID_ATUAL ? 'Novo Ciclo (2026/2027)' : 'Ciclo Anterior (Ano Passado)'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      setCicloLeitura(CICLO_ID_ATUAL);
                      onMudarCampanha?.(CICLO_ID_ATUAL);
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                      cicloLeitura === CICLO_ID_ATUAL
                        ? 'bg-black text-white shadow-xs'
                        : 'text-slate-600 hover:text-black'
                    }`}
                  >
                    Novo Ciclo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCicloLeitura(CICLO_ID_ANTERIOR);
                      onMudarCampanha?.(CICLO_ID_ANTERIOR);
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                      cicloLeitura === CICLO_ID_ANTERIOR
                        ? 'bg-black text-white shadow-xs'
                        : 'text-slate-600 hover:text-black'
                    }`}
                  >
                    Ano Passado
                  </button>
                </div>
              </div>

              </>}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                    Nº da OV *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: 01, 14"
                    value={numeroArmadilha}
                    onChange={(e) => {
                      setNumeroArmadilha(e.target.value);
                      const match = armadilhas.find(
                        (a) => a.numero.toLowerCase() === e.target.value.trim().toLowerCase()
                      );
                      if (match) {
                        setArmadilhaId(match.id);
                        if (match.palhetaRecolhida || match.palheta) setNumeroPalheta(match.palhetaRecolhida || match.palheta);
                      } else {
                        // SEM ISSO: tocar num atalho (fixa armadilhaId) e depois
                        // editar o numero pra outro que nao tem atalho mantinha o
                        // id antigo - a leitura salvava na armadilha ERRADA (a
                        // do atalho), com "sucesso" normal na tela, sem o
                        // tecnico perceber. Agora so casa pelo numero digitado.
                        setArmadilhaId('');
                      }
                    }}
                    className="w-full bg-slate-50 border-2 border-slate-200 focus:border-black focus:ring-2 focus:ring-slate-300 rounded-2xl px-3 py-2 text-base font-black text-slate-900 text-center placeholder:text-slate-400 focus:outline-none transition-all"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                    Palheta *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: P-01"
                    value={numeroPalheta}
                    onChange={(e) => setNumeroPalheta(e.target.value)}
                    className="w-full bg-white border-2 border-slate-300 focus:border-black focus:ring-2 focus:ring-slate-300 rounded-2xl px-3 py-2 text-base font-black text-black text-center placeholder:text-slate-400 focus:outline-none transition-all"
                  />
                </div>
              </div>

              {/* ATALHOS RÁPIDOS DE ARMADILHAS CADASTRADAS */}
              {armadilhas.length > 0 && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Atalhos de armadilhas:
                  </span>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    {armadilhas.map((arm) => (
                      <button
                        key={arm.id}
                        type="button"
                        onClick={() => handleSelecionarArmadilhaExistente(arm)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-black shrink-0 transition-colors ${
 numeroArmadilha === arm.numero
 ? 'bg-black text-white shadow-xs'
 : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
 }`}
                      >
                        OV-{arm.numero}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* CONTADOR DE OVOS */}
              <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    Quantidade de Ovos
                  </span>
                  <span
                    className="text-[11px] font-black px-2.5 py-0.5 rounded-full border bg-white border-slate-300 text-black inline-flex items-center gap-1.5"
                  >
                    <i className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: faixaDeOvos(qtdOvos).cor }} />
                    {qtdOvos > 0 ? 'POSITIVA' : 'NEGATIVA (0)'}
                  </span>
                </div>

                <div className="flex items-center justify-center gap-4 py-1">
                  <button
                    type="button"
                    onClick={() => ajustarOvos(-1)}
                    className="w-12 h-12 rounded-2xl bg-white hover:bg-slate-100 active:scale-95 border border-slate-200 flex items-center justify-center text-slate-700 text-xl font-bold transition-transform shadow-xs"
                  >
                    <Minus className="w-5 h-5" />
                  </button>

                  <div className="flex flex-col items-center">
                    <input
                      type="number"
                      min="0"
                      value={qtdOvos}
                      onChange={(e) => setQtdOvos(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      className="w-24 text-center bg-transparent font-black text-4xl sm:text-5xl text-slate-900 focus:outline-none"
                    />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">ovos</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => ajustarOvos(1)}
                    className="w-12 h-12 rounded-2xl bg-black hover:bg-slate-800 active:scale-95 border border-slate-300 flex items-center justify-center text-white text-xl font-bold transition-transform shadow-md "
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {[-5, 5, 10, 25].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => ajustarOvos(val)}
                      className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-black text-xs py-1.5 rounded-xl transition-colors active:scale-95 shadow-xs"
                    >
                      {val > 0 ? `+${val}` : val}
                    </button>
                  ))}
                </div>
              </div>

              {/* FOTO E ASSISTENTE DE IA */}
              <div className="space-y-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  capture="environment"
                  onChange={handleFotoChange}
                  className="hidden"
                />

                {/* BOTÃO ASSISTENTE DE IA GEMINI */}
                <button
                  type="button"
                  onClick={() => setMostrarAssistente(true)}
                  className="w-full active:scale-95 bg-black text-white font-black text-xs py-3 px-4 rounded-2xl flex items-center justify-center gap-2 shadow-md transition-all uppercase tracking-wider"
                >
                  <Sparkles className="w-4 h-4 text-white" />
                  <span>Contar Ovos por Foto (IA Gemini)</span>
                </button>

                {/* PREVIEW DA FOTO SE EXISTIR */}
                {fotoPalheta && (
                  <div className="relative rounded-2xl overflow-hidden border border-slate-300 bg-slate-100 p-2 space-y-2">
                    <div className="relative h-24 rounded-xl overflow-hidden">
                      <img src={fotoPalheta} alt="Palheta" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => {
                          setFotoPalheta(null);
                          setLaudoAuditoria(null);
                        }}
                        className="absolute top-1.5 right-1.5 bg-rose-600 text-white p-1 rounded-lg shadow-sm"
                        title="Remover foto"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {laudoAuditoria && (
                      <div className="bg-white border border-slate-300 rounded-xl p-2.5 text-xs flex items-start gap-2">
                        <Bot className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <span className="font-black text-black block">
                            Contagem na foto: {laudoAuditoria.final} ovos
                          </span>
                          <span className="text-[11px] text-slate-600 block leading-tight mt-0.5">
                            {laudoAuditoria.ia
                              ? `IA marcou ${laudoAuditoria.ia.ovosIA} · ${laudoAuditoria.ia.concordancia}% de acordo com o app`
                              : 'Sem conferência da IA'}
                            {laudoAuditoria.manuais ? ` · ${laudoAuditoria.manuais} marcado(s) à mão` : ''}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* BOTÃO SALVAR */}
              <button
                type="submit"
                disabled={salvando || !(temAcessoEquipe() && getAgente())}
                className="w-full bg-black hover:bg-slate-800 active:scale-95 disabled:opacity-50 text-white py-3.5 rounded-2xl font-black text-sm uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all"
              >
                {salvando ? (
                  <span>Salvando...</span>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{temAcessoEquipe() && getAgente() ? 'SALVAR LEITURA' : 'ENTRE COM NOME E SENHA PARA SALVAR'}</span>
                  </>
                )}
              </button>
            </form>

            {/* HISTÓRICO RECENTE CLEAN */}
            <div className="bg-white border border-slate-200/90 rounded-3xl p-4 shadow-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-400" />
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-700">
                    Últimas Leituras ({historicoLeituras.filter((l) => filtroCicloHistorico === 'todos' || classificarCampanhaLeitura(l) === filtroCicloHistorico).length})
                  </h2>
                </div>

                {!campanhaNova && <>
                {/* Filtro por ciclo */}
                <div className="flex items-center gap-1 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setFiltroCicloHistorico('todos')}
                    className={`px-2 py-0.5 rounded-lg border transition-all ${
                      filtroCicloHistorico === 'todos'
                        ? 'bg-black text-white border-black shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Todas ({historicoLeituras.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroCicloHistorico(CICLO_ID_ATUAL)}
                    className={`px-2 py-0.5 rounded-lg border transition-all ${
                      filtroCicloHistorico === CICLO_ID_ATUAL
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Novo ({historicoLeituras.filter((l) => classificarCampanhaLeitura(l) === CICLO_ID_ATUAL).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroCicloHistorico(CICLO_ID_ANTERIOR)}
                    className={`px-2 py-0.5 rounded-lg border transition-all ${
                      filtroCicloHistorico === CICLO_ID_ANTERIOR
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Ano Passado ({historicoLeituras.filter((l) => classificarCampanhaLeitura(l) === CICLO_ID_ANTERIOR).length})
                  </button>
                </div>
                </>}
              </div>

              {historicoLeituras.filter((l) => filtroCicloHistorico === 'todos' || classificarCampanhaLeitura(l) === filtroCicloHistorico).length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-3">Nenhuma leitura encontrada para este ciclo.</p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {historicoLeituras
                    .filter((l) => filtroCicloHistorico === 'todos' || classificarCampanhaLeitura(l) === filtroCicloHistorico)
                    .map((leit) => {
                      const camp = classificarCampanhaLeitura(leit);
                      const ehNovo = camp === CICLO_ID_ATUAL;
                      return (
                        <div
                          key={leit.id}
                          className="bg-slate-50 border border-slate-200/80 px-3 py-2 rounded-xl flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-slate-900 text-xs">OV-{leit.numeroArmadilha}</span>
                            <span className="text-[10px] text-slate-500">({leit.numeroPalheta})</span>
                            <span
                              className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded-full border ${
                                ehNovo
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                  : 'bg-amber-50 text-amber-800 border-amber-300'
                              }`}
                            >
                              {campanhaNova ? campanhaNova.nome : ehNovo ? 'Novo Ciclo' : 'Ano Passado'}
                            </span>
                            {leit.laudoAuditoria?.ia && (
                              <span className="text-[9px] font-extrabold text-slate-700 bg-white border border-slate-300 px-1.5 py-0.2 rounded-full">
                                IA {leit.laudoAuditoria.ia.concordancia}%
                              </span>
                            )}
                          </div>
                          <span
                            className="text-xs font-black px-2 py-0.5 rounded-full bg-white text-black border border-slate-300 inline-flex items-center gap-1.5 shrink-0"
                          >
                            <i className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: faixaDeOvos(leit.ovos).cor }} />
                            {leit.ovos} ovos
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </>
        )}

      </div>

      {/* MODAL DO ASSISTENTE DE CONTAGEM E IA */}
      {mostrarAssistente && (
        <AssistenteContadorOvos
          fotoInicial={fotoPalheta}
          onConfirmar={(total, fotoUrl, markers, laudo) => {
            setQtdOvos(total);
            if (fotoUrl) setFotoPalheta(fotoUrl);
            if (laudo) setLaudoAuditoria(laudo);
            setMostrarAssistente(false);
          }}
          onFechar={() => setMostrarAssistente(false)}
        />
      )}

      {/* MODAL CONFIGURAÇÃO DA CHAVE GEMINI */}
      <ModalConfigChaveGemini
        aberto={mostrarModalChave}
        onFechar={() => setMostrarModalChave(false)}
      />

      {mostrarFotosSalvas && (
        <FotosSalvasScreen leituras={campanhaNova ? leiturasCampanha : null} onFechar={() => setMostrarFotosSalvas(false)} />
      )}
    </div>
  );
}

export function LaboratorioScreen(props) {
  return props.campanhaNova ? <LaboratorioFila {...props}/> : <LaboratorioLegado {...props}/>;
}
