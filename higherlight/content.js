/* HigherLight — GPL-3.0-or-later */
(()=>{
const H=globalThis.HigherLight,PREFIX="hl:record:";
const wrapperAttr="data-higherlight-segment";
const ownWrappers=new Set(),nativeNames=new Set();
let lastRender={resolved:0,unresolved:0,segments:0,error:null};
let sheet=null,identity=null,timer=null,running=false,dirty=false,noticeHost=null;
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
  if(!a||!a.exact.trim()||a.exact!==r.toString())return null;
  return a;
}
async function getIdentity(){
  const r=await chrome.runtime.sendMessage({type:"identity"});
  return r?.ok?r.value:null;
}
function clearRender(){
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
  if(a.background){el.style.backgroundColor=a.background;el.style.color=a.foreground}
  if(a.bold)el.style.fontWeight="700";if(a.italic)el.style.fontStyle="italic";
  if(decoration(a))el.style.textDecorationLine=decoration(a);
  node.replaceWith(el);el.append(node);ownWrappers.add(el);
}
function nativeAvailable(){
  if(!globalThis.CSS?.highlights||!globalThis.Highlight||!globalThis.CSSStyleSheet||!document.adoptedStyleSheets)return false;
  if(!sheet){try{sheet=new CSSStyleSheet();document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet]}catch{return false}}
  return true;
}
const observer=new MutationObserver(()=>schedule());
function observe(){if(document.body)observer.observe(document.body,{subtree:true,childList:true,characterData:true})}
function schedule(){dirty=true;clearTimeout(timer);timer=setTimeout(render,120)}
async function render(){
  if(running){dirty=true;return}
  if(!document.body)return;
  if(!window.getSelection()?.isCollapsed&&window.getSelection()?.rangeCount){dirty=true;return}
  running=true;dirty=false;
  try{
    identity=await getIdentity();
    const all=await chrome.storage.local.get(null);
    if(!window.getSelection()?.isCollapsed&&window.getSelection()?.rangeCount){dirty=true;return}
    observer.disconnect();clearRender();
    lastRender={resolved:0,unresolved:0,segments:0,error:null};
    if(!identity){lastRender.error="Ambiguous or inaccessible document identity";return;}
    let ix=index();
    const saved=Object.entries(all).filter(([k,r])=>k.startsWith(PREFIX)&&r&&!r.deleted&&r.key===identity.key);
    const records=saved.map(([,r])=>{const p=H.resolve(ix.text,r.anchor);return p?{...r,...p}:null}).filter(Boolean);
    lastRender.resolved=records.length;lastRender.unresolved=saved.length-records.length;
    const mode=all["hl:blend"]||"pigment",dark=darkPage();
    const segments=H.segments(records).map(s=>({...s,appearance:H.appearance(s.records,mode,dark)}));
    lastRender.segments=segments.length;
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
  }catch(e){lastRender.error=String(e.message||e);console.warn("HigherLight render:",e)}finally{running=false;observe();if(dirty&&window.getSelection()?.isCollapsed)schedule()}
}
function notice(text){
  if(!document.body)return;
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
async function apply(style){
  const a=selection();if(!a)return {ok:false,error:"Select non-editable webpage text first."};
  const idn=await getIdentity();if(!idn)return {ok:false,error:"This embedded document cannot be identified uniquely."};
  if(!H.resolve(index().text,a))return {ok:false,error:"The selected passage cannot be distinguished from repeated text. Select a longer passage."};
  const normalized=H.style(style);
  if(!normalized.color&&!H.flags.some(f=>normalized[f]))return {ok:false,error:"Choose a color or formatting option."};
  const id=crypto.randomUUID();
  const r={id,key:idn.key,pageUrl:idn.pageUrl,framePath:idn.framePath,anchor:a,style:normalized,createdAt:Date.now(),deleted:false,schema:1};
  await chrome.storage.local.set({[PREFIX+id]:r});
  const s=window.getSelection();if(s&&!s.isCollapsed&&s.toString()===a.exact)s.removeAllRanges();
  schedule();notice("HigherLight applied");return {ok:true,id};
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return;
  if(m.type==="diagnostics"){reply({...lastRender,native:nativeNames.size,wrappers:ownWrappers.size,running,dirty});return;}
  if(m.type==="selection"){reply({selected:!!selection(),focused:document.hasFocus()});return;}
  if(m.type==="apply"){apply(m.style).then(reply,e=>reply({ok:false,error:e.message}));return true;}
  if(m.type==="refresh"){schedule();reply({ok:true});return}
  if(m.type==="notice"){notice(m.text);reply({ok:true});}
});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&Object.keys(changes).some(k=>k.startsWith(PREFIX)||k==="hl:blend"))schedule()});
document.addEventListener("selectionchange",()=>{if(dirty&&window.getSelection()?.isCollapsed)schedule()});
addEventListener("popstate",schedule);addEventListener("hashchange",schedule);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change",schedule);
observe();schedule();
})();
