const {redis,checkToken,readBody,digits}=require('./_lib');
const clean=(v,n)=>String(v||'').replace(/[\u0000-\u001f<>]/g,' ').trim().slice(0,n);
async function get(key,def){const x=await redis(['GET',key]);if(!x)return def;try{return JSON.parse(x)}catch(e){return def}}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(!checkToken(req))return res.status(401).json({error:'Sessão administrativa inválida. Entre novamente.'});
 try{
  let profiles=await get('community:profiles',[]), polls=await get('community:polls',[]);
  if(req.method==='GET'){const withVotes=await Promise.all(polls.map(async p=>{const votes={};for(const o of p.options||[])votes[o.id]=Number(await redis(['GET','community:pollvotes:'+p.id+':'+o.id]))||0;return {...p,votes}}));return res.status(200).json({profiles:profiles.map(p=>({...p,whatsapp:p.whatsapp||'',status:p.status||'active'})),polls:withVotes});}
  const b=readBody(req);
  if(req.method==='POST'&&b.action==='createPoll'){
   const title=clean(b.title,100),description=clean(b.description,240),options=(Array.isArray(b.options)?b.options:[]).map(x=>clean(x,60)).filter(Boolean).slice(0,6);
   if(title.length<4||options.length<2)return res.status(400).json({error:'Informe um título e pelo menos duas opções.'});
   const poll={id:require('crypto').randomBytes(8).toString('hex'),title,description,options:options.map((label,i)=>({id:'o'+(i+1),label})),active:true,createdAt:Date.now(),endsAt:b.endsAt?Date.parse(b.endsAt)||null:null,votes:{}};
   polls.unshift(poll);await redis(['SET','community:polls',JSON.stringify(polls.slice(0,100))]);return res.status(201).json({poll});
  }
  if(req.method==='PATCH'&&b.type==='profile'){
   const p=profiles.find(x=>x.id===String(b.id||''));if(!p)return res.status(404).json({error:'Usuário não encontrado.'});
   if(b.status)p.status=['active','blocked'].includes(b.status)?b.status:p.status||'active';
   if(b.name!==undefined)p.name=clean(b.name,45);
   if(b.city!==undefined)p.city=clean(b.city,60);
   if(b.neighborhood!==undefined)p.neighborhood=clean(b.neighborhood,60);
   if(b.whatsapp!==undefined){const phone=digits(b.whatsapp);if(phone.length<8)return res.status(400).json({error:'WhatsApp inválido.'});if(profiles.some(x=>x.id!==p.id&&x.whatsapp===phone))return res.status(409).json({error:'Este WhatsApp já está cadastrado.'});p.whatsapp=phone;}
   await redis(['SET','community:profiles',JSON.stringify(profiles)]);return res.status(200).json({profile:p});
  }
  if(req.method==='PATCH'&&b.type==='poll'){
   const p=polls.find(x=>x.id===String(b.id||''));if(!p)return res.status(404).json({error:'Enquete não encontrada.'});
   if(typeof b.active==='boolean')p.active=b.active;
   if(b.title!==undefined)p.title=clean(b.title,100);
   if(b.description!==undefined)p.description=clean(b.description,240);
   if(Array.isArray(b.options)){let total=0;for(const o of p.options||[])total+=Number(await redis(['GET','community:pollvotes:'+p.id+':'+o.id]))||0;if(total>0)return res.status(409).json({error:'As opções não podem ser alteradas depois do primeiro voto. Crie uma nova enquete para preservar os resultados.'});const opts=b.options.map((x,i)=>({id:'o'+(i+1),label:clean(x,60)})).filter(x=>x.label).slice(0,6);if(opts.length<2)return res.status(400).json({error:'A enquete precisa de pelo menos duas opções.'});p.options=opts;}
   await redis(['SET','community:polls',JSON.stringify(polls)]);return res.status(200).json({poll:p});
  }
  if(req.method==='DELETE'){
   if(b.type==='profile'){const next=profiles.filter(x=>x.id!==String(b.id||''));if(next.length===profiles.length)return res.status(404).json({error:'Usuário não encontrado.'});await redis(['SET','community:profiles',JSON.stringify(next)]);return res.status(200).json({ok:true});}
   if(b.type==='poll'){const next=polls.filter(x=>x.id!==String(b.id||''));await redis(['SET','community:polls',JSON.stringify(next)]);return res.status(200).json({ok:true});}
  }
  return res.status(400).json({error:'Ação administrativa inválida.'});
 }catch(e){return res.status(503).json({error:'Banco indisponível. Verifique Redis/Upstash na Vercel.'});}
};
