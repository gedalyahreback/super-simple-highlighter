/* HigherLight — GPL-3.0-or-later */
(()=>{
if(globalThis.__higherlightActive)return;
globalThis.__higherlightActive=true;
const H=globalThis.HigherLight,PREFIX="hl:record:";
const wrapperAttr="data-higherlight-segment";
const ownWrappers=new Set(),nativeNames=new Set();
let lastRender={resolved:0,unresolved:0,segments:0,error:null};
let sheet=null,identity=null,timer=null,running=false,dirty=false,noticeHost=null;
let lastPaint=null,paintedIds=new Set(),contextSelection=null;
let stopped=false;
const lifecycle=new AbortController();
function alive(){try{return !stopped&&!!chrome.runtime.id}catch{return false}}
function stop(){
  if(stopped)return;stopped=true;globalThis.__higherlightActive=false;dirty=false;
  if(timer!==null){clearTimeout(timer);timer=null}
  clearTimeout(noticeTimer);observer.disconnect();lifecycle.abort();closePalette();noticeHost?.remove();
  try{clearRender()}catch{}
  if(sheet){try{document.adoptedStyleSheets=document.adoptedStyleSheets.filter(x=>x!==sheet)}catch{}sheet=null}
  try{chrome.runtime.onMessage.removeListener(onMessage)}catch{}
  try{chrome.storage.onChanged.removeListener(onStorageChanged)}catch{}
}
function active(){if(alive())return true;stop();return false}
function invalidated(e){if(!alive()||/extension context invalidated/i.test(String(e?.message||e))){stop();return true}return false}
async function guarded(task){if(!active())return {ok:false,error:"Refresh this tab after updating HigherLight."};try{return await task()}catch(e){return {ok:false,error:invalidated(e)?"Refresh this tab after updating HigherLight.":String(e.message||e)}}}

const excluded="script,style,noscript,template,textarea,input,select,option,button,[contenteditable]:not([contenteditable='false']),[role='textbox'],[data-higherlight-ui]";
function index(){
  const root=document.body;if(!root)return {nodes:[],text:""};
  const nodes=[],parts=[];let offset=0;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.length&&n.parentElement&&!n.parentElement.closest(excluded)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT});
  while(walker.nextNode()){const node=walker.currentNode;nodes.push({node,start:offset,end:offset+node.length});parts.push(node.data);offset+=node.length}
  return {nodes,text:parts.join("")};
}
function selection(){
  const s=window.getSelection();if(!s||s.isCollapsed||s.rangeCount!==1)return null;
  const r=s.getRangeAt(0);
  if(!document.body?.contains(r.commonAncestorContainer)||r.commonAncestorContainer.getRootNode()!==document)return null;
  const {nodes,text}=index();let start=null,end=null;
  for(const n of nodes){
    if(!r.intersectsNode(n.node))continue;
    const from=r.startContainer===n.node?r.startOffset:0;
    const to=r.endContainer===n.node?r.endOffset:n.node.length;
    if(to<=from)continue;
    if(r.comparePoint(n.node,from)!==0||r.comparePoint(n.node,to)!==0)continue;
    if(start===null)start=n.start+from;end=n.start+to;
  }
  if(start===null||end<=start)return null;
  const a=H.anchor(text,start,end);
  if(!a||!a.exact.trim()||a.exact.replace(/\s+/g," ").trim()!==r.toString().replace(/\s+/g," ").trim())return null;
  return a;
}
async function getIdentity(){
  const r=await chrome.runtime.sendMessage({type:"identity"});
  return r?.ok?r.value:null;
}
function clearRender(){
  lastPaint=null;paintedIds.clear();
  if(globalThis.CSS?.highlights)for(const name of nativeNames)CSS.highlights.delete(name);
  nativeNames.clear();if(sheet){try{sheet.replaceSync("")}catch{}}
  for(const el of ownWrappers){if(el.isConnected)el.replaceWith(...el.childNodes)}
  ownWrappers.clear();
}
function darkPage(){
  const color=getComputedStyle(document.body).backgroundColor;
  const m=color.match(/[\d.]+/g)?.map(Number);
  if(m&&m.length>=3&&(m.length===3||m[3]>.5))return .2126*m[0]+.7152*m[1]+.0722*m[2]<128;
  return matchMedia("(prefers-color-scheme: dark)").matches;
}
function pieces(nodes,start,end){
  return nodes.filter(n=>n.end>start&&n.start<end).map(n=>({node:n.node,from:Math.max(0,start-n.start),to:Math.min(n.node.length,end-n.start)}));
}
function decoration(a){return [a.underline?"underline":"",a.strike?"line-through":""].filter(Boolean).join(" ")}
function wrap(piece,a){
  let node=piece.node;
  if(piece.to<node.length)node.splitText(piece.to);
  if(piece.from>0)node=node.splitText(piece.from);
  const el=document.createElement("span");el.setAttribute(wrapperAttr,"");
  if(a.background){el.style.setProperty("background-color",a.background,"important");el.style.setProperty("color",a.foreground,"important")}
  if(a.bold)el.style.setProperty("font-weight","700","important");if(a.italic)el.style.setProperty("font-style","italic","important");
  if(decoration(a))el.style.setProperty("text-decoration-line",decoration(a),"important");
  node.replaceWith(el);el.append(node);ownWrappers.add(el);
}
function nativeAvailable(){
  if(!globalThis.CSS?.highlights||!globalThis.Highlight||!globalThis.CSSStyleSheet||!document.adoptedStyleSheets)return false;
  if(!sheet){try{sheet=new CSSStyleSheet();document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet]}catch{return false}}
  return true;
}
function plan(ix,all,idn){
  const saved=Object.entries(all).filter(([k,r])=>k.startsWith(PREFIX)&&r&&!r.deleted&&r.key===idn.key);
  const records=saved.map(([,r])=>{const p=H.resolve(ix.text,r.anchor);return p?{...r,...p}:null}).filter(Boolean);
  const mode=all["hl:blend"]||"pigment",dark=darkPage();
  const segments=H.segments(records).map(s=>({...s,appearance:H.appearance(s.records,mode,dark)}));
  return {saved,records,segments};
}
function paintSignature(ix,segments){
  return segments.flatMap(s=>pieces(ix.nodes,s.start,s.end).map(p=>({node:p.node,from:p.from,to:p.to,style:JSON.stringify(s.appearance)})));
}
function samePaint(a,b){
  return !!a&&a.length===b.length&&a.every((p,i)=>p.node===b[i].node&&p.from===b[i].from&&p.to===b[i].to&&p.style===b[i].style);
}
function ownUI(n){return n.nodeType===1&&n.hasAttribute("data-higherlight-ui")}
const observer=new MutationObserver(mutations=>{
  if(mutations.some(m=>m.type!=="childList"||[...m.addedNodes,...m.removedNodes].some(n=>!ownUI(n))))schedule();
});
function observe(){if(active()&&document.body)observer.observe(document.body,{subtree:true,childList:true,characterData:true})}
// Throttle, rather than debounce: a busy webpage must not starve rendering.
function schedule(){
  if(!active())return;
  dirty=true;
  if(timer!==null||running)return;
  timer=setTimeout(()=>{timer=null;void render()},120);
}
async function render(){
  if(!active())return;
  if(running){dirty=true;return}
  if(timer!==null){clearTimeout(timer);timer=null}
  if(!document.body)return;
  if(!window.getSelection()?.isCollapsed&&window.getSelection()?.rangeCount){dirty=true;return}
  running=true;dirty=false;
  try{
    identity=await getIdentity();
    if(!active())return;
    const all=await chrome.storage.local.get(null);
    if(!active())return;
    if(!window.getSelection()?.isCollapsed&&window.getSelection()?.rangeCount){dirty=true;return}
    lastRender={resolved:0,unresolved:0,segments:0,error:null};
    if(!identity){observer.disconnect();clearRender();lastRender.error="Ambiguous or inaccessible document identity";return;}
    let ix=index(),current=plan(ix,all,identity);
    const signature=paintSignature(ix,current.segments);
    const intact=[...ownWrappers].every(el=>el.isConnected)&&[...nativeNames].every(name=>CSS.highlights.has(name));
    if(intact&&samePaint(lastPaint,signature)){
      paintedIds=new Set(current.records.map(r=>r.id));
      lastRender.resolved=current.records.length;lastRender.unresolved=current.saved.length-current.records.length;lastRender.segments=current.segments.length;
      return;
    }
    observer.disconnect();clearRender();
    ix=index();current=plan(ix,all,identity);
    const {saved,records,segments}=current;
    lastRender.resolved=records.length;lastRender.unresolved=saved.length-records.length;lastRender.segments=segments.length;
    const useNative=nativeAvailable();
    // Reverse offsets so splitting a node cannot invalidate earlier pieces.
    for(const s of [...segments].reverse()){
      const a=s.appearance;if(useNative&&!a.bold&&!a.italic)continue;
      for(const piece of pieces(ix.nodes,s.start,s.end).reverse())wrap(piece,a);
    }
    if(useNative){
      ix=index();const rules=[];let i=0;
      for(const s of segments){
        const a=s.appearance;if(a.bold||a.italic)continue;
        const name="higherlight-v1-"+i++,ranges=pieces(ix.nodes,s.start,s.end).map(p=>{const r=new Range();r.setStart(p.node,p.from);r.setEnd(p.node,p.to);return r});
        if(!ranges.length)continue;
        CSS.highlights.set(name,new Highlight(...ranges));nativeNames.add(name);
        const css=[a.background?"background-color:"+a.background+";color:"+a.foreground:"",decoration(a)?"text-decoration-line:"+decoration(a):""].filter(Boolean).join(";");
        if(css)rules.push("::highlight("+name+"){"+css+"}");
      }
      sheet.replaceSync(rules.join("\n"));
    }
    lastPaint=paintSignature(index(),segments);paintedIds=new Set(records.map(r=>r.id));
  }catch(e){if(!invalidated(e)){lastPaint=null;paintedIds.clear();lastRender.error=String(e.message||e);console.warn("HigherLight render:",e)}}finally{running=false;if(active()){observe();if(dirty&&window.getSelection()?.isCollapsed)schedule()}}
}
function notice(text){
  if(!active()||!document.body)return;
  showNotice(text);
}
let noticeRoot=null,noticeTimer;
function showNotice(text){
  // Use a separate shadow host rather than exposing selected text to the page.
  if(noticeHost)noticeHost.remove();
  noticeHost=document.createElement("div");noticeHost.setAttribute("data-higherlight-ui","");
  Object.assign(noticeHost.style,{position:"fixed",bottom:"16px",right:"16px",zIndex:"2147483647",maxWidth:"320px",pointerEvents:"none"});
  noticeRoot=noticeHost.attachShadow({mode:"closed"});
  const el=document.createElement("div");el.textContent=text;Object.assign(el.style,{font:"14px system-ui",padding:"10px 14px",background:"#262238",color:"#fff",borderRadius:"8px",boxShadow:"0 2px 10px #0004"});noticeRoot.append(el);document.body.append(noticeHost);
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>noticeHost?.remove(),3500);
}
const normalizeText=t=>String(t??"").replace(/\s+/g," ").trim();
function selectionSnapshot(expectedText){
  const a=selection(),live=window.getSelection();
  const matches=(anchor,visible)=>expectedText===undefined||[anchor.exact,visible].some(t=>normalizeText(t)===normalizeText(expectedText));
  if(a&&matches(a,live.toString()))return {anchor:a,visible:live.toString(),rect:live.getRangeAt(0).getBoundingClientRect(),url:location.href};
  if(expectedText!==undefined&&contextSelection&&contextSelection.url===location.href&&Date.now()-contextSelection.at<60000&&matches(contextSelection.anchor,contextSelection.visible))return contextSelection;
  // A freshly injected content script may not have seen the context-menu event.
  // Recover only an unambiguous exact quote in the explicitly targeted frame.
  if(!a&&typeof expectedText==="string"&&expectedText.trim()){
    const ix=index(),quote=expectedText.trim(),start=ix.text.indexOf(quote);
    if(start>=0&&ix.text.indexOf(quote,start+1)===-1){
      const anchor=H.anchor(ix.text,start,start+quote.length),parts=pieces(ix.nodes,start,start+quote.length);
      if(anchor&&parts.length){
        const range=new Range(),first=parts[0],last=parts[parts.length-1];
        range.setStart(first.node,first.from);range.setEnd(last.node,last.to);
        return {anchor,visible:quote,rect:range.getBoundingClientRect(),url:location.href};
      }
    }
  }
  return null;
}
document.addEventListener("contextmenu",e=>{
  if(!e.isTrusted||!active())return;
  const snapshot=selectionSnapshot();contextSelection=snapshot?{...snapshot,at:Date.now()}:null;
},{capture:true,signal:lifecycle.signal});
function annotationId(){return typeof crypto.randomUUID==="function"?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("")}
async function apply(style,captured=null,expectedText){
  const snapshot=captured||selectionSnapshot(expectedText);
  const a=snapshot?.anchor;if(!a)return {ok:false,error:"Select non-editable webpage text first."};
  const idn=await getIdentity();if(!idn)return {ok:false,error:"This embedded document cannot be identified uniquely."};
  if(snapshot.url!==location.href||(snapshot.key&&snapshot.key!==idn.key))return {ok:false,error:"The page has changed. Select the text again."};
  if(!H.resolve(index().text,a))return {ok:false,error:"The selected passage cannot be distinguished from repeated text. Select a longer passage."};
  const normalized=H.style(style);
  if(!normalized.color&&!H.flags.some(f=>normalized[f]))return {ok:false,error:"Choose a color or formatting option."};
  const id=annotationId();
  const r={id,key:idn.key,pageUrl:idn.pageUrl,framePath:idn.framePath,anchor:a,style:normalized,createdAt:Date.now(),deleted:false,schema:1};
  await chrome.storage.local.set({[PREFIX+id]:r});
  if(!active())return {ok:true,id,rendered:false,error:"Refresh this tab after updating HigherLight."};
  contextSelection=null;
  const s=window.getSelection();if(s&&!s.isCollapsed&&normalizeText(s.toString())===normalizeText(snapshot.visible||a.exact))s.removeAllRanges();
  // Paint immediately on an explicit user action; do not wait for DOM quiescence.
  await render();
  for(let i=0;i<10&&active()&&!paintedIds.has(id);i++){
    if(lastRender.error)break;
    if(!running&&window.getSelection()?.isCollapsed)await render();
    if(!paintedIds.has(id))await new Promise(r=>setTimeout(r,40));
  }
  if(!paintedIds.has(id))schedule();
  const rendered=paintedIds.has(id);
  notice(rendered?"HigherLight applied":lastRender.error?"Saved, but rendering failed: "+lastRender.error:"Saved; rendering pending.");
  return {ok:true,id,rendered,error:rendered?null:lastRender.error};
}
// Chrome native context menus cannot render arbitrary per-item color swatches.
// Display the palette in the originating document, anchored to the saved selection.
let paletteHost=null,paletteCleanup=null;
function closePalette(){
  if(paletteCleanup)paletteCleanup();
  paletteCleanup=null;
  paletteHost?.remove();paletteHost=null;
}
const colorNames=["Yellow","Amber","Orange","Coral","Rose","Pink","Lavender","Violet","Periwinkle","Sky blue","Cyan","Turquoise","Emerald","Light green","Lime","Pale lime","Peach","Tan","Blue gray","Gray","White","Slate","Charcoal","Near black"];
async function openPalette(expectedText){
  closePalette();
  const snapshot=selectionSnapshot(expectedText);
  if(!snapshot)return {ok:false,error:"Select non-editable webpage text first."};
  const {anchor:a,rect,url}=snapshot,idn=await getIdentity();
  if(!active())return {ok:false,error:"Refresh this tab after updating HigherLight."};
  if(!idn||url!==location.href||!H.resolve(index().text,a))return {ok:false,error:"The selected passage is no longer available or this frame is ambiguous."};
  const captured={...snapshot,key:idn.key};
  const host=document.createElement("div");paletteHost=host;
  host.setAttribute("data-higherlight-ui","palette");
  Object.assign(host.style,{all:"initial",position:"fixed",display:"block",zIndex:"2147483647",margin:"0",padding:"0",border:"0",visibility:"hidden",left:"0",top:"0"});
  const root=host.attachShadow({mode:"open"});
  const css=document.createElement("style");
  css.textContent=":host{color-scheme:light dark}.panel{box-sizing:border-box;width:min(258px,calc(100vw - 12px));max-height:calc(100vh - 12px);overflow:auto;background:#242428;color:#fff;border:1px solid #666;border-radius:10px;box-shadow:0 5px 24px #0007;padding:10px;font:13px system-ui,sans-serif;direction:ltr}.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:8px;font-weight:600}.close{border:0;background:transparent;color:inherit;font-size:20px;line-height:20px;padding:0 4px;cursor:pointer}.grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}.swatch{box-sizing:border-box;display:block;width:100%;aspect-ratio:1;border:1px solid #999;border-radius:5px;cursor:pointer;padding:0}.swatch:hover,.swatch:focus-visible{outline:2px solid white;outline-offset:1px}.close:focus-visible{outline:2px solid white}";
  const panel=document.createElement("div");panel.className="panel";panel.setAttribute("role","dialog");panel.setAttribute("aria-label","HigherLight color palette");
  const header=document.createElement("div");header.className="head";
  const title=document.createElement("span");title.textContent="Highlight color";
  const dismiss=document.createElement("button");dismiss.className="close";dismiss.type="button";dismiss.textContent="×";dismiss.setAttribute("aria-label","Close color palette");dismiss.addEventListener("click",closePalette);
  header.append(title,dismiss);
  const grid=document.createElement("div");grid.className="grid";
  let busy=false;
  for(const [i,color] of H.palette.entries()){
    const b=document.createElement("button");b.type="button";b.className="swatch";b.style.backgroundColor=color;
    b.setAttribute("aria-label",colorNames[i]||"Color "+(i+1));b.title=colorNames[i]||"Color "+(i+1);
    // Keep the saved selection intact on pointer interaction; keyboard access is still available.
    b.addEventListener("pointerdown",e=>e.preventDefault());
    b.addEventListener("click",async e=>{
      if(!e.isTrusted||busy||paletteHost!==host)return;
      busy=true;closePalette();
      const result=await guarded(()=>apply({...H.defaults,color},captured));if(!result?.ok)notice(result?.error||"Could not apply the color.");
    });
    grid.append(b);
  }
  panel.append(header,grid);try{const styleSheet=new CSSStyleSheet();styleSheet.replaceSync(css.textContent);root.adoptedStyleSheets=[styleSheet];root.append(panel)}catch{root.append(css,panel)}document.body.append(host);
  const bounds=host.getBoundingClientRect(),gap=6;
  const left=Math.max(gap,Math.min(rect.left,innerWidth-bounds.width-gap));
  const below=rect.bottom+gap,above=rect.top-bounds.height-gap;
  const top=Math.max(gap,Math.min(below+bounds.height<=innerHeight?below:above>=gap?above:below,innerHeight-bounds.height-gap));
  Object.assign(host.style,{left:left+"px",top:top+"px",visibility:"visible"});
  const outside=e=>{if(!e.composedPath().includes(host))closePalette()};
  const escape=e=>{if(e.key==="Escape"){e.preventDefault();closePalette()}};
  const onScroll=e=>{if(!e.composedPath().includes(host))closePalette()};
  document.addEventListener("pointerdown",outside,true);
  document.addEventListener("keydown",escape,true);
  document.addEventListener("scroll",onScroll,true);
  addEventListener("resize",closePalette);
  addEventListener("pagehide",closePalette);
  paletteCleanup=()=>{
    document.removeEventListener("pointerdown",outside,true);
    document.removeEventListener("keydown",escape,true);
    document.removeEventListener("scroll",onScroll,true);
    removeEventListener("resize",closePalette);
    removeEventListener("pagehide",closePalette);
  };
  // A focusable dialog supports keyboard navigation without relying on a live DOM selection.
  grid.firstElementChild?.focus({preventScroll:true});
  return {ok:true};
}

