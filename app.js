/* Faturamentos Sweet Unicorn — app (PWA) */
'use strict';
/* ================== Utilidades ================== */
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const hoje = () => { const d=new Date(); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,10); };
const fmtData = iso => iso ? String(iso).split('-').reverse().join('/') : '';
const fmtR = cent => (cent/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const parseR = s => { s=String(s||'').replace(/[^\d,.-]/g,''); if(s.includes(',')) s=s.replace(/\./g,'').replace(',','.'); const n=parseFloat(s); return isNaN(n)?NaN:Math.round(n*100); };
const centToInput = c => (c/100).toFixed(2).replace('.',',');
const parseQtd = s => { const n=parseFloat(String(s||'').replace(',','.')); return isNaN(n)?NaN:n; };
const digits = s => String(s||'').replace(/\D/g,'');
const maskCPF = s => { const d=digits(s).slice(0,11); return d.replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d{1,2})$/,'$1-$2'); };
const maskCel = s => { const d=digits(s).slice(0,11); if(d.length<=10) return d.replace(/(\d{2})(\d)/,'($1) $2').replace(/(\d{4})(\d)/,'$1-$2'); return d.replace(/(\d{2})(\d)/,'($1) $2').replace(/(\d{5})(\d)/,'$1-$2'); };
function cpfValido(c){ c=digits(c); if(c.length!==11||/^(\d)\1+$/.test(c)) return false;
  for(let t=9;t<11;t++){ let s=0; for(let i=0;i<t;i++) s+=+c[i]*(t+1-i); if(((10*s)%11)%10!==+c[t]) return false; } return true; }
const iniciais = n => (n||'?').trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
const totalCompra = c => Math.round((c.qtd||1)*(c.unit||0));
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove('show'),2400); }
const inicioMes = () => hoje().slice(0,8)+'01';
function diaAnterior(iso){ const d=new Date(iso+'T12:00:00'); d.setDate(d.getDate()-1); return d.toISOString().slice(0,10); }
const cents = v => Math.round((parseFloat(v)||0)*100);
function setStatus(txt, cls){ const s=$('#status'); s.textContent=txt; s.className='pill'+(cls?' '+cls:''); }

/* ================== Estado ================== */
const S = { tab:'clientes', cliente:null, busca:'', filtro:'todos', carregado:false };
const D = { clientes:[], compras:[], pagamentos:[], produtos:[], config:{} };
const cliente = id => D.clientes.find(c=>c.id===id);
const comprasDe = id => D.compras.filter(x=>x.clienteId===id);
const pagsDe = id => D.pagamentos.filter(x=>x.clienteId===id);
function saldoAte(id, lim){
  let s=0;
  comprasDe(id).forEach(x=>{ if(!lim||x.data<=lim) s+=totalCompra(x); });
  pagsDe(id).forEach(x=>{ if(!lim||x.data<=lim) s-=x.valor; });
  return s;
}
const saldo = id => saldoAte(id,null);
/* ================== Dados (Firebase) ================== */
const CFG = window.APP_CONFIG || {};
const COLS = { Clientes:'clientes', Compras:'compras', Pagamentos:'pagamentos', Produtos:'produtos' };
let store = null;
const msgErro = e => (e && (e.code || e.message)) || String(e);

/* formato salvo no banco (valores em centavos) */
const paraCompra = x => ({id:x.id, clienteId:x.clienteId, data:x.data, desc:x.desc, qtd:x.qtd, unit:x.unit, criado:x.criado||0});
const paraPag = x => ({id:x.id, clienteId:x.clienteId, data:x.data, valor:x.valor, obs:x.obs||'', criado:x.criado||0});
const paraProd = x => ({id:x.id, nome:x.nome, preco:x.preco, ordem:x.ordem==null?null:x.ordem});
const prodsOrdenados = () => D.produtos.slice().sort((a,b)=>((a.ordem==null?1e9:a.ordem)-(b.ordem==null?1e9:b.ordem)) || a.nome.localeCompare(b.nome,'pt-BR'));

const LIMPAR = {
  clientes: c=>({id:String(c.id), nome:String(c.nome||''), cpf:String(c.cpf||''), celular:String(c.celular||''), email:String(c.email||''), endereco:String(c.endereco||''), obs:String(c.obs||''), criado:+c.criado||0}),
  compras: x=>({id:String(x.id), clienteId:String(x.clienteId||''), data:String(x.data||''), desc:String(x.desc||''), qtd:parseFloat(x.qtd)||1, unit:Math.round(+x.unit||0), criado:+x.criado||0}),
  pagamentos: x=>({id:String(x.id), clienteId:String(x.clienteId||''), data:String(x.data||''), valor:Math.round(+x.valor||0), obs:String(x.obs||''), criado:+x.criado||0}),
  produtos: p=>({id:String(p.id), nome:String(p.nome||''), preco:Math.round(+p.preco||0), ordem:(p.ordem===''||p.ordem==null||isNaN(+p.ordem))?null:+p.ordem})
};

function perfilDe(email){
  const e=String(email||'').trim().toLowerCase();
  const p=(CFG.perfis||{})[e];
  if(!p) return null;
  return { email:e, nome:p.nome, perfil:p.perfil,
    podeEditar: p.perfil==='desenvolvedor'||p.perfil==='editor',
    podeAjustes: p.perfil==='desenvolvedor' };
}

let pendentes=0;
function statusRede(){
  if(pendentes) return;
  if(!navigator.onLine) setStatus('Sem internet — salvo no aparelho','warn');
  else setStatus('Sincronizado','ok');
}
window.addEventListener('online', statusRede);
window.addEventListener('offline', statusRede);

/* Mantém a mesma "assinatura" usada pelas telas: sync('salvar'|'remover'|'salvarVarios', Tabela, dado) */
function sync(fn, tabela, arg){
  if(!store) return Promise.resolve();
  let p;
  if(tabela==='Config') p = store.salvarConfig(arg);
  else if(fn==='salvar') p = store.salvar(COLS[tabela], arg);
  else if(fn==='salvarVarios') p = store.salvarVarios(COLS[tabela], arg);
  else if(fn==='remover') p = tabela==='Clientes' ? store.removerCliente(arg) : store.remover(COLS[tabela], arg);
  else return Promise.resolve();
  pendentes++;
  setStatus(navigator.onLine ? 'Salvando…' : 'Sem internet — salvo no aparelho', navigator.onLine ? '' : 'warn');
  return p.then(()=>{ pendentes--; statusRede(); })
    .catch(e=>{
      pendentes--; setStatus('Erro ao salvar','warn');
      toast(/permission/i.test(msgErro(e)) ? 'Seu perfil não pode fazer essa alteração.' : 'Não foi possível salvar: '+msgErro(e));
    });
}

/* Recebe os dados do banco (chamado a cada mudança, inclusive de outro aparelho) */
const recebidos = new Set();
let renderAgendado=false;
function aoReceber(col, dados){
  if(col==='config') D.config = dados || {};
  else D[col] = dados.map(LIMPAR[col]);
  recebidos.add(col);
  if(recebidos.size>=5 && !S.carregado){ S.carregado=true; $('#tabs').style.display=''; statusRede(); }
  if(S.carregado && !renderAgendado){ renderAgendado=true; requestAnimationFrame(()=>{ renderAgendado=false; render(); }); }
}

function aoMudarUsuario(u){
  recebidos.clear(); S.carregado=false; S.cliente=null;
  Object.assign(D,{clientes:[],compras:[],pagamentos:[],produtos:[],config:{}});
  if(!u){ S.user=null; S.pode=false; document.body.classList.add('ro'); $('#tabs').style.display='none'; $('#quem').textContent=''; telaLogin(); return; }
  const p=perfilDe(u.email);
  if(!p){ S.user=null; S.pode=false; $('#tabs').style.display='none'; telaErro('A conta '+u.email+' não tem acesso a este app. Peça ao administrador para liberar.', 'Sem acesso', true); return; }
  S.user=p; S.pode=p.podeEditar; S.podeAjustes=p.podeAjustes;
  document.body.classList.toggle('ro', !S.pode);
  const nomes={desenvolvedor:'Desenvolvedor', editor:'Editor', visualizacao:'Só visualização'};
  $('#quem').textContent = p.nome+' · '+(nomes[p.perfil]||p.perfil);
  setStatus('Carregando…');
  $('#main').innerHTML='<div class="empty">Carregando seus dados…</div>';
}

function aoErroBanco(e){
  const m=msgErro(e);
  if(/permission/i.test(m)) telaErro('Sua conta entrou, mas o banco de dados recusou o acesso. Confira se o seu e-mail está no arquivo firestore.rules (publicado no Firebase).', 'Sem acesso', true);
  else { setStatus('Erro de conexão','warn'); toast('Erro ao ler os dados: '+m); }
}

