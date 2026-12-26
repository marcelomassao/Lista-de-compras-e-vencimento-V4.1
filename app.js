/* Casa em Dia – app.js (v2)
   Módulos: DB · Util · Status · Estoque (grupos) · Compras · Notificações · Calendário · Views · Formulário · Backup · Eventos */
'use strict';
const CATS=['Alimentos','Bebidas','Medicamentos','Doces','Balas','Chocolates','Pilhas','Baterias','Produtos de Limpeza','Higiene Pessoal','Cosméticos','Pet','Outros'];
const ICONS={Alimentos:'🍞',Bebidas:'🥤',Medicamentos:'💊',Doces:'🍬',Balas:'🍭',Chocolates:'🍫',Pilhas:'🔋',Baterias:'🔋','Produtos de Limpeza':'🧽','Higiene Pessoal':'🧴',Cosméticos:'💄',Pet:'🐾',Outros:'📦'};
const UNITS=['un','kg','g','L','mL','pacote','caixa','cartela','lata','garrafa'];
const STEPU=['un','pacote','caixa','cartela','lata','garrafa']; // unidades "contáveis": ganham botões − / +
const LOCS=['Geladeira','Freezer','Armário','Despensa','Banheiro','Área de serviço','Gaveta','Outro'];
const DEF={alertDays:[30,15,7,3,1],notifyTime:'09:00',recurring:true,notified:{},dismissed:[],lastBackup:0,lists:[{n:'Mercado',i:'🛒'}],curList:'Mercado',gClientId:'',gCal:'',gSync:0,sync:{}};

/* ---------- DB ---------- */
const DB={db:null,
 open(){return new Promise((ok,ko)=>{const r=indexedDB.open('casa-em-dia',1);
  r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('products',{keyPath:'id',autoIncrement:true});d.createObjectStore('shopping',{keyPath:'id',autoIncrement:true});d.createObjectStore('history',{keyPath:'id',autoIncrement:true});d.createObjectStore('settings',{keyPath:'k'})};
  r.onsuccess=()=>{this.db=r.result;ok()};r.onerror=()=>ko(r.error)})},
 tx(s,m,f){return new Promise((ok,ko)=>{const t=this.db.transaction(s,m),st=t.objectStore(s),q=f(st);t.oncomplete=()=>ok(q&&q.result);t.onerror=()=>ko(t.error)})},
 all(s){return this.tx(s,'readonly',st=>st.getAll())},put(s,o){return this.tx(s,'readwrite',st=>st.put(o))},
 del(s,id){return this.tx(s,'readwrite',st=>st.delete(id))},clear(s){return this.tx(s,'readwrite',st=>st.clear())}};
let S={products:[],shopping:[],history:[],settings:structuredClone(DEF)};
async function load(){S.products=await DB.all('products');S.shopping=await DB.all('shopping');S.history=await DB.all('history');
 const s=await DB.all('settings');const o=s.find(x=>x.k==='cfg');S.settings={...structuredClone(DEF),...(o?o.v:{})};GC=null}
const saveSettings=()=>{if(!syQuiet)syMark();return DB.put('settings',{k:'cfg',v:S.settings})};

