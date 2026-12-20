const crypto=require('crypto');
const {redis,checkToken,readBody,digits}=require('./_lib');
const clean=(v,n)=>String(v||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,n);
async function get(k,d){const r=await redis(['GET',k]);try{return r?JSON.parse(r):d}catch(e){return d}}
async function set(k,v){return redis(['SET',k,JSON.stringify(v)])}
const id=()=>crypto.randomBytes(10).toString('hex');
const photo=v=>{v=String(v||'');return !v||(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<700000)||(/^https:\/\/\S+$/i.test(v)&&v.length<500)?v:''};
function normalizeOptions(a){return (Array.isArray(a)?a:[]).slice(0,6).map((x)=>({id:String(x.id||id()).replace(/[^\w-]/g,'').slice(0,40),name:clean(x.name,70),description:clean(x.description,180),photo:photo(x.photo)})).filter(x=>x.name)}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(!checkToken(req))return res.status(401).json({error:'Sessão expirada. Entre novamente.'});
 try{
  if(req.method==='GET'){
   const [profiles,battles0,polls,posts]=await Promise.all([get('community:profiles',[]),get('community:battles',[]),get('community:polls',[]),get('community:posts',[])]);
   let battles=battles0;
   if(!battles.length){battles=[{id:'batalha-estreia',title:'Priscila Senna x Raphaela Santos',description:'Qual dessas vozes merece ganhar a primeira disputa da comunidade?',options:[{id:'priscila',name:'Priscila Senna',description:'',photo:''},{id:'raphaela',name:'Raphaela Santos',description:'',photo:''}],status:'active',createdAt:Date.now()}];await set('community:battles',battles)}
   const votes=await get('community:votes',{});
   return res.status(200).json({profiles,battles,polls,posts,votes,stats:{members:profiles.length,active:profiles.filter(x=>!x.blocked).length,blocked:profiles.filter(x=>x.blocked).length,pendingPosts:posts.filter(x=>x.status==='pending').length,battles:battles.length,polls:polls.length,posts:posts.length}});
  }
  if(req.method!=='POST')return res.status(405).json({error:'method'});
  const b=readBody(req),action=String(b.action||'');
  if(action==='user-update'||action==='user-status'||action==='user-delete'){
   const a=await get('community:profiles',[]),i=a.findIndex(x=>x.id===String(b.id||''));if(i<0)return res.status(404).json({error:'Usuário não encontrado.'});
   if(action==='user-delete'){a.splice(i,1)}else if(action==='user-status'){a[i].blocked=!!b.blocked}else{
    a[i].name=clean(b.name,45);a[i].city=clean(b.city,60);a[i].neighborhood=clean(b.neighborhood,60);
    if(b.whatsapp!==undefined)a[i].whatsapp=digits(b.whatsapp);
    if(b.photo!==undefined)a[i].photo=photo(b.photo);
    if(!a[i].name||!a[i].city||!a[i].neighborhood)return res.status(400).json({error:'Preencha nome, cidade e bairro.'});
   }
   await set('community:profiles',a);return res.status(200).json({ok:true});
  }
  if(action==='battle-save'||action==='poll-save'){
   const type=action==='battle-save'?'battles':'polls',key='community:'+type,a=await get(key,[]);
   const title=clean(b.title,100),description=clean(b.description,260),options=normalizeOptions(b.options);
   if(title.length<3||options.length<2)return res.status(400).json({error:'Informe título e pelo menos duas opções com nome.'});
   const item={id:String(b.id||id()),title,description,options,status:['active','paused','ended'].includes(b.status)?b.status:'active',startsAt:clean(b.startsAt,30),endsAt:clean(b.endsAt,30),updatedAt:Date.now()};
   const i=a.findIndex(x=>x.id===item.id);if(i>=0)a[i]=item;else{item.createdAt=Date.now();a.unshift(item)}
   await set(key,a.slice(0,100));return res.status(200).json({ok:true,item});
  }
  if(action==='battle-delete'||action==='poll-delete'){
   const key=action==='battle-delete'?'community:battles':'community:polls',a=await get(key,[]),next=a.filter(x=>x.id!==String(b.id||''));await set(key,next);return res.status(200).json({ok:true});
  }
  if(action==='post-status'||action==='post-delete'){
   const a=await get('community:posts',[]),i=a.findIndex(x=>x.id===String(b.id||''));if(i<0)return res.status(404).json({error:'Publicação não encontrada.'});
   if(action==='post-delete')a.splice(i,1);else a[i].status=['published','pending','rejected'].includes(b.status)?b.status:'pending';
   await set('community:posts',a);return res.status(200).json({ok:true});
  }
  return res.status(400).json({error:'Ação administrativa inválida.'});
 }catch(e){return res.status(503).json({error:'Não foi possível acessar o banco de dados Redis/Upstash.'})}
};
