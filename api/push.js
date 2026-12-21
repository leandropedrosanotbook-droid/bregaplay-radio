const crypto=require('crypto');
const {redis,checkToken,readBody}=require('./_lib');
const {enabled,getList,saveList,sendTo}=require('./_push-lib');
const clean=(v,n)=>String(v||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,n);
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 try{
  if(req.method==='GET')return res.status(200).json({enabled:enabled(),publicKey:process.env.VAPID_PUBLIC_KEY||''});
  if(req.method!=='POST')return res.status(405).json({error:'Método não permitido.'});
  const b=readBody(req),action=String(b.action||'');
  if(action==='subscribe'){
   const role=b.role==='admin'?'admin':'user',sub=b.subscription||{};
   if(role==='admin'&&!checkToken(req))return res.status(401).json({error:'Sessão administrativa expirada.'});
   if(!enabled())return res.status(503).json({error:'Notificações push ainda não foram configuradas no servidor.'});
   if(!sub.endpoint||!sub.keys||!sub.keys.p256dh||!sub.keys.auth||!/^https:\/\//.test(sub.endpoint))return res.status(400).json({error:'Assinatura push inválida.'});
   const key=role==='admin'?'push:admin:subscriptions':'push:user:subscriptions',list=await getList(key),hash=crypto.createHash('sha256').update(sub.endpoint).digest('hex');
   const next=list.filter(x=>crypto.createHash('sha256').update(x.endpoint||'').digest('hex')!==hash);next.push(sub);await saveList(key,next.slice(-10000));
   return res.status(200).json({ok:true});
  }
  if(action==='send'){
   if(!checkToken(req))return res.status(401).json({error:'Sessão administrativa expirada.'});
   const title=clean(b.title,90),body=clean(b.body,240),url=clean(b.url||'/',250);
   if(title.length<2||body.length<2)return res.status(400).json({error:'Informe título e mensagem.'});
   if(!url.startsWith('/')&&!/^https:\/\//i.test(url))return res.status(400).json({error:'Link inválido.'});
   const result=await sendTo('push:user:subscriptions',{title,body,url,tag:'bregaplay-'+Date.now(),icon:'/icons/icon-192.png',badge:'/icons/icon-192.png'});
   return res.status(200).json({ok:true,sent:result.sent,disabled:!!result.disabled});
  }
  if(action==='status'){
   if(!checkToken(req))return res.status(401).json({error:'Sessão administrativa expirada.'});
   const [admins,users]=await Promise.all([getList('push:admin:subscriptions'),getList('push:user:subscriptions')]);
   return res.status(200).json({enabled:enabled(),adminDevices:admins.length,userDevices:users.length});
  }
  return res.status(400).json({error:'Ação inválida.'});
 }catch(e){return res.status(503).json({error:'Não foi possível processar as notificações push.'})}
};
