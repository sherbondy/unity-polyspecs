// SnapOS owns navigation and the handoff to the companion app. A link is
// never interpreted as a JS expression or fetched with scene credentials.
function polyDeepLinks(log){
    const pending=[];
    let active=true,host,subscription;
    const unavailable=()=>{if(active)log('Application.OpenURL could not hand the link to SnapOS.')};
    try{
        host=require('LensStudio:DeepLinkModule');
        subscription=host.onUriReceived.add(event=>{
            if(active&&typeof event?.uri==='string'&&event.uri.length){
                if(pending.length===64)pending.shift();
                pending.push(event.uri);
            }
        });
    }catch(_){/* Some preview hosts provide no return channel. */}
    return {
        open(url){
            if(!active)return;
            // Suppress host rejection text, which can contain login data.
            try{host.openUri(url).catch(unavailable)}catch(_){unavailable()}
        },
        take(){return pending.splice(0)},
        close(){
            if(!active)return;
            active=false;pending.length=0;
            if(subscription!=null)host.onUriReceived.remove(subscription);
        }
    };
}