/* --------- Conexão com o Firebase --------- */
async function criarStoreFirebase(cfg){
  const v='10.12.2', base='https://www.gstatic.com/firebasejs/'+v+'/';
  const [A, AU, F] = await Promise.all([import(base+'firebase-app.js'), import(base+'firebase-auth.js'), import(base+'firebase-firestore.js')]);
  const app = A.initializeApp(cfg);
  const auth = AU.getAuth(app);
  let db;
  try{ db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch(e){ db = F.getFirestore(app); }
  let unsubs=[];
  AU.onAuthStateChanged(auth, user=>{
    unsubs.forEach(u=>u()); unsubs=[];
    aoMudarUsuario(user ? {email:user.email} : null);
    if(!user || !perfilDe(user.email)) return;
    ['clientes','compras','pagamentos','produtos'].forEach(col=>{
      unsubs.push(F.onSnapshot(F.collection(db,col), snap=>aoReceber(col, snap.docs.map(d=>({...d.data(), id:d.id}))), aoErroBanco));
    });
    unsubs.push(F.onSnapshot(F.doc(db,'config','geral'), snap=>aoReceber('config', snap.exists()?snap.data():{}), aoErroBanco));
  });
  const ref=(col,id)=>F.doc(db,col,String(id));
  const limpo=o=>{ const r={}; Object.keys(o).forEach(k=>{ if(k!=='id' && o[k]!==undefined) r[k]=o[k]; }); return r; };
  async function emLotes(ops){ for(let i=0;i<ops.length;i+=400){ const b=F.writeBatch(db); ops.slice(i,i+400).forEach(op=>op(b)); await b.commit(); } }
  return {
    login:(e,s)=>AU.signInWithEmailAndPassword(auth,e,s),
    sair:()=>AU.signOut(auth),
    resetSenha:e=>AU.sendPasswordResetEmail(auth,e),
    salvar:(col,o)=>F.setDoc(ref(col,o.id), limpo(o)),
    remover:(col,id)=>F.deleteDoc(ref(col,id)),
    salvarVarios:(col,lista)=>emLotes(lista.map(o=>b=>b.set(ref(col,o.id),limpo(o)))),
    removerCliente: async id=>{
      const ops=[b=>b.delete(ref('clientes',id))];
      for(const col of ['compras','pagamentos']){
        const q=await F.getDocs(F.query(F.collection(db,col), F.where('clienteId','==',String(id))));
        q.forEach(d=>ops.push(b=>b.delete(d.ref)));
      }
      return emLotes(ops);
    },
    salvarConfig:o=>F.setDoc(ref('config','geral'), o, {merge:true}),
    importar: async dados=>{
      const ops=[];
      ['clientes','compras','pagamentos','produtos'].forEach(col=>(dados[col]||[]).forEach(o=>ops.push(b=>b.set(ref(col,o.id),limpo(o)))));
      if(dados.config && Object.keys(dados.config).length) ops.push(b=>b.set(ref('config','geral'), dados.config, {merge:true}));
      return emLotes(ops);
    }
  };
}

/* ================== Telas de entrada ================== */
function telaLogin(erro){
  setStatus('Entrar');
  $('#main').innerHTML = `
    <div class="card login" style="max-width:380px;margin:30px auto;text-align:center">
      <img src="icons/icon-192.png" alt="" style="width:96px;height:96px;border-radius:50%;margin:4px auto 8px;display:block">
      <div style="font-weight:700;font-size:19px">Faturamentos Sweet Unicorn</div>
      <div class="muted small" style="margin-bottom:6px">Entre com seu e-mail e senha</div>
      <form id="fl" style="text-align:left">
        <label>E-mail</label><input id="lemail" type="email" autocomplete="username" inputmode="email">
        <label>Senha</label><input id="lsenha" type="password" autocomplete="current-password">
        <div class="err" id="lerr">${esc(erro||'')}</div>
        <button class="btn pri block" id="lbtn">Entrar</button>
      </form>
      <button class="btn ghost block small" id="lreset" style="margin-top:8px">Primeiro acesso ou esqueci a senha</button>
    </div>`;
  try{ $('#lemail').value = localStorage.getItem('su-ultimo-email')||''; }catch(e){}
  $('#fl').onsubmit = e=>{
    e.preventDefault();
    const em=$('#lemail').value.trim(), se=$('#lsenha').value;
    if(!em||!se){ $('#lerr').textContent='Preencha e-mail e senha.'; return; }
    try{ localStorage.setItem('su-ultimo-email', em); }catch(_){}
    $('#lbtn').disabled=true; $('#lbtn').textContent='Entrando…';
    store.login(em,se).catch(err=>{
      const c=msgErro(err);
      $('#lbtn').disabled=false; $('#lbtn').textContent='Entrar';
      $('#lerr').textContent = /invalid-credential|wrong-password|user-not-found|invalid-email/.test(c) ? 'E-mail ou senha incorretos.'
        : /too-many-requests/.test(c) ? 'Muitas tentativas. Espere alguns minutos e tente de novo.'
        : /network/.test(c) ? 'Sem internet. Conecte-se para entrar pela primeira vez.' : 'Não foi possível entrar: '+c;
    });
  };
  $('#lreset').onclick = ()=>{
    const em=$('#lemail').value.trim();
    if(!em){ $('#lerr').textContent='Digite seu e-mail acima e toque de novo aqui.'; $('#lemail').focus(); return; }
    store.resetSenha(em).then(()=>{ $('#lerr').textContent=''; toast('Enviamos um e-mail para '+em+' com o link para criar a senha. Veja também o spam.'); })
      .catch(err=>{ $('#lerr').textContent='Não foi possível enviar: '+msgErro(err); });
  };
}

function telaErro(msg, status, comSair){
  setStatus(status||'Erro','warn');
  $('#main').innerHTML = `
    <div class="card" style="max-width:420px;margin:40px auto;text-align:center">
      <div style="font-weight:600;font-size:17px;margin-bottom:6px">Não foi possível entrar</div>
      <div class="muted">${esc(msg)}</div>
      ${comSair?'<button class="btn pri block" id="tsair" style="margin-top:14px">Sair e entrar com outra conta</button>':'<button class="btn pri block" id="tentar" style="margin-top:14px">Tentar de novo</button>'}
    </div>`;
  if($('#tsair')) $('#tsair').onclick=()=>store&&store.sair();
  if($('#tentar')) $('#tentar').onclick=()=>location.reload();
}
function soLeitura(){ if(S.pode) return false; toast('Seu perfil é só de visualização.'); return true; }

/* ================== Navegação ================== */
/* ================== Botão "voltar" do celular ==================
   Cada janela aberta, cliente aberto (no celular) ou aba diferente de Clientes
   vira um "nível" no histórico. O voltar do celular fecha um nível por vez
   e só sai do app quando já está na tela inicial. */
const NAV = { niveis:[], ignorar:0, fila:[] };
function pushNivel(tipo){
  if(NAV.ignorar>0){ NAV.fila.push(tipo); return; }
  NAV.niveis.push(tipo);
  try{ history.pushState({su:NAV.niveis.length}, ''); }catch(e){}
}
function trocarNivelTopo(tipo){
  if(NAV.ignorar>0 && NAV.fila.length){ NAV.fila[NAV.fila.length-1]=tipo; return; }
  if(!NAV.niveis.length) return pushNivel(tipo);
  NAV.niveis[NAV.niveis.length-1]=tipo;
  try{ history.replaceState({su:NAV.niveis.length}, ''); }catch(e){}
}
function consumirNivel(){   /* a tela fechou por um botão do app: tira o nível do histórico */
  if(NAV.fila.length){ NAV.fila.pop(); return; }
  if(!NAV.niveis.length) return;
  NAV.niveis.pop(); NAV.ignorar++;
  try{ history.back(); }catch(e){ NAV.ignorar--; }
}
window.addEventListener('popstate', ()=>{
  if(NAV.ignorar>0){
    NAV.ignorar--;
    if(NAV.ignorar===0 && NAV.fila.length){ const f=NAV.fila.splice(0); f.forEach(pushNivel); }
    return;
  }
  const tipo=NAV.niveis.pop();
  if(!tipo) return;
  if(tipo==='modal'){
    const abertos=document.querySelectorAll('.modal-bg');
    const topo=abertos[abertos.length-1];
    if(topo && topo._fechar) topo._fechar(true);
  } else if(tipo==='cliente'){ S.cliente=null; render(); window.scrollTo(0,0); }
  else if(tipo==='tab'){ S.tab='clientes'; S.cliente=null; render(); window.scrollTo(0,0); }
});
try{ history.replaceState(null,''); }catch(e){}

function irParaAba(t){
  if(t===S.tab && !S.cliente) return;
  const temNivel = NAV.niveis.length>0;
  if(t==='clientes'){ if(temNivel) consumirNivel(); }
  else { if(temNivel) trocarNivelTopo('tab'); else pushNivel('tab'); }
  S.tab=t; S.cliente=null; render(); window.scrollTo(0,0);
}
function abrirCliente(id){
  S.cliente=id;
  if(!isWide()){ if(NAV.niveis[NAV.niveis.length-1]==='cliente') trocarNivelTopo('cliente'); else pushNivel('cliente'); }
  render(); if(!isWide()) window.scrollTo(0,0);
}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>irParaAba(b.dataset.tab));

const mqWide = window.matchMedia('(min-width: 900px)');
const isWide = () => mqWide.matches;
(mqWide.addEventListener ? mqWide.addEventListener('change',()=>{ $('#main').innerHTML=''; render(); }) : mqWide.addListener(()=>{ $('#main').innerHTML=''; render(); }));
function render(){
  if(!S.carregado) return;
  $('#titulo').textContent = D.config.loja || 'Faturamentos - Sweet Unicorn';
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on', b.dataset.tab===S.tab));
  const m=$('#main');
  if(S.cliente && !cliente(S.cliente)) S.cliente=null;
  if(S.tab==='clientes'){
    if(isWide()){
      if(!$('#split',m)){ m.innerHTML='<div class="split" id="split"><div id="colLista"></div><div id="colDet" class="det"></div></div>'; }
      renderClientes($('#colLista'));
      const det=$('#colDet');
      if(S.cliente) renderCliente(det); else det.innerHTML='<div class="card empty">Selecione um cliente na lista para ver as compras, receber pagamentos e enviar a conta.</div>';
    } else {
      if(S.cliente) renderCliente(m); else { if($('#split',m)) m.innerHTML=''; renderClientes(m); }
    }
  }
  else if(S.tab==='produtos') renderProdutos(m);
  else renderAjustes(m);
}