/* ---------- Util ---------- */
const $=(s,r=document)=>r.querySelector(s);
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const parse=s=>{if(!s)return null;const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fmt=d=>d?d.toLocaleDateString('pt-BR'):'—';
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const num=n=>n==null||n===''?'—':String(Math.round(+n*100)/100).replace('.',',');
const brl=n=>(+n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const parsePrice=t=>{const v=parseFloat(String(t).replace(/[^\d,.-]/g,'').replace(/\.(?=\d{3}\b)/g,'').replace(',','.'));return isFinite(v)&&v>0?Math.round(v*100)/100:null};
const priceStr=n=>n?(+n).toFixed(2).replace('.',','):'';
const norm=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const hasNum=v=>v!==''&&v!=null&&!isNaN(+v);
let toastT;const toast=m=>{const t=$('#toast');t.textContent=m;t.className='show';clearTimeout(toastT);toastT=setTimeout(()=>t.className='',3000)};

/* ---------- Status (validade) ---------- */
function endDate(p){if(p.expiry)return parse(p.expiry);if(p.installDate&&p.lifeDays)return addDays(parse(p.installDate),+p.lifeDays);return null}
function status(p){const e=endDate(p);if(!e)return{c:'gray',t:'Sem validade',days:null,e:null};
 const days=Math.round((e-today())/864e5),max=Math.max(...S.settings.alertDays,0);
 if(days<0)return{c:'red',t:`Vencido há ${-days} dia${days<-1?'s':''}`,days,e};
 if(days===0)return{c:'red',t:'Vence hoje',days,e};
 if(days<=max)return{c:'yel',t:`Vence em ${days} dia${days>1?'s':''}`,days,e};
 return{c:'grn',t:`Válido (${days} dias)`,days,e}}
const expired=p=>{const s=status(p);return s.days!==null&&s.days<0};

/* ---------- Listas de compras (Mercado + sazonais) ---------- */
const LL=()=>S.settings.lists&&S.settings.lists.length?S.settings.lists:DEF.lists;
const baseList=()=>LL()[0].n;
const listOf=i=>LL().some(l=>l.n===i.list)?i.list:baseList();
const curList=()=>LL().find(l=>l.n===S.settings.curList)||LL()[0];
const lineTotal=i=>(+i.qty||0)*(+i.price||0);
function lastPrice(k){let b=null;for(const h of S.history)if(h.k===k&&h.price>0&&(!b||h.date>b.date))b=h;return b?b.price:null}
const PRESETS=[{n:'Natal',i:'🎄',m:12,d:25},{n:'Ano Novo',i:'🎆',m:1,d:1},{n:'Festas',i:'🎉'},{n:'Churrasco',i:'🍖'},{n:'Aniversário',i:'🎂'}];
function nextOcc(m,d){const t=today();let x=new Date(t.getFullYear(),m-1,d);if(x<t)x=new Date(t.getFullYear()+1,m-1,d);return iso(x)}

/* ---------- Estoque: grupos ----------
   Produtos "em estoque" com o mesmo "grupo" (ex.: "Pilha AAA") têm as quantidades somadas.
   O mínimo do grupo é o MAIOR mínimo entre os produtos. Produtos vencidos não contam na soma. */
const isStock=p=>p.type==='estoque';
let GC=null;const groups=()=>GC||(GC=buildGroups());
function buildGroups(){const m=new Map();
 for(const p of S.products){const k=norm(p.group);if(!k||!isStock(p))continue;
  if(!m.has(k))m.set(k,{key:k,name:String(p.group).trim(),members:[],total:0,lost:0,min:null,unit:p.unit});
  const g=m.get(k);g.members.push(p);
  if(expired(p))g.lost+=+p.qty||0;else g.total+=+p.qty||0;
  if(hasNum(p.minQty))g.min=Math.max(g.min??0,+p.minQty)}
 for(const g of m.values())g.low=g.total<=0||(g.min!==null&&g.total<g.min);
 return m}
const groupOf=p=>isStock(p)&&norm(p.group)?groups().get(norm(p.group)):null;
function single(p){ // produto avulso (sem grupo)
 if(!isStock(p)||norm(p.group)||expired(p))return null;
 const q=+p.qty||0,min=hasNum(p.minQty)?+p.minQty:null;
 return{total:q,min,out:q<=0,low:q<=0||(min!==null&&q<min)}}
function stockInfo(p){const g=groupOf(p);if(g)return{low:g.low,out:g.total<=0,total:g.total,min:g.min,name:g.name};
 const s=single(p);return s&&{...s,name:p.name}}
const buyQty=(t,m)=>Math.max(1,Math.ceil((m??0)-t)); // quanto comprar para chegar ao mínimo
const listedG=g=>S.shopping.some(i=>!i.done&&listOf(i)===baseList()&&(norm(i.group)===g.key||g.members.some(m=>m.id===i.productId)));
const inList=p=>{const g=groupOf(p);return g?listedG(g):S.shopping.some(i=>!i.done&&listOf(i)===baseList()&&i.productId===p.id)};
function needs(){const r=[],lowTxt=(t,m,out)=>out?'Acabou':`Estoque baixo (${num(t)}/${num(m)})`;
 for(const g of groups().values())if(g.low)r.push({g,name:g.name,unit:g.unit,qty:buyQty(g.total,g.min),reason:lowTxt(g.total,g.min,g.total<=0),listed:listedG(g)});
 for(const p of S.products){if(groupOf(p))continue;
  if(expired(p))r.push({p,name:p.name,unit:p.unit,qty:Math.max(1,+p.minQty||1),reason:'Vencido',listed:inList(p)});
  else{const s=single(p);if(s&&s.low)r.push({p,name:p.name,unit:p.unit,qty:buyQty(s.total,s.min),reason:lowTxt(s.total,s.min,s.out),listed:inList(p)})}}
 return r}
// Sugestão de grupo: pilhas por tamanho (AAA, AA, 9V…) ou nome de grupo já existente contido no nome do produto
function batSize(t){let m=String(t).match(/\b(AAAA|AAA|AA|9V|CR\s?\d{3,4}|LR\d{1,2}|A23|A76)\b/i);if(m)return m[1].toUpperCase().replace(/\s/g,'');
 m=String(t).match(/\b([CD])\b(?!\s*\/)/);return m?m[1]:null}
const canon=t=>norm(t).replace(/\b(pilha|bateria)s\b/g,'$1');
function guessGroup(p,names){const txt=`${p.name||''} ${p.description||''}`;
 if(['Pilhas','Baterias'].includes(p.category)){const t=batSize(txt);if(t){const g=`${p.category==='Pilhas'?'Pilha':'Bateria'} ${t}`;return names.find(n=>canon(n)===canon(g))||g}}
 const nt=norm(txt);return names.find(n=>norm(n).length>2&&nt.includes(norm(n)))||null}
const dkey=(n,L)=>norm(n)+':'+L.map(p=>p.id).sort((a,b)=>a-b).join(',');
function suggestGroups(){const names=[...groups().values()].map(g=>g.name),out=new Map();
 for(const p of S.products){if(!isStock(p)||norm(p.group))continue;const n=guessGroup(p,names);if(n){if(!out.has(n))out.set(n,[]);out.get(n).push(p)}}
 const ex=new Set(names.map(norm));
 return[...out].map(([name,L])=>({name,L,k:dkey(name,L)})).filter(s=>(ex.has(norm(s.name))||s.L.length>1)&&!S.settings.dismissed.includes(s.k))}

/* ---------- Compras ---------- */
async function addItem(o){const lp=o.price?null:lastPrice(norm(o.group||o.name));
 await DB.put('shopping',{list:baseList(),done:false,added:Date.now(),...o,price:o.price||lp||null})}
async function addToList(p,reason){const g=groupOf(p);
 if(g){if(listedG(g))return toast('Já está na lista');
  await addItem({name:g.name,group:g.name,qty:g.low?buyQty(g.total,g.min):Math.max(1,g.min??1),unit:g.unit,reason:reason||'Reposição'})}
 else{if(inList(p))return toast('Já está na lista');const s=single(p);
  await addItem({name:p.name,qty:s&&s.low?buyQty(s.total,s.min):Math.max(1,+p.minQty||1),unit:p.unit,productId:p.id,reason:reason||'Reposição'})}
 await refresh();toast('Adicionado à lista de compras')}
async function applyPurchase(i,p,qty,expiry,quiet){
 i.done=true;i.cart=false;i.boughtAt=Date.now();i.qty=qty;await DB.put('shopping',i);const existed=!!(p&&p.id);
 if(p){
  if(existed){p.qty=(+p.qty||0)+qty;p.type='estoque';p.purchase=iso(new Date());if(i.photo&&!p.photo)p.photo=i.photo;
   if(expiry)p.expiry=expiry;else if(p.expiry&&expired(p))p.expiry='';await DB.put('products',p)}
  else{p.qty=qty;p.purchase=iso(new Date());if(expiry)p.expiry=expiry;if(i.photo&&!p.photo)p.photo=i.photo;p.id=await DB.put('products',p);i.productId=p.id;await DB.put('shopping',i)}}
 await DB.put('history',{date:Date.now(),name:p?p.name:i.name,group:i.group||'',k:norm(i.group||i.name),qty,unit:i.unit||(p&&p.unit)||'un',price:i.price||null,list:listOf(i),action:existed?'Reposição':'Compra'});
 if(!quiet){await refresh();toast(p?'Estoque atualizado ✔':'Compra registrada ✔')}}
const newProd=i=>({name:i.name,category:'Outros',unit:i.unit||'un',type:'estoque',location:'Despensa',minQty:1,group:i.group||''});
function target(i){ // produto que recebe a compra (null = só registra, ex.: itens de festas)
 if(listOf(i)!==baseList())return null;
 if(i.group){const g=groups().get(norm(i.group));return g?[...g.members].sort((a,b)=>(b.purchase||'').localeCompare(a.purchase||''))[0]:newProd(i)}
 return S.products.find(x=>x.id===i.productId)||(listOf(i)===baseList()?newProd(i):null)}
async function buy(i){
 if(listOf(i)!==baseList())return applyPurchase(i,null,+i.qty||1);
 if(i.group)return buyDialog(i,groups().get(norm(i.group)));
 return applyPurchase(i,target(i),+i.qty||1)}
async function buyCart(){const L=S.shopping.filter(i=>!i.done&&i.cart&&listOf(i)===curList().n);if(!L.length)return;
 if(!confirm(`Marcar ${L.length} item(ns) do carrinho como comprados?`))return;
 for(const i of L)await applyPurchase(i,target(i),+i.qty||1,'',true);
 await refresh();toast(`${L.length} item(ns) comprados ✔`)}
function buyDialog(i,g){const dlg=$('#dlg'),M=g?g.members:[],last=[...M].sort((a,b)=>(b.purchase||'').localeCompare(a.purchase||''))[0];
 dlg.innerHTML=`<form id="bf"><h2>✔ Comprei: ${esc(i.name)}</h2>
 <label>Em qual produto/marca entrou?</label><select id="bsel">${M.map(m=>`<option value="${m.id}"${m===last?' selected':''}>${esc(m.name)} (tem ${num(m.qty)})</option>`).join('')}<option value="new"${M.length?'':' selected'}>➕ Outra marca / novo produto</option></select>
 <div id="bnew" hidden><label>Nome do novo produto</label><input id="bname" placeholder="Ex.: ${esc(i.name)} Elgin"></div>
 <div class="row"><div><label>Quantidade</label><input id="bqty" type="number" step="any" min="0" value="${i.qty}"></div><div><label>Nova validade (opcional)</label><input id="bdate" type="date"></div></div>
 <div class="acts" style="margin-top:14px;justify-content:flex-end"><button type="button" class="btn" id="bcancel">Cancelar</button><button class="btn primary">Confirmar</button></div></form>`;
 const sel=$('#bsel'),sync=()=>{$('#bnew').hidden=sel.value!=='new'};sel.onchange=sync;sync();
 $('#bcancel').onclick=()=>dlg.close();
 $('#bf').onsubmit=async e=>{e.preventDefault();const q=+$('#bqty').value;if(!(q>0))return toast('Informe a quantidade');let p;
  if(sel.value==='new'){const nm=$('#bname').value.trim();if(!nm)return toast('Informe o nome do novo produto');const b=M[0]||{};
   p={name:nm,category:b.category||'Outros',unit:i.unit||b.unit||'un',type:'estoque',location:b.location||'Despensa',minQty:b.minQty??1,group:i.group}}
  else p=S.products.find(x=>x.id===+sel.value);
  dlg.close();await applyPurchase(i,p,q,$('#bdate').value)};
 dlg.showModal()}
async function autoSuggest(){const L=needs().filter(n=>!n.listed);
 for(const n of L)await addItem({name:n.name,group:n.g?n.g.name:'',productId:n.p?n.p.id:null,qty:n.qty,unit:n.unit,reason:n.reason});
 if(L.length)S.settings.curList=baseList();await refresh();toast(L.length?`${L.length} item(ns) adicionados à lista ${baseList()}`:'Nada a adicionar')}
async function bump(p,d){p.qty=Math.max(0,Math.round(((+p.qty||0)+d)*100)/100);await DB.put('products',p);await refresh();
 const s=stockInfo(p);if(d<0&&s&&s.low&&!inList(p))toast(`${s.name}: ${s.out?'acabou':'estoque baixo'} — toque em 🛒 para repor`)}
async function shareList(){const l=curList(),L=S.shopping.filter(i=>!i.done&&listOf(i)===l.n);if(!L.length)return toast('Lista vazia');
 const tot=L.reduce((a,i)=>a+lineTotal(i),0);
 const txt=`${l.i} ${l.n}\n`+L.map(i=>`• ${num(i.qty)} ${i.unit||'un'} ${i.name}${i.price?` — ${brl(lineTotal(i))}`:''}`).join('\n')+(tot?`\nTotal: ${brl(tot)}`:'');
 if(navigator.share){try{await navigator.share({text:txt});return}catch(e){if(e.name==='AbortError')return}}
 try{await navigator.clipboard.writeText(txt);toast('Lista copiada ✔')}catch(_){toast('Não foi possível copiar')}}

/* ---------- Compartilhar lista (QR / código / link) ----------
   Código = JSON compacto da lista aberta → deflate → base64url ("L1.xxxx"; "L0." = sem compressão).
   O QR guarda um link do próprio app (?l=código): a câmera do celular abre o app já com a lista para importar. */
const b64u={enc:u=>{let s='';u.forEach(b=>s+=String.fromCharCode(b));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')},
 dec:t=>{t=t.replace(/-/g,'+').replace(/_/g,'/');while(t.length%4)t+='=';return Uint8Array.from(atob(t),c=>c.charCodeAt(0))}};
const pipe=async(bytes,S2)=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(S2)).arrayBuffer());
async function encodeList(l){const items=S.shopping.filter(i=>!i.done&&listOf(i)===l.n).map(i=>[i.name,+i.qty||1,i.unit||'un',i.group||'',i.price||0]);
 const raw=new TextEncoder().encode(JSON.stringify({l:l.n,c:l.i,i:items}));
 if(window.CompressionStream){try{return'L1.'+b64u.enc(await pipe(raw,new CompressionStream('deflate-raw')))}catch(_){}}
 return'L0.'+b64u.enc(raw)}
async function decodeList(text){const m=String(text).match(/(?:^|[?&#=\s])(L[01])\.([A-Za-z0-9_-]+)/);if(!m)throw 0;
 let b=b64u.dec(m[2]);if(m[1]==='L1')b=await pipe(b,new DecompressionStream('deflate-raw'));
 const a=JSON.parse(new TextDecoder().decode(b)),arr=Array.isArray(a)?a:a&&a.i;if(!Array.isArray(arr)||arr.length>300)throw 0;
 const items=arr.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&x[0].trim()).map(x=>({name:x[0].trim().slice(0,120),qty:Math.min(9999,Math.max(0.01,+x[1]||1)),unit:UNITS.includes(x[2])?x[2]:'un',group:typeof x[3]==='string'?x[3].trim().slice(0,120):'',price:+x[4]>0?Math.round(+x[4]*100)/100:null}));
 if(!items.length)throw 0;
 const list=!Array.isArray(a)&&typeof a.l==='string'&&a.l.trim()?{n:a.l.trim().slice(0,40),i:typeof a.c==='string'&&a.c?[...a.c][0]:'📋'}:null;
 return{list,items}}
function qrSvg(text){const q=qrcode(0,'L');q.addData(text,'Byte');q.make();const n=q.getModuleCount(),m=4;let d='';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))d+=`M${c+m},${r+m}h1v1h-1z`;
 return`<svg viewBox="0 0 ${n+2*m} ${n+2*m}" shape-rendering="crispEdges" role="img" aria-label="QR Code da lista"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`}
const copy=async(t,ok)=>{try{await navigator.clipboard.writeText(t);toast(ok)}catch(_){toast('Não foi possível copiar')}};
async function shareDialog(){const cl=curList();if(!S.shopping.some(i=>!i.done&&listOf(i)===cl.n))return toast('A lista está vazia');
 const code=await encodeList(cl),link=location.origin+location.pathname+'?l='+code,dlg=$('#dlg');let qr='';
 try{if(link.length>2200)throw 0;qr=qrSvg(link)}catch(_){qr=''}
 dlg.innerHTML=`<h2>📤 Compartilhar: ${cl.i} ${esc(cl.n)}</h2>
 ${qr?`<div class="qr">${qr}</div><p class="hint" style="text-align:center">Aponte a câmera do outro celular para o QR (abre o app com a lista) ou use <b>Receber lista → Escanear</b>.</p>`:'<p class="hint">A lista é grande demais para um QR. Envie o código ou o link abaixo.</p>'}
 <label>Código</label><textarea id="ccode" rows="3" readonly>${esc(code)}</textarea>
 <div class="acts" style="justify-content:flex-start;margin-top:10px"><button class="btn primary" id="ccopy">Copiar código</button><button class="btn" id="clink">Copiar link</button>${navigator.share?'<button class="btn" id="csend">Enviar…</button>':''}<button class="btn" id="cx2">Fechar</button></div>`;
 $('#ccopy').onclick=()=>copy(code,'Código copiado ✔');$('#clink').onclick=()=>copy(link,'Link copiado ✔');$('#cx2').onclick=()=>dlg.close();
 $('#ccode').onfocus=e=>e.target.select();
 if(navigator.share)$('#csend').onclick=()=>navigator.share({title:'Lista de compras',text:'Abra para importar minha lista de compras:',url:link}).catch(()=>{});
 dlg.showModal()}
let scanStop=null,jsqrP=null;
const loadJsQR=()=>window.jsQR?Promise.resolve():jsqrP||(jsqrP=new Promise((ok,ko)=>{const s=document.createElement('script');s.src='vendor/jsQR.min.js';s.onload=ok;s.onerror=()=>{jsqrP=null;ko()};document.head.appendChild(s)}));
const decodeQR=async src=>{ // src: <video> ou <canvas>
 if(window.BarcodeDetector){try{const r=await new BarcodeDetector({formats:['qr_code']}).detect(src);return r[0]?r[0].rawValue:null}catch(_){}}
 await loadJsQR();const w=src.videoWidth||src.width,h=src.videoHeight||src.height,c=document.createElement('canvas');c.width=w;c.height=h;
 const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(src,0,0,w,h);const im=x.getImageData(0,0,w,h),r=jsQR(im.data,w,h);return r?r.data:null};
let recvItems=[],recvData=null;
async function recvPreview(){const box=$('#rprev'),t=$('#rcode').value.trim();recvItems=[];recvData=null;$('#radd').hidden=true;
 if(!t){box.innerHTML='';return}
 try{recvData=await decodeList(t);recvItems=recvData.items}catch(_){box.innerHTML='<p class="hint">Código não reconhecido. Cole o código completo ou o link recebido.</p>';return}
 const rl=recvData.list;
 box.innerHTML=`<p><b>${recvItems.length}</b> item(ns) recebidos${rl?` da lista <b>${esc(rl.i)} ${esc(rl.n)}</b>`:''}:</p>`+recvItems.map((x,n)=>`<label class="chk"><input type="checkbox" class="rsel" value="${n}" checked><span>${esc(x.name)} <small>· ${num(x.qty)} ${esc(x.unit)}${x.price?` · ${brl(x.price)}`:''}</small></span></label>`).join('');
 $('#radd').hidden=false}
async function applyRecv(sel){let add=0,upd=0,tg=curList().n;const rl=recvData&&recvData.list;
 if(rl){const lx=LL().find(l=>norm(l.n)===norm(rl.n));if(lx)tg=lx.n;else{S.settings.lists=[...LL(),{n:rl.n,i:rl.i}];tg=rl.n}}
 const open=S.shopping.filter(i=>!i.done&&listOf(i)===tg);
 for(const n of sel){const x=recvItems[n],g=groups().get(norm(x.group||x.name)),m=S.products.find(p=>norm(p.name)===norm(x.name)),gn=g?g.name:x.group,nm=g?g.name:x.name;
  const ex=open.find(i=>norm(i.name)===norm(nm)&&norm(i.group)===norm(gn));
  if(ex){if(x.qty>ex.qty){ex.qty=x.qty;await DB.put('shopping',ex);upd++}continue}
  await addItem({name:nm,group:gn,qty:x.qty,unit:x.unit,price:x.price,productId:!g&&m?m.id:null,reason:'Recebida',list:tg});add++}
 S.settings.curList=tg;await saveSettings();view='shopping';await refresh();toast(`Lista recebida: +${add} novo(s)${upd?`, ${upd} atualizado(s)`:''}`)}
function recvDialog(text){const dlg=$('#dlg');
 dlg.innerHTML=`<h2>📥 Receber lista</h2><label>Cole o código ou o link</label><textarea id="rcode" rows="3" placeholder="L1.…"></textarea>
 <div class="acts" style="justify-content:flex-start;margin-top:8px"><button type="button" class="btn" id="rscan">📷 Escanear QR</button><button type="button" class="btn" id="rimg">🖼️ Foto do QR</button><input type="file" id="rfile" accept="image/*" hidden></div>
 <video id="rvid" playsinline muted hidden></video><div id="rprev"></div>
 <div class="acts" style="margin-top:12px;justify-content:flex-end"><button type="button" class="btn" id="rcancel">Fechar</button><button type="button" class="btn primary" id="radd" hidden>Adicionar à minha lista</button></div>`;
 const code=$('#rcode');code.oninput=recvPreview;if(text){code.value=text;recvPreview()}
 $('#rcancel').onclick=()=>dlg.close();
 $('#radd').onclick=async()=>{const sel=[...document.querySelectorAll('.rsel:checked')].map(x=>+x.value);if(!sel.length)return toast('Selecione ao menos um item');dlg.close();await applyRecv(sel)};
 $('#rimg').onclick=()=>$('#rfile').click();
 $('#rfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const img=new Image();img.src=URL.createObjectURL(f);await img.decode();const k=Math.min(1,1400/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(img.src);
   const t=await decodeQR(c);if(!t)return toast('Não encontrei um QR nessa imagem');code.value=t;recvPreview()}catch(_){toast('Não consegui ler a imagem')}};
 $('#rscan').onclick=async()=>{if(scanStop)return;const vid=$('#rvid');let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})}catch(_){return toast('Sem acesso à câmera — cole o código ou use a foto')}
  vid.srcObject=stream;vid.hidden=false;await vid.play();let on=true;scanStop=()=>{on=false;stream.getTracks().forEach(t=>t.stop());vid.hidden=true;scanStop=null};
  const tick=async()=>{if(!on)return;if(vid.readyState>=2){let t=null;try{t=await decodeQR(vid)}catch(_){}
    if(t&&/L[01]\./.test(t)){scanStop();code.value=t;recvPreview();return}}setTimeout(tick,250)};tick()};
 dlg.showModal()}
