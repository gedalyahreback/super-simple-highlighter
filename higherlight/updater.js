/* Asks the TechnoScribe updater on this Mac to install new GitHub releases. Sends only the current version number. */
const Updater=(()=>{
  const HOST="com.technoscribe.updater",ALARM="ts-update",KEY="ts:update";
  const ask=action=>new Promise((resolve,reject)=>{
    if(!chrome.runtime.connectNative)return reject(Error("not available"));
    const port=chrome.runtime.connectNative(HOST);let done=false;
    const finish=(f,v)=>{if(done)return;done=true;clearTimeout(timer);f(v);try{port.disconnect()}catch{}};
    const timer=setTimeout(()=>finish(reject,Error("The updater did not answer")),180000);
    port.onMessage.addListener(m=>finish(resolve,m));
    port.onDisconnect.addListener(()=>finish(reject,Error(chrome.runtime.lastError?.message||"The updater stopped")));
    port.postMessage({action,version:chrome.runtime.getManifest().version});
  });
  let running;
  function check(){
    return running??=(async()=>{
      let status;
      try{const r=await ask("update");status=r.error?{error:r.error}:{version:r.version,updated:!!r.updated}}
      catch(e){status={error:/not found|forbidden/i.test(e.message)?"setup":e.message}}
      status.checkedAt=Date.now();
      await chrome.storage.local.set({[KEY]:status});
      if(status.updated)setTimeout(()=>chrome.runtime.reload(),400);
      return status;
    })().finally(()=>{running=null});
  }
  async function schedule(){if(!await chrome.alarms.get(ALARM))await chrome.alarms.create(ALARM,{delayInMinutes:1,periodInMinutes:360})}
  function describe(s){
    if(!s)return "Checks for updates every 6 hours.";
    if(s.error==="setup")return "Automatic updates aren’t set up on this computer yet.";
    if(s.error)return "Update check failed: "+s.error;
    if(s.updated&&s.version!==chrome.runtime.getManifest().version)return "Updated to "+s.version+". Restarting…";
    return "Up to date. Checked "+new Date(s.checkedAt).toLocaleString([],{dateStyle:"medium",timeStyle:"short"})+".";
  }
  return {KEY,check,describe,start(){
    chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)void check()});
    chrome.runtime.onStartup.addListener(()=>void check());
    void schedule().catch(console.error);
  }};
})();