/* ================== Tela: Clientes ================== */
function renderClientes(m){
  if(!$('#busca',m)){
    m.innerHTML = `
      <button class="btn pri fab so-edit" id="novoCli">+ Novo cliente</button>
      <div class="card" id="resumo"></div>
      <input id="busca" placeholder="Buscar cliente por nome, CPF ou celular" style="margin-bottom:10px">
      <div class="seg" id="filtros">
        <button data-f="todos">Todos</button><button data-f="devendo">Devendo</button><button data-f="quitados">Em dia</button>
      </div>
      <div class="card list" id="lista"></div>`;
    $('#busca').value=S.busca;
    $('#busca').oninput=e=>{ S.busca=e.target.value; renderListaClientes(); };
    $('#filtros').onclick=e=>{ const f=e.target.dataset.f; if(f){ S.filtro=f; renderListaClientes(); } };
    $('#novoCli').onclick=()=>formCliente(null);
  }
  renderListaClientes();
}
function renderListaClientes(){
  const todos = D.clientes;
  const totalRua = todos.reduce((a,c)=>a+Math.max(0,saldo(c.id)),0);
  const devendo = todos.filter(c=>saldo(c.id)>0).length;
  $('#resumo').innerHTML = `<div class="total-box"><div><div class="muted small">Total a receber</div><div class="big money ${totalRua>0?'debt':''}">${fmtR(totalRua)}</div></div>
    <div class="muted small" style="text-align:right">${todos.length} cliente${todos.length===1?'':'s'}<br>${devendo} devendo</div></div>`;
  document.querySelectorAll('#filtros button').forEach(b=>b.classList.toggle('on',b.dataset.f===S.filtro));
  const q = S.busca.trim().toLowerCase(), qd=digits(q);
  const lista = todos.filter(c=>{
    const s=saldo(c.id);
    if(S.filtro==='devendo' && s<=0) return false;
    if(S.filtro==='quitados' && s>0) return false;
    if(!q) return true;
    return String(c.nome||'').toLowerCase().includes(q) || (qd && (digits(c.cpf).includes(qd)||digits(c.celular).includes(qd)));
  }).sort((a,b)=>String(a.nome||'').localeCompare(String(b.nome||''),'pt-BR'));
  const el=$('#lista');
  if(!lista.length){ el.innerHTML = `<div class="empty">${todos.length?'Nenhum cliente encontrado.':'Nenhum cliente ainda.<br>Toque em <b>+ Novo cliente</b> para começar.'}</div>`; return; }
  el.innerHTML = lista.map(c=>{ const s=saldo(c.id); return `
    <div class="list-item${c.id===S.cliente?' sel':''}" data-id="${esc(c.id)}">
      <div class="avatar">${esc(iniciais(c.nome))}</div>
      <div class="grow"><div style="font-weight:600">${esc(c.nome)}</div><div class="muted small">${esc(c.celular||c.email||'')}</div></div>
      <div class="money ${s>0?'debt':'paid'}">${s>0?fmtR(s):(s<0?'Crédito '+fmtR(-s):'Em dia')}</div>
    </div>`; }).join('');
  el.querySelectorAll('.list-item').forEach(i=>i.onclick=()=>abrirCliente(i.dataset.id));
}

/* ================== Tela: Detalhe do cliente ================== */
function renderCliente(m){
  const c = cliente(S.cliente);
  const s = saldo(c.id);
  const movs = [
    ...comprasDe(c.id).map(x=>({...x,tipo:'c'})),
    ...pagsDe(c.id).map(x=>({...x,tipo:'p'}))
  ].sort((a,b)=> b.data.localeCompare(a.data) || (b.criado||0)-(a.criado||0));
  m.innerHTML = `
    ${isWide()?'':'<button class="back" id="voltar">‹ Clientes</button>'}
    <div class="card">
      <div class="row"><div class="avatar">${esc(iniciais(c.nome))}</div>
        <div class="grow"><div style="font-weight:700;font-size:17px">${esc(c.nome)}</div>
        <div class="muted small">${[c.cpf&&'CPF '+c.cpf, c.celular, c.email].filter(Boolean).map(esc).join(' · ')}</div>
        ${c.endereco?`<div class="muted small">${esc(c.endereco)}</div>`:''}</div>
        <button class="btn sm ghost so-edit" id="editar">Editar</button></div>
    </div>
    <div class="card">
      <div class="muted small">${s<0?'Crédito do cliente':'Saldo devedor'}</div>
      <div class="big money ${s>0?'debt':'paid'}">${fmtR(Math.abs(s))}</div>
      <div class="btns" style="margin-top:12px">
        <button class="btn pri grow so-edit" id="addCompra">+ Compra</button>
        <button class="btn grow so-edit" id="addPag">Receber pagamento</button>
        <button class="btn grow" id="enviar">Enviar conta</button>
      </div>
    </div>
    <div class="muted small" style="margin:4px 2px 6px">Histórico</div>
    <div class="card list">${movs.length? movs.map(x=>`
      <div class="mov" data-t="${x.tipo}" data-id="${esc(x.id)}" style="cursor:${S.pode?'pointer':'default'}">
        <span class="tag ${x.tipo}">${x.tipo==='c'?'Compra':'Pago'}</span>
        <div class="grow"><div>${x.tipo==='c'?esc(x.desc)+(x.qtd&&x.qtd!==1?` <span class="muted small">${String(x.qtd).replace('.',',')} × ${fmtR(x.unit)}</span>`:''):esc(x.obs||'Pagamento')}</div>
        <div class="muted small">${fmtData(x.data)}</div></div>
        <div class="money ${x.tipo==='c'?'debt':'paid'}">${x.tipo==='c'?fmtR(totalCompra(x)):'− '+fmtR(x.valor)}</div>
      </div>`).join('') : '<div class="empty">Nenhuma compra ainda.</div>'}</div>`;
  if($('#voltar',m)) $('#voltar',m).onclick=()=>{ if(NAV.niveis[NAV.niveis.length-1]==='cliente') consumirNivel(); S.cliente=null; render(); window.scrollTo(0,0); };
  $('#editar',m).onclick=()=>formCliente(c.id);
  $('#addCompra',m).onclick=()=>formCompra(c.id,null);
  $('#addPag',m).onclick=()=>formPagamento(c.id,null);
  $('#enviar',m).onclick=()=>enviarConta(c.id);
  if(S.pode) m.querySelectorAll('.mov').forEach(r=>r.onclick=()=> r.dataset.t==='c'?formCompra(c.id,r.dataset.id):formPagamento(c.id,r.dataset.id));
}

/* ================== Modais ================== */
function modal(html, onMount){
  const bg=document.createElement('div'); bg.className='modal-bg';
  bg.innerHTML=`<div class="modal">${html}</div>`;
  document.body.appendChild(bg);
  let fechado=false;
  const fechar=(peloVoltar, trocarPor)=>{
    if(fechado) return; fechado=true; bg.remove();
    if(!peloVoltar){ if(trocarPor) trocarNivelTopo(trocarPor); else consumirNivel(); }
    if(bg._aoFechar) bg._aoFechar();
  };
  bg._fechar=fechar;
  const close=(trocarPor)=>fechar(false, typeof trocarPor==='string'?trocarPor:null);
  pushNivel('modal');
  bg.addEventListener('mousedown',e=>{ if(e.target===bg) close(); });
  bg.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
  onMount && onMount(bg.firstElementChild, close);
  const f=bg.querySelector('input,select'); if(f && window.innerWidth>640) f.focus();
  return close;
}
function confirmar(msg, okTxt='Excluir'){
  return new Promise(res=>{
    modal(`<h2>Tem certeza?</h2><p class="muted">${esc(msg)}</p>
      <div class="actions"><button class="btn" data-close>Cancelar</button><button class="btn red" id="ok">${esc(okTxt)}</button></div>`,
      (el,close)=>{ el.parentElement._aoFechar=()=>res(false); $('#ok',el).onclick=()=>{ res(true); close(); }; });
  });
}

