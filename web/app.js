const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
let roster=[],refs=[],current=null,angle=0,recipe=[],refCat="全部",drawerCat="服装",autoTimer=null;
const toast=m=>{const t=$("#toast");t.textContent=m;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)};
const cfg=()=>JSON.parse(localStorage.getItem("vsa-cfg")||"{}");
function headers(){const c=cfg();return{"content-type":"application/json","x-model-base":c.base||"","x-model-key":c.key||""}}
async function api(path,body){const r=await fetch(path,{method:body?"POST":"GET",headers:headers(),body:body?JSON.stringify(body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||("HTTP "+r.status));return d}
function needCfg(){const c=cfg();if(!c.base||!c.key||!c.model||!c.confirmed){toast("请先在「模型设置」填写并确认你自己的模型接口");$("#settings").showModal();return true}return false}

/* 导航 */
$$("#nav button").forEach(b=>b.onclick=()=>{$$("#nav button").forEach(x=>x.classList.toggle("on",x===b));$$(".view").forEach(v=>v.classList.toggle("on",v.id==="view-"+b.dataset.view))});
function go(view){document.querySelector(`#nav [data-view="${view}"]`).click()}

/* 舞台：半圆5帧(0/45/90/135/180)+镜像补全(225/270/315) */
const FRAMES=[0,45,90,135,180];
function frameFor(a){a=((a%360)+360)%360;const all=[...FRAMES,225,270,315];let best=all[0];for(const f of all)if(Math.abs(f-a)<Math.abs(best-a))best=f;return best}
function renderAngle(){const f=frameFor(angle),mirror=f>180,src=mirror?360-f:f;
  $("#figure").style.transform=`rotateY(${(src-90)*0.55}deg) scaleX(${mirror?-1:1})`;
  $("#angle").textContent=Math.round(((angle%360)+360)%360)+"°";
  $("#frameNote").textContent=mirror?`${f}° 镜像补全（源帧 ${src}°）`:`${f}° 关键帧`;
  $("#angleRange").value=((angle%360)+360)%360;
  $$(".hotspot").forEach(h=>h.style.display=(f>135&&f<225&&h.dataset.part==="脸")?"none":"");}
let dragging=false,lastX=0,velocity=0;
const wrap=$("#figureWrap");
wrap.addEventListener("pointerdown",e=>{if(e.target.closest(".hotspot"))return;dragging=true;lastX=e.clientX;wrap.setPointerCapture(e.pointerId)});
wrap.addEventListener("pointermove",e=>{if(!dragging)return;const dx=e.clientX-lastX;lastX=e.clientX;velocity=dx;angle+=dx*0.6;renderAngle()});
wrap.addEventListener("pointerup",()=>{dragging=false;const decay=()=>{if(Math.abs(velocity)<0.2)return;angle+=velocity*0.6;velocity*=0.92;renderAngle();requestAnimationFrame(decay)};decay()});
$("#angleRange").oninput=e=>{angle=+e.target.value;renderAngle()};
$("#autoRotate").onclick=()=>{if(autoTimer){clearInterval(autoTimer);autoTimer=null;$("#autoRotate").textContent="自动旋转"}else{autoTimer=setInterval(()=>{angle+=2;renderAngle()},40);$("#autoRotate").textContent="暂停旋转"}};
$$(".console [data-pose]").forEach(b=>b.onclick=()=>{const map={"入场":0,"定点":0,"挥手":45,"转身":180,"收尾":315};angle=map[b.dataset.pose];renderAngle();toast("登场模式："+b.dataset.pose)});
$("#snapshot").onclick=()=>toast("快照已记录当前角度 "+$("#angle").textContent+"（静态版不生成图片文件）");
$("#applyLook").onclick=()=>{if(!recipe.length)return toast("先在造型抽屉点选配方");$("#lookName").textContent="组装造型";$("#lookRecipe").textContent=recipe.map(r=>r.name).join(" + ");toast("造型已应用到舞台预览；生成定妆帧需配置模型后调用生成接口")};

/* 造型抽屉 */
const PART_CAT={"脸":"妆容","发型":"发型","服装":"服装","鞋包":"配饰"};
$$(".hotspot").forEach(h=>h.onclick=()=>{drawerCat=PART_CAT[h.dataset.part];renderDrawer();$("#drawer").classList.add("open")});
$("#closeDrawer").onclick=()=>$("#drawer").classList.remove("open");
function renderDrawer(){const cats=[...new Set(refs.map(r=>r.category))];
  $("#drawerTabs").innerHTML=cats.map(c=>`<button class="${c===drawerCat?"on":""}" data-c="${c}">${c}</button>`).join("");
  $$("#drawerTabs button").forEach(b=>b.onclick=()=>{drawerCat=b.dataset.c;renderDrawer()});
  $("#drawerGrid").innerHTML=refs.filter(r=>r.category===drawerCat).map(refCard).join("");
  bindRefCards("#drawerGrid");}
function refCard(r){return `<article class="ref-card" data-id="${r.id}"><div class="ref-thumb">${r.name[0]}</div><b>${r.name}</b><small>${r.category} · ${r.status}</small></article>`}
function bindRefCards(scope){$$(scope+" .ref-card").forEach(c=>c.onclick=()=>{const r=refs.find(x=>x.id===c.dataset.id);if(!recipe.find(x=>x.id===r.id))recipe.push(r);$("#lookRecipe").textContent=recipe.map(x=>x.name).join(" + ");toast("已加入配方："+r.name)})}

/* 艺人部 */
function renderArtists(){const q=$("#artistSearch").value.trim(),t=$("#trackFilter").value;
  $("#artistGrid").innerHTML=roster.filter(s=>(!t||s.track===t)&&(!q||JSON.stringify(s).includes(q))).map(s=>`
  <article class="artist-card" data-id="${s.id}"><div class="cover"><span>${s.name[0]}</span><small>待定妆 · 档案袋</small></div>
  <div class="body"><h3>${s.name}</h3><p>${s.track} · ${s.gender} · ${s.age}<br>${s.temperament} · ${s.mark}<br>${s.persona}</p></div></article>`).join("");
  $$(".artist-card").forEach(c=>c.onclick=()=>{selectStar(roster.find(s=>s.id==c.dataset.id));go("stage")});}
function selectStar(s){current=s;$("#starName").textContent=s.name;$("#figureInitial").textContent=s.name[0];
  $("#starMeta").textContent=`${s.track} · ${s.gender} · ${s.age} · 主色 ${s.color}`;
  $("#starPersona").textContent=`${s.temperament} · ${s.mark}。${s.persona}。声音：${s.voice}。适合：${s.gigs}`;}
$("#artistSearch").oninput=renderArtists;$("#trackFilter").onchange=renderArtists;

/* 参考资产库 */
function renderRefs(){const cats=["全部",...new Set(refs.map(r=>r.category))];
  $("#refCats").innerHTML=cats.map(c=>`<button class="${c===refCat?"on":""}" data-c="${c}">${c}${c==="全部"?"":" "+refs.filter(r=>r.category===c).length}</button>`).join("");
  $$("#refCats button").forEach(b=>b.onclick=()=>{refCat=b.dataset.c;renderRefs()});
  const q=$("#refSearch").value.trim();
  $("#refGrid").innerHTML=refs.filter(r=>(refCat==="全部"||r.category===refCat)&&(!q||r.name.includes(q)||r.category.includes(q))).map(refCard).join("");
  bindRefCards("#refGrid");}
$("#refSearch").oninput=renderRefs;

/* 通告（示例） */
const GIGS=[["都市逆袭短剧女主","短剧 · 30集","示例"],["雾蓝高定红毯代言","广告 · TVC","示例"],["虚拟歌手单曲MV","音乐 · MV","示例"],["直播间美妆专场","直播带货","示例"],["古装仙侠女二","古装短剧","示例"],["游戏NPC联名皮肤","游戏IP","示例"]];
$("#gigGrid").innerHTML=GIGS.map(g=>`<article class="gig"><small>${g[2]}通告</small><br><b>${g[0]}</b><p>${g[1]}</p><button class="gold" onclick="toast('示例通告：已记录意向，正式派单需经纪确认')">接单意向</button></article>`).join("");

/* AI：星探台 / 品控（真实调用 BYOK，无配置不冒充） */
$("#scoutGen").onclick=async()=>{if(needCfg())return;$("#scoutOut").textContent="生成中…";
  try{const d=await api("/api/chat",{model:cfg().model,messages:[{role:"system",content:"你是虚拟明星经纪公司的星探。生成3位纯虚构候选人，含艺名、气质、标志特征、声音、人格、适合通告。不与真人明星重名神似。"},{role:"user",content:`赛道：${$("#scoutTrack").value}\n小传：${$("#scoutBrief").value}`}]});
  $("#scoutOut").textContent=d.text||JSON.stringify(d)}catch(e){$("#scoutOut").textContent="调用失败："+e.message}};
$("#qcRun").onclick=async()=>{if(needCfg())return;if(!current)return toast("先选一位明星");$("#qcOut").textContent="体检中…";
  try{const d=await api("/api/generate",{model:cfg().model,prompt:`对虚拟明星档案做六维一致性体检并给修复建议，不要编造已测分数，标注为档案评估：${JSON.stringify(current)}`});
  $("#qcOut").textContent=d.text||JSON.stringify(d)}catch(e){$("#qcOut").textContent="调用失败："+e.message}};

/* 设置 */
$("#openSettings").onclick=()=>{const c=cfg();$("#cfgBase").value=c.base||"";$("#cfgKey").value=c.key||"";$("#cfgModel").value=c.model||"";$("#cfgConfirm").checked=!!c.confirmed;$("#settings").showModal()};
$("#saveCfg").onclick=()=>{localStorage.setItem("vsa-cfg",JSON.stringify({base:$("#cfgBase").value.trim(),key:$("#cfgKey").value.trim(),model:$("#cfgModel").value.trim(),confirmed:$("#cfgConfirm").checked}));$("#cfgMsg").textContent="已保存到本浏览器。";toast("模型设置已保存")};
$("#testConn").onclick=async()=>{$("#saveCfg").click();if(needCfg())return;$("#cfgMsg").textContent="测试中…";
  try{const d=await api("/api/models");$("#cfgMsg").textContent="连接成功，可用模型："+(d.models||[]).slice(0,8).join(", ")}catch(e){$("#cfgMsg").textContent="连接失败："+e.message}};

(async()=>{[roster,refs]=await Promise.all([fetch("data/roster.json").then(r=>r.json()),fetch("data/reference.json").then(r=>r.json())]);
  const tracks=[...new Set(roster.map(s=>s.track))];
  $("#trackFilter").innerHTML='<option value="">全部赛道</option>'+tracks.map(t=>`<option>${t}</option>`).join("");
  $("#scoutTrack").innerHTML=tracks.map(t=>`<option>${t}</option>`).join("");
  selectStar(roster[0]);renderArtists();renderRefs();renderDrawer();renderAngle();})();
