import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyHandPose} from '../tools/runtime.mjs';

const M=polyMath(),solve=polyHandPose(M);
const {v,sub,add,unit,scale,len,dot,euler,product,rotate,ar,vec}=M;
const X=v(1),Y=v(0,1),Z=v(0,0,1);
const estimates=[1,6,11,16,21].reduce((m,i)=>m|(1<<i),0);
const close=(a,b,eps=1e-6)=>assert(len(sub(a,b))<eps,JSON.stringify([a,b]));
const rotation=(result,i)=>vec(result.joints.slice(7*i+3,7*i+7));
const position=(result,i)=>vec(result.joints.slice(7*i,7*i+3));
const angle=(a,b)=>M.quat('Angle',null,[a,b]);
// Generate independent 21-point sensor input in hand space. No baked
// rotations, estimated joints or Unity sample assets enter this fixture.
function landmarks(slot,t,orientation=euler(0,0,0),offset=v(),size=1){
    const sign=slot===1?1:-1,p=[];
    const place=(x,y,z)=>add(offset,rotate(orientation,scale(v(x*sign,y,z),size)));
    p[0]=place(0,0,0);
    p[2]=place(.030,-.013,.028);
    p[3]=place(.054-.023*t,-.022-.015*t,.054);
    p[4]=place(.068-.061*t,-.021-.038*t,.083-.015*t);
    p[5]=place(.080-.094*t,-.017-.027*t,.105-.034*t);
    for(let finger=0;finger<4;finger++){
        const start=7+5*finger;
        p[start]=place([.030,0,-.018,-.030][finger],0,[.091,.096,.09,.08][finger]);
        for(let joint=0;joint<3;joint++){
            const orientationLocal=euler([78,164,224][joint]*t,sign*[10,0,-6,-18][finger]*(1-t),0);
            const length=[.042,.026,.022][joint]*size*(finger===3?.78:1);
            p[start+joint+1]=add(p[start+joint],rotate(product(orientation,orientationLocal),v(0,0,length)));
        }
    }
    return p;
}

test('Mirrored open hands to fists preserve all 21 points and the dorsal palm frame through arbitrary wrist roll',()=>{
    for(const side of [1,2])for(const size of [.3,1,5]){
        let last;
        for(let step=0;step<=90;step++){
            const t=step/90,rot=euler(-90+35*Math.sin(5*t),360*t-90,-180+340*t);
            const p=landmarks(side,t,rot,v(.34,-.6,1.7),size),before=p.slice();
            const frame=solve(side,p,last);
            assert.equal(frame.mask,67108863);assert.equal(frame.estimated,estimates);
            for(let i=0;i<26;i++){
                if(before[i])close(position(frame,i),before[i]);
                const r=rotation(frame,i);
                assert(Math.abs(dot(r,r)+r.w*r.w-1)<1e-6);
                if(last)assert(dot(last[i],r)+last[i].w*r.w>0,'Quaternion discontinuity');
                if([0,1].includes(i)){
                    close(rotate(r,Z),rotate(rot,Z));close(rotate(r,Y),rotate(rot,Y));
                }else if(i%5===0)assert(angle(r,rotation(frame,i-1))<.00001);
                else close(rotate(r,Z),unit(sub(p[i+1],p[i])));
            }
            const width=len(sub(p[6],p[21]))/len(sub(p[7],p[22]));
            assert(width>.68&&width<.9);
            last=frame.rotations;
        }
    }
});
test('Palm bones hold their pose when phalanges curl past 90 and 180 degrees',()=>{
    for(const side of [1,2]){
        const rest=solve(side,landmarks(side,0));
        let last=rest;
        for(let step=1;step<=100;step++){
            const f=solve(side,landmarks(side,step*.01),last.rotations);
            for(const i of [0,1,6,11,16,21]){
                close(position(f,i),position(rest,i));
                assert(angle(rotation(f,i),rotation(rest,i))<.00001);
            }
            for(let i=2;i<26;i++)assert(angle(rotation(last,i),rotation(f,i))<6,'Twist at '+i+' step '+step);
            last=f;
        }
        assert(dot(rotate(rotation(last,9),Y),Y)<-.5);
        assert(dot(rotate(rotation(last,8),X),X)>.93);
        const nail=rotate(rotation(rest,4),Y);
        assert((side===1?1:-1)*nail.x>.7);
    }
});
test('Partial tracking clears inferred slots, transports valid roll and never manufactures a lost finger',()=>{
    const p=landmarks(1,.6),start=solve(1,p);
    delete p[4];delete p[7];delete p[17];
    const missing=(1<<4)|(1<<6)|(1<<7)|(1<<16)|(1<<17);
    let f=start;
    for(let i=0;i<45;i++){
        f=solve(1,p,f.rotations);
        assert.equal(f.mask,67108863^missing);assert.equal(f.estimated,estimates&~missing);
        assert(f.joints.every(Number.isFinite));
    }
    const local=(state,i)=>M.product(M.inv(rotation(state,0)),rotation(state,i));
    assert(angle(local(start,3),local(f,3))<.001);
    delete p[0];
    const lost=solve(1,p,f.rotations);
    assert.equal(lost.estimated,0);assert.equal(lost.rotations,null);assert.equal(lost.mask&estimates,0);
    const again=solve(1,landmarks(1,.6),lost.rotations);
    assert.deepEqual(again.joints,start.joints);
    assert.equal(solve(2,[]).mask,0);
});
test('Short, collinear and reversed segments remain finite through partial tracking',()=>{
    const p=landmarks(2,.5);
    p[12]=p[7];p[17]=p[7];p[22]=p[7];
    p[9]=p[7];p[10]=p[9];
    const f=solve(2,p);
    assert(f.joints.every(Number.isFinite));
    for(let i=0;i<26;i++)assert(Math.abs(Math.hypot(...ar(rotation(f,i)))-1)<1e-6);
});