function formCliente(id){
  if(soLeitura()) return;
  const c = id ? cliente(id) : {};
  modal(`<h2>${id?'Editar cliente':'Novo cliente'}</h2>
    <form id="f">
      <label>Nome *</label><input name="nome" value="${esc(c.nome)}" autocomplete="off">
      <div class="grid2">
        <div><label>CPF</label><input name="cpf" inputmode="numeric" value="${esc(c.cpf)}" placeholder="000.000.000-00"></div>
        <div><label>Celular (WhatsApp)</label><input name="celular" inputmode="tel" value="${esc(c.celular)}" placeholder="(11) 99999-9999"></div>
      </div>
      <label>E-mail</label><input name="email" type="email" value="${esc(c.email)}">
      <label>Endereço</label><input name="endereco" value="${esc(c.endereco)}">
      <label>Observações</label><input name="obs" value="${esc(c.obs)}">
      <div class="err" id="err"></div>
      <div class="actions">
        ${id?'<button type="button" class="btn red" id="del" style="margin-right:auto">Excluir</button>':''}
        <button type="button" class="btn" data-close>Cancelar</button><button class="btn pri">Salvar</button>
      </div>
    </form>`, (el,close)=>{
      const f=$('#f',el);
      f.cpf.oninput=e=>e.target.value=maskCPF(e.target.value);
      f.celular.oninput=e=>e.target.value=maskCel(e.target.value);
      f.onsubmit=e=>{ e.preventDefault();
        const nome=f.nome.value.trim(); if(!nome){ $('#err',el).textContent='Informe o nome.'; return; }
        if(f.cpf.value && !cpfValido(f.cpf.value)){ $('#err',el).textContent='CPF inválido — confira os números.'; return; }
        const novo = {id:id||uid(), nome, cpf:f.cpf.value, celular:f.celular.value, email:f.email.value.trim(), endereco:f.endereco.value.trim(), obs:f.obs.value.trim(), criado:c.criado||Date.now()};
        if(id) D.clientes=D.clientes.map(x=>x.id===id?novo:x); else D.clientes.push(novo);
        if(!id){ S.cliente=novo.id; close(isWide()?undefined:'cliente'); } else close(); render();
        sync('salvar','Clientes',novo); toast('Cliente salvo');
      };
      if(id) $('#del',el).onclick=async()=>{ close(); if(await confirmar(`Excluir ${c.nome} e todo o histórico de compras?`)){
        D.clientes=D.clientes.filter(x=>x.id!==id); D.compras=D.compras.filter(x=>x.clienteId!==id); D.pagamentos=D.pagamentos.filter(x=>x.clienteId!==id);
        S.cliente=null; render(); sync('remover','Clientes',id); toast('Cliente excluído'); } };
  });
}

function formCompra(cid, mid){
  if(soLeitura()) return;
  const c=cliente(cid); const x = mid ? D.compras.find(i=>i.id===mid) : null;
  const prods = prodsOrdenados();
  modal(`<h2>${x?'Editar compra':'Nova compra'} — ${esc(c.nome)}</h2>
    <form id="f">
      <label>Produto</label><select name="prod">
        <option value="__qualquer">Qualquer (digitar o valor)</option>
        ${prods.map(p=>`<option value="${esc(p.id)}"${x&&x.desc===p.nome&&x.unit===p.preco?' selected':''}>${esc(p.nome)} · ${fmtR(p.preco)}</option>`).join('')}
      </select>
      <label>Descrição *</label><input name="desc" value="${esc(x?x.desc:'Qualquer')}" placeholder="Ex.: Encomenda de bolo" autocomplete="off">
      <div class="grid2">
        <div><label>Quantidade</label><input name="qtd" inputmode="decimal" value="${x?String(x.qtd).replace('.',','):'1'}"></div>
        <div><label>Valor unitário (R$) *</label><input name="unit" inputmode="decimal" value="${x?centToInput(x.unit):''}" placeholder="0,00"></div>
      </div>
      <label>Data da compra</label><input name="data" type="date" value="${x?x.data:hoje()}">
      <div class="muted small" style="margin-top:10px">Total: <b id="tot" class="money">R$ 0,00</b></div>
      <div class="err" id="err"></div>
      <div class="actions">
        ${x?'<button type="button" class="btn red" id="del" style="margin-right:auto">Excluir</button>':''}
        <button type="button" class="btn" data-close>Cancelar</button><button class="btn pri">${x?'Salvar':'Lançar compra'}</button>
      </div>
    </form>`, (el,close)=>{
      const f=$('#f',el);
      const upd=()=>{ const q=parseQtd(f.qtd.value), u=parseR(f.unit.value); $('#tot',el).textContent = (isNaN(q)||isNaN(u))?'—':fmtR(Math.round(q*u)); };
      f.prod.onchange=()=>{
        if(f.prod.value==='__qualquer'){ f.desc.value='Qualquer'; f.unit.value=''; upd(); f.unit.focus(); return; }
        const p=prods.find(p=>p.id===f.prod.value); if(p){ f.desc.value=p.nome; f.unit.value=centToInput(p.preco); upd(); }
      };
      if(!x && window.innerWidth>640) setTimeout(()=>f.unit.focus(),0);
      f.qtd.oninput=upd; f.unit.oninput=upd; upd();
      f.onsubmit=e=>{ e.preventDefault();
        const desc=f.desc.value.trim(), qtd=parseQtd(f.qtd.value), unit=parseR(f.unit.value);
        if(!desc) return $('#err',el).textContent='Informe o produto.';
        if(isNaN(qtd)||qtd<=0) return $('#err',el).textContent='Quantidade inválida.';
        if(isNaN(unit)||unit<0) return $('#err',el).textContent='Valor inválido.';
        const item={id:x?x.id:uid(), clienteId:cid, desc, qtd, unit, data:f.data.value||hoje(), criado:x?x.criado:Date.now()};
        if(x) D.compras=D.compras.map(i=>i.id===x.id?item:i); else D.compras.push(item);
        close(); render(); sync('salvar','Compras',paraCompra(item)); toast(x?'Compra atualizada':'Compra lançada');
      };
      if(x) $('#del',el).onclick=async()=>{ close(); if(await confirmar('Excluir esta compra?')){ D.compras=D.compras.filter(i=>i.id!==x.id); render(); sync('remover','Compras',x.id); } };
  });
}

function formPagamento(cid, mid){
  if(soLeitura()) return;
  const c=cliente(cid); const x = mid ? D.pagamentos.find(i=>i.id===mid) : null;
  const s=saldo(cid);
  modal(`<h2>${x?'Editar pagamento':'Receber pagamento'} — ${esc(c.nome)}</h2>
    <form id="f">
      <label>Valor (R$) *</label>
      <div class="row"><input name="valor" inputmode="decimal" value="${x?centToInput(x.valor):''}" placeholder="0,00" class="grow">
      ${!x&&s>0?`<button type="button" class="btn sm" id="tudo">Tudo (${fmtR(s)})</button>`:''}</div>
      <label>Data</label><input name="data" type="date" value="${x?x.data:hoje()}">
      <label>Observação</label><input name="obs" value="${esc(x?x.obs:'')}" placeholder="Ex.: Pix, dinheiro…">
      <div class="err" id="err"></div>
      <div class="actions">
        ${x?'<button type="button" class="btn red" id="del" style="margin-right:auto">Excluir</button>':''}
        <button type="button" class="btn" data-close>Cancelar</button><button class="btn pri">Salvar</button>
      </div>
      ${x?'<button type="button" class="btn block" id="agrad" style="margin-top:10px">Enviar agradecimento deste pagamento</button>':''}
    </form>`, (el,close)=>{
      const f=$('#f',el);
      if($('#tudo',el)) $('#tudo',el).onclick=()=>f.valor.value=centToInput(s);
      f.onsubmit=e=>{ e.preventDefault();
        const valor=parseR(f.valor.value);
        if(isNaN(valor)||valor<=0) return $('#err',el).textContent='Informe um valor válido.';
        const item={id:x?x.id:uid(), clienteId:cid, valor, data:f.data.value||hoje(), obs:f.obs.value.trim(), criado:x?x.criado:Date.now()};
        if(x) D.pagamentos=D.pagamentos.map(i=>i.id===x.id?item:i); else D.pagamentos.push(item);
        close(); render(); sync('salvar','Pagamentos',paraPag(item)); toast('Pagamento registrado');
        if(!x) setTimeout(()=>enviarAgradecimento(cid, item, true), 250);
      };
      if($('#agrad',el)) $('#agrad',el).onclick=()=>{ close(); setTimeout(()=>enviarAgradecimento(cid, x, false), 250); };
      if(x) $('#del',el).onclick=async()=>{ close(); if(await confirmar('Excluir este pagamento?')){ D.pagamentos=D.pagamentos.filter(i=>i.id!==x.id); render(); sync('remover','Pagamentos',x.id); } };
  });
}

function diaSeguinte(iso){ const d=new Date(iso+'T12:00:00'); d.setDate(d.getDate()+1); return d.toISOString().slice(0,10); }
function inicioAberto(id){
  const dias={};
  comprasDe(id).forEach(x=>{ dias[x.data]=(dias[x.data]||0)+totalCompra(x); });
  pagsDe(id).forEach(x=>{ dias[x.data]=(dias[x.data]||0)-x.valor; });
  let run=0, ultimoZerado=null;
  Object.keys(dias).sort().forEach(d=>{ run+=dias[d]; if(run<=0) ultimoZerado=d; });
  return ultimoZerado ? diaSeguinte(ultimoZerado) : null;
}
function dadosConta(c, ini, fim){
  const ant = ini ? saldoAte(c.id, diaAnterior(ini)) : 0;
  const compras=comprasDe(c.id).filter(x=>(!ini||x.data>=ini)&&x.data<=fim).sort((a,b)=>a.data.localeCompare(b.data)||(a.criado||0)-(b.criado||0));
  const pags=pagsDe(c.id).filter(x=>(!ini||x.data>=ini)&&x.data<=fim).sort((a,b)=>a.data.localeCompare(b.data));
  const totCompras=compras.reduce((a,x)=>a+totalCompra(x),0), totPags=pags.reduce((a,x)=>a+x.valor,0);
  return {ant, compras, pags, totCompras, totPags, total:saldoAte(c.id, fim)};
}
const qtdTxt = q => String(+q.toFixed(3)).replace('.',',');