async function zeroStock(){const L=S.products.filter(isStock),dlg=$('#dlg');if(!L.length)return toast('Não há produtos em estoque');
 const tot=L.reduce((a,p)=>a+(+p.qty||0),0);
 dlg.innerHTML=`<h2>🧹 Zerar estoque?</h2><p>A quantidade de <b>${L.length}</b> produto(s) “Em estoque” (${num(tot)} no total) vai ficar <b>0</b>.</p>
 <p class="hint">Os produtos continuam cadastrados, com validade e mínimo. Produtos “Em uso” e a lista de compras não mudam. Depois, o que tem mínimo aparece como “Acabou” e pode ir para a lista de compras.</p>
 <label class="chips"><span style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="zbk" checked style="width:auto">Baixar um backup antes (recomendado)</span></label>
 <div class="acts" style="margin-top:14px;justify-content:flex-end"><button type="button" class="btn" id="zcancel">Cancelar</button><button type="button" class="btn danger" id="zgo">Zerar estoque</button></div>`;
 $('#zcancel').onclick=()=>dlg.close();
 $('#zgo').onclick=async()=>{const bk=$('#zbk').checked;dlg.close();if(bk)await exportBackup();
  for(const p of L){p.qty=0;await DB.put('products',p)}await refresh();toast(`Estoque zerado (${L.length} produto(s))`)};
 dlg.showModal()}

/* ---------- Notificações ---------- */
async function askPerm(){if(!('Notification'in window))return toast('Navegador sem suporte a notificações');
 const r=await Notification.requestPermission();toast(r==='granted'?'Notificações ativadas':'Permissão negada');
 const reg=await navigator.serviceWorker?.ready;try{if(reg?.periodicSync)await reg.periodicSync.register('casa-check',{minInterval:12*3600e3})}catch(_){}render()}
async function notify(title,body,tag){const reg=await navigator.serviceWorker?.ready;
 if(reg)reg.showNotification(title,{body,tag,icon:'icon-192.png',badge:'icon-192.png',vibrate:[100,50,100]});else new Notification(title,{body})}
async function checkAlerts(force){if(!('Notification'in window)||Notification.permission!=='granted')return;
 const now=new Date(),[h,m]=S.settings.notifyTime.split(':').map(Number);if(!force&&(now.getHours()*60+now.getMinutes()<h*60+m))return;
 const key=iso(now),n=S.settings.notified;if(!force&&n.last===key)return;
 const lines=[];S.products.forEach(p=>{const s=status(p);if(s.days===null)return;
  if(s.days<0&&S.settings.recurring)lines.push(`${p.name}: vencido`);else if(s.days===0)lines.push(`${p.name}: vence hoje`);
  else if(S.settings.alertDays.includes(s.days))lines.push(`${p.name}: vence em ${s.days} dia(s)`)});
 needs().filter(x=>x.reason!=='Vencido'&&!x.listed).forEach(x=>lines.push(`${x.name}: ${x.reason.replace(/^./,c=>c.toLowerCase())} — hora de repor`));
 if(lines.length){await notify(`Casa em Dia: ${lines.length} aviso(s)`,lines.slice(0,5).join('\n')+(lines.length>5?`\n+${lines.length-5}…`:''),'daily')}
 else if(force)toast('Nenhum aviso para hoje');
 if(!force){n.last=key;await saveSettings()}}

/* ---------- Calendário ----------
   .ics: eventos no horário do aviso diário, com alarmes (N dias antes + no dia), IDs fixos (reexportar atualiza, não duplica).
   Google Agenda: sincronização direta (API) com um Client ID próprio — os lembretes passam a vir do Google, com o app fechado. */
const TZ=Intl.DateTimeFormat().resolvedOptions().timeZone,pad=n=>String(n).padStart(2,'0');
const ldt=d=>`${iso(d).replace(/-/g,'')}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
function startAt(e){const[h,m]=S.settings.notifyTime.split(':').map(Number);return new Date(e.getFullYear(),e.getMonth(),e.getDate(),h,m)}
const alarmDays=()=>{const a=[...new Set([...S.settings.alertDays,0])].sort((x,y)=>y-x);while(a.length>5)a.shift();return a}; // Google aceita no máx. 5 lembretes/evento
function calLinks(p){const e=endDate(p);if(!e)return null;const f=d=>iso(d).replace(/-/g,'');
 const title=`Vencimento: ${p.name}`,det=`${p.name} (${p.category}) vence em ${fmt(e)}. Local: ${p.location||'-'}.`;
 const g=`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${f(e)}/${f(addDays(e,1))}&details=${encodeURIComponent(det)}`;
 return{g,title,det,e}}
const icsT=s=>String(s).replace(/[\\;,]/g,'\\$&').replace(/\n/g,'\\n');
function vevent(p){const c=calLinks(p);if(!c)return'';const st=startAt(c.e),en=new Date(+st+30*6e4);
 const al=alarmDays().map(n=>`BEGIN:VALARM\nTRIGGER:${n?`-P${n}D`:'PT0S'}\nACTION:DISPLAY\nDESCRIPTION:${icsT(c.title)}\nEND:VALARM`).join('\n');
 return`BEGIN:VEVENT\nUID:casaemdia-${p.id}@casaemdia\nDTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g,'')}\nDTSTART:${ldt(st)}\nDTEND:${ldt(en)}\nSUMMARY:${icsT(c.title)}\nDESCRIPTION:${icsT(c.det)}\n${al}\nEND:VEVENT`}
const icsWrap=ev=>`BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//Casa em Dia//PT\nCALSCALE:GREGORIAN\nX-WR-CALNAME:Casa em Dia\n${ev}\nEND:VCALENDAR`.replace(/\n/g,'\r\n');
function downloadICS(p){const v=vevent(p);if(!v)return toast('Produto sem data de vencimento');
 dl(new Blob([icsWrap(v)],{type:'text/calendar'}),`validade-${p.name.replace(/[^\p{L}\p{N} ._-]/gu,'')}.ics`)}
function downloadAllICS(){const L=S.products.filter(p=>{const s=status(p);return s.days!==null&&s.days>=0});if(!L.length)return toast('Nenhum produto com validade futura');
 dl(new Blob([icsWrap(L.map(vevent).join('\n'))],{type:'text/calendar'}),`casa-em-dia-${iso(new Date())}.ics`);toast(`${L.length} evento(s) exportado(s)`)}
function dl(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),999)}
/* Google Agenda (OAuth token flow no navegador + Calendar API) */
const GSCOPE='https://www.googleapis.com/auth/calendar.app.created',GAPI='https://www.googleapis.com/calendar/v3';let gTok=null;
function gPreload(){if(document.getElementById('gsi')||(window.google&&google.accounts))return;const s=document.createElement('script');s.id='gsi';s.src='https://accounts.google.com/gsi/client';s.onerror=()=>s.remove();document.head.appendChild(s)}
function gToken(){return new Promise((ok,ko)=>{const cid=(S.settings.gClientId||'').trim();if(!cid)return ko(new Error('Cole o Client ID do Google primeiro'));
 if(gTok&&gTok.exp>Date.now()+6e4)return ok(gTok.t);
 if(!(window.google&&google.accounts&&google.accounts.oauth2)){gPreload();return ko(new Error('Carregando o login do Google… toque de novo em alguns segundos'))}
 try{google.accounts.oauth2.initTokenClient({client_id:cid,scope:GSCOPE,
  callback:r=>{if(r.error)return ko(new Error(r.error_description||r.error));gTok={t:r.access_token,exp:Date.now()+(+r.expires_in||3600)*1e3};ok(gTok.t)},
  error_callback:e=>ko(new Error(e&&e.type==='popup_failed_to_open'?'O navegador bloqueou o pop-up do Google — permita e tente de novo':'Autorização cancelada'))}).requestAccessToken()}catch(e){ko(e)}})}
