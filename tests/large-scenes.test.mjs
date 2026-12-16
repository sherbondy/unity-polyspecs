import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene,polyMath} from '../tools/runtime.mjs';
import {available,openDriver} from '../tools/compare-native.mjs';

const {v}=polyMath();
function run(size,points,native=null,two=false,world=false){
    const events=[];
    const nodes=Array.from({length:size},(_,i)=>{
        const pos=points.get(i);
        return {id:i+1,name:'shape-'+i,p:[pos?.x??-100-i,0,0],
            shapes:[{kind:two?'BoxCollider2D':'BoxCollider',center:[0,0,0],size:[.6,.6,.6],enabled:true,trigger:!pos?.mobile,d2:two}],
            body:pos?.mobile?{mass:1,d2:two,gravity:0,kinematic:false,bodyType:0}:undefined,
            scripts:pos?.mobile?[{type:'Monitor',enabled:true,fields:{}}]:[]};
    });
    const types={Monitor:Object.fromEntries(['Enter','Stay','Exit'].map((name,i)=>['OnTrigger'+name+(two?'2D':''),i]))};
    const program=['in','stay','out'].map(phase=>(s,[self,other])=>events.push([phase,self.$node.id-1,other.$node.id-1]));
    const S=polyScene({v:1,nodes,types,...(world?two?{world2D:{}}:{world3D:{},joints3D:true}:{})},program,{},native);
    let first=true;
    const frame=()=>{S.tick(first?.01:.02);first=false;return events.splice(0)};
    return {S,frame};
}
function sparse(){
    return new Map([[1,{x:0}],[1024,{x:0,mobile:true}],[1025,{x:5,mobile:true}],[1156,{x:5}]]);
}
test('Triggers beyond 1024 shapes retain the correct endpoints through stay and exit',()=>{
    for(const two of [false,true])for(const path of ['browser','native','overflow']){
        let calls=0;
        const native=path==='browser'?null:{pairs(input,output){
            assert.equal(input.byteLength,1157*28);
            const a=new Float32Array(input),result=new Uint16Array(output);
            if(path==='overflow')return -2;
            assert(a[1024*7+6]&&a[1025*7+6]);
            if(++calls<=4){result.set([1025,1156,1,1024]);return 2}
            result.set([1025,1156]);return 1;
        }};
        const {S,frame}=run(1157,sparse(),native,two);
        const enter=[['in',1024,1],['in',1025,1156]];
        assert.deepEqual(frame(),two?enter:enter.flatMap(row=>[row,['stay',...row.slice(1)]]));
        assert.deepEqual(frame(),[['stay',1024,1],['stay',1025,1156]]);
        S.move(S.map[1025],v(12,0,0));
        assert.deepEqual(frame(),[['stay',1025,1156],['out',1024,1]]);
        if(path==='native')assert.equal(calls,6);
    }
});

test('Portable broadphase preserves lexicographic order over mixed static and mobile clusters',()=>{
    const points=new Map(),expected=[];
    for(let i=0;i<1647;i++)points.set(i,{x:(i*617%149)*2,mobile:i%41===0});
    for(let i=0;i<points.size;i++)for(let j=i+1;j<points.size;j++){
        const a=points.get(i),b=points.get(j);
        if(a.x===b.x&&a.mobile!==b.mobile)expected.push(['in',a.mobile?i:j,a.mobile?j:i]);
    }
    assert(expected.length>300);
    for(const native of [null,{pairs(){return -2}}]){
        const {frame}=run(points.size,points,native);
        assert.deepEqual(frame(),expected.flatMap(row=>[row,['stay',...row.slice(1)]]));
    }
});

test('PhysX contacts survive more than 4096 static actors',{skip:!available&&'Build the host PhysX module'},()=>{
    const positions=new Map([[4102,{x:10}],[4104,{x:10,mobile:true}]]);
    const {frame}=run(4105,positions,openDriver(),false,true);
    assert.deepEqual(frame(),[['in',4104,4102],['stay',4104,4102]]);
    assert.deepEqual(frame(),[['stay',4104,4102]]);
});
