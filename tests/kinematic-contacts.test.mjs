import {sceneFactory,polyMath} from '../tools/runtime.mjs';
import {nativePlanar,driverPath} from '../tools/planar-host.mjs';
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';

const {v,v2}=polyMath();
const names=['OnCollisionEnter2D','OnCollisionStay2D','OnCollisionExit2D','OnTriggerEnter2D','OnTriggerStay2D','OnTriggerExit2D'];
const hooks=Object.fromEntries(names.map((name,i)=>[name,i]));
const script=()=>[{type:'Control',fields:{},enabled:true}];
const common={v:1,scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40,
    physicsVersion:67,queries2D:true,types:{Control:hooks}};
const kinematic=readFileSync('Validation/Fixtures/kinematic-study.txt','utf8');
assert.equal(createHash('sha256').update(kinematic).digest('hex'),'7ac06976416eecca347ea888deb62ec39d9ca3d0b24205bcca2bbabd41066630');
const pairs=[];
for(const line of kinematic.trim().split(/\r?\n/).slice(1)){
    const [kind,...fields]=line.split(' ');
    const row=fields.map(x=>x==='True'?true:x==='False'?false:Number.isFinite(+x)?+x:x);
    if(kind==='Pair'){
        assert.equal(row[0],pairs.length);
        pairs.push({args:row,expected:[]});
    }else pairs.at(-1).expected.push([kind,...row]);
}

function playPair([index,kind,full,sensor,fixture,route,dynamicBody],native){
    const x=index%60*3+10,y=route===1?1.04:route===2?1.006:.96;
    const wall={d2:true,kind:'BoxCollider2D',center:[0,0,0],size:[1,1,1],enabled:true};
    const collider={...wall,trigger:sensor};
    if(fixture===0)Object.assign(collider,{sphere:true,kind:'CircleCollider2D'});
    if(fixture===2)Object.assign(collider,{capsule:1,size:[.5,1,1],kind:'CapsuleCollider2D'});
    const s=sceneFactory({...common,world2D:{nativeStep:native,simulationMode:2,callbacksOnDisable:true},
        nodes:[{id:1,name:'Floor',scripts:script(),p:[x,0,0],shapes:[wall],
            body:kind?{d2:true,bodyType:kind===1?2:1,kinematic:true,mass:1,fullKinematic:kind===3}:null},
            {id:2,name:'Move',scripts:script(),p:[x,Math.fround(y),0],shapes:[collider],
                body:{d2:true,bodyType:dynamicBody?0:1,kinematic:!dynamicBody,fullKinematic:full,mass:1,gravity:0}}]
    },names.map((_,i)=>(self,[record,c])=>save('ESXTUV'[i],record.$node.name,i<3?c:null)),native?nativePlanar():{});
    const result=[];
    const xy=p=>[p.x,p.y];
    const report=p=>[...xy(p.point),...xy(p.normal),...xy(p.relativeVelocity),p.separation,p.normalImpulse,
        p.tangentImpulse,p.friction,p.bounciness,!!p.enabled];
    let step=0;
    function save(phase,name,c){
        result.push(['Event',step,name,phase,...(c?[!!c.enabled,c.contactCount,...xy(c.relativeVelocity)]:[])]);
        if(c)for(let j=0;j<c.contactCount;j++)
            result.push(['Impact',...report(s.call('Collision2D','GetContact',c,[j]))]);
    }
    const m=s.map[2],a=s.map[1].shapes[0].component,b=m.shapes[0].component;
    const body=s.component(m,'Rigidbody2D'),call=(op,...args)=>s.call('Rigidbody2D',op,body,args);
    if(kind>=2)s.map[1].body.velocity=v(0,Math.fround(.1));
    if(route===1||route===3)call('set_linearVelocity',v2(0,route===1?-3:3));
    if(route===7)call('set_angularVelocity',42);
    try{
        s.call('Physics2D','SyncTransforms',null,[]);
        for(;step<3;step++){
            const y=call('get_position').y;
            if(route===5)call('MovePosition',v2(x,Math.fround(y+(step===0?.2:-.1))));
            if(route===6&&step===1)call('set_position',v2(x,Math.fround(y+.2)));
            if(route===4&&step)call('set_useFullKinematicContacts',+!call('get_useFullKinematicContacts'));
            assert.equal(s.physics.simulate(.02),1);
            const peers=[],points=[];
            s.call('Collider2D','GetContacts',b,[points],null,null,1);
            s.call('Collider2D','GetContacts',b,[peers],null,null,3);
            result.push(['State',step,call('get_position').y,!!s.call('Collider2D','IsTouching',b,[a]),peers.length,points.length]);
            for(const p of points)result.push(['Point',...report(p)]);
        }
        assert.equal(s.physics.planar.steps[native?'native':'script'],3);
        for(const n of [m,s.map[1]])s.call('GameObject','SetActive',s.component(n,'GameObject'),[0]);
        return result;
    }finally{s.physics.close()}
}

// The player builds these objects in one scene. Records retain the actual
// callback order. Group only by receiver, retaining frame, phase, point order
// and every ContactPoint2D measurement including both velocity components.
function byReceiver(records){
    const groups={Move:[],Floor:[],queries:[]};
    let target;
    for(const row of records){
        if(row[0]==='Event')target=groups[row[2]];
        else if(row[0]==='State')target=groups.queries;
        else assert(row[0]==='Impact'||row[0]==='Point');
        target.push(row);
    }
    return groups;
}

for(const native of [false,true]){
    const name=native?'native':'script';
    test(name+' | 456 Unity 6.7 moving surfaces and triggers, including enter and exit in one step',
        {skip:native&&!existsSync(driverPath)},t=>{
        assert.equal(pairs.length,456);
        let reordered=0;
        const totals={Event:0,Point:0,Impact:0,State:0};
        for(const {args,expected} of pairs){
            const measured=playPair(args,native);
            if(measured.some((v,i)=>v[0]==='Event'&&v[2]!==expected[i]?.[2]))reordered++;
            const a=byReceiver(measured),b=byReceiver(expected);
            for(const [key,list] of Object.entries(b)){
                const label=args.join('/')+' '+key;
                assert.equal(a[key].length,list.length,label);
                list.forEach((row,i)=>{
                    totals[row[0]]++;
                    const got=a[key][i];
                    assert.equal(got.length,row.length,label+' '+i);
                    const cols={State:[2],Event:[6,7],Impact:[1,2,3,4,5,6,7,8,9,10,11],Point:[1,2,3,4,5,6,7,8,9,10,11]};
                    row.forEach((value,j)=>{
                        const at=label+' record '+i+' field '+j;
                        if(cols[row[0]].includes(j)){
                            assert(typeof got[j]==='number'&&Math.abs(got[j]-value)<1e-5,at+' '+got[j]+' vs '+value);
                        }else assert.equal(got[j],value,at);
                    });
                });
            }
        }
        t.diagnostic(reordered+' of '+pairs.length+' cases differ in order between receivers');
        assert(reordered<=3);
        assert.deepEqual(totals,{Event:2620,Point:350,Impact:700,State:1368});
    });
}
