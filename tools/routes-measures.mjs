import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';

const source='115cf89ab1165b6f6c7661ef45cf38f92a616aca68e15bcfa84939016bc50e4c';
export const routes={
  "gatewidth": {
    "sample": 1,
    "agents": 2,
    "name": "1_multiple_agent_sizes"
  },
  "deckdrop": {
    "sample": 2,
    "agents": 1,
    "name": "2_drop_plank"
  },
  "bankturn": {
    "sample": 3,
    "agents": 1,
    "name": "3_free_orientation"
  },
  "endlesspath": {
    "sample": 4,
    "agents": 1,
    "name": "4_sliding_window_infinite"
  },
  "islandpath": {
    "sample": 5,
    "agents": 1,
    "name": "5_sliding_window_terrain"
  },
  "sculptpath": {
    "sample": 6,
    "agents": 6,
    "name": "6_modify_mesh"
  },
  "tilemaze": {
    "sample": 7,
    "agents": 1,
    "name": "7_dungeon"
  },
  "stairpath": {
    "sample": 8,
    "agents": 2,
    "name": "8_heightmesh"
  },
  "cornerpace": {
    "sample": 9,
    "agents": 1,
    "name": "9_agent_cornering_control"
  }
};
const samples=[1,...Array.from({length:30},(_,i)=>8*(i+1))],frames=240;
const len=n=>4*(2+samples.length*(1+17*n));
const sha=data=>createHash('sha256').update(data).digest('hex');
const title=label=>'Routes | '+label+' 240 frames';

export function readRoutes(lines,label){
    const n=routes[label].agents;
    assert(Object.hasOwn(routes,label));
    let dt=0,offset=0,done=false;
    const size=len(n),output=Buffer.alloc(size+frames*4);
    for(const line of lines){
        if(!line.startsWith('Routes '))continue;
        assert(!done);
        if(line.startsWith('Routes intervals ')){
            const [,first,data]=line.match(/^Routes intervals (\d+) (\[.*\])$/);
            assert.equal(+first,dt);
            const times=JSON.parse(data);
            assert.equal(times.length,48);
            for(const t of times){
                assert(Number.isSafeInteger(t)&&t>0&&dt<frames);
                output.writeUInt32LE(t,size+(dt++)*4);
            }
        }else if(line.startsWith('Routes data ')){
            const [,pos,chunk]=line.match(/^Routes data (\d+) ([A-Za-z0-9+/]+=*)$/);
            assert.equal(dt,frames);
            assert.equal(+pos,offset);
            const b=Buffer.from(chunk,'base64');
            assert.equal(b.toString('base64'),chunk);
            assert.equal(b.length,Math.min(384,size-offset));
            b.copy(output,offset);
            offset+=b.length;
        }else{
            assert.equal(line,title(label));
            done=true;
        }
    }
    assert(done&&dt===frames&&offset===size);
    assert.equal(output.readFloatLE(0),n);
    return output;
}