/* Mensagem curta que acompanha o PDF */
function mensagemConta(c, d){
  const cfg=D.config, loja=cfg.loja||'Sweet Unicorn';
  const L=[`Olá, ${String(c.nome).split(' ')[0]}! Segue a sua conta da ${loja} em PDF.`, ''];
  if(d.total>0) L.push(`*Total a pagar: ${fmtR(d.total)}*`);
  else if(d.total<0) L.push(`Você tem um crédito de ${fmtR(-d.total)}.`);
  else L.push('Sua conta está em dia. Obrigado!');
  if(d.total>0 && cfg.pix){ L.push(''); L.push(`Pix: ${cfg.pix}`); if(cfg.banco) L.push(`Banco: ${cfg.banco}`); if(cfg.titular) L.push(`Titular: ${cfg.titular}`); }
  if(cfg.rodape){ L.push(''); L.push(cfg.rodape); }
  return L.join('\n');
}

/* ---------- PDF (gerado no próprio aparelho, funciona sem internet) ---------- */
let _logoPdf=null;
async function logoPdf(){ if(!_logoPdf) _logoPdf = await fetch('icons/logo-pdf.jpg').then(r=>r.arrayBuffer()); return _logoPdf; }
const WINANSI_EXTRA='€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function pdfTxt(s){
  s=String(s==null?'':s).replace(/[−‒]/g,'-').replace(/[   ]/g,' ');
  let r=''; for(const ch of s){ const k=ch.codePointAt(0); if((k>=32&&k<=126)||(k>=160&&k<=255)||WINANSI_EXTRA.includes(ch)) r+=ch; }
  return r.replace(/\s+$/,'');
}

async function gerarPdfBytes(c, d, ini, fim, modo){
  const {PDFDocument, StandardFonts, rgb} = window.PDFLib;
  const pdf = await PDFDocument.create();
  pdf.setTitle('Conta - '+(D.config.loja||'Sweet Unicorn')+' - '+c.nome); pdf.setAuthor(D.config.loja||'Sweet Unicorn');
  const F = await pdf.embedFont(StandardFonts.Helvetica), B = await pdf.embedFont(StandardFonts.HelveticaBold);
  const hex = h=>rgb(parseInt(h.slice(1,3),16)/255, parseInt(h.slice(3,5),16)/255, parseInt(h.slice(5,7),16)/255);
  const MARROM=hex('#5b2b2f'), ROSA=hex('#fde4ea'), ROSAF=hex('#f6b8c8'), CINZA=hex('#6b5f60'), TINTA=hex('#2b2224'), ZEBRA=hex('#fff7f9'), LINHA=hex('#f0d9de'), BRANCO=rgb(1,1,1);
  const W=595.28, H=841.89, M=40, R=W-M;
  let page, y;
  const nova=()=>{ page=pdf.addPage([W,H]); y=H-M; };
  const larg=(s,f,t)=>f.widthOfTextAtSize(pdfTxt(s),t);
  function txt(s, x, yy, o={}){
    const f=o.bold?B:F, t=o.size||10; let v=pdfTxt(s);
    if(o.max) while(v.length>1 && f.widthOfTextAtSize(v,t)>o.max) v=v.slice(0,-2)+'…';
    const w=f.widthOfTextAtSize(v,t);
    const xx = o.align==='right' ? x-w : o.align==='center' ? x-w/2 : x;
    page.drawText(v,{x:xx, y:yy, size:t, font:f, color:o.color||TINTA});
  }
  const ret=(x,yy,w,h,cor,borda)=>page.drawRectangle({x, y:yy, width:w, height:h, color:cor, borderColor:borda, borderWidth:borda?1.5:0});
  const precisa=h=>{ if(y-h < M){ nova(); } };

  nova();
  /* Cabeçalho */
  const logo = await pdf.embedJpg(await logoPdf());
  const lw=78, lh=lw*logo.height/logo.width;
  page.drawImage(logo,{x:M, y:y-lh, width:lw, height:lh});
  txt(D.config.loja||'Sweet Unicorn', M+lw+14, y-30, {bold:1, size:22, color:MARROM});
  txt('Extrato de conta', M+lw+14, y-47, {size:11, color:CINZA});
  txt('Emitido em', R, y-26, {size:9, color:CINZA, align:'right'});
  txt(fmtData(hoje()), R, y-41, {size:12, bold:1, align:'right'});
  y -= lh+12;
  ret(M, y-4, R-M, 4, ROSAF); y -= 20;

  /* Cliente */
  const info=[c.cpf&&('CPF: '+c.cpf), c.celular&&('Celular: '+c.celular), c.email&&('E-mail: '+c.email)].filter(Boolean).join('   ·   ');
  const hCli = 54 + (c.endereco?13:0);
  ret(M, y-hCli, R-M, hCli, ROSA);
  txt('CLIENTE', M+12, y-16, {size:8, color:CINZA});
  txt(c.nome, M+12, y-33, {bold:1, size:14, max:330});
  if(info) txt(info, M+12, y-47, {size:8.5, color:CINZA, max:360});
  if(c.endereco) txt(c.endereco, M+12, y-60, {size:8.5, color:CINZA, max:360});
  const per = modo==='aberto' ? 'Compras em aberto até '+fmtData(fim) : (ini ? fmtData(ini)+' a '+fmtData(fim) : 'Até '+fmtData(fim));
  txt('PERÍODO', R-12, y-16, {size:8, color:CINZA, align:'right'});
  txt(per, R-12, y-31, {size:9.5, bold:1, align:'right'});
  y -= hCli+22;

  /* Tabelas */
  function tabela(titulo, cols, linhas, vazio){
    precisa(60);
    txt(titulo, M, y, {bold:1, size:11.5, color:MARROM}); y -= 10;
    const cab=()=>{ ret(M, y-20, R-M, 20, MARROM); cols.forEach(cl=>txt(cl.t, cl.align==='right'?cl.x+cl.w:cl.x, y-14, {bold:1, size:9.5, color:BRANCO, align:cl.align})); y-=20; };
    cab();
    if(!linhas.length){ txt(vazio, M+8, y-14, {size:9.5, color:CINZA}); y-=22; }
    linhas.forEach((ln,i)=>{
      if(y-20 < M){ nova(); cab(); }
      if(i%2) ret(M, y-20, R-M, 20, ZEBRA);
      page.drawLine({start:{x:M,y:y-20}, end:{x:R,y:y-20}, thickness:0.6, color:LINHA});
      cols.forEach((cl,k)=>txt(ln[k], cl.align==='right'?cl.x+cl.w:cl.x, y-14, {size:9.5, bold:cl.bold, align:cl.align, max:cl.w}));
      y-=20;
    });
    y-=18;
  }
  tabela('Compras', [
      {t:'Data', x:M+8, w:62}, {t:'Descrição', x:M+80, w:225},
      {t:'Qtd', x:M+300, w:40, align:'right'}, {t:'Valor unit.', x:M+345, w:75, align:'right'}, {t:'Total', x:M+425, w:82, align:'right', bold:1}],
    d.compras.map(x=>[fmtData(x.data), x.desc, qtdTxt(x.qtd||1), fmtR(x.unit), fmtR(totalCompra(x))]),
    modo==='aberto' ? 'Nenhuma compra em aberto.' : 'Nenhuma compra no período.');
  if(d.pags.length) tabela('Pagamentos recebidos', [
      {t:'Data', x:M+8, w:62}, {t:'Observação', x:M+80, w:300}, {t:'Valor', x:M+425, w:82, align:'right', bold:1}],
    d.pags.map(x=>[fmtData(x.data), x.obs||'Pagamento', '- '+fmtR(x.valor)]), '');

  /* Resumo + dados para pagamento */
  const linhasRes=[];
  if(ini && d.ant>0) linhasRes.push(['Saldo anterior', fmtR(d.ant)]);
  if(ini && d.ant<0) linhasRes.push(['Crédito anterior', '- '+fmtR(-d.ant)]);
  linhasRes.push(['Compras', fmtR(d.totCompras)]);
  if(d.totPags) linhasRes.push(['Pagamentos', '- '+fmtR(d.totPags)]);
  const hRes = 16 + linhasRes.length*17 + 34;
  const temPix = D.config.pix && d.total>0;
  precisa(Math.max(hRes, 90)+40);
  const xr = M+(R-M)*0.52, wr = R-xr;
  ret(xr, y-hRes, wr, hRes, ROSA);
  let yy=y-18;
  linhasRes.forEach(([a,b])=>{ txt(a, xr+12, yy, {size:10, color:CINZA}); txt(b, R-12, yy, {size:10, align:'right'}); yy-=17; });
  page.drawLine({start:{x:xr+12,y:yy+6}, end:{x:R-12,y:yy+6}, thickness:1, color:ROSAF});
  const totTxt = d.total>0 ? fmtR(d.total) : (d.total<0 ? 'Crédito de '+fmtR(-d.total) : 'Em dia');
  txt(d.total>0?'Total a pagar':'Situação', xr+12, yy-16, {size:12.5, bold:1, color:MARROM});
  txt(totTxt, R-12, yy-17, {size:15, bold:1, color:MARROM, align:'right'});
  if(temPix){
    const wp = (R-M)*0.52-14, hp = 34 + 15*(1+(D.config.banco?1:0)+(D.config.titular?1:0));
    ret(M, y-hp, wp, hp, undefined, ROSAF);
    txt('Dados para pagamento', M+12, y-18, {bold:1, size:11, color:MARROM});
    let yp=y-36;
    const lin=(rot,val,bold)=>{ txt(rot, M+12, yp, {size:9.5, color:CINZA}); txt(val, M+16+larg(rot,F,9.5), yp, {size:9.5, bold, max:wp-30-larg(rot,F,9.5)}); yp-=15; };
    lin('Chave Pix:', D.config.pix, 1);
    if(D.config.banco) lin('Banco:', D.config.banco);
    if(D.config.titular) lin('Titular:', D.config.titular);
  }
  y -= Math.max(hRes, temPix?90:0) + 30;
  if(D.config.rodape){ precisa(20); txt(D.config.rodape, W/2, y, {size:10, color:MARROM, align:'center', max:R-M}); }
  return await pdf.save();
}

