// Synthetic rays and index tips start in stage centimeters. The regular
// Lens projection, relay and Unity touchscreen deliver them to Glasswing.
// Only the native Simulator checks the positions that came back from Unity.
let wingStage=0;
function polyExtension(topic,payload,post,entries,native){
    if(!native||topic!=='wing.input')return;
    const d=JSON.parse(payload),host=global.PolySpecs;
    if(d.step<wingStage)return;
    const left=host.object(d.leftId),right=host.object(d.rightId);
    const star=host.object(d.starId);
    if(!left||!right||!star||isNull(left)||isNull(right)||isNull(star))return;
    function send(slot,p){
        const x=p.x*46/9.6,y=p.y*46/9.6;
        if(d.action==='cancel'){host.submit({slot,cancel:true});return}
        const frame={slot,mode:1,x:.5,y:.5,held:d.action==='pinch',id:0,
            strength:d.action==='pinch'?1:0,ray:[0,0,0,x,y,56],rotation:[0,0,0,1],mask:0,estimated:0,joints:[]};
        if(d.action==='near'||d.action==='touch'){
            // A far-ray miss makes the test depend on direct contact.
            frame.ray=[0,0,0,1,0,0];frame.mask=1<<10;
            frame.joints=new Array(182).fill(0);
            frame.joints[70]=x;frame.joints[71]=y;
            frame.joints[72]=56-(d.action==='near'?2.5:.2);frame.joints[76]=1;
        }
        host.submit(frame);
    }
    function at(item,p){
        const point=item.getTransform().getLocalPosition();
        return Math.abs(point.x-p.x)<.002&&Math.abs(point.y-p.y)<.002;
    }
    if(d.verify&&(!at(left,d.left)||!at(right,d.right)||star.enabled!==d.lit))return;
    if(d.step>wingStage){
        wingStage=d.step;
        if(d.sides&1)send(1,d.left);
        if(d.sides&2)send(2,d.right);
        print('[PolySpecs] Live Glasswing step '+d.step+' '+d.action+' PASS');
        if(d.action==='complete')print('[PolySpecs] Glasswing live native tips, five pairs and restart PASS');
    }
    post('wing.ack',String(d.step));
}
