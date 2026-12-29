// The same physical input path is replayed by MarqueeSource.cs in the
// desktop control. Create and poll the real Lens asset first. Only the
// sensor poses are supplied. The manager, bindings and game handle them.
const keys=null;
let markersReady=0,markerStage=0;
function replayMarkers(s,t){
    const env=s.adapter.environment,provider=env?.images;
    if(!provider)throw Error('Missing Lens image provider');
    if(!replayMarkers.bound){
        const open=provider.open.bind(provider);
        provider.open=row=>{
            const native=open(row);
            if(!native)return native;
            const index=row.ref.m_Name==='Copper'?0:row.ref.m_Name==='Jade'?1:-1;
            if(index<0)throw Error('Unexpected image name');
            markersReady|=1<<index;
            return {close(){native.close()},read(){
                native.read();
                const i=markerStage;
                const visible=index===0?i>=2&&i<6||i>=9&&i<12||i>=18&&i<22:i>=6&&i<9||i>=13&&i<17;
                if(!visible)return null;
                return {position:{x:(i-12)/32,y:index/4,z:1+i/64},
                    rotation:{x:0,y:index,z:0,w:index===0?1:0}};
            }};
        };
        // Feed only desktop-controlled session state, independent of the
        // host webcam. Native setup and decoding are still required.
        env.tracking=()=>({state:7,reason:0});
        replayMarkers.bound=true;
    }
    markerStage=t?.stage??0;
    if(t&&markersReady===3)t.ready=true;
}
