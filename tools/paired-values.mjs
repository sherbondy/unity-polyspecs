// The Player writes a section table and little-endian floats. The Lens sends
// the same sections in numbered chunks. No input to either test is reconstructed
// from the recorded answers.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {readReferenceInputs,verifyReferenceInputs} from './reference-clock.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
function decode(text,size){
    assert.equal(typeof text,'string');
    assert.equal(text.length,4*Math.ceil(size/3),'base64 length');
    const data=Buffer.from(text,'base64');
    assert.equal(data.length,size,'decoded length');
    assert.equal(data.toString('base64'),text);
    return data;
}

// Stage-player uses the same templates. Bind the exact trace, capture and
// controller inputs to each receipt so a drift in either transport is visible.
export function probeSources(root,title,sections){
    const profile=JSON.parse(readFileSync(join(root,'Players/probes.json'),'utf8'))[title];
    assert(profile&&profile.sections===sections,'Check the probe section count for '+title);
    const render=name=>readFileSync(join(root,'Players',name),'utf8')
        .replaceAll('@Name@',title).replaceAll('@SYMBOL@',title.toUpperCase())
        .replaceAll('@label@',title.toLowerCase()).replaceAll('@Hz@',String(profile.hz))
        .replaceAll('@Timed@',String(!!profile.timing))
        .replaceAll('@Sections@',String(profile.sections));
    const replay=profile.replay;
    if(replay!==undefined){
        assert(!profile.controls&&typeof replay==='string');
        assert.match(replay,/^[A-Z][A-Za-z0-9]+$/);
    }
    const input=profile.controls?'Controls':replay;
    const keys=input?render(title+'/Interop/'+input+'.js').trim():'const keys=null;';
    const before=replay?'        replay'+replay+'(s,t);\n':'';
    let trace=render('Trace.js.in').replace('@BeforeFrame@',()=>before).replace('@Controls@',()=>keys);
    const group=profile.project;
    if(group!==undefined)assert.match(group,/^[A-Z][A-Za-z0-9]+$/);
    let surface='';
    if(profile.offscreen){
        assert(!profile.foreground&&profile.packages?.['render-pipelines.universal']);
        const dims=profile.window;
        assert(dims.length===2&&dims.every(v=>Number.isSafeInteger(v)&&v>0&&v<=4096));
        surface=render('Offscreen.cs.in').replace('@Width@',dims[0]).replace('@Height@',dims[1])+'\n';
    }
    let step=profile.realtime?'\n        System.Threading.Thread.Sleep(2);':'';
    if(Object.hasOwn(profile,'renderCamera')){
        assert(profile.renderCamera===true&&!profile.offscreen&&!profile.foreground&&profile.packages?.['render-pipelines.universal'],
            'Camera rendering requires a batch URP player with its own target');
        step+='\n'+render('CameraStep.cs.in').trimEnd();
    }
    if(profile.recordDisplay)assert(profile.recordClock===true,'Recorded displays require a reference clock');
    if(profile.recordClock){
        assert(profile.recordClock===true&&!profile.realtime&&!profile.offscreen&&!profile.foreground&&!profile.renderCamera);
        surface='    readonly System.Collections.Generic.List<double> frames = new System.Collections.Generic.List<double>();\n';
        step='\n        frames.Add(Time.unscaledTimeAsDouble);';
        trace=trace.replace('    let frame=0,','    const timestamps=null;\n    let frame=0,')
            .replace('        frame++;',`        if(!frame)s.call('Time','set_captureFramerate',null,[${profile.hz}]);
        if(!timestamps||frame>=timestamps.length&&!t?.complete)
            throw Error('Reference intervals exhausted for ${title}');
        const step=frame<timestamps.length?timestamps[frame]-(frame?timestamps[frame-1]:0):1/${profile.hz};
        frame++;`)
            .replace('return {frameDelta:1/'+profile.hz+'};','return {frameDelta:step};');
    }
    let capture=render('Capture.cs.in')
        .replace('@Surface@',()=>surface)
        .replace('@Pacing@',()=>step)
        .replace('@OtherProject@',group?'&&!dest.Contains("/'+group+'/Builds/'+title+'-")':'');
    if(profile.recordClock){
        const writer='        using(var file=new BinaryWriter(File.Open(Path.Combine(dest,"'+title.toLowerCase()+'.values")';
        const clock=`        using(var output=new BinaryWriter(File.Open(Path.Combine(dest,"frames.bin"),FileMode.CreateNew)))
            foreach(var stamp in frames)output.Write(stamp);
`;
        const display=profile.recordDisplay?`        using(var displayFile=new BinaryWriter(File.Open(Path.Combine(dest,"display.bin"),FileMode.CreateNew))) {
            displayFile.Write(Screen.width);displayFile.Write(Screen.height);displayFile.Write(Screen.dpi);
        }
`:'';
        assert.equal(capture.split(writer).length,2,'Reference writer');
        capture=capture.replace(writer,clock+display+writer);
    }
    return {trace,capture};
}

