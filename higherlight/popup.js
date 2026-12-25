/* HigherLight — GPL-3.0-or-later */
const H=globalThis.HigherLight,$=id=>document.getElementById(id),PREFIX="hl:record:";
let style={...H.defaults},recents=[],tab,records=[],saveTimer;
function status(s){$("status").textContent=s}
function preview(){
  const s=H.style(style),a=H.appearance([{id:"preview",style:s}]);
  const sample=$("sample");sample.style.backgroundColor=a.background||"transparent";sample.style.color=a.foreground||"inherit";sample.style.fontWeight=s.bold?"700":"normal";sample.style.fontStyle=s.italic?"italic":"normal";sample.style.textDecorationLine=[s.underline?"underline":"",s.strike?"line-through":""].filter(Boolean).join(" ")||"none";
  $("noColor").checked=!s.color;$("alpha").value=Math.round(s.alpha*100);$("alphaValue").textContent=$("alpha").value+"%";
  if(s.color){$("color").value=s.color;$("hex").value=s.color;}
  for(const b of document.querySelectorAll("[data-color]"))b.classList.toggle("active",b.dataset.color===s.color);
  for(const b of document.querySelectorAll("[data-flag]"))b.setAttribute("aria-pressed",String(s[b.dataset.flag]));
}
function changed(){preview();clearTimeout(saveTimer);saveTimer=setTimeout(()=>chrome.storage.local.set({"hl:style":H.style(style)}).catch(e=>status(e.message)),80)}
function setColor(c){style.color=c;changed()}
function swatches(el,colors){el.replaceChildren();for(const c of colors){const b=document.createElement("button");b.className="swatch";b.dataset.color=c;b.style.backgroundColor=c;b.title=c;b.setAttribute("aria-label",c);b.addEventListener("click",()=>setColor(c));el.append(b)}}
const labels={bold:"B",italic:"I",underline:"U",strike:"S"};
for(const f of H.flags){const b=document.createElement("button");b.dataset.flag=f;b.textContent=labels[f];b.title=f==="strike"?"Strikethrough":f;b.setAttribute("aria-label",b.title);if(f==="bold")b.style.fontWeight="bold";if(f==="italic")b.style.fontStyle="italic";if(f==="underline")b.style.textDecoration="underline";if(f==="strike")b.style.textDecoration="line-through";b.addEventListener("click",()=>{style[f]=!style[f];changed()});$("flags").append(b)}
$("color").addEventListener("input",e=>setColor(e.target.value.toUpperCase()));
$("hex").addEventListener("change",e=>{if(H.hex(e.target.value))setColor(e.target.value.toUpperCase());else{status("Enter a six-digit HEX color.");preview()}});
$("noColor").addEventListener("change",e=>setColor(e.target.checked?null:$("color").value.toUpperCase()));
$("alpha").addEventListener("input",e=>{style.alpha=Number(e.target.value)/100;changed()});
$("blend").addEventListener("change",e=>chrome.storage.local.set({"hl:blend":e.target.value}).catch(err=>status(err.message)));
async function remember(){
  const s=H.style(style);
  if(s.color)recents=[s.color,...recents.filter(c=>c!==s.color)].slice(0,12);
  await chrome.storage.local.set({"hl:style":s,"hl:recents":recents});swatches($("recents"),recents);preview();
}
async function loadRecords(){
  const all=await chrome.storage.local.get(null);records=Object.entries(all).filter(([k,r])=>k.startsWith(PREFIX)&&r?.pageUrl===tab?.url).map(([,r])=>r).sort((a,b)=>b.createdAt-a.createdAt);
  $("records").replaceChildren();
  const active=records.filter(r=>!r.deleted);
  $("undo").disabled=!records.some(r=>r.deleted);
  if(!active.length){$("records").textContent="No annotations saved for this page.";return}
  for(const r of active){
    const el=document.createElement("div");el.className="record";const p=document.createElement("p");p.textContent=r.anchor.exact.slice(0,220);const a=H.appearance([r]);p.style.backgroundColor=a.background||"transparent";p.style.color=a.foreground||"inherit";p.style.fontWeight=a.bold?"bold":"normal";p.style.fontStyle=a.italic?"italic":"normal";p.style.textDecorationLine=[a.underline?"underline":"",a.strike?"line-through":""].filter(Boolean).join(" ")||"none";
    const info=document.createElement("small");info.textContent=r.framePath?.length?"Embedded frame":"Main page";el.append(p,info);const row=document.createElement("div");row.className="row";
    for(const [label,fn] of [["Load style",()=>{style={...r.style};changed();status("Style loaded. Use Update to change this annotation.")}],["Update",async()=>{const s=H.style(style);if(!s.color&&!H.flags.some(f=>s[f]))throw Error("Choose color or formatting, or remove the annotation.");await chrome.storage.local.set({[PREFIX+r.id]:{...r,style:s,updatedAt:Date.now()}});await remember();status("Annotation updated.")}],["Remove",async()=>{await chrome.storage.local.set({[PREFIX+r.id]:{...r,deleted:true,deletedAt:Date.now()}});status("Annotation removed. Undo is available.")}]]){
      const b=document.createElement("button");b.textContent=label;b.addEventListener("click",()=>Promise.resolve().then(fn).catch(e=>status(e.message)));row.append(b);
    }el.append(row);$("records").append(el);
  }
}
$("undo").addEventListener("click",async()=>{try{const r=records.filter(r=>r.deleted).sort((a,b)=>b.deletedAt-a.deletedAt)[0];if(r)await chrome.storage.local.set({[PREFIX+r.id]:{...r,deleted:false,updatedAt:Date.now()}});status("Annotation restored.")}catch(e){status(e.message)}});
$("apply").addEventListener("click",async()=>{try{await remember();const r=await chrome.runtime.sendMessage({type:"popup-apply",tabId:tab.id,style:H.style(style)});status(r?.ok?(r.rendered?"Annotation applied.":r.error?"Saved, but rendering failed: "+r.error:"Saved; rendering pending."):r?.error||"Could not apply the style.")}catch(e){status(e.message)}});
chrome.storage.onChanged.addListener((c,a)=>{if(a==="local"&&Object.keys(c).some(k=>k.startsWith(PREFIX)))loadRecords().catch(e=>status(e.message))});
(async()=>{const all=await chrome.storage.local.get(["hl:style","hl:blend","hl:recents"]);style=all["hl:style"]||{...H.defaults};recents=(all["hl:recents"]||[]).filter(H.hex);$("blend").value=all["hl:blend"]||"pigment";swatches($("palette"),H.palette);swatches($("recents"),recents);preview();[tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.url){status("This tab cannot be annotated.");return}await loadRecords()})().catch(e=>status(e.message));
$("version").textContent=chrome.runtime.getManifest().version;
const showUpdate=async()=>{$("updateStatus").textContent=Updater.describe((await chrome.storage.local.get(Updater.KEY))[Updater.KEY])};
chrome.storage.onChanged.addListener((c,a)=>{if(a==="local"&&c[Updater.KEY])void showUpdate()});void showUpdate();
$("updateNow").addEventListener("click",async()=>{$("updateNow").disabled=true;$("updateStatus").textContent="Checking…";try{await chrome.runtime.sendMessage({type:"update-now"})}catch(e){status(e.message)}finally{$("updateNow").disabled=false;await showUpdate()}});
