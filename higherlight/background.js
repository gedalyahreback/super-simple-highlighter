/* HigherLight — GPL-3.0-or-later */
importScripts("core.js","updater.js");
Updater.start();
const H=globalThis.HigherLight;
const PREFIX="hl:record:";
async function frames(tabId){return (await chrome.webNavigation.getAllFrames({tabId}))||[]}
async function identity(sender){
  if(!sender.tab||sender.frameId===undefined)return null;
  const fs=await frames(sender.tab.id);
  const f=fs.find(x=>x.frameId===sender.frameId);
  if(!f|| (sender.documentId&&f.documentId&&sender.documentId!==f.documentId))return null;
  return H.frameIdentity(fs,sender.frameId);
}
async function send(tabId,frameId,message){try{return await chrome.tabs.sendMessage(tabId,message,{frameId})}catch{return null}}
async function ensureFrame(tabId,frameId){
  if((await send(tabId,frameId,{type:"ping"}))?.ok)return;
  try{
    await chrome.scripting.executeScript({target:{tabId,frameIds:[frameId]},files:["core.js","content.js"]});
  }catch(e){throw Error("HigherLight cannot access the selected frame: "+String(e.message||e)+". Check site access and reload the tab.")}
  if(!(await send(tabId,frameId,{type:"ping"}))?.ok)throw Error("HigherLight could not reconnect to the selected frame. Refresh the tab.");
}
async function selectedFrame(tabId){
  const fs=await frames(tabId);
  const found=(await Promise.all(fs.map(async f=>({frameId:f.frameId,selection:await send(tabId,f.frameId,{type:"selection"})})))).filter(x=>x.selection?.selected);
  if(found.length===1)return found[0].frameId;
  const focused=found.filter(x=>x.selection.focused);
  if(focused.length===1)return focused[0].frameId;
  throw Error(found.length?"Multiple frames have selections; use the context menu on the intended text.":"Select text on the page first, or use the context menu.");
}
async function apply(tabId,frameId,style,selectionText){
  if(!H.frameIdentity(await frames(tabId),frameId))throw Error("This frame cannot be identified uniquely; highlighting is unavailable here.");
  await ensureFrame(tabId,frameId);
  const response=await send(tabId,frameId,{type:"apply",style:H.style(style),selectionText});
  if(!response?.ok)throw Error(response?.error||"This document is not accessible. Reload the page and check site permissions.");
  return response;
}
function registerMenu(item){
  return new Promise((resolve,reject)=>{
    chrome.contextMenus.create({...item,contexts:["selection"]},()=>{
      const error=chrome.runtime.lastError;
      if(error)reject(new Error(item.id+": "+error.message));
      else resolve();
    });
  });
}
async function setup(){
  await new Promise((resolve,reject)=>chrome.contextMenus.removeAll(()=>{
    const error=chrome.runtime.lastError;
    if(error)reject(new Error(error.message));else resolve();
  }));
  await registerMenu({id:"hl-root",title:"HigherLight"});
  await registerMenu({id:"hl-current",parentId:"hl-root",title:"Apply current style"});
  const labels=["🟨 Yellow","🟨 Amber","🟧 Orange","🟥 Coral","🟥 Rose","🩷 Pink","🟪 Lavender","🟪 Violet","🟦 Periwinkle","🟦 Sky blue","🟦 Cyan","🟩 Turquoise","🟩 Emerald","🟩 Light green","🟩 Lime","🟩 Pale lime","🟧 Peach","🟫 Tan","🔘 Blue gray","🔘 Gray","⬜ White","🔘 Slate","⬛ Charcoal","⬛ Near black"];
  // Keep direct choices available even when a nested menu fails to render.
  for(const i of [0,9,13])await registerMenu({id:"hl-quick:"+i,parentId:"hl-root",title:labels[i]});
  await registerMenu({id:"hl-palette",parentId:"hl-root",title:"Open on-page palette…"});
  for(const flag of H.flags)await registerMenu({id:"hl-format:"+flag,parentId:"hl-root",title:flag==="strike"?"Strikethrough":flag[0].toUpperCase()+flag.slice(1)});
  try{
    await registerMenu({id:"hl-colors",parentId:"hl-root",title:"All highlight colors"});
    for(const [i,label] of labels.entries()){
      await registerMenu({id:"hl-color:"+i,parentId:"hl-colors",title:label});
    }
  }catch(error){
    console.error("HigherLight color submenu unavailable",error);
    await new Promise(resolve=>chrome.contextMenus.remove("hl-colors",()=>{void chrome.runtime.lastError;resolve()}));
    for(const [i,label] of labels.entries()){
      if(![0,9,13].includes(i))await registerMenu({id:"hl-color:"+i,parentId:"hl-root",title:label});
    }
  }
}
let rebuilding;
function rebuildMenus(){
  return rebuilding??=setup().catch(console.error).finally(()=>{rebuilding=null});
}
chrome.runtime.onInstalled.addListener(rebuildMenus);
chrome.runtime.onStartup.addListener(rebuildMenus);
async function report(tabId,frameId,error){
  await chrome.action.setBadgeText({tabId,text:"!"});await chrome.action.setTitle({tabId,title:String(error.message||error)});
  const shown=await send(tabId,frameId,{type:"notice",text:String(error.message||error)});
  if(!shown?.ok)await send(tabId,0,{type:"notice",text:String(error.message||error)});
}
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
  if(!tab?.id)return;const frameId=info.frameId??0;
  try{
    let style;
    const id=String(info.menuItemId);
    if(id==="hl-current")style=(await chrome.storage.local.get("hl:style"))["hl:style"]||H.defaults;
    else if(/^hl-(?:quick|color):\d+$/.test(id)){
      const color=H.palette[Number(id.split(":")[1])];if(!color)return;
      style={...H.defaults,color};
    }
    else if(id==="hl-palette"){
      await ensureFrame(tab.id,frameId);
      const response=await send(tab.id,frameId,{type:"open-palette",selectionText:info.selectionText});
      if(!response?.ok)throw Error(response?.error||"Cannot open color palette. Reload the page and check site permissions.");
      await chrome.action.setBadgeText({tabId:tab.id,text:""});
      await chrome.action.setTitle({tabId:tab.id,title:"HigherLight"});
      return;
    }
    else if(id.startsWith("hl-format:"))style={color:null,[id.split(":")[1]]:true};
    else return;
    await apply(tab.id,frameId,style,info.selectionText);await chrome.action.setBadgeText({tabId:tab.id,text:""});await chrome.action.setTitle({tabId:tab.id,title:"HigherLight"});
  }catch(e){await report(tab.id,frameId,e)}
});
chrome.commands.onCommand.addListener(async(command,tab)=>{
  if(command!=="apply-highlight"||!tab?.id)return;
  try{await apply(tab.id,await selectedFrame(tab.id),(await chrome.storage.local.get("hl:style"))["hl:style"]||H.defaults);await chrome.action.setBadgeText({tabId:tab.id,text:""});await chrome.action.setTitle({tabId:tab.id,title:"HigherLight"});}
  catch(e){await report(tab.id,0,e)}
});
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==chrome.runtime.id)return;
  if(m.type==="identity"){identity(sender).then(value=>reply({ok:!!value,value}),e=>reply({ok:false,error:e.message}));return true;}
  if(m.type==="update-now"&&sender.url?.startsWith(chrome.runtime.getURL("popup.html"))){Updater.check().then(reply,e=>reply({error:e.message}));return true;}
  if(m.type==="popup-apply"&&!sender.tab){
    (async()=>{const tabId=m.tabId;return apply(tabId,await selectedFrame(tabId),m.style)})().then(reply,e=>reply({ok:false,error:e.message}));return true;
  }
});
async function refresh(tabId){try{const fs=await frames(tabId);await Promise.all(fs.map(f=>send(tabId,f.frameId,{type:"refresh"})))}catch{}}
chrome.webNavigation.onCompleted.addListener(e=>{void refresh(e.tabId)});
chrome.webNavigation.onHistoryStateUpdated.addListener(e=>{void refresh(e.tabId)});
chrome.webNavigation.onReferenceFragmentUpdated.addListener(e=>{void refresh(e.tabId)});