// Simulation time is fixed by the probe. Measure real callback intervals
// independently, including loads and frame stalls, before encoding the trace.
export function pace(intervals,bounds){
    assert(Array.isArray(bounds)&&bounds.length===2);
    const [min,max]=bounds;
    assert(Number.isSafeInteger(min)&&Number.isSafeInteger(max)&&min>=1&&min<=max&&max<=900);
    assert(Array.isArray(intervals)&&intervals.length>=min&&intervals.length<=max,'Incomplete frame intervals');
    for(const us of intervals)assert(Number.isSafeInteger(us)&&us>0&&us<=0xffffffff,'Invalid frame time');
    const sorted=intervals.slice().sort((a,b)=>a-b);
    const frames=sorted.length,micros=sorted.reduce((sum,x)=>sum+x,0);
    return {frames,micros,fps:frames*1e6/micros,p95:sorted[Math.ceil(.95*frames)-1]/1000,
        worst:sorted[frames-1]/1000,late:sorted.filter(t=>t*30>1e6).length};
}

export function paceLines(rows,title,bounds){
    const prefix=title+' intervals ',out=[];
    while(rows[0]?.startsWith(prefix)){
        const prefixAt=prefix+out.length+' ';
        assert(rows[0].startsWith(prefixAt),'Missing or repeated interval batch');
        const values=JSON.parse(rows.shift().slice(prefixAt.length));
        assert(Array.isArray(values)&&values.length>0&&values.length<=48);
        if(rows[0]?.startsWith(prefix))assert.equal(values.length,48,'Short interval batch');
        out.push(...values);
    }
    return {intervals:out,summary:pace(out,bounds)};
}

// Validate both halves of the usage bitmap independently of the reported
// totals. The declaration prefix need not end on a byte boundary. Counts
// guard against a missing execution path, never replace the player oracle.
function verifyCoverage(usage,methods,calls,label,completeExcept,unreached){
    const {slots,methods:emitted,bits}=usage;
    for(const n of [slots,emitted])assert(Number.isSafeInteger(n)&&n>0&&n<=0x1000000);
    const raw=decode(bits,Math.ceil((slots+emitted)/8));
    let entered=0,reached=0;
    const gaps=[];
    for(let i=0;i<raw.length*8;i++){
        if(!(raw[i>>>3]&(1<<(i&7)))){
            if(completeExcept&&i<slots)gaps.push(i);
            continue;
        }
        assert(i<slots+emitted,'Nonzero padding in '+label);
        if(i<slots)reached++;
        else entered++;
    }
    assert.equal(usage.entered,entered,label+' method entries differ from the bitmap');
    assert.equal(usage.reached,reached,label+' declaration count differs from the bitmap');
    assert(entered>=methods,label+' entered '+entered+' methods, expected at least '+methods);
    assert(reached>=calls,label+' reached '+reached+' declarations, expected at least '+calls);
    if(completeExcept){
        // Changing a wrapper into a direct binding can remove both managed
        // methods and nested calls. Check every remaining bit, including any
        // new sites introduced by a subsequent compiler.
        assert.equal(entered,emitted,label+' did not enter every emitted method');
        assert(Array.isArray(unreached),'Missing declaration locations for '+label);
        assert.deepEqual(unreached.map(row=>row[0]),gaps,'Missing or unexpected declaration gaps in '+label);
        assert.deepEqual(unreached.map(row=>row[1]).sort(),completeExcept.slice().sort(),'Unexpected untouched declarations in '+label);
    }else assert.equal(unreached,undefined,'Undeclared coverage exceptions for '+label);
}

