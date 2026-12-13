// Local manual check. Open the real keyboard by ray, then wait for input.
// Report only the game outcome, never the typed characters.
function polyExtension(){}
const make=polyScene;
let previewBody,previewTicks=0,previewPassed=false;
polyScene=function(doc,methods,adapter,native){
    previewBody=make(doc,methods,adapter,native);
    return previewBody;
};
script.createEvent('UpdateEvent').bind(()=>{
    if(!previewBody||!global.PolySpecs||previewPassed)return;
    const n=++previewTicks;
    if(n===12||n===14)global.PolySpecs.submit({slot:0,x:.5,y:.5,held:n===12,ray:[0,0,-2.15,-.221,-.325,2.125]});
    const game=previewBody.find('Beacon Atlas').scripts[0];
    if(game.linked===1){
        previewPassed=true;print('[PolySpecs] Keyboard first station PASS');
    }
});
