/* HigherLight — GPL-3.0-or-later; npm run test:browser */
const assert=require("node:assert/strict");
const http=require("node:http"),fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."),base="http://localhost:8765",url=base+"/tests/fixture.html";
async function server(port){
  const s=http.createServer(async(req,res)=>{
    try{const name=new URL(req.url,base).pathname;
      if(!["/tests/fixture.html","/tests/frame.html","/tests/nested.html"].includes(name)){res.writeHead(404).end();return;}
      res.setHeader("Content-Type","text/html; charset=utf-8");res.end(await fs.readFile(path.join(root,name.slice(1))));
    }catch{res.writeHead(500).end();}
  });
  await new Promise((ok,fail)=>{s.once("error",fail);s.listen(port,ok)});return s;
}
async function eventually(fn,check,label){
  const deadline=Date.now()+12000;let result;
  while(Date.now()<deadline){try{result=await fn();if(check(result))return result;}catch{}await new Promise(r=>setTimeout(r,200))}
  throw Error(label+": "+JSON.stringify(result));
}
async function select(frame,selector,start,end){
  await frame.locator(selector).first().waitFor();
  return frame.evaluate(({selector,start,end})=>{
    const el=document.querySelector(selector),w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n,pos=0,first,last;
    while(n=w.nextNode()){if(!first&&start<pos+n.length)first=[n,start-pos];if(!last&&end<=pos+n.length)last=[n,end-pos];pos+=n.length}
    if(!first||!last)throw Error("Selection bounds invalid");
    const r=new Range();r.setStart(...first);r.setEnd(...last);const s=getSelection();s.removeAllRanges();s.addRange(r);return s.toString();
  },{selector,start,end});
}
(async()=>{
  let servers=[],context,dir;
  try{
    servers.push(await server(8765));servers.push(await server(8766));dir=await fs.mkdtemp(path.join(os.tmpdir(),"higherlight-test-"));
    context=await chromium.launchPersistentContext(dir,{channel:"chromium",headless:true,args:["--disable-extensions-except="+root,"--load-extension="+root]});
    let worker=context.serviceWorkers()[0];if(!worker)worker=await context.waitForEvent("serviceworker",{timeout:20000});
    const page=context.pages()[0]||await context.newPage();await page.goto(url);
    const message=async(frameUrl,m)=>worker.evaluate(async({url,frameUrl,m})=>{
      const tabs=await chrome.tabs.query({url});const tab=tabs[0];if(!tab)return null;
      const frames=await chrome.webNavigation.getAllFrames({tabId:tab.id});const f=frames.find(x=>x.url===frameUrl);if(!f)return null;
      try{return await chrome.tabs.sendMessage(tab.id,m,{frameId:f.frameId})}catch{return null}
    },{url,frameUrl,m});
    const diag=f=>message(f,{type:"diagnostics"});
    const ready=f=>eventually(()=>diag(f),r=>r&&!r.running&&!r.dirty,"Content script ready: "+f);
    const apply=async(frame,frameUrl,selector,start,end,style)=>{
      await select(frame,selector,start,end);
      const r=await message(frameUrl,{type:"apply",style});assert.ok(r?.ok,JSON.stringify(r));return r.id;
    };
    await ready(url);
    await page.evaluate(()=>{const d=document.createElement("div");d.id="hl-test-mutations";document.body.append(d);window.hlTestInterval=setInterval(()=>{d.textContent=String(Date.now())},40)});
    const selected=await select(page,"#article",0,28);
    const palette=await message(url,{type:"open-palette",selectionText:selected});
    assert.ok(palette?.ok,JSON.stringify(palette));
    const dialog=page.getByRole("dialog",{name:"HigherLight color palette"});
    assert.equal(await dialog.getByRole("button").count(),25);
    await dialog.getByRole("button",{name:"Yellow",exact:true}).click();
    await dialog.waitFor({state:"detached"});
    await eventually(()=>diag(url),r=>r?.resolved===1&&r.native+r.wrappers>0&&!r.running&&!r.error,"First highlight during continuous DOM mutations");
    const b=await apply(page,url,"#article",16,42,{color:"#60D9F5",alpha:1,bold:true,italic:true});
    await eventually(()=>diag(url),r=>r?.resolved===2&&r.segments===3&&r.wrappers>0&&!r.running&&!r.error,"Overlap and formatting");
    assert.ok(await page.locator("[data-higherlight-segment]").count());
    assert.equal(await page.locator("[data-higherlight-segment]").first().evaluate(e=>getComputedStyle(e).fontWeight),"700");
    await page.evaluate(()=>{clearInterval(window.hlTestInterval);document.querySelector("#hl-test-mutations").remove()});
    assert.equal(await page.locator("#article").textContent(),"The company announced a new AI platform for enterprise customers. Highlight across this inline element, then add an overlapping color.");
    await worker.evaluate(async id=>{const key="hl:record:"+id;const r=(await chrome.storage.local.get(key))[key];await chrome.storage.local.set({[key]:{...r,deleted:true}})},b);
    await eventually(()=>diag(url),r=>r?.resolved===1&&r.segments===1&&r.wrappers===0&&!r.running&&!r.error,"Independent deletion");
    const hebrew=await apply(page,url,"p[lang=he]",0,8,{color:null,underline:true,strike:true});
    await eventually(()=>diag(url),r=>r?.resolved===2&&r.segments===2&&!r.running&&!r.error,"Hebrew formatting only");
    const frameUrl=base+"/tests/frame.html",crossUrl="http://localhost:8766/tests/frame.html";
    for(const f of [frameUrl,crossUrl,base+"/tests/frame.html?nested=1"]){
      const target=await eventually(()=>page.frames().find(x=>x.url()===f),Boolean,"Frame exists");
      await ready(f);await apply(target,f,"p",0,14,{color:"#FF507E",alpha:.9});
      await eventually(()=>diag(f),r=>r?.resolved===1&&!r.error&&!r.running,"Frame rendered "+f);
    }
    await select(page,"#article",45,55);
    assert.ok((await message(url,{type:"open-palette"}))?.ok);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog",{name:"HigherLight color palette"}).waitFor({state:"detached"});
    await page.reload();
    await eventually(()=>diag(url),r=>r?.resolved===2&&!r.running&&!r.error,"Page restoration");
    await eventually(()=>diag(frameUrl),r=>r?.resolved===1&&!r.running&&!r.error,"Frame restoration");
    await page.locator("#dynamic").click();
    const dynamicUrl=base+"/tests/frame.html?dynamic=1";
    const dynamic=await eventually(()=>page.frames().find(x=>x.url()===dynamicUrl),Boolean,"Dynamic frame exists");
    await ready(dynamicUrl);await apply(dynamic,dynamicUrl,"p",0,14,{color:"#91DE65",alpha:.8});
    await eventually(()=>diag(dynamicUrl),r=>r?.resolved===1&&!r.running&&!r.error,"Dynamic frame rendered");
    await page.locator("#duplicate").click();
    await eventually(()=>diag(frameUrl),r=>r?.error?.includes("Ambiguous")&&r.native===0&&r.wrappers===0,"Ambiguous duplicate frame must clear");
    console.log("Browser smoke tests passed: main page, overlap, formatting, independent deletion, Hebrew, same/cross-origin/nested/dynamic frames, reload and ambiguous frame rejection.");
  }finally{if(context)await context.close();for(const s of servers)await new Promise(r=>s.close(r));if(dir)await fs.rm(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
