// Casa em Dia – servidor de sincronização (Cloudflare Workers + KV, plano gratuito).
// Guarda só a lista de cada código. Veja o README (seção "Compartilhar com outros dispositivos").
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,X-Pw','Access-Control-Max-Age':'86400'};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json',...CORS}});
const TTL=60*60*24*2; // lista sem senha expira após 2 dias sem alteração

export default{
 async fetch(req,env){
  if(req.method==='OPTIONS')return new Response(null,{headers:CORS});
  const m=new URL(req.url).pathname.match(/^\/l\/([a-z0-9-]{6,30})$/);
  if(!m)return J({error:'não encontrado'},404);
  const key='lista:'+m[1],rec=await env.KV.get(key,'json');
  const ok=()=>!rec.h||req.headers.get('X-Pw')===rec.h;
  if(req.method==='GET'){
    if(!rec)return J({error:'não encontrado'},404);
    if(!ok())return J({error:'senha'},401);
    return J({v:rec.v,data:rec.data,protected:!!rec.h});
  }
  if(req.method==='PUT'){
    let b;try{b=await req.json()}catch(_){return J({error:'json'},400)}
    if(!b||typeof b.data!=='object'||!b.data)return J({error:'dados'},400);
    if(!rec){
      if(!b.create)return J({error:'não encontrado'},404);
      const pwh=typeof b.pwh==='string'&&/^[a-f0-9]{64}$/.test(b.pwh)?b.pwh:'';
      await env.KV.put(key,JSON.stringify({v:1,data:b.data,h:pwh||undefined}),pwh?{}:{expirationTtl:TTL});
      return J({v:1});
    }
    if(!ok())return J({error:'senha'},401);
    if(b.create)return J({error:'existe',v:rec.v},409);
    if(b.base!==rec.v)return J({error:'conflito',v:rec.v},409);
    rec.v+=1;rec.data=b.data;
    await env.KV.put(key,JSON.stringify(rec),rec.h?{}:{expirationTtl:TTL});
    return J({v:rec.v});
  }
  if(req.method==='DELETE'){
    if(!rec)return J({ok:true});
    if(!ok())return J({error:'senha'},401);
    await env.KV.delete(key);return J({ok:true});
  }
  return J({error:'método'},405);
 }};