async function gfetch(path,opt={}){const t=await gToken(),r=await fetch(GAPI+path,{...opt,headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',...(opt.headers||{})}});
 if(r.status===204)return null;const j=await r.json().catch(()=>null);
 if(!r.ok){const e=new Error((j&&j.error&&j.error.message)||('HTTP '+r.status));e.status=r.status;if(r.status===401)gTok=null;throw e}return j}
function eventBody(p,e){const st=startAt(e),en=new Date(+st+30*6e4),c=calLinks(p),f=d=>`${iso(d)}T${pad(d.getHours())}${pad(d.getMinutes())}:00`;
 return{summary:c.title,description:c.det,start:{dateTime:f(st),timeZone:TZ},end:{dateTime:f(en),timeZone:TZ},
  reminders:{useDefault:false,overrides:[...new Set(alarmDays().map(n=>Math.min(n*1440,40320)))].map(m=>({method:'popup',minutes:m}))},
  extendedProperties:{private:{casaEmDia:'1',pid:String(p.id)}}}}
async function gSync(){const cid=($('#gcid')?$('#gcid').value:S.settings.gClientId||'').trim();S.settings.gClientId=cid;saveSettings();
 try{toast('Conectando ao Google…');
  for(let tries=0;tries<2;tries++){
   try{
    if(!S.settings.gCal){const c=await gfetch('/calendars',{method:'POST',body:JSON.stringify({summary:'Casa em Dia',description:'Vencimentos do app Casa em Dia',timeZone:TZ})});S.settings.gCal=c.id;await saveSettings()}
    const base=`/calendars/${encodeURIComponent(S.settings.gCal)}/events`,old=[];let tok='';
    do{const r=await gfetch(`${base}?privateExtendedProperty=casaEmDia%3D1&maxResults=250${tok?'&pageToken='+tok:''}`);old.push(...(r.items||[]));tok=r.nextPageToken||''}while(tok);
    const want=new Map();for(const p of S.products){const s=status(p);if(s.days!==null&&s.days>=0)want.set(String(p.id),eventBody(p,s.e))}
    const have=new Map(old.map(e=>[e.extendedProperties&&e.extendedProperties.private&&e.extendedProperties.private.pid,e]));let up=0,add=0,del=0;
    for(const[pid,e]of have)if(!want.has(pid)){await gfetch(`${base}/${e.id}`,{method:'DELETE'});del++}
    for(const[pid,body]of want){const e=have.get(pid);if(e){await gfetch(`${base}/${e.id}`,{method:'PUT',body:JSON.stringify(body)});up++}else{await gfetch(base,{method:'POST',body:JSON.stringify(body)});add++}}
    S.settings.gSync=Date.now();await saveSettings();render();return toast(`Google Agenda: ${add} novo(s), ${up} atualizado(s), ${del} removido(s) ✔`)
   }catch(e){if((e.status===404||e.status===410)&&S.settings.gCal&&tries===0){S.settings.gCal='';continue}throw e}}
 }catch(e){toast('Google: '+e.message)}}
async function gRemove(){if(!S.settings.gCal)return toast('Nenhuma agenda criada ainda');if(!confirm('Excluir a agenda “Casa em Dia” do Google (e todos os eventos dela)?'))return;
 try{await gfetch(`/calendars/${encodeURIComponent(S.settings.gCal)}`,{method:'DELETE'})}catch(e){if(e.status!==404&&e.status!==410)return toast('Google: '+e.message)}
 S.settings.gCal='';S.settings.gSync=0;await saveSettings();render();toast('Agenda removida do Google')}

/* ---------- Sincronização entre dispositivos ----------
   Precisa do servidor gratuito servidor/worker.js (Cloudflare Workers + KV). Sem ele, o app funciona só neste aparelho.
   Sincroniza produtos, estoque, listas e histórico (sem fotos). Se dois aparelhos editarem ao mesmo tempo, a última alteração vence. */
let syDirty=false,syTimer=null,syBusy=false,syQuiet=false,syLast=null,syPre=null;
const sy=()=>S.settings.sync||{};
const syncOn=()=>!!(sy().code&&sy().url);
const sha=async t=>{const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t));return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')};
const snap=()=>({v:1,products:S.products.map(({photo,...p})=>p),shopping:S.shopping.map(({photo,...i})=>i),history:S.history.slice(-300),lists:LL()});
const syGen=()=>{$('#sycode').value='lista-'+Math.random().toString(36).slice(2,8)};
async function saveQuiet(){syQuiet=true;try{await saveSettings()}finally{syQuiet=false}}
function syMark(){if(!syncOn())return;syDirty=true;clearTimeout(syTimer);syTimer=setTimeout(syPush,1500)}
async function syReq(method,body){const c=sy(),h={'Content-Type':'application/json'};if(c.pwh)h['X-Pw']=c.pwh;
 const r=await fetch(c.url.replace(/\/+$/,'')+'/l/'+encodeURIComponent(c.code),{method,headers:h,body:body?JSON.stringify(body):undefined});
 return{s:r.status,j:await r.json().catch(()=>({}))}}
async function syPause(msg){S.settings.sync.paused=true;S.settings.sync.err=msg;syDirty=false;clearTimeout(syTimer);await saveQuiet();render();toast(msg)}
async function applyRemote(d){d=d||{};const photos=new Map(S.products.filter(p=>p.photo).map(p=>[p.id,p.photo])),ipho=new Map(S.shopping.filter(i=>i.photo).map(i=>[i.id,i.photo]));
 for(const s of['products','shopping','history'])await DB.clear(s);
 for(const p of d.products||[])await DB.put('products',photos.has(p.id)?{...p,photo:photos.get(p.id)}:p);
 for(const i of d.shopping||[])await DB.put('shopping',ipho.has(i.id)?{...i,photo:ipho.get(i.id)}:i);
 for(const h of d.history||[])await DB.put('history',h);
 if(Array.isArray(d.lists)&&d.lists.length)S.settings.lists=d.lists;
 if(!LL().some(l=>l.n===S.settings.curList))S.settings.curList=baseList();
 await saveQuiet()}
async function applyQuiet(d){syQuiet=true;try{await applyRemote(d);await load();render()}finally{syQuiet=false}}
async function syPush(){if(!syncOn()||syBusy||sy().paused)return;const cur=JSON.stringify(snap());
 if(cur===syLast){syDirty=false;return}
 syBusy=true;const data=JSON.parse(cur);
 try{let r=await syReq('PUT',{base:sy().base||0,data});
  if(r.s===409&&r.j.v!=null)r=await syReq('PUT',{base:r.j.v,data}); // última alteração vence
  if(r.s===401)return syPause('Senha incorreta ou alterada');
  if(r.s===404)return syPause('Lista apagada no servidor');
  if(r.s!==200)throw new Error('HTTP '+r.s);
  S.settings.sync.base=r.j.v;S.settings.sync.last=Date.now();syLast=cur;syDirty=false;await saveQuiet();
 }catch(_){syDirty=true;clearTimeout(syTimer);syTimer=setTimeout(syPush,20000)}
 finally{syBusy=false}}
async function syPull(){if(!syncOn()||syBusy||syDirty||sy().paused)return;syBusy=true;
 try{const r=await syReq('GET');
  if(r.s===401)return syPause('Senha incorreta ou alterada');
  if(r.s===404)return syPause('Lista apagada no servidor');
  if(r.s===200&&r.j.v!==sy().base){await applyQuiet(r.j.data);S.settings.sync.base=r.j.v;S.settings.sync.last=Date.now();syLast=JSON.stringify(snap());await saveQuiet();render();toast('Atualizado de outro aparelho ✔')}
 }catch(_){}finally{syBusy=false}}
function syTick(){if(syDirty)syPush();else syPull()}
function syValidate(){const url=($('#syurl').value||'').trim().replace(/\/+$/,''),code=($('#sycode').value||'').trim().toLowerCase(),pw=$('#sypw').value;
 if(!/^https:\/\/|^http:\/\/localhost/.test(url)){toast('Informe o endereço https do servidor');return null}
 if(!/^[a-z0-9-]{6,30}$/.test(code)){toast('Código: 6 a 30 letras, números ou -');return null}
 if(pw&&pw.length<6){toast('Senha: mínimo 6 caracteres');return null}
 return{url,code,pw}}
async function syCreate(){const v=syValidate();if(!v)return;const{url,code,pw}=v;
 const pwh=pw?await sha(code+':'+pw):'';S.settings.sync={url,code,pwh,base:0,last:0,paused:false,err:''};
 const data=snap(),r=await syReq('PUT',{create:true,base:0,pwh,data}).catch(()=>({s:0}));
 if(r.s===409){S.settings.sync={};return toast('Já existe uma lista com esse código. Use “Entrar em uma lista existente”')}
 if(r.s!==200){S.settings.sync={};return toast('Não consegui falar com o servidor ('+(r.s||'sem conexão')+')')}
 S.settings.sync.base=r.j.v;S.settings.sync.last=Date.now();syLast=JSON.stringify(data);await saveQuiet();render();toast('Lista criada ✔ Conecte os outros aparelhos com o mesmo código')}
async function syJoin(){const v=syValidate();if(!v)return;const{url,code,pw}=v;
 const pwh=pw?await sha(code+':'+pw):'',prev=S.settings.sync||{};S.settings.sync={url,code,pwh,base:0,last:0,paused:false,err:''};
 const r=await syReq('GET').catch(()=>({s:0}));
 if(r.s!==200){S.settings.sync=prev;return toast(r.s===404?'Lista não encontrada':r.s===401?(pw?'Senha incorreta':'Esta lista tem senha. Digite-a'):'Sem conexão com o servidor')}
 if(!confirm(`Os dados deste aparelho (produtos, estoque, listas e histórico) serão trocados pelos da lista “${code}”. Continuar?`)){S.settings.sync=prev;return}
 await applyQuiet(r.j.data);S.settings.sync.base=r.j.v;S.settings.sync.last=Date.now();syLast=JSON.stringify(snap());await saveQuiet();render();toast('Conectado ✔ Dados atualizados')}
async function syDisc(){if(!confirm('Desconectar este aparelho? Os dados daqui continuam, mas param de sincronizar.'))return;syDirty=false;clearTimeout(syTimer);S.settings.sync={};await saveQuiet();render();toast('Desconectado')}
async function syDel(){if(!syncOn())return;if(!confirm('Excluir a lista '+sy().code+' do servidor? Os outros aparelhos param de sincronizar.'))return;
 const r=await syReq('DELETE').catch(()=>({s:0}));
 if(r.s===401)return toast('Senha incorreta: não foi possível excluir');if(r.s===0)return toast('Sem conexão com o servidor');
 syDirty=false;clearTimeout(syTimer);S.settings.sync={};await saveQuiet();render();toast('Lista excluída do servidor')}
function scanDialog(cb){const dlg=$('#dlg');dlg.innerHTML=`<h2>📷 Ler QR Code</h2><video id="svid" playsinline muted style="width:100%;border-radius:12px;background:#000;max-height:50vh"></video><p class="hint">Aponte a câmera para o QR da outra tela.</p><div class="acts" style="justify-content:flex-end"><button class="btn" id="sccancel">Cancelar</button></div>`;
 let stream=null,on=true;const stop=()=>{on=false;if(stream)stream.getTracks().forEach(t=>t.stop())};
 $('#sccancel').onclick=()=>dlg.close();dlg.addEventListener('close',stop,{once:true});dlg.showModal();
 navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(async s=>{stream=s;if(!on){stop();return}
  const v=$('#svid');v.srcObject=s;await v.play();
  const tick=async()=>{if(!on)return;if(v.readyState>=2){let t=null;try{t=await decodeQR(v)}catch(_){}if(t){dlg.close();return cb(t)}}setTimeout(tick,250)};tick()})
 .catch(()=>{dlg.close();toast('Sem acesso à câmera. Cole o código ou o link')})}
function syScan(){scanDialog(t=>{const m=t.match(/[?&]sync=([^&\s]+)/),u=t.match(/[?&]srv=([^&\s]+)/);
 syPre={code:(m?decodeURIComponent(m[1]):t.trim()).toLowerCase(),url:u?decodeURIComponent(u[1]):(sy().url||'')};render();toast('Código lido. Digite a senha (se houver) e toque em Entrar')})}
function syQR(){const c=sy();if(!syncOn())return;const link=location.origin+location.pathname+'?sync='+encodeURIComponent(c.code)+'&srv='+encodeURIComponent(c.url),dlg=$('#dlg');
 let qr='';try{qr=qrSvg(link)}catch(_){}
 dlg.innerHTML=`<h2>📱 Entrar nesta lista</h2>${qr?`<div class="qr">${qr}</div>`:''}<p class="hint" style="text-align:center">No outro celular, aponte a câmera para o QR. Depois digite a senha (se houver) e toque em <b>Entrar em uma lista existente</b>.</p>
 <label>Código</label><input value="${esc(c.code)}" readonly onfocus="this.select()">
 <div class="acts" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="qx">Fechar</button></div>`;
 $('#qx').onclick=()=>dlg.close();dlg.showModal()}
function syncCard(){const c=sy(),on=syncOn(),st=c.paused?'⚠️ '+esc(c.err||'pausado'):c.last?`Sincronizado às ${new Date(c.last).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}`:'Aguardando a primeira sincronização';
 if(on)return `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">🔗 Compartilhar com outros dispositivos</h3>
 <p><small>Conectado à lista <b>${esc(c.code)}</b> ${c.pwh?'(com senha, fica salva)':'(sem senha, temporária)'}</small></p>
 <p class="sy-st">${st}${syDirty?' · alterações pendentes…':''}</p>
 <div class="stack"><button class="btn primary" id="synow">🔄 Sincronizar agora</button><button class="btn" id="syqr">📱 Mostrar QR para outro aparelho</button><button class="btn" id="sydisc">Desconectar este aparelho</button><button class="btn danger" id="sydel">Excluir a lista do servidor</button></div>
 <small class="hint">Produtos, estoque, listas e histórico são compartilhados. Fotos ficam só em cada aparelho.</small></div>`;
 const url=c.url||(syPre&&syPre.url)||'',code=c.code||(syPre&&syPre.code)||'';
 return `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">🔗 Compartilhar com outros dispositivos</h3>
 <p><small>Use o mesmo estoque e as mesmas listas em vários celulares. Precisa do servidor gratuito (veja o README, pasta <b>servidor/</b>).</small></p>
 <label>Endereço do servidor</label><input id="syurl" placeholder="https://casa-em-dia.seu-usuario.workers.dev" value="${esc(url)}" autocomplete="off">
 <label>Código (6 a 30 letras, números ou -)</label><input id="sycode" value="${esc(code)}" autocomplete="off">
 <div class="acts" style="justify-content:flex-start;margin-top:6px"><button class="btn" id="sygen">Gerar código aleatório</button></div>
 <label>Senha (opcional, mínimo 6)</label><input id="sypw" type="password" autocomplete="new-password">
 <small><b>Sem senha:</b> código temporário, apagado após 2 dias sem uso. <b>Com senha:</b> fica salvo para reconectar.</small>
 <div class="stack"><button class="btn primary" id="sycreate">Criar com este código</button><button class="btn" id="syjoin">Entrar em uma lista existente</button><button class="btn" id="syscan">📷 Ler QR Code</button></div></div>`}

/* ---------- Gestos e utilidades v4 ----------
   Deslizar um card para a esquerda: Início/Produtos/Estoque → editar; Compras → excluir (com confirmação).
   Gesto horizontal só é reconhecido quando o movimento é mais horizontal que vertical, então a rolagem vertical continua normal. */
const swipe=(kind,id,fg,inner)=>`<div class="swipe" data-sw="${kind}" data-id="${id}"><div class="sw-bg${kind==='del'?' del':''}"><span>${kind==='del'?'🗑️ Excluir':'✏️ Editar'}</span></div><div class="sw-fg ${fg}">${inner}</div></div>`;
const swHint=t=>`<p class="hint swhint">👆 ${t}</p>`;
let swDrag=null,swJust=false;
document.addEventListener('pointerdown',e=>{const fg=e.target.closest('.sw-fg');if(!fg||e.button>0||e.target.closest('input,select,textarea,label'))return;
 swDrag={fg,wrap:fg.parentElement,x:e.clientX,y:e.clientY,dx:0,lock:null,pid:e.pointerId}});
document.addEventListener('pointermove',e=>{if(!swDrag||e.pointerId!==swDrag.pid)return;
 const dx=e.clientX-swDrag.x,dy=e.clientY-swDrag.y;
 if(swDrag.lock===null){if(Math.abs(dx)<8&&Math.abs(dy)<8)return;
  swDrag.lock=(dx<0&&Math.abs(dx)>Math.abs(dy)*1.3)?'h':'v';
  if(swDrag.lock==='h'){try{swDrag.fg.setPointerCapture(e.pointerId)}catch(_){}swDrag.fg.classList.add('dragging')}}
 if(swDrag.lock!=='h')return;
 const max=swDrag.wrap.dataset.sw==='del'?-120:-110;swDrag.dx=Math.min(0,dx);
 const v=swDrag.dx<-110?-110+(swDrag.dx+110)*.35:swDrag.dx;
 swDrag.fg.style.transform=`translate3d(${v}px,0,0)`;
 const armed=swDrag.dx<-90;swDrag.wrap.classList.toggle('armed',armed);
 const del=swDrag.wrap.dataset.sw==='del',sp=swDrag.wrap.querySelector('.sw-bg span');
 if(sp)sp.textContent=armed?(del?'Solte para excluir':'Solte para editar'):(del?'🗑️ Excluir':'✏️ Editar')});
const swEnd=e=>{if(!swDrag||e.pointerId!==swDrag.pid)return;const d=swDrag;swDrag=null;d.fg.classList.remove('dragging');
 if(d.lock!=='h')return;swJust=true;setTimeout(()=>swJust=false,50);
 const armed=d.dx<-90,kind=d.wrap.dataset.sw,id=+d.wrap.dataset.id;
 d.fg.style.transform='';d.wrap.classList.remove('armed');
 const sp=d.wrap.querySelector('.sw-bg span');if(sp)sp.textContent=kind==='del'?'🗑️ Excluir':'✏️ Editar';
 if(armed)setTimeout(()=>swAct(kind,id),160)};
document.addEventListener('pointerup',swEnd);document.addEventListener('pointercancel',swEnd);
window.addEventListener('click',e=>{if(swJust){e.stopPropagation();e.preventDefault();swJust=false}},true);
async function swAct(kind,id){
 if(kind==='edit'){const p=S.products.find(x=>x.id===id);if(p)form(p);return}
 if(kind==='del'){const i=S.shopping.find(x=>x.id===id);if(!i)return;
  if(!await ask(`Excluir “${i.name}” da lista?`,'Excluir',true,'O item sai da lista de compras.'))return;
  await DB.del('shopping',id);await refresh();toast('Item excluído')}}
function ask(msg,ok,danger,hint){return new Promise(res=>{const dlg=$('#dlg');
 dlg.innerHTML=`<h2>${esc(msg)}</h2>${hint?`<p class="hint">${esc(hint)}</p>`:''}<div class="acts" style="justify-content:flex-end;margin-top:14px"><button type="button" class="btn" id="ask0">Cancelar</button><button type="button" class="btn ${danger?'danger':'primary'}" id="ask1">${esc(ok)}</button></div>`;
 let done=false;const fin=v=>{if(!done){done=true;res(v)}};
 $('#ask0').onclick=()=>{fin(false);dlg.close()};$('#ask1').onclick=()=>{fin(true);dlg.close()};
 dlg.addEventListener('close',()=>fin(false),{once:true});dlg.showModal()})}
function imgData(file,max=600){return new Promise((ok,ko)=>{const url=URL.createObjectURL(file),img=new Image();
 img.onload=()=>{const k=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);ok(c.toDataURL('image/jpeg',.8))};
 img.onerror=()=>{URL.revokeObjectURL(url);ko(new Error('imagem'))};img.src=url})}