export function compareRoutes(label,data){
    assert(Object.hasOwn(routes,label));
    const {agents,sample}=routes[label];
    const size=len(agents);
    assert.equal(data.length,2*size+4*frames);
    function run(start){
        let offset=start;
        function get(){
            const x=data.readFloatLE(offset);
            assert(Number.isFinite(x));
            offset+=4;
            return x;
        }
        function code(min,max){
            const v=get();
            assert(Number.isInteger(v)&&v>=min&&v<=max);
            return v;
        }
        assert.equal(get(),agents);
        assert.equal(get(),sample);
        const results=[];
        for(const frame of samples){
            assert.equal(get(),frame);
            for(let i=0;i<agents;i++){
                const p=[get(),get(),get()],goal=[get(),get(),get()];
                const on=code(0,1),hasPath=code(0,1),pending=code(0,1),link=code(0,1),status=code(-1,2),speed=get();
                const area=code(-1,31),mapped=code(0,1),query=code(-1,1),nodes=code(0,1024),visits=code(0,1024);
                assert(speed>=0);
                if(query>=0)assert(area>=0&&mapped&&nodes>0);
                if(!on)assert(!hasPath&&!pending&&!link&&status===-1);
                results.push({i,frame,p,goal,on,hasPath,pending,link,status,speed,area,mapped,query,nodes,visits});
            }
        }
        assert.equal(offset,start+size);
        return results;
    }
    function summary(values){
        const sum=fn=>values.reduce((n,v)=>n+Number(fn(v)),0);
        return {onMesh:sum(x=>x.on),validOrigins:sum(x=>x.area>=0),validGoals:sum(x=>x.mapped),
            hasPath:sum(x=>x.hasPath),onLink:sum(x=>x.link),full:sum(x=>x.query===0),partial:sum(x=>x.query===1),
            moving:sum(x=>distance(x.p,values[x.i].p)>.01)};
    }
    const a=run(0),d=run(size);
    const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
    let near=0,sameGoal=0,status=0,queries=0,comparable=0,counts=0,visits=0,worst=0,worstAgent=-1,worstFrame=0;
    for(let i=0;i<a.length;i++){
        const x=a[i],y=d[i],gap=distance(x.p,y.p),goalGap=distance(x.goal,y.goal);
        if(gap<=.01)near++;
        if(goalGap<=.01)sameGoal++;
        if(x.status===y.status&&x.on===y.on&&x.hasPath===y.hasPath&&x.pending===y.pending&&x.link===y.link)status++;
        if(gap>worst){worst=gap;worstFrame=x.frame;worstAgent=x.i}
        if(x.query>=0&&y.query>=0){
            comparable++;
            if(x.query===y.query)queries++;
            if(x.nodes===y.nodes)counts++;
            if(x.visits===y.visits)visits++;
        }
    }
    // Follow each agent up to its first different sampled destination.
    // A shared random sequence can diverge after the order of arrivals changes.
    // Keep the full comparison above, even after another target is selected.
    const seen=new Set(),beforeGoalChange={count:0,near:0,worst:0,first:[]};
    for(let i=0;i<a.length;i++){
        const x=a[i],y=d[i];
        if(seen.has(x.i))continue;
        if(distance(x.goal,y.goal)>.01){
            beforeGoalChange.first.push({agent:x.i,frame:x.frame});
            seen.add(x.i);
            continue;
        }
        const gap=distance(x.p,y.p);
        beforeGoalChange.count++;
        if(gap<=.01)beforeGoalChange.near++;
        beforeGoalChange.worst=Math.max(gap,beforeGoalChange.worst);
    }
    const times=Array.from({length:frames},(_,i)=>data.readUInt32LE(2*size+4*i));
    assert(times.every(x=>x>0));
    times.sort((x,y)=>x-y);
    return {source,frames,agents,count:a.length,near,sameGoal,status,comparable,queries,counts,visits,
        worst,worstFrame,worstAgent,beforeGoalChange,player:summary(a),simulator:summary(d),
        fps:frames*1e6/times.reduce((x,y)=>x+y),p95:times[Math.ceil(.95*frames)-1]/1e3,
        late:times.filter(x=>30*x>1e6).length};
}

export function captureRoutes(lines,proof,parent,report){
    const label=proof.label;
    assert(Object.hasOwn(routes,label)&&report.unity==='6000.7.1f1'&&report.accepted&&report.signatureVerified);
    const reference=readFileSync(join(parent,'routes.values'));
    assert.equal(reference.length,len(routes[label].agents));
    const log=readFileSync(join(parent,'capture.log'),'utf8');
    assert(log.includes('Routes player '+label+' 240 '+routes[label].agents)&&!log.includes('Exception:'));
    const pair=Buffer.concat([reference,readRoutes(lines,label)]);
    const bytes=gzipSync(pair,{level:9});
    proof.comparison={...compareRoutes(label,pair),captureSha256:sha(bytes)};
    return bytes;
}

export function verifyRoutes(proof,bytes){
    const label=proof.label;
    assert(Object.hasOwn(routes,label));
    assert.equal(proof.packageId,'dev.polyspecs.tests.'+label);
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.mode,'Standalone');
    assert.equal(proof.errors,0);
    assert(proof.usage.entered>=4);
    assert(proof.checkpoints.includes(title(label))&&proof.checkpoints.some(k=>k.startsWith('60 frames |')));
    const actual=compareRoutes(label,gunzipSync(bytes,{maxOutputLength:2*len(6)+4*frames}));
    assert.deepEqual(proof.comparison,{...actual,captureSha256:sha(bytes)});
    return actual;
}
