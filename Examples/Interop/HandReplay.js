// Optional local Play to Lens test extension for Orbit Foundry. This fixture
// injects a synthetic right hand through exactly the same submit() path used
// by tracking.js. Do not ship it as a production gesture provider.
function polyExtension(topic,command,post,objects) {
    if(topic==='echo')post('echo',command);
    if(topic!=='tests.orbit')return;
    if(command==='lost'){
        global.PolySpecs.submit({slot:2,cancel:true});
        return;
    }
    if(!['v','pinch','move','release','far','farMove','farRelease'].includes(command))return;
    const far=command.startsWith('far'),peace=command==='v',grab=command==='pinch'||command==='far';
    const x=peace||far?.82:grab?-.39:0,y=peace||far?.36:grab?-.213:.218,z=-.045;
    const joints=[];
    for(let j=0;j<26;j++)joints.push(x,y,z-.11,0,0,0,1);
    for(let f=0;f<5;f++)for(let i=0;i<4;i++){
        const off=7*(f*5+i+2),curl=peace&&f>=3&&i>=2;
        joints[off+1]=y+(curl?.02:0);
        joints[off+2]=z+.02*(curl?-i:i-3);
    }
    const held=grab||command==='move'||command==='farMove';
    const ray=[0,0,-2.15,grab?-.39:0,grab?-.213:.218,2.105];
    const length=Math.sqrt(ray[3]*ray[3]+ray[4]*ray[4]+ray[5]*ray[5]);
    for(let i=3;i<6;i++)ray[i]/=length;
    global.PolySpecs.submit({slot:2,x:.5,y:.5,mode:1,held,id:0,ray,rotation:[0,0,0,1],
        strength:+held,joints,mask:67108863,estimated:2});
    post('tests.last',command);
}