function nomeArquivoPdf(c){
  const limpo=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w\- ]+/g,'').trim();
  return `Conta ${limpo(D.config.loja||'Sweet Unicorn')} - ${limpo(c.nome)} - ${fmtData(hoje()).replace(/\//g,'-')}.pdf`;
}

function enviarConta(cid){
  const c=cliente(cid);
  modal(`<h2>Enviar conta — ${esc(c.nome)}</h2>
    <div class="seg" id="per"><button data-p="aberto" class="on">Em aberto</button><button data-p="mes">Este mês</button><button data-p="ant">Mês passado</button><button data-p="tudo">Tudo</button><button data-p="custom">Escolher datas</button></div>
    <div class="grid2" id="datas" style="display:none">
      <div><label>De</label><input type="date" id="ini"></div><div><label>Até</label><input type="date" id="fim"></div>
    </div>
    <div class="card" style="background:var(--bg);margin:6px 0 0" id="resumoConta"></div>
    <div class="small muted" id="pdfStatus" style="margin:10px 0 6px">Preparando PDF…</div>
    <div class="btns">
      <button class="btn pri grow" id="share" disabled>Enviar PDF (WhatsApp, e-mail…)</button>
      <button class="btn grow" id="baixar" disabled>Baixar PDF</button>
    </div>
    <div class="btns" style="margin-top:8px">
      <a class="btn grow" id="wa" target="_blank" rel="noopener">Abrir conversa no WhatsApp</a>
    </div>
    <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Mensagem que vai junto (pode editar)</summary>
      <textarea class="preview" id="txt" style="min-height:150px;margin-top:6px"></textarea>
      <button class="btn sm" id="cp" style="margin-top:6px">Copiar mensagem</button>
    </details>
    <div class="muted small" id="contato" style="margin-top:8px"></div>
    <div class="actions"><button class="btn" data-close>Fechar</button></div>`, (el)=>{
      let ini=inicioAberto(cid), fim=hoje(), modo='aberto', d=null, arquivo=null, geracao=0;
      const txt=$('#txt',el), podeCompartilhar = !!(navigator.canShare && window.File);
      const atualizarWa=()=>{
        const tel=digits(c.celular); const num = tel.length>=10 && tel.length<=11 ? '55'+tel : tel;
        $('#wa',el).href = 'https://wa.me/'+(num||'')+'?text='+encodeURIComponent(txt.value);
      };
      const montar=async()=>{
        d=dadosConta(c, ini, fim); arquivo=null; const minha=++geracao;
        $('#share',el).disabled=true; $('#baixar',el).disabled=true; $('#pdfStatus',el).textContent='Preparando PDF…';
        $('#resumoConta',el).innerHTML = `<div class="total-box"><div><div class="muted small">${d.total>0?'Total a pagar':'Situação'}</div>
          <div class="big money ${d.total>0?'debt':'paid'}" style="font-size:24px">${d.total>0?fmtR(d.total):(d.total<0?'Crédito '+fmtR(-d.total):'Em dia')}</div></div>
          <div class="muted small" style="text-align:right">${d.compras.length} compra${d.compras.length===1?'':'s'}${d.pags.length?'<br>'+d.pags.length+' pagamento'+(d.pags.length===1?'':'s'):''}</div></div>`;
        txt.value=mensagemConta(c, d); atualizarWa();
        try{
          const bytes = await gerarPdfBytes(c, d, ini, fim, modo);
          if(minha!==geracao) return;
          arquivo = new File([bytes], nomeArquivoPdf(c), {type:'application/pdf'});
          const ok = podeCompartilhar && navigator.canShare({files:[arquivo]});
          $('#share',el).disabled=!ok; $('#share',el).style.display = ok?'':'none';
          $('#baixar',el).disabled=false;
          $('#pdfStatus',el).textContent = ok ? 'PDF pronto ✓ — toque em "Enviar PDF" e escolha o WhatsApp ou o e-mail.' : 'PDF pronto ✓ — baixe e anexe na conversa ou no e-mail.';
        }catch(e){ console.error(e); $('#pdfStatus',el).textContent='Não foi possível gerar o PDF: '+msgErro(e); }
      };
      txt.oninput=atualizarWa;
      $('#share',el).onclick=async()=>{
        if(!arquivo) return;
        try{ await navigator.share({files:[arquivo], title:arquivo.name, text:txt.value}); }
        catch(e){ if(e && e.name!=='AbortError'){ try{ await navigator.share({files:[arquivo]}); }catch(_){ toast('Não foi possível compartilhar. Use "Baixar PDF".'); } } }
      };
      $('#baixar',el).onclick=()=>{
        if(!arquivo) return;
        const url=URL.createObjectURL(arquivo), a=document.createElement('a');
        a.href=url; a.download=arquivo.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(()=>URL.revokeObjectURL(url), 60000);
      };
      $('#contato',el).textContent = [c.celular&&'WhatsApp: '+c.celular, c.email&&'E-mail: '+c.email].filter(Boolean).join(' · ') || 'Cliente sem celular ou e-mail cadastrado.';
      $('#per',el).onclick=e=>{ const p=e.target.dataset.p; if(!p) return;
        el.querySelectorAll('#per button').forEach(b=>b.classList.toggle('on',b===e.target));
        $('#datas',el).style.display = p==='custom'?'grid':'none';
        modo=p;
        if(p==='aberto'){ ini=inicioAberto(cid); fim=hoje(); }
        if(p==='mes'){ ini=inicioMes(); fim=hoje(); }
        if(p==='ant'){ const dt=new Date(); dt.setDate(1); dt.setMonth(dt.getMonth()-1); const y=dt.getFullYear(), mo=String(dt.getMonth()+1).padStart(2,'0'); ini=`${y}-${mo}-01`; fim=diaAnterior(inicioMes()); }
        if(p==='tudo'){ ini=null; fim=hoje(); }
        if(p==='custom'){ $('#ini',el).value=ini||inicioMes(); $('#fim',el).value=fim; ini=$('#ini',el).value; }
        montar(); };
      $('#ini',el).onchange=e=>{ ini=e.target.value||null; montar(); };
      $('#fim',el).onchange=e=>{ fim=e.target.value||hoje(); montar(); };
      $('#cp',el).onclick=async()=>{ try{ await navigator.clipboard.writeText(txt.value); toast('Mensagem copiada'); }catch(e){ txt.focus(); txt.select(); try{ document.execCommand('copy'); toast('Mensagem copiada'); }catch(_){ toast('Selecione e copie o texto'); } } };
      montar();
  });
}


