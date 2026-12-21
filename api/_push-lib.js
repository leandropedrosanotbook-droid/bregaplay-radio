const { redis } = require('./_lib');
const crypto = require('crypto');
function enabled(){return !!(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY)}
function client(){if(!enabled())return null;const wp=require('web-push');wp.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:admin@bregaplay.site',process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);return wp}
async function getList(key){try{const raw=await redis(['GET',key]);return raw?JSON.parse(raw):[]}catch(e){return []}}
async function saveList(key,list){await redis(['SET',key,JSON.stringify(list)])}
async function sendTo(key,payload){const wp=client();if(!wp)return {sent:0,disabled:true};const list=await getList(key),keep=[];let sent=0;for(const sub of list){try{await wp.sendNotification(sub,JSON.stringify(payload));sent++;keep.push(sub)}catch(e){if(e.statusCode!==404&&e.statusCode!==410)keep.push(sub)}}await saveList(key,keep);return {sent}}
async function notifyAdmin(title,body,url){return sendTo('push:admin:subscriptions',{title,body,url:url||'/',tag:'bregaplay-admin-'+Date.now(),icon:'/icons/icon-192.png',badge:'/icons/icon-192.png'})}
module.exports={enabled,client,getList,saveList,sendTo,notifyAdmin};
