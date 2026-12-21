const crypto = require('crypto');
const { redis, clientIp, readBody, digits } = require('./_lib');
const { notifyAdmin } = require('./_push-lib');
async function notify(title,body,url){try{await notifyAdmin(title,body,url)}catch(e){/* push não pode interromper a ação principal */}}
const clean=(v,n)=>String(v||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,n);
const PHOTO_MAX=480*1024;
async function get(key,fallback){const raw=await redis(['GET',key]);try{return raw?JSON.parse(raw):fallback}catch(e){return fallback}}
async function set(key,v){return redis(['SET',key,JSON.stringify(v)])}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 try{
  if(req.method==='GET'){
   let [profiles,battles,polls,posts,votes]=await Promise.all([
    get('community:profiles',[]),get('community:battles',[]),get('community:polls',[]),get('community:posts',[]),get('community:votes',{})
   ]);
   if(!battles.length){
    battles=[{id:'batalha-estreia',title:'Priscila Senna x Raphaela Santos',description:'Qual dessas vozes merece ganhar a primeira disputa da comunidade?',options:[{id:'priscila',name:'Priscila Senna',description:'',photo:''},{id:'raphaela',name:'Raphaela Santos',description:'',photo:''}],status:'active',createdAt:Date.now()}];
    await set('community:battles',battles);
    const legacy=await get('community:votes:batalha-estreia',null);
    if(legacy&&!votes['batalha-estreia']){votes['batalha-estreia']={priscila:Number(legacy.priscila)||0,raphaela:Number(legacy.raphaela)||0};await set('community:votes',votes)}
   }
   const areas={};profiles.filter(p=>!p.blocked).forEach(p=>{const k=(p.neighborhood||'Bairro não informado')+' • '+(p.city||'');areas[k]=(areas[k]||0)+1});
   const top=Object.keys(areas).map(k=>({area:k,count:areas[k]})).sort((a,b)=>b.count-a.count).slice(0,8);
   const publicProfiles=profiles.filter(p=>!p.blocked).slice(-20).reverse().map(({id,name,city,neighborhood,photo,createdAt})=>({id,name,city,neighborhood,photo,createdAt}));
   const inPeriod=x=>(!x.startsAt||Date.parse(x.startsAt+'T00:00:00')<=Date.now())&&(!x.endsAt||Date.parse(x.endsAt+'T23:59:59')>=Date.now());
   const liveBattles=battles.filter(x=>x.status==='active'&&inPeriod(x));
   const livePolls=polls.filter(x=>x.status==='active'&&inPeriod(x));
   const livePosts=posts.filter(x=>x.status==='published').slice(-50).reverse();
   const voteSummary={};Object.keys(votes).forEach(k=>{voteSummary[k]=votes[k]||{}});
   return res.status(200).json({members:profiles.filter(p=>!p.blocked).length,top,profiles:publicProfiles,battles:liveBattles,polls:livePolls,posts:livePosts,votes:voteSummary});
  }
  if(req.method!=='POST')return res.status(405).json({error:'method'});
  const b=readBody(req),action=String(b.action||'');
  const rl=await redis(['SET','rl:community:'+action+':'+clientIp(req),'1','NX','EX',action==='vote'||action==='poll-vote'?3:10]);
  if(!rl)return res.status(429).json({error:'Aguarde um pouquinho antes de tentar novamente.'});
  const profiles=await get('community:profiles',[]);
  if(action==='profile'){
   const name=clean(b.name,45),phone=digits(b.whatsapp),city=clean(b.city,60),neighborhood=clean(b.neighborhood,60),photo=String(b.photo||'');
   if(name.length<2||phone.length<8||!city||!neighborhood)return res.status(400).json({error:'Preencha nome, WhatsApp, cidade e bairro.'});
   if(photo&&(!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)||photo.length>PHOTO_MAX*1.4))return res.status(400).json({error:'A foto deve ter até 480 KB.'});
   if(profiles.some(p=>p.whatsapp===phone))return res.status(409).json({error:'Este WhatsApp já possui um perfil.'});
   const profile={id:crypto.randomBytes(16).toString('hex'),name,whatsapp:phone,city,neighborhood,photo,createdAt:Date.now(),blocked:false};
   profiles.push(profile);await set('community:profiles',profiles.slice(-5000));
   await notify('Novo ouvinte cadastrado',profile.name+' entrou na comunidade • '+profile.neighborhood+' / '+profile.city,'/');
   return res.status(201).json({profile:{id:profile.id,name,city,neighborhood,photo}});
  }
  if(action==='vote'){
   const p=profiles.find(x=>x.id===String(b.profileId||'')&&!x.blocked);if(!p)return res.status(400).json({error:'Entre no seu perfil para votar.'});
   const battles=await get('community:battles',[]),battle=battles.find(x=>x.id===String(b.battleId||'')&&x.status==='active');
   if(!battle)return res.status(404).json({error:'Essa batalha não está disponível.'});
   const opt=battle.options.find(x=>x.id===String(b.optionId||''));if(!opt)return res.status(400).json({error:'Opção inválida.'});
   const legacyVote=battle.id==='batalha-estreia'?await redis(['GET','community:vote:batalha-estreia:'+p.id]):null;
   if(legacyVote)return res.status(409).json({error:'Seu voto já foi registrado nesta batalha.'});
   const once=await redis(['SET','community:vote:'+battle.id+':'+p.id,opt.id,'NX','EX',60*60*24*90]);
   if(!once)return res.status(409).json({error:'Seu voto já foi registrado nesta batalha.'});
   const votes=await get('community:votes',{});votes[battle.id]=votes[battle.id]||{};votes[battle.id][opt.id]=(Number(votes[battle.id][opt.id])||0)+1;await set('community:votes',votes);
   await notify('Novo voto na batalha',p.name+' votou em '+opt.name+' • '+battle.title,'/');
   return res.status(200).json({ok:true,votes:votes[battle.id]});
  }
  if(action==='poll-vote'){
   const p=profiles.find(x=>x.id===String(b.profileId||'')&&!x.blocked);if(!p)return res.status(400).json({error:'Entre no seu perfil para votar.'});
   const polls=await get('community:polls',[]),poll=polls.find(x=>x.id===String(b.pollId||'')&&x.status==='active');
   if(!poll)return res.status(404).json({error:'Enquete indisponível.'});
   const opt=poll.options.find(x=>x.id===String(b.optionId||''));if(!opt)return res.status(400).json({error:'Opção inválida.'});
   const once=await redis(['SET','community:pollvote:'+poll.id+':'+p.id,opt.id,'NX','EX',60*60*24*90]);
   if(!once)return res.status(409).json({error:'Você já votou nesta enquete.'});
   const votes=await get('community:votes',{});votes[poll.id]=votes[poll.id]||{};votes[poll.id][opt.id]=(Number(votes[poll.id][opt.id])||0)+1;await set('community:votes',votes);
   await notify('Novo voto em enquete',p.name+' votou em '+opt.name+' • '+poll.title,'/');
   return res.status(200).json({ok:true,votes:votes[poll.id]});
  }
  if(action==='post'){
   const p=profiles.find(x=>x.id===String(b.profileId||'')&&!x.blocked);if(!p)return res.status(400).json({error:'Entre no seu perfil para publicar.'});
   const text=clean(b.text,500);if(text.length<2)return res.status(400).json({error:'Escreva uma publicação.'});
   const posts=await get('community:posts',[]);const item={id:crypto.randomBytes(12).toString('hex'),profileId:p.id,name:p.name,city:p.city,neighborhood:p.neighborhood,photo:p.photo,text,createdAt:Date.now(),status:'pending',likes:0};
   posts.push(item);await set('community:posts',posts.slice(-1000));await notify('Nova publicação recebida',p.name+' publicou na comunidade. Aguardando moderação.','/');return res.status(201).json({ok:true,post:{...item}});
  }
  if(action==='comment'){
   const p=profiles.find(x=>x.id===String(b.profileId||'')&&!x.blocked);if(!p)return res.status(400).json({error:'Entre no seu perfil para comentar.'});
   const text=clean(b.text,300);if(text.length<1)return res.status(400).json({error:'Escreva um comentário.'});
   const posts=await get('community:posts',[]),item=posts.find(x=>x.id===String(b.postId||'')&&x.status==='published');if(!item)return res.status(404).json({error:'Publicação não encontrada.'});
   item.comments=Array.isArray(item.comments)?item.comments:[];const comment={id:crypto.randomBytes(10).toString('hex'),profileId:p.id,name:p.name,photo:p.photo,text,createdAt:Date.now()};item.comments.push(comment);item.comments=item.comments.slice(-200);await set('community:posts',posts);
   await notify('Novo comentário',p.name+' comentou na publicação de '+item.name+'.','/');return res.status(201).json({ok:true,comment});
  }
  if(action==='like'){
   const p=profiles.find(x=>x.id===String(b.profileId||'')&&!x.blocked);if(!p)return res.status(400).json({error:'Entre no seu perfil para curtir.'});
   const posts=await get('community:posts',[]),item=posts.find(x=>x.id===String(b.postId||'')&&x.status==='published');if(!item)return res.status(404).json({error:'Publicação não encontrada.'});
   const key='community:like:'+item.id+':'+String(b.profileId||'');const once=await redis(['SET',key,'1','NX','EX',60*60*24*90]);if(!once)return res.status(409).json({error:'Você já curtiu esta publicação.'});
   item.likes=(Number(item.likes)||0)+1;await set('community:posts',posts);await notify('Nova curtida',p.name+' curtiu uma publicação de '+item.name+'.','/');return res.status(200).json({ok:true,likes:item.likes});
  }
  return res.status(400).json({error:'Ação inválida.'});
 }catch(e){return res.status(503).json({error:'Banco de dados indisponível. Confira a conexão Redis/Upstash na Vercel.'})}
};
