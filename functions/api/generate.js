import{json,callModel,extractText}from"./_shared.js";
export async function onRequestPost({request}){try{const b=await request.json();
  const d=await callModel(request,"/chat/completions",{model:b.model,messages:[{role:"user",content:b.prompt}],temperature:0.7});
  return json({text:extractText(d)})}catch(e){return json({error:e.message},400)}}
