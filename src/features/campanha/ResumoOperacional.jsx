import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Clock3, FlaskConical, MapPin, ClipboardList, Download } from "lucide-react";
import { dataBrasil } from "../../lib/campanhaModelo";
import { MapaCampanha } from "./MapaCampanha";
import "./resumo-operacional.css";

const contagens = [
  {id:"instalar", nome:"A instalar", icone:MapPin, aceita:s=>!s.instalacao},
  {id:"hoje", nome:"Visitas de hoje", icone:CalendarDays, aceita:(s,hoje)=>Boolean(s.acao && s.previstaDia===hoje)},
  {id:"atraso", nome:"Visitas atrasadas", icone:Clock3, aceita:s=>s.atrasada},
  {id:"lab", nome:"Aguardando leitura", icone:FlaskConical, aceita:s=>Boolean((s.troca&&!s.leituraA)||(s.retirada&&!s.leituraB))},
  {id:"vistoria", nome:"A iniciar vistoria", icone:ClipboardList, aceita:s=>s.vistoriaLiberada && s.ovosTotal>0 && !s.visitas.length},
];
const tipos = {instalar:"Instalação da A",trocar:"Troca de A por B",retirar:"Retirada da B",corrigir:"Correção",desfazer:"Confirmação desfeita",ocorrencia:"Ocorrência",vistoria:"Vistoria"};
const comparar = texto => String(texto??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const dia = iso => iso ? iso.split("-").reverse().join("/") : "—";
const horario = iso => new Date(iso).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"});
function etapa(s) {
 if (!s.instalacao) return "A instalar";
 if (!s.troca) return "Palheta A em campo";
 if (!s.retirada) return "Palheta B em campo";
 return s.vistoriaLiberada ? "Resultados completos" : "Campo encerrado";
}
function Ficha({estado:s,snapshot,aoFechar}) {
 const ref=useRef(null);
 useEffect(()=>{const d=ref.current;d.showModal();return()=>d.close();},[]);
 const p=s.ponto;
 const eventos=snapshot.eventos.filter(e=>e.armadilhaId===p.id).map(e=>({id:e.id,tempo:e.ocorridoEm,titulo:tipos[e.tipo]||e.tipo,notas:[e.dados?.ocorrencia,e.dados?.justificativa,e.dados?.novoEndereco?`Novo endereço: ${e.dados.novoEndereco.rua}, ${e.dados.novoEndereco.numeroImovel} (${e.dados.novoEndereco.moradorNome})`:null,e.dados?.imovel,e.dados?.resultado,...(e.dados?.checklist||[])].filter(Boolean).join(" · ")}));
 const leituras=snapshot.leituras.filter(l=>l.armadilhaId===p.id).map(l=>({id:l.id,tempo:l.lidaEm,titulo:(l.versao>1?"Recontagem ":"Leitura ")+l.palheta,notas:l.ovos+" ovos"}));
 const historico=[...eventos,...leituras].sort((a,b)=>b.tempo.localeCompare(a.tempo));
 return <dialog ref={ref} className="op-dialog" aria-labelledby="ficha-titulo" onCancel={aoFechar} onClick={e=>{if(e.target===ref.current)aoFechar();}}>
 <article><header className="ciclo-row"><h2 id="ficha-titulo">Ficha da OV-{p.numero}</h2><button className="ciclo-button" onClick={aoFechar}>Fechar</button></header>
 <p><strong>{p.rua}, {p.numeroImovel||p.numero_imovel}</strong>{p.enderecoAlterado?" · Endereço atualizado em campo":""}<br/>{[p.moradorNome||p.morador_nome,p.bairro,p.microarea,p.quarteirao].filter(Boolean).join(" · ")}</p>
 <p>{etapa(s)}{s.acao&&s.previstaDia?" · Próxima visita em "+dia(s.previstaDia):""}</p>
 <dl className="op-resultados">{[["Ovos A",s.ovosA],["Ovos B",s.ovosB],["Vistorias",s.visitas.length]].map(([rotulo,v])=><div key={rotulo}><dt>{rotulo}</dt><dd>{v??"Sem leitura"}</dd></div>)}</dl>
 <h3>Histórico do ponto nesta campanha</h3>{historico.length?<ol className="op-eventos">{historico.map(e=><li key={e.id}><strong>{e.titulo}</strong><time>{horario(e.tempo)}</time>{e.notas&&<p>{e.notas}</p>}</li>)}</ol>:<p>Aguardando a primeira visita.</p>}</article></dialog>
}
export function ResumoOperacional({estados,campanha,snapshot,baixarCSV}){
 const [situacao,setSituacao]=useState("todos"),[bairro,setBairro]=useState(""),[fase,setFase]=useState(""),[busca,setBusca]=useState(""),[vista,setVista]=useState("lista"),[camada,setCamada]=useState("operacao"),[ponto,setPonto]=useState(null);
 const hoje=dataBrasil(), ficha=estados.find(s=>s.ponto.id===ponto);
 const bairros=[...new Set(estados.map(s=>s.ponto.bairro).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
 const filtro=contagens.find(f=>f.id===situacao);
 const visiveis=useMemo(()=>estados.filter(s=>{
   const p=s.ponto, termo=comparar(busca);
   const numero=/^(?:ov[- ]*|p[- ]*)?(\d{1,2})$/i.exec(termo);
   const corresponde=numero?Number(p.numero)===Number(numero[1]):comparar([p.rua,p.bairro,p.quarteirao].join(" ")).includes(termo);
   return corresponde&&(!bairro||p.bairro===bairro)&&(!fase||etapa(s)===fase)&&(!filtro||filtro.aceita(s,hoje));
 }).sort((a,b)=>Number(b.atrasada)-Number(a.atrasada)||Number(a.ponto.numero)-Number(b.ponto.numero)),[estados,busca,bairro,fase,filtro,hoje]);
 const limpar=()=>{setSituacao("todos");setBusca("");setBairro("");setFase("");};
 return <section className="op-painel"><header className="op-cab"><div><span>{dia(hoje)} · {campanha.ativa?"Campanha aberta":"Campanha encerrada"}</span><h2>{campanha.nome}</h2></div><button className="ciclo-button" onClick={baixarCSV}><Download size={16}/>Exportar campanha</button></header>
 <h3>Resumo do dia</h3><div className="op-cards">{contagens.map(({id,nome,icone:Icon,aceita})=><button type="button" key={id} data-tipo={id} aria-pressed={situacao===id} onClick={()=>{limpar();setSituacao(situacao===id?"todos":id);}}><Icon size={18}/><strong>{estados.filter(s=>aceita(s,hoje)).length}</strong><span>{nome}</span></button>)}</div>
 <p className="op-progresso">{estados.filter(s=>s.instalacao).length} instalações · {estados.filter(s=>s.troca).length} trocas · {estados.filter(s=>s.retirada).length} retiradas · {snapshot.leituras.length} lançamentos de laboratório</p>
 <section className="op-explorar"><header className="ciclo-row"><h3>Pontos da campanha</h3><div className="op-switch">{["lista","mapa"].map(v=><button key={v} aria-pressed={vista===v} onClick={()=>setVista(v)}>{v==="lista"?"Lista":"Mapa"}</button>)}</div></header>
 <div className="op-filtros"><label>Buscar ponto ou rua<input value={busca} placeholder="OV-01 ou logradouro" onChange={e=>setBusca(e.target.value)}/></label><label>Bairro<select value={bairro} onChange={e=>setBairro(e.target.value)}><option value="">Todos</option>{bairros.map(b=><option key={b}>{b}</option>)}</select></label><label>Etapa<select value={fase} onChange={e=>setFase(e.target.value)}><option value="">Todas</option>{["A instalar","Palheta A em campo","Palheta B em campo","Campo encerrado","Resultados completos"].map(f=><option key={f}>{f}</option>)}</select></label></div>
 <div className="ciclo-row op-contagem"><span role="status">{visiveis.length} de {estados.length} pontos{filtro?" · "+filtro.nome:""}</span>{(busca||bairro||fase||filtro)&&<button className="ciclo-link" onClick={limpar}>Limpar filtros</button>}</div>
 {!visiveis.length?<p className="op-vazio">Nenhum ponto corresponde aos filtros.</p>:vista==="mapa"?<><label className="op-camada">Camada do mapa<select value={camada} onChange={e=>setCamada(e.target.value)}><option value="operacao">Operação de campo</option><option value="ovos">Resultados de ovos</option><option value="vistoria">Vistoria de 200 m</option></select></label><MapaCampanha estados={visiveis} selecionada={ponto} onSelecionar={setPonto} camada={camada} enquadrar/><p className="ciclo-muted">{camada==="ovos"?"* Total parcial quando apenas uma palheta foi lida.":camada==="vistoria"?"Os círculos de 200 m identificam pontos positivos liberados para vistoria.":"Vermelho indica visita atrasada. Toque em um ponto para abrir sua ficha."}</p></>:<ul className="op-lista">{visiveis.map(s=><li key={s.ponto.id}><button onClick={()=>setPonto(s.ponto.id)}><strong>OV-{s.ponto.numero}</strong><span>{s.ponto.bairro}<small>{s.ponto.rua}, {s.ponto.numeroImovel||s.ponto.numero_imovel}</small></span><span className={s.atrasada?"op-atraso":""}>{etapa(s)}<small>{s.acao&&s.previstaDia?(s.atrasada?"Atrasada desde ":"Visita em ")+dia(s.previstaDia):s.retirada?s.visitas.length+" vistorias":""}</small></span><span className="op-ab">A: {s.ovosA??"—"} · B: {s.ovosB??"—"}</span></button></li>)}</ul>}</section>
 {ficha&&<Ficha estado={ficha} snapshot={snapshot} aoFechar={()=>setPonto(null)}/>}</section>;
}