/* ================== Imagem de agradecimento do pagamento ================== */
let _logoImg=null;
function carregarLogo(){
  if(_logoImg) return _logoImg;
  _logoImg = new Promise((ok,erro)=>{ const i=new Image(); i.onload=()=>ok(i); i.onerror=erro; i.src='icons/icon-512.png'; });
  return _logoImg;
}
function linhasQuebradas(ctx, texto, larg){
  const palavras=String(texto).split(/\s+/), linhas=[]; let atual='';
  palavras.forEach(p=>{ const t=atual?atual+' '+p:p; if(ctx.measureText(t).width>larg && atual){ linhas.push(atual); atual=p; } else atual=t; });
  if(atual) linhas.push(atual);
  return linhas;
}
async function gerarImagemAgradecimento(c, pag){
  const S_=1080, cv=document.createElement('canvas'); cv.width=S_; cv.height=S_;
  const ctx=cv.getContext('2d');
  if(!ctx.roundRect) ctx.roundRect=function(x,y,w,h,r){ this.moveTo(x+r,y); this.arcTo(x+w,y,x+w,y+h,r); this.arcTo(x+w,y+h,x,y+h,r); this.arcTo(x,y+h,x,y,r); this.arcTo(x,y,x+w,y,r); this.closePath(); };
  const MARROM='#5b2b2f', ROSA='#fde4ea', ROSAF='#f6b8c8', CINZA='#7a6d6f', VERDE='#1f7a55';
  const fonte=(peso,tam)=>`${peso} ${tam}px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif`;
  const loja=D.config.loja||'Sweet Unicorn';
  /* fundo */
  const g=ctx.createLinearGradient(0,0,0,S_); g.addColorStop(0,'#ffd3dd'); g.addColorStop(1,'#fdeef2');
  ctx.fillStyle=g; ctx.fillRect(0,0,S_,S_);
  /* estrelinhas */
  ctx.fillStyle='rgba(255,255,255,.85)';
  [[120,140,10],[960,180,12],[180,930,9],[930,880,11],[860,90,7],[70,520,7],[1010,560,8]].forEach(([x,y,r])=>{
    ctx.beginPath(); for(let k=0;k<8;k++){ const a=k*Math.PI/4, rr=k%2?r*0.35:r*1.6; ctx.lineTo(x+Math.cos(a)*rr, y+Math.sin(a)*rr); } ctx.closePath(); ctx.fill();
  });
  /* cartão */
  const cx=90, cy=90, cw=S_-180, ch=S_-180, rad=56;
  ctx.save(); ctx.shadowColor='rgba(91,43,47,.18)'; ctx.shadowBlur=40; ctx.shadowOffsetY=12;
  ctx.beginPath(); ctx.roundRect(cx,cy,cw,ch,rad); ctx.fillStyle='#fff'; ctx.fill(); ctx.restore();
  /* logo */
  try{
    const logo=await carregarLogo(), lr=120, lx=S_/2, ly=cy+150;
    ctx.save(); ctx.beginPath(); ctx.arc(lx,ly,lr,0,Math.PI*2); ctx.closePath(); ctx.clip();
    ctx.drawImage(logo, lx-lr, ly-lr, lr*2, lr*2); ctx.restore();
    ctx.beginPath(); ctx.arc(lx,ly,lr+4,0,Math.PI*2); ctx.lineWidth=8; ctx.strokeStyle=ROSAF; ctx.stroke();
  }catch(e){}
  ctx.textAlign='center'; ctx.textBaseline='alphabetic';
  /* textos */
  const primeiro=String(c.nome||'').split(' ')[0];
  ctx.fillStyle=MARROM; ctx.font=fonte(800,64);
  ctx.fillText('Obrigado'+(primeiro?', '+primeiro:'')+'!', S_/2, cy+345);
  ctx.fillStyle=CINZA; ctx.font=fonte(500,36);
  ctx.fillText('Recebemos o seu pagamento', S_/2, cy+400);
  /* valor */
  ctx.beginPath(); ctx.roundRect(cx+90, cy+440, cw-180, 190, 36); ctx.fillStyle=ROSA; ctx.fill();
  ctx.fillStyle=MARROM; ctx.font=fonte(800,104);
  ctx.fillText(fmtR(pag.valor), S_/2, cy+568);
  /* data e observação */
  ctx.fillStyle='#2b2224'; ctx.font=fonte(600,38);
  ctx.fillText(fmtData(pag.data)+(pag.obs?'  ·  '+pag.obs:''), S_/2, cy+695);
  /* saldo restante */
  const rest=saldo(c.id);
  ctx.font=fonte(700,34);
  if(rest<=0){ ctx.fillStyle=VERDE; ctx.fillText(rest<0?'Você ficou com crédito de '+fmtR(-rest):'Conta quitada ✓', S_/2, cy+752); }
  else { ctx.fillStyle=CINZA; ctx.fillText('Saldo restante: '+fmtR(rest), S_/2, cy+752); }
  /* rodapé */
  ctx.fillStyle=MARROM; ctx.font=fonte(700,34);
  const rod=D.config.rodape || (loja+' agradece a preferência!');
  const linhas=linhasQuebradas(ctx, rod, cw-120).slice(0,2);
  linhas.forEach((l,i)=>ctx.fillText(l, S_/2, cy+ch-60-(linhas.length-1-i)*44));
  return await new Promise(ok=>cv.toBlob(b=>ok(b),'image/png'));
}

function enviarAgradecimento(cid, pag, aposSalvar){
  const c=cliente(cid); if(!c||!pag) return;
  modal(`<h2>${aposSalvar?'Pagamento registrado ✓':'Agradecimento'}</h2>
    <div class="muted small" style="margin-bottom:10px">Envie uma imagem de agradecimento para ${esc(String(c.nome).split(' ')[0])}:</div>
    <div style="text-align:center"><img id="agImg" alt="" style="width:100%;max-width:320px;border-radius:16px;box-shadow:0 4px 18px rgba(0,0,0,.12);aspect-ratio:1/1;background:var(--pri-soft)"></div>
    <div class="small muted" id="agStatus" style="margin:10px 0 6px;text-align:center">Preparando imagem…</div>
    <div class="btns">
      <button class="btn pri grow" id="agShare" disabled>Enviar imagem (WhatsApp…)</button>
      <button class="btn grow" id="agBaixar" disabled>Baixar imagem</button>
    </div>
    <div class="actions"><button class="btn" data-close>${aposSalvar?'Agora não':'Fechar'}</button></div>`, (el)=>{
      let arquivo=null, url=null;
      el.parentElement._aoFechar=()=>{ if(url) URL.revokeObjectURL(url); };
      const nome=()=>{ const limpo=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w\- ]+/g,'').trim(); return `Obrigado ${limpo(c.nome)} - ${fmtData(pag.data).replace(/\//g,'-')}.png`; };
      gerarImagemAgradecimento(c, pag).then(blob=>{
        arquivo=new File([blob], nome(), {type:'image/png'});
        url=URL.createObjectURL(blob); $('#agImg',el).src=url;
        const ok=!!(navigator.canShare && navigator.canShare({files:[arquivo]}));
        $('#agShare',el).disabled=!ok; $('#agShare',el).style.display=ok?'':'none';
        $('#agBaixar',el).disabled=false;
        $('#agStatus',el).textContent= ok ? 'Toque em "Enviar imagem" e escolha o WhatsApp.' : 'Baixe a imagem e envie pelo WhatsApp.';
      }).catch(e=>{ $('#agStatus',el).textContent='Não foi possível gerar a imagem: '+msgErro(e); });
      $('#agShare',el).onclick=async()=>{
        if(!arquivo) return;
        try{ await navigator.share({files:[arquivo]}); }
        catch(e){ if(e && e.name!=='AbortError') toast('Não foi possível compartilhar. Use "Baixar imagem".'); }
      };
      $('#agBaixar',el).onclick=()=>{
        if(!arquivo) return;
        const a=document.createElement('a'); a.href=url; a.download=arquivo.name; document.body.appendChild(a); a.click(); a.remove();
      };
  });
}

/* ================== Tela: Produtos ================== */
function renderProdutos(m){
  const prods=prodsOrdenados();
  m.innerHTML = `
    <button class="btn pri fab so-edit" id="novoProd">+ Novo produto</button>
    ${S.pode?'<p class="muted small" style="margin:0 2px 10px">Use as setas para escolher a ordem em que os produtos aparecem (aqui e na hora de lançar uma compra). Toque no produto para editar.</p>':''}
    <div class="card list">${prods.length?prods.map((p,i)=>`
      <div class="list-item" data-id="${esc(p.id)}">
        <div class="ord">${i+1}</div>
        <div class="grow" style="font-weight:500">${esc(p.nome)}</div><div class="money">${fmtR(p.preco)}</div>
        <div class="setas so-edit">
          <button class="btn sm" data-mv="-1" ${i===0?'disabled':''} aria-label="Subir">↑</button>
          <button class="btn sm" data-mv="1" ${i===prods.length-1?'disabled':''} aria-label="Descer">↓</button>
        </div>
      </div>`).join('')
      :'<div class="empty">Nenhum produto cadastrado.</div>'}</div>`;
  $('#novoProd').onclick=()=>formProduto(null);
  m.querySelectorAll('.list-item').forEach(i=>i.onclick=e=>{
    const mv=e.target.closest('[data-mv]');
    if(mv){ e.stopPropagation(); if(!mv.disabled) moverProduto(i.dataset.id, +mv.dataset.mv); return; }
    if(S.pode) formProduto(i.dataset.id);
  });
}
function moverProduto(id, dir){
  if(soLeitura()) return;
  const lista=prodsOrdenados();
  const i=lista.findIndex(p=>p.id===id), j=i+dir;
  if(i<0||j<0||j>=lista.length) return;
  [lista[i],lista[j]]=[lista[j],lista[i]];
  const mudados=[];
  lista.forEach((p,k)=>{ if(p.ordem!==k+1){ p.ordem=k+1; mudados.push(p); } });
  D.produtos=lista;
  render();
  if(mudados.length) sync('salvarVarios','Produtos',mudados.map(paraProd));
}
function formProduto(id){
  if(soLeitura()) return;
  const p = id ? D.produtos.find(x=>x.id===id) : {};
  modal(`<h2>${id?'Editar produto':'Novo produto'}</h2>
    <form id="f">
      <label>Nome *</label><input name="nome" value="${esc(p.nome)}" autocomplete="off">
      <label>Preço (R$) *</label><input name="preco" inputmode="decimal" value="${id?centToInput(p.preco):''}" placeholder="0,00">
      <div class="err" id="err"></div>
      <div class="actions">
        ${id?'<button type="button" class="btn red" id="del" style="margin-right:auto">Excluir</button>':''}
        <button type="button" class="btn" data-close>Cancelar</button><button class="btn pri">Salvar</button>
      </div>
    </form>`, (el,close)=>{
      const f=$('#f',el);
      f.onsubmit=e=>{ e.preventDefault();
        const nome=f.nome.value.trim(), preco=parseR(f.preco.value);
        if(!nome) return $('#err',el).textContent='Informe o nome.';
        if(isNaN(preco)||preco<0) return $('#err',el).textContent='Preço inválido.';
        const maxOrd=D.produtos.reduce((a,x)=>Math.max(a,x.ordem||0),0);
        const item={id:id||uid(), nome, preco, ordem:id?p.ordem:maxOrd+1};
        if(id) D.produtos=D.produtos.map(x=>x.id===id?item:x); else D.produtos.push(item);
        close(); render(); sync('salvar','Produtos',paraProd(item)); toast('Produto salvo');
      };
      if(id) $('#del',el).onclick=async()=>{ close(); if(await confirmar(`Excluir ${p.nome} do catálogo? (Compras já lançadas não mudam.)`)){ D.produtos=D.produtos.filter(x=>x.id!==id); render(); sync('remover','Produtos',id); } };
  });
}

