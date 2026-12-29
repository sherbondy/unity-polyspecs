// Compare binary32 samples from the same C# clients in a standalone
// player and a signed Lens. Integer payloads use exact 16-bit words.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';
import {showroom} from './showroom-controls.mjs';

// The window player projects between local and screen pixel grids.
// Only these transformed positions use a subpixel bound. Matrices,
// scalar values, dimensions and all other controls keep their own bounds.
function windowCoordinate(s,i){
    if(!s.window)return false;
    const end=s.phases.findIndex(p=>i<p[1]);
    const j=i-(end?s.phases[end-1][1]:0)-1; // skip the per-phase counter
    if(j<0)return false;
    if(end===10)return j<4||j>=6; // explicit scroll position at 4..5
    if(end===11)return j>=10;
    if(end>1)return false;
    return [0,1,2,3,4,5,8,9].includes(j%20);
}
const specs={
    ...showroom,
    daylight:{checks:749,count:555,key:'Hall',title:'Daylight',
        clients:['DaylightTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[9,6],[17,19],[19,32],[735,435],[740,500],[742,513],[744,527],[745,540],[747,554],[749,555]],
        digest:'767e8d6dc03b18e3ed6a0746ba2f0461ea1c6b1a7657e44c0976112962fd4feb'},
    folio:{checks:7,count:1642,key:'Hall',title:'Folio',
        clients:['FolioTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[7,490],[7,618],[7,746],[7,874],[7,1002],[7,1130],[7,1258],[7,1386],[7,1514],[7,1642],[7,1642]],
        digest:'90577ace37eed61e39ce3b41f01375aa8165c92f89191548d1bc7d8385178d72'},
    inversion:{checks:40,count:160,key:'Hall',title:'Inversion',
        clients:['InversionTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[8,32],[16,64],[24,96],[32,128],[40,160]],
        digest:'840a705015e42813ec7ab095b372dc5a2d7e560327e2b104aa36464046aad4f3'},
    luma:{checks:12,count:44,key:'Hall',title:'Luma',
        clients:['LumaTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[6,11],[8,22],[10,33],[12,44],[12,44]],
        digest:'88256fbcc4e5ce64da070a34fc865b6684c27cdff055f9c73dfab846ba5c4613'},
    occlusion:{checks:90,count:360,key:'Hall',title:'Occlusion',
        clients:['OcclusionTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[18,72],[36,144],[54,216],[72,288],[90,360]],
        digest:'a46f8b72d39e9f47aff62985bb97eb7165d5431201f7f07cd2a0e91f9cb1aa71'},
    piers:{checks:130,count:109,key:'Hall',title:'Piers',
        clients:['PiersTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[21,7],[36,28],[48,30],[60,48],[76,73],[89,91],[106,93],[117,107],[123,108],[130,109]],
        digest:'012f534f57ca0741d5b2f18b5ec55a83302fda54fd88c595ed73843d7a00dea0'},
    plates:{checks:263,count:1043,key:'Hall',title:'Plates',
        clients:['PlatesTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[47,178],[90,351],[133,524],[176,697],[219,870],[263,1043]],
        digest:'2a7233a4a3d9405b8af9c7381a1866ac31ffcbb088ec093a2b2faca164057c3e'},
    reframe:{checks:63,count:722,key:'Hall',title:'Reframe',
        clients:['ReframeTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[12,92],[19,182],[26,272],[33,362],[40,452],[47,542],[54,632],[63,722]],
        digest:'e22c1c2f195f56449c3e0ad10bf9e54057fba759f4fba480e6b01f94d63f4299'},
    signal:{checks:95,count:119,key:'Hall',title:'Signal',
        clients:['SignalTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[28,59],[39,69],[50,79],[62,89],[73,99],[84,109],[95,119]],
        digest:'ff66fcec1b1906ee2b5f1cfbaa166ddee7a56efb6bda7c9e74a535578f7e761b'},
    soundstage:{checks:70,count:278,key:'Hall',title:'Soundstage',
        clients:['SoundstageTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[16,21],[19,37],[23,53],[26,69],[29,85],[32,101],[35,117],[38,133],[41,149],[44,165],[48,181],[51,197],[54,213],[57,229],[60,245],[64,261],[69,278],[70,278]],
        digest:'5c3e9315cefd6c700addf699e179f03ceba6f93a853dcd89d137717b0b3eddd4'},
    stash:{checks:43,count:660,key:'Hall',title:'Stash',
        clients:['StashTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[2,33],[4,66],[6,99],[8,132],[10,165],[12,198],[14,231],[16,264],[18,297],[20,330],[22,363],[24,396],[26,429],[28,462],[30,495],[32,528],[34,561],[36,594],[38,627],[40,660],[43,660]],
        digest:'12f23255cd872b90cc5f9c323d1ef549111d9db4c88fe7608858286be1d19087'},
    swatch:{checks:14,count:198,key:'Hall',title:'Swatch',
        clients:['SwatchTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[6,22],[7,44],[8,66],[9,88],[10,110],[11,132],[12,154],[13,176],[14,198],[14,198]],
        digest:'e4f754f5db396b9ca38d9140e7ebe11d0ec79165ab11449a47629114d8c4da06'},
    theatre:{checks:163,count:304,key:'Hall',title:'Theatre',
        clients:['TheatreTrial.cs','HallTrial.cs','HallCapture.cs'],
        phases:[[12,7],[19,21],[26,35],[33,49],[40,63],[47,77],[54,91],[61,105],[68,119],[76,133],[83,147],[90,161],[97,175],[104,189],[111,203],[118,217],[125,231],[132,245],[139,259],[146,273],[153,287],[160,301],[161,301],[163,304]],
        digest:'ed1458b64e224dfbc0f662146c7e296df8ae9c8daa161fe88a57e5a216a00159'},
    acoustics:{checks:84,count:666,key:'Rigs',title:'Acoustics',
        clients:['RoomTrial.cs','RigCapture.cs'],fixture:'Ridge.mixer',
        phases:[[17,109],[21,114],[30,124],[35,129],[39,134],[43,139],[68,556],[68,557],[73,557],[76,557],[84,666]],
        digest:'64e991e754b8cb564963289007dc4f11bb7c6bc26197c48b58990b86058b761f'},
    batchqueries:{checks:262,count:781,key:'Rigs',title:'Batches',
        clients:['CastTrial.cs','RigCapture.cs'],
        phases:[[87,386],[204,683],[240,707],[262,781]],
        digest:'fe27ccb44aca6a9ff142e13e82aaaae6ab2484d939f952b91eff2394e6fdfd19'},
    devices:{checks:173,count:566,key:'Rigs',title:'Device layouts',
        clients:['DeviceLayoutTrial.cs','RigCapture.cs'],
        phases:[[10,6],[19,68],[26,99],[42,136],[46,167],[89,231],[99,257],[101,299],[105,325],[113,354],[116,377],[149,464],[165,551],[170,561],[172,565],[173,566]],
        digest:'bfb998a839f6f1518011e70971862064fef8c3a3027b1aec76510037c167b124'},
    filters:{checks:79,count:1069,key:'Rigs',title:'Filters',
        clients:['FilterTrial.cs','RigCapture.cs'],
        phases:[[7,58],[8,81],[14,129],[70,997],[71,1059],[74,1068],[76,1068],[79,1069]],
        digest:'fc0d3097f91a45e1b4189f7d5367a35a1a97e9bb21e95c843eb86a6bd0e48144'},
    formation:{checks:666,count:3138,key:'Rigs',title:'Formation',
        clients:['FormationTrial.cs','RigCapture.cs'],
        phases:[[9,83],[33,188],[57,293],[81,398],[105,503],[129,608],[153,713],[177,818],[201,923],[225,1028],[249,1133],[273,1238],[297,1343],[321,1448],[345,1553],[369,1658],[393,1763],[417,1868],[441,1973],[465,2078],[489,2183],[513,2288],[537,2393],[561,2498],[585,2603],[650,2818],[666,3138]],
        digest:'f81bb85a3c0f6bf806c02273401e6ab6364f3830b896363d0211ad225ffb025e'},
    geometry:{checks:296,count:3189,key:'Rigs',title:'Geometry',
        clients:['GeometryTrial.cs','RigCapture.cs'],
        phases:[[23,335],[41,642],[60,961],[78,1200],[100,1488],[131,1571],[150,1890],[169,2141],[188,2358],[213,2486],[236,2532],[259,2900],[282,3161],[296,3189]],
        digest:'06fda42264f21d0ce6b1df20aa489caa4423039b7581be9b25b805a16f2fd060'},
    savegraph:{checks:299,count:1198,key:'Rigs',title:'Save graph',
        clients:['SaveTrial.cs','RigCapture.cs'],
        phases:[[9,13],[27,43],[30,44],[40,61],[53,70],[80,107],[151,232],[221,357],[226,745],[233,1133],[235,1134],[299,1198]],
        digest:'718a0728d72a4cc86eee2d9c68b3c92a48a29151610a16bc5ca9d808f218ccea'},
    sheetgui:{checks:61,count:254,key:'Rigs',title:'Panel layout',window:true,
        clients:['PanelTrial.cs','RigCapture.cs'],
        phases:[[9,121],[15,182],[18,199],[25,204],[28,207],[32,210],[35,213],[39,218],[43,223],[47,224],[52,239],[57,252],[61,254]],
        digest:'5c2c788ddedf39f7dd4a190cdf256ed5dcd762d3dfab6b3930e40bcae39e28ef'},
    valley:{checks:204,count:1167,key:'Rigs',title:'Valley',
        clients:['ValleyTrial.cs','RigCapture.cs'],
        phases:[[2,49],[4,86],[6,123],[8,160],[10,197],[12,234],[14,271],[16,308],[18,345],[20,382],[22,419],[24,456],[29,509],[34,562],[39,615],[44,668],[92,1039],[204,1167]],
        digest:'c8c562dad3b7090f91f5958a5c340623bb16d44425761b4533e7d2642d3adacf'},
    queryarrays:{checks:168,count:564,key:'Cells',title:'Queries',
        clients:['QueryTrial.cs','CellCapture.cs','ContactWitness.cs'],
        phases:[[12,111],[24,222],[37,235],[50,248],[75,334],[78,352],[93,390],[106,393],[112,495],[121,502],[128,509],[135,516],[142,519],[145,528],[152,540],[159,552],[161,555],[163,559],[168,564]],
        digest:'5047d8f09356dcfbd70361106e8546e5af809d9cd2a3a2fdfa9af8f2823d683f'},
    polygonpaths:{checks:41,count:1223,key:'Cells',title:'Regions',
        clients:['ContoursTrial.cs','CellCapture.cs'],
        phases:[[2,62],[4,124],[6,186],[8,248],[10,310],[12,372],[24,902],[38,1094],[41,1223]],
        digest:'dd52efb60b8bdbacfffa1e8569e1f938a486ac0943dcf57531732eb94300953a'},
    tileedits:{checks:719,count:5268,key:'Cells',title:'Tile edits',
        clients:['BoardTrial.cs','CellCapture.cs','TickerTile.cs'],
        phases:[[21,34],[27,50],[51,188],[64,400],[74,514],[275,1986],[482,3458],[689,4930],[710,5183],[719,5268]],
        digest:'0ec585ffc0158840f9bb43e1102dbae78234d4395406056540763960a378c6d0'},
    'xr-selection':{checks:193,count:1427,key:'Selection',title:'Selection',
        clients:['SelectionTrial.cs','SelectionCapture.cs']},
    deformation:{checks:221,count:5390,key:'Skin',title:'Deformation',
        clients:['DeformationTrial.cs','SkinCapture.cs']},
    hierarchy:{checks:146,count:503,key:'Tree',title:'Hierarchy',
        clients:['HierarchyTrial.cs','HierarchyWitness.cs','TreeCapture.cs']},
    duration:{checks:63,count:2176,key:'Clock',title:'Frame',
        clients:['FrameTrial.cs','ClockCapture.cs']}
};
const resultLine=({title,checks,count})=>title+' | '+checks+' checks, '+count+' measurements PASS';
const driver=s=>s.key==='Hall'?'HallTrace.js':s.key==='Rigs'?'RigTrace.js':s.key==='Cells'?'CellTrace.js':s.key==='Selection'?'GrabSelectionTrace.js':s.key==='Skin'?'SkinTrace.js':s.key==='Clock'?'FrameSeriesTrace.js':'TreeTrace.js';
const exporter=s=>s.group?'ShowroomTrials.cs':s.key==='Hall'?'HallTrials.cs':s.key==='Rigs'?'RigTrials.cs':s.key==='Cells'?'CellTrials.cs':s.key==='Selection'?'GrabSelectionTrials.cs':s.title+'Trials.cs';
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const read=file=>readFileSync(file,'utf8');
// The isolated controls use fixed public digests. Return copies so a host
// script cannot change the reference used by a later receipt comparison.
export function hallControls(group='hall'){
    assert(['hall','showroom','builtin'].includes(group));
    return Object.fromEntries(Object.entries(specs).filter(([,s])=>s.key==='Hall'&&(s.group||'hall')===group)
        .map(([key,{checks,count,phases,digest}])=>[key,{checks,count,phases:phases.map(row=>row.slice()),digest}]));
}

function sources(s){
    const files=[...s.clients.map(x=>'Runtime/'+x),'Editor/'+exporter(s),'Interop/'+driver(s)];
    if(s.group)files.push('Fixtures/showroom-inputs.json');
    if(s.fixture)files.push('Fixtures/'+s.fixture);
    return Object.fromEntries(files.map(path=>[path,hash('Validation/'+path)]));
}
function unpack(encoded,count){
    const b=Buffer.from(encoded,'base64');
    assert.equal(b.toString('base64'),encoded);
    assert.equal(b.length,4*count);
    const floats=Array.from({length:count},(_,i)=>b.readFloatLE(4*i));
    assert(floats.every(Number.isFinite));
    return floats;
}
const angles=new Set([80,253,291,329,367,388].flatMap(first=>Array.from({length:6},(_,i)=>first+i)));
export function verifySamples(proof){
    const s=specs[proof.label];
    assert(s&&Object.hasOwn(specs,proof.label));
    requireComparison(proof,proof.label,proof.label==='xr-selection'?'selection':proof.label);
    const {checks,count}=s;
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.checkpoints.filter(line=>line===resultLine(s)).length,1);
    const q=proof.comparison;
    assert.deepEqual(q.sources,sources(s));
    assert.equal(q.checks,checks);
    assert.equal(q.count,count);
    assert.equal(q.player,'StandaloneOSX');
    assert.equal(proof.methods,proof.usage.emittedMethods);
    assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods);
    assert(proof.usage.reached>0&&proof.usage.reached<=proof.usage.slots);
    const a=unpack(q.reference,count),b=unpack(q.simulator,count);
    if(s.phases){
        const bytes=Buffer.from(q.reference,'base64');
        const sha=buffer=>createHash('sha256').update(buffer).digest('hex');
        assert.deepEqual(q.phases,s.phases);
        const attachments=proof.label==='queryarrays';
        if(attachments){
            assert.deepEqual(q.listReference,['PolygonCollider2D.GetPath','CompositeCollider2D.GetPath']);
            // On two clean player exports Unity registered the child sensor
            // and the solid in opposite orders. Keep both sequences raw.
            assert([s.digest,'dec73cfc11524b3b0dbe9b3d7500a03f370c96e098adfd61342f6b1d9b3b15f5'].includes(sha(bytes.subarray(0,495*4))),'Changed Unity query control');
            assert.equal(sha(bytes.subarray(495*4,528*4)),'4cf7126bde4975a7b645e0ecc444a3d5a66cfc476f72c58c8f4c6ec19939a2b0','Changed Unity contact lifecycle');
            assert.equal(sha(bytes.subarray(528*4)),'c29a4d0a73e7f1e95bfda79f9c193abced3e48e356c58d793372617519973c5a','Changed Unity moving platform');
            for(const stream of [a,b]){
                assert.equal(stream[250],2);
                assert.equal(stream[253],2);
                const pair=stream.slice(251,253);
                assert.deepEqual([...pair].sort(),[1,2]);
                assert.deepEqual(stream.slice(254,256),pair,'List and allocated attachment order disagree');
            }
        }else{
            assert.equal(sha(bytes),s.digest,'Changed Unity control for '+proof.label);
            assert.equal(q.listReference,undefined);
        }
        let exact=0,orderDifferences=0,worst=0;
        for(let i=0;i<count;i++){
            const error=Math.abs(a[i]-b[i]);
            if(error===0)exact++;
            else if(attachments&&[251,252,254,255].includes(i)){
                orderDifferences++;
                continue;
            }
            // The final PPv2 pass dithers RGB, even with grain disabled.
            // Keep both byte streams. Permit only adjacent byte levels
            // for this output and leave alpha and every other test alone.
            else if(proof.label==='afterglow'){
                assert.notEqual(i%4,3,'Alpha must match at channel '+i);
                for(const x of [a[i],b[i]]){
                    assert(x>=0&&x<=1&&Math.fround(Math.round(x*255)/255)===x,'Expected an 8-bit channel');
                }
                assert.equal(Math.abs(Math.round(a[i]*255)-Math.round(b[i]*255)),1,'Dithered pixel '+i);
            }
            else assert(error<=(windowCoordinate(s,i)?1e-4:1e-5),'Phase '+q.phases.findIndex(p=>p[1]>i)+' sample '+i+' differs by '+error);
            worst=Math.max(worst,error);
        }
        assert(orderDifferences===0||orderDifferences===4);
        return {checks,count,exact,orderDifferences,worst};
    }
    if(proof.label==='xr-selection'){
        for(const v of [a,b]){
            const close=(start,expected)=>expected.forEach((n,i)=>assert(Math.abs(v[start+i]-n)<=.00005,
                'Unexpected socket value '+(start+i)));
            assert.equal(v[0],101);
            assert.deepEqual(v.slice(1228,1230),[0,1]); // pre-flush counts in the pinned XRI player
            close(1230,[.2,.08,.09,.12,0,.3,.4,.9]);
            close(1268,[.0088,.0117,.0096]); // fixed scale is relative to the initial size
            close(1283,[.15,.16,.17,.33,.44,1.05]);
            close(1319,[.13538462,.16,.09846154]); // aspect-preserving fit
            close(1334,[.33,.51,1.05]); // one 7 cm offset on drop
            close(1379,[.11,.13,.08]);
            // Integer observations must be exact on each side. The three
            // counts track the two interactors and the shared interactable.
            assert.deepEqual(v.slice(1382,1412),[
                0,0,0, 1,0,1, 0,0,0, 1,0,1, 1,0,1, 1,1,2, 1,0,1, 0,0,0, 0,1,1, 0,0,0
            ],'Selection lists');
            // Number hovered by the socket, then owners of each target.
            assert.deepEqual(v.slice(1412),[0,0,0, 1,1,0, 2,1,1, 1,0,1, 0,0,0],'Hover lists');
        }
        let peak=0,exact=0;
        for(let i=0;i<count;i++){
            const delta=Math.abs(a[i]-b[i]);
            assert(delta<=5e-5,'Selection sample '+i);
            if(!delta)exact++;
            peak=Math.max(peak,delta);
        }
        return {checks,count,exact,peak};
    }
    if(proof.label==='deformation'){
        // The driver reads two views of the last submitted draw. There
        // is no motion-vector pass in this project. The buffers must
        // agree even across an asset replacement and a flag change.
        const switches=[1,1,1,1,0,0,1,1,1,1,1,1];
        for(const v of [a,b]){
            assert.deepEqual(v.slice(0,4),[1,1,0,0]);
            for(const [phase,on] of switches.entries()){
                const i=296+235*phase;
                const target=phase>=7&&phase<=10?57:49;
                assert.deepEqual(v.slice(i,i+2),[target,target]);
                assert.equal(v[i+82],on);
                for(let j=i+2;j<i+82;j+=2)assert.equal(v[j],v[j+1],'Unexpected motion vector history');
                if(phase<11)for(const start of [i+153,i+229])
                    assert.deepEqual(v.slice(start,start+6),[2,0,1,2,3,0]);
            }
        }
        let peak=0,exact=0;
        for(let i=0;i<count;i++){
            const delta=Math.abs(a[i]-b[i]);
            assert(delta<=5e-5,'Deformation sample '+i);
            if(!delta)exact++;
            peak=Math.max(peak,delta);
        }
        return {checks,count,exact,peak};
    }
    if(proof.label==='duration'){
        for(let i=0;i<count;i++){
            assert(Number.isInteger(a[i])&&a[i]>=0&&a[i]<65536);
            assert.equal(a[i],b[i],'Clock word '+i);
        }
        // Decoded numerator and denominator at the first, twelfth and
        // thirteenth update. Include the return to the engine clock.
        const rate=i=>a[i+4]+65536*a[i+5];
        assert.deepEqual([rate(1760),a[1768],rate(2080),rate(2112),rate(2144)],
            [30000,1001,24,30000,141120000]);
        return {checks,count,exact:count};
    }
    assert.deepEqual(a.slice(38,54),[2,4,5,2,4,5,1,2,3,4,5,2,3,4,5,10]);
    assert(a.includes(4800)&&a.includes(3801)&&a.includes(3201));
    let exact=0,scalar=0,degrees=0;
    for(let i=0;i<count;i++){
        const d=Math.abs(a[i]-b[i]);
        if(i<54||i>=409){assert(Number.isInteger(a[i]));assert.equal(a[i],b[i],'Hierarchy event '+i);exact++}
        else if(angles.has(i))degrees=Math.max(degrees,d);
        else scalar=Math.max(scalar,d);
    }
    assert(scalar<=.00001&&degrees<=.001,'Transform values exceed the declared limits');
    return {checks,count,exact,scalar,degrees};
}
export function captureSamples(lines,proof,folder){
    const s=specs[proof.label],{key,title,count,checks,clients}=s;
    if(s.phases)return capturePhases(lines,proof,folder,s);
    const dir=resolve(folder,'..'),lab=resolve(dir,'../..');
    assert.match(basename(dir),new RegExp('^'+key+'Case-[a-f0-9]{32}$'));
    const ref=readFileSync(join(dir,key.toLowerCase()+'.values'));
    assert.equal(ref.readInt32LE(),checks);
    assert.equal(ref.length,4+4*count);
    const message=key+' measurements '+checks+' '+count+' True';
    assert(read(join(dir,'capture.log')).split(/\r?\n/).some(x=>x.trim()===message));
    const roots=['Assets','AgentScripts'].map(f=>join(lab,f,key+'Cases')).filter(existsSync);
    assert.equal(roots.length,1);
    for(const name of clients)assert.equal(hash(join(roots[0],name)),hash('Validation/Runtime/'+name));
    assert.equal(hash(join(lab,'AgentScripts',key+'Export.cs')),hash('Validation/Editor/'+exporter(s)));
    const code=read(join(folder,'Assets/Bridge.js'));
    assert(code.includes(read('Validation/Interop/'+driver(s)).trim()));
    const data=readTrace(lines,title,count*4);
    proof.comparison={sources:sources(s),checks,count,player:'StandaloneOSX',
        reference:ref.subarray(4).toString('base64'),simulator:data.toString('base64')};
    verifySamples(proof);
}

function capturePhases(lines,proof,folder,s){
    const {label}=proof,{title,count,checks,phases,clients}=s;
    const dir=resolve(folder,'..'),project=resolve(dir,'../../..');
    assert.equal(basename(dir),label);
    const titleDir=basename(resolve(dir,'..'));
    assert(titleDir.startsWith(s.key+'-')&&/^[a-zA-Z]+-[a-f0-9]{32}$/.test(titleDir));
    const values=readFileSync(join(dir,'player.values'));
    const offsets=readFileSync(join(dir,'player.phases'));
    assert.equal(values.readInt32LE(),checks);
    assert.equal(values.length,4+count*4);
    assert.equal(offsets.length,phases.length*8);
    const log=read(join(dir,s.window?'../window.log':'../capture.log')).split(/\r?\n/);
    const marker=s.key+' | '+[label,phases.length,checks,count].join(' ');
    assert.equal(log.filter(l=>l.trim()===marker).length,1,'Unity control failed '+label);
    const stages=lines.filter(l=>l.startsWith(title+' phase '));
    assert.equal(stages.length,phases.length);
    for(const [i,p] of phases.entries()){
        assert.deepEqual([offsets.readInt32LE(8*i),offsets.readInt32LE(8*i+4)],p);
        assert.equal(stages[i],title+' phase '+i+' '+p.join(' '));
    }
    if(s.group){
        const input=join(project,'Inputs/showroom-inputs.json');
        assert.equal(hash(input),hash('Validation/Fixtures/showroom-inputs.json'));
        for(const [file,digest] of Object.entries(JSON.parse(read(input)))){
            assert(file.startsWith('Assets/')&&!file.includes('..'));
            assert.equal(hash(join(project,file)),digest,'Changed sample '+file);
        }
    }
    const board=s.key==='Cells',root=join(project,board?'Assets/BoardValidation':'Assets');
    for(const name of clients)assert.equal(hash(join(root,name)),hash('Validation/Runtime/'+name));
    assert.equal(hash(join(project,'AgentScripts',board?'CellExport.cs':exporter(s))),hash('Validation/Editor/'+exporter(s)));
    if(s.fixture)assert.equal(hash(join(root,'Resources',s.fixture)),hash('Validation/Fixtures/'+s.fixture));
    assert(read(join(folder,'Assets/Bridge.js')).includes(read('Validation/Interop/'+driver(s)).trim()));
    const got=readTrace(lines,title,count*4);
    proof.comparison={sources:sources(s),checks,count,phases,player:'StandaloneOSX',
        reference:values.subarray(4).toString('base64'),simulator:got.toString('base64')};
    if(label==='queryarrays')proof.comparison.listReference=['PolygonCollider2D.GetPath','CompositeCollider2D.GetPath'];
    return verifySamples(proof);
}
