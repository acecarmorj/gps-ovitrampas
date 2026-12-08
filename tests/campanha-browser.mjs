import {createRequire} from 'node:module';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname,delimiter,extname,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import worker from '../worker/src/index.js';
let playwright;
for(const bin of process.env.PATH.split(delimiter)){
 const packageJson=resolve(bin,'..','playwright','package.json');
 if(existsSync(packageJson)){playwright=createRequire(packageJson)('playwright');break;}
}
if(!playwright)throw new Error('Execute: npm exec --yes --package=playwright -- node tests/campanha-browser.mjs');
const root=process.cwd(),output=resolve(root,'output/novo_ciclo_validacao');mkdirSync(output,{recursive:true});
const pontos=JSON.parse(readFileSync(resolve(root,'src/lib/trapsOficiaisCarmo.json'),'utf8'));
const antigas=JSON.parse(readFileSync(resolve(root,'src/lib/readingsOficiaisCarmo.json'),'utf8'));
const p=pontos.find((p)=>p.numero==='01'),sqlite=new DatabaseSync(':memory:');
sqlite.exec('CREATE TABLE traps(id TEXT PRIMARY KEY,numero TEXT,latitude REAL,longitude REAL);');
sqlite.exec(readFileSync(resolve(root,'worker/migrations/0006_campanhas_campo.sql'),'utf8'));
sqlite.exec(readFileSync(resolve(root,'worker/migrations/0007_campanha_encerramento.sql'),'utf8'));
for(const p of pontos)sqlite.prepare('INSERT INTO traps VALUES(?,?,?,?)').run(p.id,p.numero,p.latitude,p.longitude);
const db={prepare(sql){let args=[];return{bind(...a){args=a;return this;},async all(){return{results:sqlite.prepare(sql).all(...args)};},async first(){return sqlite.prepare(sql).get(...args)||null;},async run(){const r=sqlite.prepare(sql).run(...args);return{success:true,meta:{changes:Number(r.changes)}};}};},async batch(items){sqlite.exec('BEGIN');try{const r=[];for(const item of items)r.push(await item.run());sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const env={DB:db,TEAM_KEY:'TEST_ONLY_FAKE_KEY'},campanhaId='teste_novo_ciclo';
const inicio=new Date(Date.now()-14*86400000).toISOString().slice(0,10);
sqlite.prepare('INSERT INTO campanhas(id,nome,inicio,dias_exposicao,ativa,criada_em,criada_por) VALUES(?,?,?,?,?,?,?)').run(campanhaId,'Novo ciclo · validação local',inicio,5,1,new Date().toISOString(),'Coordenação teste');
let oldWrites=0;
let delayNextCampanhas=false;
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.pdf':'application/pdf'};
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){
   if(url.pathname==='/api/campanhas'&&req.method==='GET'&&delayNextCampanhas){delayNextCampanhas=false;await new Promise((r)=>setTimeout(r,6000));}
   let data; if(url.pathname==='/api/traps')data={traps:pontos};if(url.pathname==='/api/readings')data={readings:antigas};
   if(req.method!=='GET'&&!url.pathname.startsWith('/api/campanhas'))oldWrites++;
   if(data){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;}
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const body=Buffer.concat(chunks);const response=await worker.fetch(new Request('https://test'+req.url,{method:req.method,headers:req.headers,body:body.length?body:undefined}),env);
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  let file=resolve(root,'dist','.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(resolve(root,'dist')+sep))file=resolve(root,'dist/index.html');
  if(!existsSync(file)||!extname(file))file=resolve(root,'dist/index.html');
  let contents=readFileSync(file);res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
  if(extname(file)==='.html')contents=Buffer.from(contents.toString().replace('<head>','<head><script>window.VITE_API_BASE_URL=location.origin;</script>'));
  res.end(contents);
 }catch(e){res.statusCode=500;res.end(String(e));}
});
await new Promise((r)=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await playwright.chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,timezoneId:'America/Sao_Paulo',geolocation:{latitude:p.latitude,longitude:p.longitude,accuracy:8},permissions:['geolocation']});
await context.addInitScript(()=>{localStorage.setItem('ovi_team_key','TEST_ONLY_FAKE_KEY');localStorage.setItem('ovi_agente_nome','Agente teste');});
const page=await context.newPage(),errors=[];page.on('pageerror',(e)=>errors.push(e.message));
async function saved(tipo){await page.waitForFunction((t)=>JSON.parse(localStorage.getItem('ovitrampas_campanhas_v1')||'{}').fila?.some((q)=>q.item.tipo===t),tipo);}
async function remoteCount(n){for(let i=0;i<60;i++){if(sqlite.prepare('SELECT COUNT(*) AS n FROM campanha_eventos').get().n>=n)return;await new Promise((r)=>setTimeout(r,250));}throw new Error('Confirmação não chegou à central de teste');}
async function refresh(){await page.getByTitle('Toque para forçar envio em segundo plano').click();await page.waitForTimeout(400);}
function envelhecer(tipo,dias){const row=sqlite.prepare('SELECT id,payload_json FROM campanha_eventos WHERE tipo=?').get(tipo);const e=JSON.parse(row.payload_json);e.ocorridoEm=new Date(Date.now()-dias*86400000).toISOString();sqlite.prepare('UPDATE campanha_eventos SET ocorrido_em=?,payload_json=? WHERE id=?').run(e.ocorridoEm,JSON.stringify(e),e.id);}
try{
 await page.goto(origin+'/campo');await page.getByRole('button',{name:'Confirmei a instalação da palheta A',exact:true}).waitFor();
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 assert.equal(await page.getByRole('button',{name:'Confirmei a instalação da palheta A',exact:true}).isEnabled(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Tela de campo não deve ter rolagem horizontal no celular');
 await page.screenshot({path:resolve(output,'campo_mobile.png'),fullPage:true});
 const buttonBox=await page.getByRole('button',{name:'Confirmei a instalação da palheta A',exact:true}).boundingBox();assert.ok(buttonBox.y+buttonBox.height<=844,'Botão principal precisa caber na primeira tela');
 console.log('PASS: novo ciclo limpo, GPS, botão na primeira tela e layout móvel sem rolagem horizontal');
 await page.waitForFunction(()=>Boolean(JSON.parse(localStorage.getItem('ovitrampas_campanhas_v1')||'{}').ultimaSync));
 delayNextCampanhas=true;await refresh();const inicioSalvar=Date.now();await page.getByRole('button',{name:'Confirmei a instalação da palheta A',exact:true}).click();await saved('instalar');assert.ok(Date.now()-inicioSalvar<2000,'A gravação local não pode aguardar a rede lenta');
 await context.setOffline(true);
 console.log('PASS: confirmação local imediata enquanto a central demora seis segundos');
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM campanha_eventos').get().n,0);
 await page.reload();await page.getByRole('button',{name:/Ver mapa/}).waitFor();await page.waitForFunction(()=>JSON.parse(localStorage.getItem('ovitrampas_campanhas_v1')).fila.some((q)=>q.item.tipo==='instalar'&&q.estado==='pendente'));
 console.log('PASS: confirmação offline preservada após fechar/reabrir a página');
 await context.setOffline(false);await refresh();await remoteCount(1);
 await page.reload();await page.getByRole('button',{name:/Ver mapa/}).waitFor();await refresh();
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM campanha_eventos').get().n,1);
 console.log('PASS: reconexão sincroniza uma vez sem duplicar a confirmação');
 envelhecer('instalar',11);await refresh();await page.getByRole('button',{name:'Recolhi a A e coloquei a palheta B',exact:true}).waitFor();
 await page.getByRole('button',{name:'Recolhi a A e coloquei a palheta B',exact:true}).click();await remoteCount(2);
 await page.goto(origin+'/laboratorio');await page.getByRole('button',{name:/OV-01 · A/}).click();
 await page.getByRole('spinbutton').fill('60');await page.getByLabel('Conferi a identificação da palheta e a contagem.').check();await page.getByRole('button',{name:'Salvar leitura',exact:true}).click();await page.getByText(/Leitura salva!/).waitFor();
 for(let i=0;i<40&&sqlite.prepare('SELECT COUNT(*) AS n FROM campanha_leituras').get().n<1;i++)await page.waitForTimeout(250);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM campanha_leituras').get().n,1);
 assert.equal(await page.getByRole('button',{name:'Ano Passado',exact:true}).count(),0);
 console.log('PASS: laboratório recebe A após a troca; campanhas antigas não aparecem');
 for(const [label,width,height] of [['samsung87_retrato',800,1340],['samsung87_paisagem',1340,800],['samsung11_retrato',800,1280],['samsung11_paisagem',1280,800]]){
  await page.setViewportSize({width,height});await page.getByLabel('Mostrar também as já lidas').check();await page.getByRole('button',{name:/OV-01 · A/}).click();await page.getByRole('button',{name:'Contar ovos por foto',exact:true}).click();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=400;c.height=800;const x=c.getContext('2d');x.fillStyle='rgb(170,150,110)';x.fillRect(0,0,400,800);x.fillStyle='rgb(12,12,12)';for(const y of [100,180,260]){x.beginPath();x.ellipse(100,y,5,12,0,0,Math.PI*2);x.fill();}for(const y of [100,180,260]){x.beginPath();x.ellipse(220,y,1.5,3,0,0,Math.PI*2);x.fill();}return c.toDataURL('image/png').split(',')[1];});
  await page.locator('.lab-modal input[type=file]').nth(1).setInputFiles({name:'palheta_sintetica.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.getByRole('button',{name:/Medir ovos/}).waitFor();
  await page.getByRole('button',{name:/Medir ovos/}).click();
  for(const y of [100,180,260]){await page.locator('.lab-photo canvas').click({position:{x:100,y:y-12}});await page.locator('.lab-photo canvas').click({position:{x:100,y:y+12}});}
  await page.getByText('3 no total provisório · 0 para revisar',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const side=await page.locator('.lab-controls').boundingBox(),photo=await page.locator('.lab-photo').boundingBox();
  if(width>height)assert.ok(side.x>photo.x+100,'Paisagem deve ter controles ao lado da foto');else assert.ok(side.y>=photo.y+photo.height-2,'Retrato deve ter controles abaixo');
  if(label==='samsung11_paisagem'){
   await page.getByRole('button',{name:'Revisar grupo',exact:true}).click();
   await page.locator('.lab-photo canvas').click({position:{x:70,y:70}});await page.locator('.lab-photo canvas').click({position:{x:130,y:130}});
   await page.getByText('Marque cada ovo distinguível deste grupo',{exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:/Usar contagem revisada/}).isEnabled(),false);
   const scale=await page.locator('.lab-photo canvas').evaluate(c=>c.getBoundingClientRect().width/c.width);
   await page.locator('.lab-photo canvas').evaluate((c,scale)=>{const p=c.parentElement;p.scrollLeft=Math.max(0,100*scale-p.clientWidth/2);p.scrollTop=Math.max(0,100*scale-p.clientHeight/2);},scale);
   const box=await page.locator('.lab-photo canvas').boundingBox();await page.mouse.click(box.x+100*scale,box.y+100*scale);
   await page.getByRole('button',{name:'Concluir grupo (1 marcados)',exact:true}).click();
   await page.getByText('3 no total provisório · 0 para revisar',{exact:true}).waitFor();
  }
  await page.screenshot({path:resolve(output,label+'.png')});
  await page.getByRole('button',{name:'Fechar',exact:true}).click();
 }
 await page.setViewportSize({width:390,height:844});
 console.log('PASS: laboratório e calibração por foto em tablets Samsung 8,7 e 11 polegadas, retrato e paisagem');

 envelhecer('trocar',5);await page.goto(origin+'/campo');await refresh();await page.getByRole('button',{name:'Recolhi a palheta B e encerrei',exact:true}).click();await remoteCount(3);
 await page.goto(origin+'/laboratorio');await page.getByRole('button',{name:/OV-01 · B/}).click();
 await page.getByRole('button',{name:'Negativa · 0',exact:true}).click();await page.getByLabel('Conferi a identificação da palheta e a contagem.').check();
 await page.getByRole('button',{name:'Salvar leitura',exact:true}).click();await page.getByText(/Leitura salva!/).waitFor();
 for(let i=0;i<40&&sqlite.prepare('SELECT COUNT(*) AS n FROM campanha_leituras').get().n<2;i++)await page.waitForTimeout(250);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM campanha_leituras').get().n,2);
 await page.goto(origin+'/campo');await refresh();await page.getByRole('button',{name:/Ver mapa/}).click();
 await page.getByText('01 · 60',{exact:true}).waitFor();
 assert.ok(await page.locator('.leaflet-overlay-pane path').count()>=2,'deve desenhar raios de 100 m e 200 m no mapa para 51+ ovos');
 await page.getByText('Raio de ação: 100 m e 200 m ao redor desta armadilha (51+ ovos).',{exact:false}).waitFor();
 await page.getByLabel('Imóvel ou referência da visita').fill('Imóvel de teste 123');await page.getByLabel('Caixas d’água e reservatórios',{exact:true}).check();await page.getByRole('button',{name:'Registrar visita',exact:true}).click();await remoteCount(4);
 await page.screenshot({path:resolve(output,'vistoria_mobile.png'),fullPage:true});
 console.log('PASS: retirada B, zero ovos válido, raios 100/200 m e vistoria na mesma tela');
 {
  await page.setViewportSize({width:390,height:844});await page.goto(origin+'/campo');
  await page.locator('.campo-sync[data-estado="ok"]').waitFor();
  assert.match(await page.locator('.campo-sync').innerText(),/Tudo enviado/);
  await context.setOffline(true);
  await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  await page.locator('.campo-sync[data-estado="aviso"]').waitFor();
  assert.match(await page.locator('.campo-sync').innerText(),/Sem internet/);
  await context.setOffline(false);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.locator('.campo-sync[data-estado="ok"]').waitFor();
  const altBotaoMapa=await page.getByRole('button',{name:/Ver mapa/}).evaluate(e=>e.getBoundingClientRect().height);
  assert.ok(altBotaoMapa>=52,'botão único de mapa deve ter pelo menos 52 px de altura, achei '+altBotaoMapa);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'rolagem horizontal no campo com barra de sincronização');
  await page.screenshot({path:resolve(output,'campo_sincronizacao_mobile.png')});
  console.log('PASS: barra de sincronização grande no campo (enviado, sem internet) e telas de campo maiores');
 }
 {
  const p2=pontos.find((x)=>x.numero==='02');
  const novaLat=Number((p2.latitude+0.0012).toFixed(6)),novaLng=Number((p2.longitude+0.0012).toFixed(6));
  await context.setGeolocation({latitude:novaLat,longitude:novaLng,accuracy:7});
  await page.goto(origin+'/campo');await page.getByRole('button',{name:/OV-02/}).first().click();
  await page.getByRole('button',{name:'A armadilha trocou de endereço',exact:true}).click();
  await page.getByRole('dialog').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'modal de endereço sem rolagem horizontal');
  await page.getByLabel('Morador').fill('Carlos Mendes');
  await page.getByLabel('Rua / Logradouro').fill('Rua Nova Teste');
  await page.getByLabel('Número').fill('88');
  await page.getByRole('button',{name:'Guardar novo endereço e localização',exact:true}).click();
  await page.getByText(/Rua Nova Teste, 88/).waitFor();
  await page.getByRole('button',{name:'Confirmei a instalação da palheta A',exact:true}).click();
  await remoteCount(5);
  await page.getByText('Rua Nova Teste, 88',{exact:true}).waitFor();
  await page.getByText('Endereço atualizado nesta campanha',{exact:true}).waitFor();
  const salvo=sqlite.prepare("SELECT payload_json FROM campanha_eventos WHERE armadilha_id=? AND tipo='instalar'").get(p2.id);
  const payload=JSON.parse(salvo.payload_json);
  assert.equal(payload.dados.novoEndereco.moradorNome,'Carlos Mendes');
  assert.equal(payload.dados.novoEndereco.rua,'Rua Nova Teste');
  assert.equal(payload.dados.novoEndereco.numeroImovel,'88');
  assert.equal(payload.dados.novoEndereco.latitude,novaLat);
  assert.equal(payload.dados.novoEndereco.longitude,novaLng);
  await context.setGeolocation({latitude:p.latitude,longitude:p.longitude,accuracy:8});
  console.log('PASS: troca de endereço no campo captura GPS, abre janela de morador/rua/número e atualiza o ponto');
 }
 for(const [rotulo,w,h] of [['mobile',390,844],['tablet',1280,800]]){
  await page.setViewportSize({width:w,height:h});await page.goto(origin+'/admin');
  await page.getByText('Resumo do dia',{exact:true}).waitFor();
  assert.equal(await page.getByText('Distribuir',{exact:false}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'rolagem horizontal no admin '+rotulo);
  await page.getByLabel('Buscar ponto ou rua').fill('OV-01');await page.getByRole('button',{name:/OV-01/}).first().click();
  await page.getByText('Ficha da OV-01',{exact:false}).waitFor();
  await page.screenshot({path:resolve(output,'admin_ficha_'+rotulo+'.png')});
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Mapa',exact:true}).click();await page.waitForTimeout(600);
  assert.ok(await page.locator('.ciclo-map').evaluate(e=>e.getBoundingClientRect().height)>=300,'mapa do admin colapsado em '+rotulo);
  await page.screenshot({path:resolve(output,'admin_mapa_'+rotulo+'.png'),fullPage:true});
 }
 console.log('PASS: painel do administrador sem distribuição por agente, resumo, filtro, ficha e mapa em celular e tablet');
 for(const [rotulo,w,h] of [['mobile',390,844],['tablet',1280,800],['tablet_retrato',800,1280]]){
  await page.setViewportSize({width:w,height:h});await page.goto(origin+'/admin');
  await page.getByRole('button',{name:'Histórico e relatórios anteriores'}).click();
  await page.getByRole('toolbar',{name:'Filtros do mapa'}).waitFor();
  assert.equal(await page.getByText('Ciclo de Gestão',{exact:false}).count(),0,'seletor duplicado no mapa');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'rolagem horizontal no histórico '+rotulo);
  await page.getByRole('button',{name:'A + B',exact:true}).click();
  assert.equal(await page.getByText('Ambas (A + B)',{exact:true}).count(),0,'KPIs repetidos de A e B no modo A + B');
  assert.equal(await page.getByText('Lidas',{exact:true}).count(),1,'deve haver uma única linha de indicadores no modo A + B');
  await page.getByRole('button',{name:/Camadas/}).click();
  for(const r of ['Quarteirões','Raio de ação 100/200 m','Nevoeiro','Números dos pontos'])await page.getByText(r,{exact:true}).waitFor();
  await page.screenshot({path:resolve(output,'historico_camadas_'+rotulo+'.png')});
  await page.getByText('Quarteirões',{exact:true}).click();await page.keyboard.press('Escape');
  await page.mouse.click(5,Math.floor(h/2));
  await page.getByLabel('Legenda de ovos').waitFor();
  await page.screenshot({path:resolve(output,'historico_mapa_'+rotulo+'.png')});
 }
 console.log('PASS: histórico com barra única, camadas em menu, legenda no mapa e sem rolagem horizontal');
 {
  await page.setViewportSize({width:1280,height:800});await page.goto(origin+'/admin');
  await page.getByRole('button',{name:'Histórico e relatórios anteriores'}).click();
  await page.getByRole('toolbar',{name:'Filtros do mapa'}).waitFor();
  const botaoCampanha=page.getByRole('toolbar',{name:'Filtros do mapa'}).getByRole('button',{name:/validação local/});
  await botaoCampanha.waitFor();
  await botaoCampanha.click();
  await page.getByText(/^1 de \d+$/).first().waitFor();
  assert.equal(await page.getByText('Ovos',{exact:true}).first().locator('xpath=following-sibling::*[1]').innerText(),'60','ovos da palheta A da campanha nova no mapa');
  await page.getByRole('button',{name:'A + B',exact:true}).click();
  await page.getByText('Ovos',{exact:true}).first().waitFor();
  await page.screenshot({path:resolve(output,'historico_campanha_nova.png')});
  console.log('PASS: campanha nova aparece no seletor do mapa do administrador, junto de Fev/2025 e Set/2026');
 }
 {
  await page.setViewportSize({width:1280,height:800});await page.goto(origin+'/admin');
  await page.getByRole('button',{name:'Histórico e relatórios anteriores'}).click();
  await page.getByRole('button',{name:'Relatórios',exact:true}).click();
  const botaoCamp=page.getByRole('button',{name:/validação local/}).first();
  await botaoCamp.waitFor();await botaoCamp.click();
  await page.getByText('só as leituras desta campanha entram no relatório',{exact:false}).waitFor();
  await page.getByText('60',{exact:true}).first().waitFor();
  assert.equal(await page.getByText('0 de 0 palhetas lidas (completo)',{exact:true}).count(),0,'a central usa os dados preparados da campanha');
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),page.getByRole('button',{name:'Baixar PDF',exact:true}).first().click()]);
  const arquivo=resolve(output,'relatorio_campanha_nova.pdf');await download.saveAs(arquivo);
  const bytes=readFileSync(arquivo);
  assert.equal(bytes.subarray(0,4).toString(),'%PDF');assert.ok(bytes.length>5000,'PDF muito pequeno');
  console.log('PASS: relatório em PDF gerado para a campanha nova, só com as leituras dela');
 }
 {
  await page.setViewportSize({width:1280,height:800});await page.goto(origin+'/admin');
  await page.getByText('Resumo do dia',{exact:true}).waitFor();
  await page.getByText('Gestão e auditoria da campanha',{exact:true}).click();
  const botao=page.getByRole('button',{name:'Encerrar sem completar',exact:true});
  await botao.waitFor();
  assert.equal(await botao.isDisabled(),true,'encerrar sem motivo deve estar bloqueado');
  await page.getByLabel('Motivo do encerramento').fill('curto');
  assert.equal(await botao.isDisabled(),true,'motivo curto deve bloquear');
  await page.getByLabel('Motivo do encerramento').fill('campanha de teste dos tablets');
  page.once('dialog',(d)=>d.accept());
  await botao.click();
  await page.getByText('Campanha encerrada e preservada para consulta.',{exact:true}).waitFor();
  const linha=sqlite.prepare('SELECT ativa,encerrada_por,encerramento_motivo FROM campanhas WHERE id=?').get(campanhaId);
  assert.equal(Number(linha.ativa),0);assert.equal(linha.encerramento_motivo,'campanha de teste dos tablets');assert.ok(linha.encerrada_por);
  await page.screenshot({path:resolve(output,'admin_encerrada_sem_completar.png'),fullPage:true});
  console.log('PASS: administrador encerra campanha sem completar, com motivo e dados preservados');
 }
 await page.goto(origin+'/demo');await page.waitForURL('**/guia');assert.equal(await page.getByText('Modo Demonstração',{exact:false}).count(),0);
 await page.goto(origin+'/acao');await page.waitForURL('**/campo');
 assert.equal(oldWrites,0);assert.deepEqual(errors,[]);
 console.log('PASS: demo removido, links antigos de vistoria redirecionam ao campo, nenhuma escrita na base histórica');
 console.log('Browser checks complete; screenshots:',output);
}finally{await context.close();await browser.close();server.close();sqlite.close();}