function onMessage(m,sender,reply){
  if(!active()||sender.id!==chrome.runtime.id)return;
  if(m.type==="ping"){reply({ok:true});return;}
  if(m.type==="diagnostics"){reply({...lastRender,native:nativeNames.size,wrappers:ownWrappers.size,running,dirty});return;}
  if(m.type==="selection"){reply({selected:!!selection(),focused:document.hasFocus()});return;}
  if(m.type==="open-palette"){guarded(()=>openPalette(m.selectionText)).then(reply);return true;}
  if(m.type==="apply"){closePalette();guarded(()=>apply(m.style,null,m.selectionText)).then(reply);return true;}
  if(m.type==="refresh"){schedule();reply({ok:true});return}
  if(m.type==="notice"){notice(m.text);reply({ok:true});}
}
function onStorageChanged(changes,area){if(active()&&area==="local"&&Object.keys(changes).some(k=>k.startsWith(PREFIX)||k==="hl:blend"))schedule()}
chrome.runtime.onMessage.addListener(onMessage);
chrome.storage.onChanged.addListener(onStorageChanged);
const opts={signal:lifecycle.signal};
document.addEventListener("selectionchange",()=>{if(active()&&dirty&&window.getSelection()?.isCollapsed)schedule()},opts);
addEventListener("popstate",()=>{closePalette();schedule()},opts);addEventListener("hashchange",()=>{closePalette();schedule()},opts);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change",schedule,opts);
observe();schedule();
})();