/* ================== Tela: Ajustes ================== */
let eventoInstalar=null;
window.addEventListener('beforeinstallprompt', e=>{ e.preventDefault(); eventoInstalar=e; if(S.tab==='ajustes') render(); });
const rodandoComoApp = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone===true;
const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);

function renderAjustes(m){
  const c=D.config, u=S.user||{};
  const nomesPerfil={desenvolvedor:'Desenvolvedor (tudo liberado)', editor:'Editor', visualizacao:'Só visualização'};
  m.innerHTML = `
    <div class="card">
      <div class="muted small">Conectado como</div>
      <div style="font-weight:600">${esc(u.nome||'')} <span class="muted small" style="font-weight:400">${esc(u.email||'')}</span></div>
      <div class="small" style="margin-top:2px">Perfil: <b>${esc(nomesPerfil[u.perfil]||u.perfil||'')}</b></div>
      <button class="btn sm" id="sair" style="margin-top:10px">Sair da conta</button>
    </div>
    ${rodandoComoApp()?'':`<div class="card">
      <div style="font-weight:600;margin-bottom:4px">Instalar o app no celular</div>
      ${eventoInstalar?'<button class="btn pri" id="instalar">Instalar app</button>':
        ehIOS()?'<div class="small muted">No <b>Safari</b>, toque em <b>Compartilhar</b> (quadrado com seta ↑) e depois em <b>Adicionar à Tela de Início</b>.</div>':
        '<div class="small muted">No <b>Chrome</b>, toque nos <b>três pontinhos ⋮</b> e depois em <b>Instalar app</b> (ou "Adicionar à tela inicial").</div>'}
    </div>`}
    <div class="card">
      <form id="f">
      <fieldset ${S.podeAjustes?'':'disabled'} style="border:0;padding:0;margin:0">
        <label style="margin-top:0">Nome do seu negócio</label><input name="loja" value="${esc(c.loja)}" placeholder="Ex.: Sweet Unicorn">
        <label>Chave Pix (vai no PDF e na mensagem)</label><input name="pix" value="${esc(c.pix)}" placeholder="CPF, CNPJ, celular, e-mail ou chave aleatória">
        <div class="grid2">
          <div><label>Banco</label><input name="banco" value="${esc(c.banco)}" placeholder="Ex.: Nubank"></div>
          <div><label>Nome do titular</label><input name="titular" value="${esc(c.titular)}" placeholder="Como aparece no Pix"></div>
        </div>
        <label>Mensagem final (opcional)</label><input name="rodape" value="${esc(c.rodape)}" placeholder="Ex.: Obrigado pela preferência!">
        ${S.podeAjustes?'<div class="actions"><button class="btn pri">Salvar ajustes</button></div>':''}
      </fieldset>
      </form>
    </div>
    <div class="card">
      <div style="font-weight:600;margin-bottom:4px">Backup</div>
      <div class="small muted" style="margin-bottom:10px">Baixe uma cópia de todos os dados para guardar.${S.podeAjustes?' Você também pode importar os dados da planilha antiga ou de um backup.':''}</div>
      <div class="btns">
        <button class="btn" id="bkp">Baixar backup</button>
        ${S.podeAjustes?'<label class="btn" style="margin:0;color:var(--ink);font-size:inherit">Importar dados<input type="file" id="imp" accept=".json,application/json" style="display:none"></label>':''}
      </div>
    </div>`;
  $('#sair').onclick=()=>store&&store.sair();
  if($('#instalar')) $('#instalar').onclick=async()=>{ eventoInstalar.prompt(); await eventoInstalar.userChoice.catch(()=>{}); eventoInstalar=null; render(); };
  $('#f').onsubmit=e=>{ e.preventDefault(); if(!S.podeAjustes) return; const f=e.target;
    const novos={loja:f.loja.value.trim(), pix:f.pix.value.trim(), banco:f.banco.value.trim(), titular:f.titular.value.trim(), rodape:f.rodape.value.trim()};
    Object.assign(D.config,novos); render(); toast('Ajustes salvos');
    sync('salvar','Config',novos);
  };
  $('#bkp').onclick=()=>{
    const dados={origem:'app', versao:1, data:hoje(), clientes:D.clientes, compras:D.compras.map(paraCompra), pagamentos:D.pagamentos.map(paraPag), produtos:D.produtos.map(paraProd), config:D.config};
    const blob=new Blob([JSON.stringify(dados,null,1)],{type:'application/json'});
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url; a.download='backup-sweet-unicorn-'+hoje()+'.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
  if($('#imp')) $('#imp').onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    try{
      const dados=converterImportacao(JSON.parse(await f.text()));
      const n=dados.clientes.length, k=dados.compras.length, p=dados.pagamentos.length, pr=dados.produtos.length;
      if(!(await confirmar(`Importar ${n} clientes, ${k} compras, ${p} pagamentos e ${pr} produtos? Itens com o mesmo código serão substituídos; os demais continuam.`, 'Importar'))) return;
      setStatus('Importando…');
      await store.importar(dados);
      toast('Dados importados ✓'); statusRede();
    }catch(err){ console.error(err); toast('Arquivo inválido ou erro ao importar: '+msgErro(err)); }
    e.target.value='';
  };
}

/* Aceita o backup da planilha antiga (valores em reais) ou o backup do próprio app (centavos) */
function converterImportacao(j){
  if(!j || !Array.isArray(j.clientes)) throw new Error('arquivo sem clientes');
  if(j.origem==='app') return {clientes:j.clientes.map(LIMPAR.clientes), compras:(j.compras||[]).map(LIMPAR.compras), pagamentos:(j.pagamentos||[]).map(LIMPAR.pagamentos), produtos:(j.produtos||[]).map(LIMPAR.produtos), config:j.config||{}};
  return {
    clientes: j.clientes.map(LIMPAR.clientes),
    compras: (j.compras||[]).map(x=>LIMPAR.compras({...x, desc:x.descricao, unit:cents(x.valorUnit)})),
    pagamentos: (j.pagamentos||[]).map(x=>LIMPAR.pagamentos({...x, valor:cents(x.valor)})),
    produtos: (j.produtos||[]).map(x=>LIMPAR.produtos({...x, preco:cents(x.preco)})),
    config: j.config||{}
  };
}


/* ================== Espaço para o selo "Powered by Netlify" ==================
   O Netlify coloca um selo fixo no canto inferior direito. O app detecta o selo
   e reserva espaço embaixo para que nenhum botão fique escondido atrás dele. */
const NOSSOS = new Set(['wrap','tabs','toast']);
function seloVisivel(){
  let melhor=null;
  for(const el of document.body.children){
    if(el.tagName==='SCRIPT' || el.tagName==='STYLE' || NOSSOS.has(el.className) || NOSSOS.has(el.id) || el.classList.contains('modal-bg') || el.classList.contains('wrap') || el.classList.contains('tabs') || el.classList.contains('toast')) continue;
    const cs=getComputedStyle(el);
    if(cs.display==='none' || cs.visibility==='hidden' || +cs.opacity===0) continue;
    const r=el.getBoundingClientRect();
    if(r.width<20 || r.height<14) continue;
    const pertoDoFundo = r.bottom > window.innerHeight-160 && r.top > window.innerHeight*0.45;
    const fixo = cs.position==='fixed' || cs.position==='sticky';
    if(fixo && pertoDoFundo){ const h=window.innerHeight-r.top; if(!melhor || h>melhor) melhor=h; }
  }
  return melhor;
}
function ajustarReserva(){
  let h=seloVisivel();
  if(h==null){
    /* O selo pode ainda não ter aparecido: em sites do Netlify, reserva por garantia,
       a não ser que a pessoa já tenha escondido o selo neste aparelho. */
    let escondido=false;
    try{ escondido = Object.keys(localStorage).some(k=>/badge|netlify/i.test(k) && !/^su-|mock/i.test(k)); }catch(e){}
    h = (/\.netlify\.app$/i.test(location.hostname) && !escondido) ? 64 : 0;
  } else h = Math.min(Math.ceil(h)+8, 120);
  document.documentElement.style.setProperty('--reserva', h+'px');
}
new MutationObserver(()=>ajustarReserva()).observe(document.body,{childList:true});
window.addEventListener('resize', ajustarReserva);
ajustarReserva();
[500,1500,3000,6000].forEach(t=>setTimeout(ajustarReserva,t));
setInterval(ajustarReserva, 3000);   /* acompanha se a pessoa esconder o selo */

/* ================== Início ================== */
document.querySelectorAll('img.logo').forEach(i=>{ i.src='icons/icon-192.png'; i.style.visibility='visible'; });
if('serviceWorker' in navigator && location.protocol==='https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
(async function(){
  try{
    if(window.__MOCK_STORE__) store = window.__MOCK_STORE__({aoReceber, aoMudarUsuario, aoErroBanco});
    else {
      const fc=CFG.firebase||{};
      if(!fc.apiKey || /COLE-AQUI/.test(fc.apiKey)){ telaErro('Falta configurar o Firebase no arquivo config.js.', 'Configurar'); return; }
      store = await criarStoreFirebase(fc);
    }
  }catch(e){
    console.error(e);
    telaErro(navigator.onLine ? 'Não foi possível iniciar o app: '+msgErro(e) : 'Sem internet. Conecte-se uma vez para o app terminar de instalar.', 'Erro');
  }
})();
