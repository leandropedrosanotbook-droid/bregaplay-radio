const crypto=require('crypto');
const {redis,clientIp,readBody,digits}=require('./_lib');
const clean=(v,n)=>String(v||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,n);
async function get(key,def){const raw=await redis(['GET',key]);if(!raw)return def;try{return JSON.parse(raw)}catch(e){return def}}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 try{
  let list=await get('community:profiles',[]),polls=await get('community:polls',[]);
  if(req.method==='GET'){
   const votesRaw=await redis(['GET','community:votes:batalha-estreia']);let votes={priscila:0,raphaela:0};try{if(votesRaw)votes=Object.assign(votes,JSON.parse(votesRaw))}catch(e){}
   const areas={};list.filter(p=>(p.status||'active')==='active').forEach(p=>{const k=(p.neighborhood||'Bairro não informado')+' • '+(p.city||'');areas[k]=(areas[k]||0)+1});
   const active=await Promise.all(polls.filter(p=>p.active&&(!p.endsAt||p.endsAt>Date.now())).map(async p=>{const counts={};for(const o of p.options||[])counts[o.id]=Number(await redis(['GET','community:pollvotes:'+p.id+':'+o.id]))||0;return {id:p.id,title:p.title,description:p.description,options:p.options,votes:counts}}));
   return res.status(200).json({members:list.filter(p=>(p.status||'active')==='active').length,votes,top:Object.keys(areas).map(k=>({area:k,count:areas[k]})).sort((a,b)=>b.count-a.count).slice(0,8),polls:active});
  }
  if(req.method==='POST'){
   const b=readBody(req),action=String(b.action||'profile');
   const rl=await redis(['SET','rl:community:'+action+':'+clientIp(req),'1','NX','EX',action==='vote'?3:30]);if(!rl)return res.status(429).json({error:'Aguarde um pouquinho antes de tentar novamente.'});
   if(action==='profile'){
    const name=clean(b.name,45),phone=digits(b.whatsapp),city=clean(b.city,60),neighborhood=clean(b.neighborhood,60),photo=String(b.photo||'');
    if(name.length<2||phone.length<8||!city||!neighborhood)return res.status(400).json({error:'Preencha nome, WhatsApp, cidade e bairro.'});
    if(photo&&(!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)||photo.length>480*1024*1.4))return res.status(400).json({error:'A foto deve ser JPG, PNG ou WEBP com até 480 KB.'});
    if(list.some(p=>p.whatsapp===phone))return res.status(409).json({error:'Este WhatsApp já possui um perfil.'});
    const profile={id:crypto.randomBytes(16).toString('hex'),name,whatsapp:phone,city,neighborhood,photo,createdAt:Date.now(),status:'active'};list.push(profile);await redis(['SET','community:profiles',JSON.stringify(list.slice(-5000))]);
    return res.status(201).json({profile:{id:profile.id,name,city,neighborhood,photo}});
   }
   if(action==='vote'){
    const profile=list.find(p=>p.id===String(b.profileId||''));if(!profile||(profile.status||'active')!=='active')return res.status(403).json({error:'Perfil não autorizado a votar.'});
    if(b.pollId){const polls=await get('community:polls',[]),poll=polls.find(p=>p.id===String(b.pollId));if(!poll||!poll.active||(poll.endsAt&&poll.endsAt<=Date.now()))return res.status(410).json({error:'Esta enquete foi encerrada.'});const option=String(b.option||'');if(!poll.options.some(o=>o.id===option))return res.status(400).json({error:'Opção inválida.'});const once=await redis(['SET','community:pollvote:'+poll.id+':'+profile.id,option,'NX','EX',60*60*24*365]);if(!once)return res.status(409).json({error:'Seu voto já foi registrado nesta enquete.'});const count=await redis(['INCR','community:pollvotes:'+poll.id+':'+option]);return res.status(200).json({ok:true,count});}
    const option=String(b.option||'');if(!['priscila','raphaela'].includes(option))return res.status(400).json({error:'Opção inválida.'});const once=await redis(['SET','community:vote:batalha-estreia:'+profile.id,option,'NX','EX',60*60*24*30]);if(!once)return res.status(409).json({error:'Seu voto já foi registrado nesta batalha.'});const raw=await redis(['GET','community:votes:batalha-estreia']);let votes={priscila:0,raphaela:0};try{if(raw)votes=Object.assign(votes,JSON.parse(raw))}catch(e){}votes[option]=(Number(votes[option])||0)+1;await redis(['SET','community:votes:batalha-estreia',JSON.stringify(votes)]);return res.status(200).json({ok:true,votes});
   }
   return res.status(400).json({error:'Ação inválida.'});
  }
  return res.status(405).json({error:'method'});
 }catch(e){return res.status(503).json({error:'Banco de dados indisponível. Confira a conexão Redis/Upstash na Vercel.'});}
};