export function pairedValues({title,stages,checks,methods,calls,sources,accept,completeExcept}){
    assert.match(title,/^[A-Z][a-zA-Z0-9]+$/);
    if(calls!==undefined)assert(Number.isSafeInteger(calls)&&calls>0);
    assert.equal(typeof accept,'function');
    if(completeExcept!==undefined){
        assert(calls!==undefined&&Array.isArray(completeExcept));
        assert(completeExcept.every(s=>typeof s==='string'&&s.includes('::')));
        assert.equal(new Set(completeExcept).size,completeExcept.length,'Repeated coverage exception');
    }
    for(const n of [checks,methods,stages.length,sources.length])assert(Number.isSafeInteger(n)&&n>0);
    const label=title.toLowerCase();
    let total=0;
    const ends=stages.map(([name,count])=>{
        assert(name&&Number.isSafeInteger(count)&&count>0);
        total+=count;
        return total;
    });
    assert(total<=1000000);
    const header=4*(2+ends.length);
    const length=header+4*total;
    const marker=title+' | '+checks+' checks, '+total+' measurements PASS';
    const shared=sources.some(file=>file.startsWith('Players/'+title+'/'));
    const timing=root=>shared?JSON.parse(readFileSync(join(root,'Players/probes.json'),'utf8'))[title].timing:null;
    const observer=root=>probeSources(root,title,stages.length);
    const replay=root=>shared&&JSON.parse(readFileSync(join(root,'Players/probes.json'),'utf8'))[title];
    function targets(root){
        if(!shared)return;
        const {scriptTarget}=JSON.parse(readFileSync(join(root,'Players/probes.json'),'utf8'))[title];
        if(scriptTarget===undefined)return;
        assert(['StandaloneOSX','Android'].includes(scriptTarget),'Unknown managed code target');
        return {reference:'StandaloneOSX',scriptTarget};
    }
    const identity=root=>{
        const identities=new Set(sources);
        if(shared){
            const profile=JSON.parse(readFileSync(join(root,'Players/probes.json'),'utf8'))[title];
            if(profile.recordClock)identities.add('Players/RecordedClock.cs.in');
            if(!profile.defaultAssembly)identities.add('Players/'+title+'/Fixtures/'+title+'.asmdef');
            identities.add('Players/'+title+'/Editor/'+title+'Export.cs');
        }
        const hashes=[...identities].map(file=>digest(readFileSync(join(root,file))));
        if(shared){
            const {trace,capture}=observer(root);
            const profiles=JSON.parse(readFileSync(join(root,'Players/probes.json'),'utf8'));
            hashes.push(digest(trace),digest(capture),digest(JSON.stringify(profiles[title])));
        }
        return hashes.length===1?hashes[0]:hashes;
    };

    // Reject a stale observer before launching the second player. A
    // valid binary with a matching Unity log can still describe a
    // different number of contacts or an extra frame in one section.
    function checkLayout(data){
        assert.equal(data.length,length,title+' recording byte count');
        assert.equal(data.readUInt32LE(),stages.length,title+' section count');
        assert.equal(data.readUInt32LE(4),checks,title+' check count');
        for(const [i,bound] of ends.entries())
            assert.equal(data.readUInt32LE(8+4*i),bound,title+' section '+i+' end ('+stages[i][0]+')');
    }
    function compare(player,lens){
        checkLayout(player);
        checkLayout(lens);
        return stages.map(([stage,count],i)=>{
            let peak=0,equal=0,missed=0,first;
            for(let offset=0;offset<count;offset++){
                const address=header+4*(ends[i]-count+offset);
                const a=player.readFloatLE(address),b=lens.readFloatLE(address);
                assert(Number.isFinite(a)&&Number.isFinite(b),stage+' non-finite value');
                if(Object.is(a,b))equal++;
                const d=Math.abs(a-b);
                if(d>peak)peak=d;
                if(!accept(a,b,i,offset)){
                    first??={offset,player:a,lens:b};
                    missed++;
                }
            }
            return {stage,count,equal,peak,missed,...(first?{first}:{})};
        });
    }
    // Inspect requires a complete, source-matched capture even for a known
    // discrepancy. Only verify and capture can admit a passing comparison.
    function inspect(p,root='Validation'){
        assert.equal(p.runner,'Lens Studio Simulator');
        assert.equal(p.label,label);
        assert.equal(p.packageId,'dev.polyspecs.tests.'+label);
        assert.equal(p.mode,'Standalone');
        assert.equal(p.unity,'6000.7.1f1');
        assert.equal(p.signatureVerified,true);
        assert(Number.isSafeInteger(p.packageBytes)&&p.packageBytes>0&&p.packageBytes<=25_000_000);
        if(calls!==undefined)verifyCoverage(p.usage,methods,calls,title,completeExcept,p[label]?.unreached);
        else assert(Number.isSafeInteger(p.usage.entered)&&p.usage.entered>=methods);
        assert.equal(p.errors,0);
        assert.equal(p.warningCount,0);
        assert.equal(p.checkpoints.filter(l=>l===marker).length,1);
        assert(p.checkpoints.some(l=>l.startsWith('60 frames |')));
        const block=p[label];
        assert.deepEqual(block.source,identity(root));
        const control=replay(root);
        if(control.recordClock)verifyReferenceInputs(observer(root).trace,block.inputs,control.recordDisplay);
        else assert.equal(block.inputs,undefined);
        assert.deepEqual(block.targets,targets(root),'Reference and Lens targets for '+title);
        const a=decode(block.desktop,length),b=decode(block.lens,length);
        assert.equal(block.desktopSha256,digest(a));
        assert.equal(block.lensSha256,digest(b));
        const bounds=timing(root);
        if(bounds){
            const {intervals,summary}=block.timing;
            assert.deepEqual(summary,pace(intervals,bounds));
        }else assert.equal(block.timing,undefined);
        const actual=compare(a,b);
        assert.deepEqual(actual,block.summary);
        return actual;
    }
    function verify(p,root='Validation'){
        const actual=inspect(p,root);
        for(const r of actual)if(r.missed){
            const {offset,player,lens}=r.first;
            assert.fail(r.stage+' at index '+offset+' expected '+player+', recorded '+lens+
                ' ('+r.missed+' of '+r.count+' out of range, max absolute difference '+r.peak+')');
        }
        return actual;
    }
    function capture(lines,p,parent,root='Validation'){
        const a=readFileSync(join(parent,label+'.values'));
        const log=readFileSync(join(parent,'capture.log'),'utf8');
        assert(log.includes(title+' measurements '+checks+' '+total+' True')&&!log.includes('Exception:'));
        const control=replay(root);
        let inputs;
        if(control.recordClock)inputs=readReferenceInputs(parent,observer(root).trace,control.recordDisplay);
        else if(shared){
            const bridge=readFileSync(join(parent,'Project/Assets/Bridge.js'),'utf8');
            assert(bridge.includes(observer(root).trace.trim()),title+' signed trace differs from source');
        }
        const prefix=title+' stages ';
        // The game can also log under its own name. Reserve the entire
        // observer vocabulary so malformed or repeated records still fail.
        const channel=title+' ';
        const rows=lines.filter(l=>l.startsWith(channel)&&
            /^(?:(?:intervals|stages|data)(?:\s|$)|\|)/.test(l.slice(channel.length)));
        const intervalRange=timing(root);
        const measured=intervalRange?paceLines(rows,title,intervalRange):undefined;
        const first=rows.shift();
        assert(first.startsWith(prefix));
        const bounds=JSON.parse(first.slice(prefix.length));
        assert.deepEqual(bounds,ends);
        assert.equal(rows.pop(),marker);
        const b=Buffer.alloc(length);
        b.writeUInt32LE(stages.length);
        b.writeUInt32LE(checks,4);
        bounds.forEach((v,i)=>b.writeUInt32LE(v,8+4*i));
        const chunk=new RegExp('^'+title+' data (0|[1-9][0-9]*) (\\S+)$');
        let filled=0;
        for(const row of rows){
            const m=chunk.exec(row);
            assert(m&&Number(m[1])===filled,'expected next byte '+filled);
            const size=Math.min(384,4*total-filled);
            assert(size>0);
            decode(m[2],size).copy(b,header+filled);
            filled+=size;
        }
        assert.equal(filled,4*total);
        const profile=targets(root);
        let unreached;
        if(profile||completeExcept){
            const report=JSON.parse(readFileSync(join(parent,'report.json'),'utf8'));
            if(profile)assert.equal(report.playerTarget,profile.scriptTarget,'Unexpected player assembly target');
            assert.equal(report.sha256,p.packageSha256,'Different signed package');
            if(completeExcept){
                const {id,bits,slots,methods:emitted}=p.usage;
                assert.equal(report.apiUsageId,id,'Different declaration map');
                assert.equal(report.apiUsageSlots.length,slots);
                assert.equal(report.methods,emitted);
                const raw=decode(bits,Math.ceil((slots+emitted)/8));
                unreached=[];
                for(let i=0;i<slots;i++){
                    if(!(raw[i>>>3]&(1<<(i&7))))unreached.push([i,report.apiUsageSlots[i]]);
                }
            }
        }
        p[label]={source:identity(root),...(inputs?{inputs}:{}),...(unreached?{unreached}:{}),...(profile?{targets:profile}:{}),desktop:a.toString('base64'),desktopSha256:digest(a),
            lens:b.toString('base64'),lensSha256:digest(b),summary:compare(a,b),...(intervalRange?{timing:measured}:{})};
        verify(p,root);
    }
    return {capture,verify,inspect,checkLayout};
}