const prodOf=i=>i.productId?S.products.find(x=>x.id===i.productId):null;
function shopThumb(i){const pr=prodOf(i),src=i.photo||(pr&&pr.photo)||'';
 return `<button type="button" class="sthumb" data-a="ipho" data-id="${i.id}" aria-label="Ver ou trocar foto">${src?`<img src="${src}" alt="">`:`<span>${ICONS[(pr||{}).category]||'🛒'}</span>`}</button>`}
function photoDialog(i){if(!i)return;const pr=prodOf(i),src=i.photo||(pr&&pr.photo)||'',dlg=$('#dlg');
 dlg.innerHTML=`<h2>📷 ${esc(i.name)}</h2><div class="pbig">${src?`<img src="${src}" alt="">`:`<div class="ph big">🛒</div>`}</div>
 <p class="hint" style="text-align:center">${i.photo?'Foto deste item':src?'Foto do produto cadastrado':'Sem foto ainda'}</p>
 <div class="stack"><label class="btn primary fbtn">📷 ${src?'Trocar foto':'Adicionar foto'}<input type="file" accept="image/*" id="ifile" hidden></label>${i.photo?'<button type="button" class="btn danger" id="irm">Remover foto</button>':''}<button type="button" class="btn" id="iclose">Fechar</button></div>`;
 $('#ifile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{i.photo=await imgData(f);await DB.put('shopping',i);dlg.close();await refresh();toast('Foto salva ✔')}catch(_){toast('Não consegui ler essa imagem')}};
 const rm=$('#irm');if(rm)rm.onclick=async()=>{delete i.photo;await DB.put('shopping',i);dlg.close();await refresh();toast('Foto removida')};
 $('#iclose').onclick=()=>dlg.close();dlg.showModal()}

/* ---------- Views ---------- */
let view='dashboard',F={q:'',cat:'',type:'',st:''};
const thumb=p=>p.photo?`<img src="${p.photo}" alt="">`:`<div class="ph">${ICONS[p.category]||'📦'}</div>`;
const stepper=p=>isStock(p)&&STEPU.includes(p.unit)
 ?`<span class="step"><button data-a="dec" data-id="${p.id}" aria-label="Diminuir">−</button><b>${num(p.qty)}</b><button data-a="inc" data-id="${p.id}" aria-label="Aumentar">+</button><span>${esc(p.unit)}</span></span>`
 :`<span class="step"><b>${num(p.qty)}</b><span>${esc(p.unit)}</span></span>`;
function itemHTML(p){const s=status(p),g=groupOf(p),si=g?null:single(p);let sb='';
 if(g)sb=`<span class="badge ${g.total<=0?'red':g.low?'yel':'gray'}">🔗 ${esc(g.name)}: ${num(g.total)}${g.min!=null?'/'+num(g.min):''}</span>`;
 else if(si&&si.low)sb=`<span class="badge ${si.out?'red':'yel'}">${si.out?'Acabou':'Estoque baixo'}</span>`;
 return swipe('edit',p.id,'item '+s.c,`${thumb(p)}<div class="info"><b>${esc(p.name)}</b><small>${esc(p.category)} · ${esc(p.location||'')} · ${p.type==='uso'?'Em uso':'Estoque'}</small><br>${stepper(p)}<br>
 <span class="badge ${s.c}">${s.t}${s.e?' · '+fmt(s.e):''}</span> ${sb}</div>
 <div class="acts"><button class="btn" title="Lista de compras" data-a="list" data-id="${p.id}">🛒</button><button class="btn" title="Calendário" data-a="cal" data-id="${p.id}">📅</button><button class="btn" title="Editar" data-a="edit" data-id="${p.id}">✏️</button></div>`)}
function sugBanners(){return suggestGroups().map(s=>`<div class="banner"><span>🔗 <b>Somar no estoque?</b> ${s.L.map(p=>esc(p.name)).join(', ')} ${s.L.length>1?'parecem ser o mesmo item':'parece fazer parte do grupo'} “${esc(s.name)}”.</span><span class="acts"><button class="btn primary small" data-a="grp" data-k="${esc(s.k)}">Agrupar</button><button class="btn small" data-a="nogrp" data-k="${esc(s.k)}">Agora não</button></span></div>`).join('')}
function backupBanner(){const d=S.settings.lastBackup;if(!S.products.length||(d&&Date.now()-d<=30*864e5))return'';
 return `<div class="banner"><span>💾 ${d?`Último backup há ${Math.floor((Date.now()-d)/864e5)} dias.`:'Você ainda não fez backup.'} Seus dados ficam só neste aparelho.</span><button class="btn small" id="bexp">Exportar agora</button></div>`}
function dashboard(){const P=S.products,st=P.map(status),cnt=c=>st.filter(s=>s.c===c).length;
 const N=needs(),lowN=N.filter(n=>n.reason!=='Vencido').length,need=S.shopping.filter(i=>!i.done&&listOf(i)===baseList()).length+N.filter(n=>!n.listed).length;
 const up=P.map(p=>({p,s:status(p)})).filter(x=>x.s.days!==null).sort((a,b)=>a.s.e-b.s.e).slice(0,8);
 const card=(n,l,cls,go,f)=>`<div class="card stat ${cls}" data-go="${go}" data-f='${f||''}'><b>${n}</b><span>${l}</span></div>`;
 return `<h2>Olá! Resumo da sua casa</h2>${swHint('Deslize um item para a esquerda para editar.')}${sugBanners()}${backupBanner()}<div class="grid">
 ${card(P.length,'Produtos cadastrados','','products','')}${card(cnt('yel'),'Próximos do vencimento','yel','products','yel')}${card(cnt('red'),'Vencidos','red','products','red')}
 ${card(P.filter(p=>isStock(p)).length,'Em estoque','grn','stock','')}${card(lowN,'Estoque baixo','yel','stock','')}${card(P.filter(p=>p.type==='uso').length,'Em uso','','products','t:uso')}${card(need,'Precisam ser comprados','yel','shopping','')}</div>
 <h3>Próximos vencimentos</h3><div class="list">${up.map(x=>itemHTML(x.p)).join('')||'<div class="empty">Cadastre produtos com validade para vê-los aqui.</div>'}</div>`}
function products(){let L=S.products.filter(p=>{const s=status(p);
 const stOk=F.st==='low'?!!(stockInfo(p)||{}).low:(!F.st||s.c===F.st);
 return(!F.q||(p.name+' '+(p.description||'')+' '+(p.group||'')+' '+(p.location||'')).toLowerCase().includes(F.q.toLowerCase()))&&(!F.cat||p.category===F.cat)&&(!F.type||p.type===F.type)&&stOk});
 L.sort((a,b)=>(status(a).e||new Date(9e12))-(status(b).e||new Date(9e12)));
 const o=(arr,v)=>arr.map(x=>`<option value="${x[0]}"${x[0]===v?' selected':''}>${x[1]}</option>`).join('');
 return `<h2>Produtos</h2>${swHint('Deslize um item para a esquerda para editar.')}<div class="bar"><input id="fq" placeholder="🔎 Buscar…" value="${esc(F.q)}">
 <select id="fcat"><option value="">Todas categorias</option>${o(CATS.map(c=>[c,c]),F.cat)}</select>
 <select id="ftype">${o([['','Uso e estoque'],['estoque','Estoque'],['uso','Em uso']],F.type)}</select>
 <select id="fst">${o([['','Todos status'],['red','Vencidos'],['yel','Próximos'],['grn','Válidos'],['gray','Sem validade'],['low','Estoque baixo']],F.st)}</select></div>
 <div class="list">${L.map(itemHTML).join('')||'<div class="empty">Nenhum produto encontrado.</div>'}</div>`}
const expBadge=m=>{const s=status(m);return s.days===null?'':`<span class="badge ${s.c}">${s.t}</span>`};
function levelCard(x){const cls=x.total<=0?'red':x.low?'yel':'grn',min=x.min,pct=min?Math.min(100,x.total/(min*2)*100):(x.total>0?100:0);
 const lbl=x.total<=0?'Acabou':x.low?'Baixo':'OK',cat=(x.members[0]||{}).category;
 return `<div class="card lvl"><div class="lvl-h"><b>${ICONS[cat]||'📦'} ${esc(x.name)}</b><span class="badge ${cls}">${lbl}</span></div>
 <div class="meter ${cls}"><i style="width:${pct}%"></i>${min?'<u style="left:50%" title="Mínimo"></u>':''}</div>
 <small>${num(x.total)} ${esc(x.unit)} disponíveis${min!=null?` · mínimo ${num(min)}`:' · sem mínimo definido'}${x.lost?` · ${num(x.lost)} vencido(s) não contam`:''}</small>
 ${x.single?swipe('edit',x.single.id,'mrow',stepper(x.single)):x.members.map(m=>swipe('edit',m.id,'mrow',`<span class="nm">${esc(m.name)}</span>${stepper(m)}${expBadge(m)}<button class="btn" title="Editar" data-a="edit" data-id="${m.id}">✏️</button>`)).join('')}
 <div class="acts" style="justify-content:flex-start;margin-top:8px"><button class="btn" ${x.single?`data-a="list" data-id="${x.single.id}"`:`data-a="glist" data-g="${esc(x.key)}"`}>🛒 Adicionar à lista</button></div></div>`}
function stockView(){const G=[...groups().values()],cards=[
  ...G.map(g=>({low:g.low,n:g.name,html:levelCard(g)})),
  ...S.products.filter(p=>isStock(p)&&!norm(p.group)&&hasNum(p.minQty)&&!expired(p)).map(p=>{const s=single(p);return{low:s.low,n:p.name,html:levelCard({name:p.name,total:s.total,min:s.min,unit:p.unit,low:s.low,members:[p],lost:0,single:p})}})];
 cards.sort((a,b)=>(b.low-a.low)||a.n.localeCompare(b.n));
 const sem=S.products.filter(p=>isStock(p)&&!norm(p.group)&&!hasNum(p.minQty)).length;
 return `<h2>Níveis de estoque</h2>${swHint('Deslize um produto para a esquerda para editar.')}${sugBanners()}<p class="hint">Produtos com o mesmo <b>grupo</b> (ex.: pilhas AAA de marcas diferentes) têm as quantidades somadas e comparadas ao mínimo.</p>
 <div class="list">${cards.map(c=>c.html).join('')||'<div class="empty">Nenhum estoque com mínimo definido ainda.<br>Cadastre produtos “Em estoque” e informe o estoque mínimo.</div>'}</div>
 ${sem?`<p class="hint">${sem} produto(s) em estoque sem mínimo definido não aparecem aqui.</p>`:''}`}
function updTotals(){const cur=curList(),open=S.shopping.filter(i=>!i.done&&listOf(i)===cur.n),cart=open.filter(i=>i.cart);
 const set=(id,t)=>{const el=document.getElementById(id);if(el)el.textContent=t};
 set('ttot',brl(open.reduce((a,i)=>a+lineTotal(i),0)));set('tcart',brl(cart.reduce((a,i)=>a+lineTotal(i),0)));set('tcn',cart.length);
 const nop=open.filter(i=>!i.price).length;set('tnop',nop?`${nop} item(ns) sem preço não entram no total.`:'');
 open.forEach(i=>set('lt'+i.id,i.price?'= '+brl(lineTotal(i)):''))}
function shopping(){const lists=LL(),cur=curList(),all=S.shopping.filter(i=>!i.done),open=all.filter(i=>listOf(i)===cur.n),isBase=cur.n===baseList();
 const H=[...S.history].sort((a,b)=>b.date-a.date).slice(0,40),sug=needs().filter(n=>!n.listed).length;
 const tabs=lists.map(l=>{const c=all.filter(i=>listOf(i)===l.n).length;return`<button class="ltab${l.n===cur.n?' on':''}" data-a="ltab" data-l="${esc(l.n)}">${esc(l.i)} ${esc(l.n)}${c?` <i>${c}</i>`:''}</button>`}).join('')+'<button class="ltab add" data-a="ladd">＋ Lista sazonal</button>';
 let when='';if(cur.date){const d=Math.round((parse(cur.date)-today())/864e5);when=d>0?`faltam ${d} dia${d>1?'s':''} · ${fmt(parse(cur.date))}`:d===0?'é hoje! 🎉':`passou em ${fmt(parse(cur.date))}`}
 const cart=open.filter(i=>i.cart),tot=open.reduce((a,i)=>a+lineTotal(i),0),ct=cart.reduce((a,i)=>a+lineTotal(i),0),nop=open.filter(i=>!i.price).length;
 return `<h2>Lista de compras</h2>${swHint('Deslize um item para a esquerda para excluir.')}<div class="ltabs">${tabs}</div>
 ${isBase?'':`<p class="hint">${esc(cur.i)} <b>${esc(cur.n)}</b>${when?' · '+when:''} · itens desta lista não entram no estoque ao comprar. <button class="link" data-a="ldel">Excluir lista</button></p>`}
 <div class="card"><div class="inline" style="flex-wrap:wrap"><input id="sname" placeholder="Item (ex.: Arroz)" style="min-width:140px"><input id="sqty" type="number" min="1" value="1" style="max-width:70px" aria-label="Quantidade"><input id="sprice0" inputmode="decimal" placeholder="R$ un." style="max-width:90px" aria-label="Preço unitário"><button class="btn primary" id="sadd">Adicionar</button></div>
 <p class="acts" style="justify-content:flex-start"><button class="btn" id="sauto">✨ Enviar vencidos e estoque baixo${sug?` (${sug})`:''}</button><button class="btn" id="sqr">📱 QR / código</button><button class="btn" id="srecv">📥 Receber lista</button><button class="btn" id="sshare">📤 Enviar como texto</button>${cart.length?`<button class="btn primary" data-a="buycart">✔ Comprei tudo do carrinho (${cart.length})</button>`:''}</p></div>
 <div class="list" style="margin-top:12px">${open.map(i=>swipe('del',i.id,'item gray'+(i.cart?' incart':''),`<label class="cartchk" title="Marcar como pego / no carrinho"><input type="checkbox" data-a="cart" data-id="${i.id}"${i.cart?' checked':''} aria-label="No carrinho"></label>${shopThumb(i)}<div class="info"><b class="nm">${esc(i.name)}</b><small>${i.reason?esc(i.reason):''}${i.group?`${i.reason?' · ':''}soma de todas as marcas`:''}</small><br>
 <span class="step"><button data-a="sdec" data-id="${i.id}" aria-label="Diminuir">−</button><b>${num(i.qty)}</b><button data-a="sinc" data-id="${i.id}" aria-label="Aumentar">+</button><span>${esc(i.unit||'un')}</span></span>
 <span class="pr">×<input class="sprice" data-id="${i.id}" inputmode="decimal" placeholder="R$ 0,00" value="${priceStr(i.price)}" aria-label="Preço unitário"><b class="lt" id="lt${i.id}">${i.price?'= '+brl(lineTotal(i)):''}</b></span></div>
 <div class="acts"><button class="btn primary" data-a="buy" data-id="${i.id}">✔ Comprei</button>${lists.length>1?`<button class="btn" data-a="lmove" data-id="${i.id}" title="Mover para outra lista" aria-label="Mover">📁</button>`:''}<button class="btn danger" data-a="rm" data-id="${i.id}" aria-label="Remover">🗑</button></div>`)).join('')||'<div class="empty">Lista vazia 🎉</div>'}</div>
 ${open.length?`<div class="totalbar"><div><small>Total da lista</small><b id="ttot">${brl(tot)}</b></div><div style="text-align:right"><small>No carrinho (<span id="tcn">${cart.length}</span>/${open.length})</small><b id="tcart">${brl(ct)}</b></div></div><p class="hint" id="tnop">${nop?`${nop} item(ns) sem preço não entram no total.`:''}</p>`:''}
 <h3>Histórico de compras e reposições</h3><div class="list">${H.map(h=>`<div class="card"><b>${esc(h.name)}</b>${h.group?` <small>(${esc(h.group)})</small>`:''} · ${num(h.qty)} ${esc(h.unit||'un')}${h.price?` · ${brl(h.qty*h.price)}`:''}<br><small>${h.action}${h.list&&h.list!==baseList()?' · '+esc(h.list):''} em ${new Date(h.date).toLocaleString('pt-BR')}</small></div>`).join('')||'<div class="empty">Sem histórico ainda.</div>'}</div>`}
function listDialog(){const dlg=$('#dlg'),free=PRESETS.filter(p=>!LL().some(l=>norm(l.n)===norm(p.n)));
 dlg.innerHTML=`<form id="lf"><h2>＋ Nova lista sazonal</h2>${free.length?`<div class="chips" style="margin-bottom:6px">${free.map(p=>`<button type="button" class="ltab" data-pre="${esc(p.n)}">${p.i} ${esc(p.n)}</button>`).join('')}</div>`:''}
 <label>Nome</label><input id="lname" placeholder="Ex.: Natal" required><div class="row"><div><label>Ícone</label><input id="licon" value="📋" maxlength="4"></div><div><label>Data do evento (opcional)</label><input id="ldate" type="date"></div></div>
 <div class="acts" style="margin-top:14px;justify-content:flex-end"><button type="button" class="btn" id="lcancel">Cancelar</button><button class="btn primary">Criar lista</button></div></form>`;
 dlg.onclick=e=>{const b=e.target.closest('[data-pre]');if(!b)return;const p=PRESETS.find(x=>x.n===b.dataset.pre);$('#lname').value=p.n;$('#licon').value=p.i;$('#ldate').value=p.m?nextOcc(p.m,p.d):''};
 $('#lcancel').onclick=()=>dlg.close();
 $('#lf').onsubmit=async e=>{e.preventDefault();const n=$('#lname').value.trim();if(!n)return;if(LL().some(l=>norm(l.n)===norm(n)))return toast('Já existe uma lista com esse nome');
  S.settings.lists=[...LL(),{n,i:[...($('#licon').value.trim()||'📋')][0],date:$('#ldate').value||''}];S.settings.curList=n;await saveSettings();dlg.close();render();toast('Lista criada ✔')};
 dlg.showModal()}
async function delList(){const c=curList();if(c.n===baseList())return;const n=S.shopping.filter(i=>!i.done&&listOf(i)===c.n).length;
 if(!confirm(`Excluir a lista “${c.n}”?${n?` Os ${n} item(ns) abertos voltam para ${baseList()}.`:''}`))return;
 for(const i of S.shopping.filter(i=>i.list===c.n)){i.list=baseList();await DB.put('shopping',i)}
 S.settings.lists=LL().filter(l=>l.n!==c.n);S.settings.curList=baseList();await saveSettings();await refresh()}
function moveDialog(id){const i=S.shopping.find(x=>x.id===id),dlg=$('#dlg');
 dlg.innerHTML=`<h2>📁 Mover “${esc(i.name)}”</h2><div class="list">${LL().filter(l=>l.n!==listOf(i)).map(l=>`<button class="btn" data-mv="${esc(l.n)}">${esc(l.i)} ${esc(l.n)}</button>`).join('')}</div><div class="acts" style="margin-top:12px;justify-content:flex-end"><button class="btn" id="mcancel">Cancelar</button></div>`;
 dlg.onclick=async e=>{const b=e.target.closest('[data-mv]');if(!b)return;i.list=b.dataset.mv;await DB.put('shopping',i);dlg.close();await refresh()};
 $('#mcancel').onclick=()=>dlg.close();dlg.showModal()}
function settings(){const s=S.settings,perm='Notification'in window?Notification.permission:'indisponível',d=s.lastBackup;
 return `<h2>Ajustes</h2><div class="card"><h3 style="margin-top:0">🔔 Alertas</h3><label>Avisar com antecedência de:</label><div class="chips">${[60,30,15,7,3,1].map(n=>`<label><input type="checkbox" class="ad" value="${n}"${s.alertDays.includes(n)?' checked':''}>${n} dia${n>1?'s':''}</label>`).join('')}</div>
 <label>Horário do aviso diário</label><input type="time" id="ntime" value="${s.notifyTime}">
 <label class="chips" style="margin-top:10px"><span style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="nrec" ${s.recurring?'checked':''} style="width:auto">Repetir avisos diariamente para produtos já vencidos</span></label>
 <p>Permissão: <b>${perm}</b></p><div class="acts" style="justify-content:flex-start"><button class="btn primary" id="nperm">Ativar notificações</button><button class="btn" id="ntest">Verificar agora</button><button class="btn" id="nsave">Salvar</button></div>
 <small>As notificações são geradas pelo Service Worker quando o app é aberto ou o navegador permite verificação em segundo plano. Para push 100% com app fechado, veja o README (servidor Web Push gratuito).</small></div>
 <div class="card" style="margin-top:12px"><h3 style="margin-top:0">💾 Backup</h3><p><small>Os dados ficam só neste aparelho/navegador. ${d?`Último backup: ${new Date(d).toLocaleDateString('pt-BR')}.`:'Nenhum backup feito ainda.'}</small></p><div class="acts" style="justify-content:flex-start"><button class="btn primary" id="bexp">⬇️ Exportar JSON</button><button class="btn primary" id="bimp">⬆️ Importar JSON</button><input type="file" id="bfile" accept=".json,application/json" hidden></div></div>
 ${syncCard()}<div class="card" style="margin-top:12px"><h3 style="margin-top:0">📅 Calendário</h3>
 <p><small>Leve os vencimentos para o calendário do celular: os lembretes tocam no horário do aviso diário (${esc(s.notifyTime)}), com o app fechado.</small></p>
 <div class="acts" style="justify-content:flex-start"><button class="btn primary" id="icsall">⬇️ Exportar todos (.ics)</button></div>
 <p><small><b>Apple Calendário, Google, Outlook:</b> abra o arquivo e escolha “Adicionar todos”. Exportar de novo atualiza os mesmos eventos, sem duplicar.</small></p>
 <h4 style="margin:14px 0 6px">Google Agenda (sincronização direta)</h4>
 <label>Client ID OAuth</label><input id="gcid" placeholder="123456-abc.apps.googleusercontent.com" value="${esc(s.gClientId)}" autocomplete="off">
 <div class="acts" style="justify-content:flex-start;margin-top:10px"><button class="btn primary" id="gsync">🔄 Conectar e sincronizar</button><button class="btn danger" id="gdel">Remover agenda</button></div>
 <small>${s.gSync?`Última sincronização: ${new Date(s.gSync).toLocaleString('pt-BR')}. `:''}Cria a agenda “Casa em Dia” na sua conta; toque em sincronizar de novo depois de mudar validades.</small>
 <details style="margin-top:8px"><summary><small>Como obter o Client ID (uma vez, uns 5 min)</small></summary><ol class="hint">
 <li>Em <b>console.cloud.google.com</b>, crie um projeto.</li><li><b>APIs e serviços → Biblioteca</b>: ative <b>Google Calendar API</b>.</li>
 <li><b>Tela de permissão OAuth</b>: tipo Externo; em <b>Usuários de teste</b> adicione o seu e-mail.</li>
 <li><b>Credenciais → Criar → ID do cliente OAuth → Aplicativo da Web</b>; em <b>Origens JavaScript autorizadas</b> coloque <code>${esc(location.origin)}</code>.</li>
 <li>Cole o Client ID acima. O Google avisa “app não verificado”: é o seu próprio app, escolha Avançado → continuar.</li></ol></details></div>
 <div class="card" style="margin-top:12px"><h3 style="margin-top:0">🧹 Estoque</h3><p><small>Define a quantidade de todos os produtos “Em estoque” como 0 (os cadastros permanecem).</small></p><button class="btn danger" id="zero">Zerar estoque</button></div>
 <p class="hint" style="text-align:center">Casa em Dia v4</p>`}
const VIEWS={dashboard,products,stock:stockView,shopping,settings};
function render(){$('#view').innerHTML=VIEWS[view]();if(view==='settings'&&S.settings.gClientId)gPreload();document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.v===view))}
async function refresh(){await load();render();if(!syQuiet)syMark()}
function go(v){view=v;render();scrollTo(0,0)}

