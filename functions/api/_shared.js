// BYOK 转发：Key 只经请求头传入，服务端不存储、不记录。
export function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}})}
export function upstream(request){
  const base=(request.headers.get("x-model-base")||"").replace(/\/$/,"");
  const key=request.headers.get("x-model-key")||"";
  if(!base||!key)throw new Error("未配置模型：请在设置中填写你自己的接口地址与 API Key");
  let u;try{u=new URL(base)}catch{throw new Error("接口地址不合法")}
  if(u.protocol!=="https:")throw new Error("接口地址必须为 https");
  return{base,key};
}
export async function callModel(request,path,body){
  const{base,key}=upstream(request);
  const r=await fetch(base+path,{method:body?"POST":"GET",headers:{"content-type":"application/json",authorization:"Bearer "+key},body:body?JSON.stringify(body):undefined});
  const text=await r.text();
  let data;try{data=JSON.parse(text)}catch{data={raw:text}}
  if(!r.ok)throw new Error(data?.error?.message||("上游 HTTP "+r.status));
  return data;
}
export function extractText(d){
  return d?.choices?.[0]?.message?.content||d?.output_text||d?.output?.flatMap(o=>o.content||[]).map(c=>c.text||"").join("")||"";
}
