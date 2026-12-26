import{json,callModel}from"./_shared.js";
export async function onRequestGet({request}){try{const d=await callModel(request,"/models");return json({models:(d.data||[]).map(m=>m.id)})}catch(e){return json({error:e.message},400)}}