/* ---------- Formulário ---------- */
function form(p){p=p||{type:'estoque',category:'Alimentos',unit:'un',qty:1,minQty:1,purchase:iso(new Date()),location:'Despensa'};
 const o=(a,v)=>a.map(x=>`<option${x===v?' selected':''}>${x}</option>`).join('');const dlg=$('#dlg');
 dlg.innerHTML=`<form id="pf"><h2>${p.id?'Editar':'Novo'} produto</h2>
 <label>Nome *</label><input name="name" required value="${esc(p.name)}"><label>Descrição</label><input name="description" value="${esc(p.description)}">
 <div class="row"><div><label>Categoria</label><select name="category">${o(CATS,p.category)}</select></div><div><label>Tipo</label><select name="type"><option value="estoque"${p.type==='estoque'?' selected':''}>Em estoque</option><option value="uso"${p.type==='uso'?' selected':''}>Em uso</option></select></div></div>
 <div class="row"><div><label>Data da compra</label><input type="date" name="purchase" value="${p.purchase||''}"></div><div><label>Data de validade</label><input type="date" name="expiry" value="${p.expiry||''}"></div></div>
 <div class="row"><div><label>Quantidade</label><input type="number" step="any" min="0" name="qty" value="${p.qty}"></div><div><label>Unidade</label><select name="unit">${o(UNITS,p.unit)}</select></div></div>
 <div class="row"><div><label>Local</label><input name="location" list="locs" value="${esc(p.location)}"><datalist id="locs">${LOCS.map(l=>`<option>${l}</option>`).join('')}</datalist></div><div><label>Estoque mínimo (avisar abaixo de)</label><input type="number" step="any" min="0" name="minQty" value="${p.minQty??''}"></div></div>
 <div id="grow"><label>Grupo de estoque (opcional)</label><input name="group" list="grps" placeholder="Ex.: Pilha AAA" value="${esc(p.group)}"><datalist id="grps">${[...groups().values()].map(g=>`<option value="${esc(g.name)}">`).join('')}</datalist>
 <small id="ghint" class="hint"></small></div>
 <div id="bat" class="card" style="margin-top:10px"><b>🔋 Pilhas/baterias em uso</b><div class="row"><div><label>Data de instalação</label><input type="date" name="installDate" value="${p.installDate||''}"></div><div><label>Vida útil (dias)</label><input type="number" min="1" name="lifeDays" value="${p.lifeDays||''}"></div></div><small>Usado quando não há data de validade.</small></div>
 <label>Foto (opcional)</label><input type="file" accept="image/*" id="pfoto"><label>Observações</label><textarea name="notes" rows="2">${esc(p.notes)}</textarea>
 <div class="acts" style="margin-top:14px;justify-content:space-between"><div>${p.id?'<button type="button" class="btn danger" id="pdel">Excluir</button>':''}</div><div class="acts"><button type="button" class="btn" id="pcancel">Cancelar</button><button class="btn primary">Salvar</button></div></div></form>`;
 let photo=p.photo||'';const f=$('#pf'),E=f.elements,v=n=>E.namedItem(n).value;
 const hint=()=>{const box=$('#ghint'),name=v('group').trim();
  if(!name){const sg=guessGroup({name:v('name'),description:v('description'),category:v('category')},[...groups().values()].map(g=>g.name));
   box.innerHTML=sg?`Sugestão: <button type="button" class="link" data-fill="${esc(sg)}">usar “${esc(sg)}”</button> — soma com outros produtos iguais.`:'Use o mesmo grupo em marcas diferentes do mesmo item para somar o estoque.';return}
  const k=norm(name),others=S.products.filter(x=>x.id!==p.id&&isStock(x)&&norm(x.group)===k),ex=v('expiry')?parse(v('expiry')):null;
  const mine=v('type')==='estoque'&&!(ex&&ex<today())?(+v('qty')||0):0,ot=others.reduce((a,x)=>a+(expired(x)?0:+x.qty||0),0),tot=ot+mine;
  let min=hasNum(v('minQty'))?+v('minQty'):null;others.forEach(x=>{if(hasNum(x.minQty))min=Math.max(min??0,+x.minQty)});
  box.innerHTML=`Grupo “${esc(name)}”: ${num(ot)} em ${others.length} outro(s) + ${num(mine)} aqui = <b>${num(tot)}</b>${min!=null?` · mínimo ${num(min)} → ${tot<min?'⚠️ estoque baixo':'✅ ok'}`:''}`};
 const chk=()=>{$('#bat').hidden=!(['Pilhas','Baterias'].includes(v('category'))&&v('type')==='uso');$('#grow').hidden=v('type')!=='estoque';hint()};chk();
 f.addEventListener('input',chk);f.addEventListener('change',chk);
 $('#ghint').onclick=e=>{const b=e.target.closest('[data-fill]');if(b){E.namedItem('group').value=b.dataset.fill;hint()}};
 $('#pfoto').onchange=e=>{const file=e.target.files[0];if(!file)return;const img=new Image();img.onload=()=>{const k=Math.min(1,500/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);photo=c.toDataURL('image/jpeg',.75);URL.revokeObjectURL(img.src)};img.src=URL.createObjectURL(file)};
 $('#pcancel').onclick=()=>dlg.close();
 if(p.id)$('#pdel').onclick=async()=>{if(confirm('Excluir este produto?')){await DB.del('products',p.id);dlg.close();refresh()}};
 f.onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(f)),gn=(d.group||'').trim(),ex=groups().get(norm(gn));
  const o={...p,...d,name:d.name.trim(),group:ex?ex.name:gn,photo,qty:+d.qty,minQty:d.minQty===''?'':+d.minQty};
  await DB.put('products',o);dlg.close();await refresh();toast('Produto salvo ✔');checkAlerts()};
 dlg.showModal()}

