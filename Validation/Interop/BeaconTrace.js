// Dedicated Lens Studio fixture. Submit touch rays to the real host. Capture
// the request for the simulated keyboard and exercise its adapter callbacks.
// Never package this test extension with a user-facing Lens.
function polyExtension(){}
const mountScene=polyScene;
let atlasState,atlasKeyboard,atlasFrame=0,atlasClips=0,atlasRequested=false;
polyScene=function(doc,methods,adapter,native){
    const original=adapter.keyboard;
    adapter.keyboard=function(field){
        atlasKeyboard=field;
        const driver=original(field);
        atlasRequested=true;
        return driver;
    };
    atlasState=mountScene(doc,methods,adapter,native);
    return atlasState;
};
script.createEvent('UpdateEvent').bind(()=>{
    const s=atlasState;
    if(!s||!global.PolySpecs||atlasFrame>=56)return;
    const f=++atlasFrame;
    const game=s.find('Beacon Atlas').scripts[0];
    function submit(x,y,held){
        global.PolySpecs.submit({slot:0,x:.5,y:.5,held,ray:[0,0,-2.15,x,y,2.125]});
    }
    function check(ok,name){if(!ok)throw Error(name+' frame '+f)}
    try{
        if(f===2||f===3)submit(-.221,-.325,f===2);
        if(f===5){
            check(atlasRequested&&atlasKeyboard,'SPECS keyboard request');
            atlasKeyboard.change('le-f',4,4);
        }
        if(f===7){check(game.entry.value==='lef','filter');atlasKeyboard.submit()}
        if(f===9)check(game.linked===1&&game.entry.value==='','submit');
        if(f>=10&&f<=26)submit(.236,-.16+.028*(f-10),true);
        if(f>10&&f<=27&&s.nodes.some(n=>n.ui?.planes?.length&&n.ui.draw[4]>0))atlasClips++;
        if(f===27)submit(.236,.288,false);
        if(f===29){
            check(atlasClips>=6,'visible clipped images');
            check(game.entry.value===''&&game.chart.prev.y<.02,'scroll drag');
            check(s.find('Station Delta').ui.draw[4]===0,'culled row');
        }
        if(f===30||f===31)submit(.255,-.035,f===30);
        if(f===33)check(game.entry.value==='BAY','station two');
        if(f===34||f===35)submit(.364,-.325,f===34);
        if(f===37)check(game.linked===2,'link two');
        if(f===38||f===39)submit(.255,.283,f===38);
        if(f===41)check(game.entry.value==='PNE','station three');
        if(f===42||f===43)submit(.364,-.325,f===42);
        if(f===45)check(game.complete&&game.linked===3,'complete');
        if(f===46||f===47)submit(.364,-.325,f===46);
        if(f===49){
            check(!game.complete&&game.linked===0&&game.chart.prev.y>.99,'reset');
            print('[PolySpecs] Beacon Atlas | keyboard requested, injected edit, '+atlasClips+' clipped frames, drag, win, replay PASS');
        }
    }catch(error){atlasFrame=56;print('[PolySpecs] FAIL Atlas '+error);throw error}
});