/* ---------- Backup ---------- */
async function exportBackup(){S.settings.lastBackup=Date.now();await saveSettings();
 dl(new Blob([JSON.stringify({app:'casa-em-dia',v:2,date:new Date().toISOString(),products:S.products,shopping:S.shopping,history:S.history,settings:S.settings})],{type:'application/json'}),`casa-em-dia-${iso(new Date())}.json`);render();toast('Backup exportado ✔')}
async function importBackup(file){let j;try{j=JSON.parse(await file.text())}catch(_){return toast('Arquivo JSON inválido')}
 if(Array.isArray(j))j={app:'casa-em-dia',products:j}; // aceita também uma lista simples de produtos
 if(!j||j.app!=='casa-em-dia'||(j.products&&!Array.isArray(j.products)))return toast('Esse JSON não é um backup do Casa em Dia');
 const np=(j.products||[]).length,ns=(j.shopping||[]).filter(i=>!i.done).length,dlg=$('#dlg');
 dlg.innerHTML=`<h2>📥 Importar JSON</h2><p>Arquivo com <b>${np}</b> produto(s) e <b>${ns}</b> item(ns) na lista de compras${j.date?` (backup de ${new Date(j.date).toLocaleDateString('pt-BR')})`:''}.</p>
 <p class="hint"><b>Mesclar</b> adiciona o que ainda não existe e mantém seus dados atuais. <b>Substituir</b> apaga tudo e usa só o arquivo.</p>
 <div class="acts" style="justify-content:flex-end"><button type="button" class="btn" id="icancel">Cancelar</button><button type="button" class="btn danger" id="irep">Substituir tudo</button><button type="button" class="btn primary" id="imerge">Mesclar</button></div>`;
 $('#icancel').onclick=()=>dlg.close();
 $('#irep').onclick=async()=>{if(!confirm('Apagar os dados atuais e usar só o arquivo?'))return;dlg.close();await replaceAll(j)};
 $('#imerge').onclick=async()=>{dlg.close();await mergeIn(j)};
 dlg.showModal()}
async function replaceAll(j){try{for(const s of['products','shopping','history'])await DB.clear(s);
 for(const s of['products','shopping','history'])for(const o of j[s]||[])await DB.put(s,o);
 S.settings={...structuredClone(DEF),...j.settings};await saveSettings();await refresh();toast('Backup importado ✔')}catch(_){toast('Erro ao importar')}}
async function mergeIn(j){try{const key=p=>norm(p.name)+'|'+(p.expiry||'')+'|'+(p.purchase||''),ids=new Map(S.products.map(p=>[key(p),p.id])),map={};let add=0;
 for(const p of j.products||[]){const k=key(p);if(ids.has(k)){if(p.id!=null)map[p.id]=ids.get(k);continue}
  const o={...p};delete o.id;const id=await DB.put('products',o);ids.set(k,id);if(p.id!=null)map[p.id]=id;add++}
 const jl=(j.settings&&j.settings.lists)||[];for(const l of jl)if(!LL().some(x=>norm(x.n)===norm(l.n)))S.settings.lists=[...LL(),l];await saveSettings();
 const open=new Set(S.shopping.filter(i=>!i.done).map(i=>listOf(i)+'|'+norm(i.name)+'|'+norm(i.group)));let sa=0;
 for(const i of j.shopping||[]){const k=listOf(i)+'|'+norm(i.name)+'|'+norm(i.group);if(i.done||open.has(k))continue;
  const o={...i,productId:map[i.productId]??null};delete o.id;await DB.put('shopping',o);open.add(k);sa++}
 const hs=new Set(S.history.map(h=>h.date+'|'+h.name));let ha=0;
 for(const h of j.history||[]){if(hs.has(h.date+'|'+h.name))continue;const o={...h};delete o.id;await DB.put('history',o);ha++}
 await refresh();toast(`Mesclado: +${add} produto(s), +${sa} item(ns) na lista, +${ha} no histórico`)}catch(_){toast('Erro ao importar')}}

/* ---------- Eventos ---------- */
document.addEventListener('click',async e=>{const t=e.target.closest('[data-a],[data-go],[data-v],button[id]');if(!t)return;
 if(t.dataset.v)return go(t.dataset.v);
 if(t.dataset.go){F={q:'',cat:'',type:'',st:''};const f=t.dataset.f;if(f.startsWith('t:'))F.type=f.slice(2);else if(f)F.st=f;return go(t.dataset.go)}
 const id=+t.dataset.id,p=S.products.find(x=>x.id===id);
 switch(t.dataset.a||t.id){
 case'edit':return form(p);case'list':return addToList(p,status(p).days<0?'Vencido':'Reposição');
 case'glist':{const g=groups().get(norm(t.dataset.g));return g&&addToList(g.members[0],'Reposição')}
 case'dec':return bump(p,-1);case'inc':return bump(p,1);
 case'sdec':case'sinc':{const i=S.shopping.find(x=>x.id===id);i.qty=Math.max(1,(+i.qty||1)+(t.dataset.a==='sinc'?1:-1));await DB.put('shopping',i);return refresh()}
 case'grp':{const s=suggestGroups().find(x=>x.k===t.dataset.k);if(!s)return;for(const q of s.L){q.group=s.name;await DB.put('products',q)}await refresh();
  const g=groups().get(norm(s.name));return toast(`Agrupado: ${s.name} = ${num(g.total)} ${g.unit}${g.min!=null?` (mín. ${num(g.min)})`:''}`)}
 case'nogrp':S.settings.dismissed.push(t.dataset.k);await saveSettings();return render();
 case'cal':{const c=calLinks(p);if(!c)return toast('Produto sem data de vencimento');const dlg=$('#dlg');
  dlg.innerHTML=`<h2>📅 Lembrete</h2><p>${esc(p.name)} – ${fmt(c.e)}</p><div class="acts" style="justify-content:flex-start"><a class="btn primary" target="_blank" rel="noopener" href="${c.g}" style="text-decoration:none">Google Calendar</a><button class="btn" id="ics">Calendário do aparelho (.ics)</button><button class="btn" id="cx">Fechar</button></div>`;
  dlg.showModal();$('#ics').onclick=()=>downloadICS(p);$('#cx').onclick=()=>dlg.close();return}
 case'ipho':return photoDialog(S.shopping.find(x=>x.id===id));case'buy':return buy(S.shopping.find(x=>x.id===id));case'rm':await DB.del('shopping',id);return refresh();
 case'btnAdd':return form();
 case'sadd':{const n=$('#sname').value.trim();if(!n)return;const m=S.products.find(x=>norm(x.name)===norm(n)),g=groups().get(norm(n));
  await addItem({name:g?g.name:n,group:g?g.name:'',qty:+$('#sqty').value||1,unit:g?g.unit:m?m.unit:'un',productId:m&&!g?m.id:null,reason:'Manual',list:curList().n,price:parsePrice($('#sprice0').value)});return refresh()}
 case'sauto':return autoSuggest();case'cart':{const i=S.shopping.find(x=>x.id===id);i.cart=!i.cart;await DB.put('shopping',i);return refresh()}
 case'ltab':S.settings.curList=t.dataset.l;await saveSettings();return render();case'ladd':return listDialog();case'ldel':return delList();case'lmove':return moveDialog(id);
 case'buycart':return buyCart();case'icsall':return downloadAllICS();case'gsync':return gSync();case'gdel':return gRemove();case'sygen':return syGen();case'sycreate':return syCreate();case'syjoin':return syJoin();case'syscan':return syScan();case'synow':S.settings.sync.paused=false;await syPush();await syPull();render();return toast('Sincronização concluída');case'syqr':return syQR();case'sydisc':return syDisc();case'sydel':return syDel();case'sqr':return shareDialog();case'srecv':return recvDialog();case'zero':return zeroStock();case'sshare':return shareList();case'nperm':return askPerm();case'ntest':return checkAlerts(true);
 case'nsave':S.settings.alertDays=[...document.querySelectorAll('.ad:checked')].map(x=>+x.value).sort((a,b)=>b-a);S.settings.notifyTime=$('#ntime').value||'09:00';S.settings.recurring=$('#nrec').checked;S.settings.notified={};await saveSettings();toast('Ajustes salvos');return render();
 case'bexp':return exportBackup();case'bimp':return $('#bfile').click();
 case'btnInstall':if(deferred){deferred.prompt();deferred=null;t.hidden=true}return}});
document.addEventListener('input',e=>{const m={fq:'q',fcat:'cat',ftype:'type',fst:'st'}[e.target.id];if(m){F[m]=e.target.value;const pos=e.target.selectionStart;render();const n=$('#'+e.target.id);n.focus();try{n.setSelectionRange(pos,pos)}catch(_){}}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&['sname','sqty','sprice0'].includes(e.target.id)){e.preventDefault();$('#sadd').click()}});
document.addEventListener('change',e=>{const el=e.target;
 if(el.classList&&el.classList.contains('sprice')){const i=S.shopping.find(x=>x.id===+el.dataset.id);if(!i)return;i.price=parsePrice(el.value);el.value=priceStr(i.price);DB.put('shopping',i);syMark();return updTotals()}
 if(el.id==='gcid'){S.settings.gClientId=el.value.trim();return saveSettings()}
 if(e.target.id==='bfile'&&e.target.files[0]){const f=e.target.files[0];e.target.value='';importBackup(f)}});
let deferred;addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;$('#btnInstall').hidden=false});

/* ---------- Início ---------- */
(async()=>{await DB.open();await load();
 const q=new URLSearchParams(location.search);if(VIEWS[q.get('v')])view=q.get('v');
 if(q.has('sync')){view='settings';syPre={code:(q.get('sync')||'').toLowerCase(),url:q.get('srv')||''};history.replaceState(null,'',location.pathname)}render();if(q.has('novo'))form();
 $('#dlg').addEventListener('close',()=>scanStop&&scanStop());
 if(q.has('l')){const l=q.get('l');history.replaceState(null,'',location.pathname);view='shopping';render();recvDialog(l)}
 if('serviceWorker'in navigator){navigator.serviceWorker.register('sw.js').catch(()=>{});navigator.serviceWorker.addEventListener('message',e=>e.data==='check'&&checkAlerts())}
 if(navigator.storage?.persist)navigator.storage.persist();
 checkAlerts();setInterval(checkAlerts,30*60e3);document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();checkAlerts();syPull()}});setInterval(syTick,20000)})();

/* ---------- Trava de rolagem com diálogos abertos ----------
   Enquanto um diálogo (edição, foto, confirmação…) está aberto, a página de trás não rola. Ao fechar, volta exatamente à posição anterior. */
let lockY=0;
function lockBg(){if(document.documentElement.classList.contains('lock'))return;lockY=scrollY;document.documentElement.classList.add('lock');document.body.style.top=-lockY+'px'}
function unlockBg(){if(!document.documentElement.classList.contains('lock')||document.querySelector('dialog[open]'))return;document.documentElement.classList.remove('lock');document.body.style.top='';scrollTo(0,lockY)}
const _showModal=HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal=function(){lockBg();return _showModal.call(this)};
document.addEventListener('close',()=>setTimeout(unlockBg,0),true);
