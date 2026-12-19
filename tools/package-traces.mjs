// Compare numeric observations from the same C# client, including the
// original package implementation, in two independent runtimes. Keep the
// dependency sources, scenes, prefabs and generated executable private.
import {readFileSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import assert from 'node:assert/strict';
import {requireComparison} from './simulator-receipt.mjs';
import {fileURLToPath} from 'node:url';
import {captureOwner,verifyOwner} from './usage-evidence.mjs';
import {captureInk,verifyInk} from './glyph-pixels.mjs';

const cases={
    atlas:{name:'Atlas',scene:'AtlasScenes',checks:369,count:3328,prefix:'TMPro.',owner:'Unity.TextMeshPro',tolerance:.00005},
    flight:{name:'Flight',scene:'FlightScenes',checks:113,count:1200,prefix:'DG.Tweening.',owner:'DOTween',tolerance:.002},
    catalog:{name:'Catalog',scene:'CatalogScenes',checks:114,count:107,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    channels:{name:'Channels',scene:'ChannelsScenes',checks:169,count:112,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    detail:{name:'Detail',scene:'DetailScenes',checks:38,count:342,prefix:'RootMotion.FinalIK.',owner:'Assembly-CSharp-firstpass',tolerance:0.0001},
    focus:{name:'Focus',scene:'FocusScenes',checks:28,count:83,prefix:'TMPro.',owner:'Unity.TextMeshPro',tolerance:0},
    widgets:{name:'Widgets',scene:'WidgetsScenes',checks:47,count:137,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0.000001},
    panels:{name:'Panels',scene:'PanelsScenes',checks:115,count:320,prefix:'TMPro.',owner:'Unity.TextMeshPro',tolerance:0},
    dispatch:{name:'Dispatch',scene:'DispatchScenes',checks:43,count:40,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    pipeline:{name:'Pipeline',scene:'PipelineScenes',checks:95,count:88,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    gait:{name:'Gait',scene:'GaitScenes',checks:433,count:2736,prefix:'RootMotion.FinalIK.',owner:'Assembly-CSharp-firstpass',tolerance:0.0001},
    ticker:{name:'Ticker',scene:'TickerScenes',checks:73,count:2871,prefix:'DG.Tweening.',owner:'DOTween',tolerance:0},
    signals:{name:'Signals',scene:'SignalsScenes',checks:33,count:30,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    prism:{name:'Prism',scene:'PrismScenes',checks:14,count:2376,prefix:'DG.Tweening.',owner:'DOTween',tolerance:.0001},
    hops:{name:'Hops',scene:'HopsScenes',checks:73,count:1820,prefix:'DG.Tweening.',owner:'DOTween',tolerance:.001},
    badges:{name:'Badges',scene:'BadgesScenes',checks:60,count:409,prefix:'DamageNumbersPro.',owner:'DamageNumbersPro',tolerance:.0001},
    streams:{name:'Streams',scene:'StreamsScenes',checks:19,count:16,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    buffers:{name:'Buffers',scene:'BuffersScenes',checks:92,count:54,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    batch:{name:'Batch',scene:'BatchScenes',checks:23,count:14,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    asyncflow:{name:'AsyncFlow',scene:'LibraryScenes',checks:20,count:15,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    ribbons:{name:'Ribbons',scene:'RibbonsScenes',checks:27,count:1495,prefix:'DG.Tweening.',owner:'DOTween',tolerance:.00001},
    curves:{name:'Curves',scene:'CurvesScenes',checks:12,count:1518,prefix:'DG.Tweening.',owner:'DOTween',tolerance:.0001},
    reach:{name:'Reach',checks:351,count:2240,prefix:'RootMotion.FinalIK.',owner:'Assembly-CSharp-firstpass',tolerance:.004},
    timeline:{name:'Timeline',checks:17,count:1206,prefix:'DG.Tweening.',owner:'DOTween',tolerance:.002},
    async:{name:'Async',checks:18,count:10,prefix:'Cysharp.Threading.Tasks.',owner:'UniTask',tolerance:0},
    letter:{name:'Letter',checks:97,count:256,prefix:'TMPro.',owner:'Unity.TextMeshPro',tolerance:.0001},
    numbers:{name:'Numbers',checks:134,count:968,prefix:'DamageNumbersPro.',owner:'DamageNumbersPro',tolerance:.0001}
};
// Each label submits one stream per material. Recover the page assigned
// to every glyph from the trace. A slot need not equal the font page.
export function atlasStreams(values,onGlyph){
    const first='CDEFGHIJKLMNOPQRSTUV',second='ABXYZ0123456789VUTSRQPONMLKJIHGFEDC';
    const text=[first,first,second,second],glyphs=new Map(),stages=[];
    let at=0;
    for(const [stage,letters] of text.entries()){
        const expected=stage<2?4:6;
        assert.equal(values[at++],expected);
        assert.equal(values[at++],expected);
        const seen=new Set(),pages=[];
        for(let slot=0;slot<expected;slot++){
            const count=values[at++];
            assert(Number.isInteger(count)&&count>0&&count%4===0&&count<=4*letters.length);
            for(let v=0;v<count;v+=4){
                const [j,m,page,index]=values.slice(at,at+4);
                assert(Number.isInteger(j)&&letters[j]&&!seen.has(j));
                seen.add(j);
                assert.equal(m,slot);
                assert(Number.isInteger(page)&&page>=0&&page<expected);
                if(v===0)pages.push(page);
                assert.equal(pages[slot],page);
                assert.equal(index,v);
                const quad=values.slice(at+4,at+20);
                assert(quad[0]<quad[8]&&quad[1]<quad[5]);
                const uv=quad.filter((_,i)=>i%4>=2);
                assert(uv.every(x=>x>=0&&x<=1)&&uv[0]<uv[4]&&uv[1]<uv[3]);
                const identity=[page,...uv],letter=letters[j];
                if(glyphs.has(letter))assert.deepEqual(identity,glyphs.get(letter));
                else glyphs.set(letter,identity);
                onGlyph?.({stage,letter,page,slot,j,v,uv,quad});
                assert.deepEqual(values.slice(at+20,at+24),[255,255,255,255]);
                assert.deepEqual(values.slice(at+24,at+30),[v,v+1,v+2,v+2,v+3,v]);
                at+=30;
            }
        }
        assert.equal(seen.size,letters.length);
        assert.equal(new Set(pages).size,expected);
        stages.push(pages);
    }
    assert.equal(at,values.length);
    assert.equal(glyphs.size,new Set(first+second).size);
    assert.deepEqual(stages[0],stages[1]);
    assert.deepEqual(stages[2],stages[3]);
    assert(stages[2].some((page,i)=>page!==i));
    return {before:stages[0],after:stages[2],glyphs:glyphs.size,quads:text.reduce((n,t)=>n+t.length,0)};
}
export function clientCatalog(){
    const libraries={'Assembly-CSharp-firstpass':'Final IK','Unity.TextMeshPro':'TextMesh Pro',
        DamageNumbersPro:'Damage Numbers Pro',UniTask:'UniTask',DOTween:'DOTween'};
    return Object.entries(cases).map(([id,entry])=>{
        const library=libraries[entry.owner];
        assert(library);
        return {id,library,name:entry.name,checks:entry.checks,count:entry.count};
    });
}
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const read=path=>JSON.parse(readFileSync(path,'utf8'));
function pack(values){
    const raw=Buffer.alloc(values.length*4);
    values.forEach((n,i)=>{assert(Number.isFinite(n));raw.writeFloatLE(n,i*4)});
    return raw.toString('base64');
}
function unpack(data,count){
    const bytes=Buffer.from(data,'base64');
    assert.equal(bytes.toString('base64'),data);
    assert.equal(bytes.length,count*4);
    const values=Array.from({length:count},(_,i)=>bytes.readFloatLE(i*4));
    assert(values.every(Number.isFinite));
    return values;
}
// TMP_TextInfo.meshInfo[0] measures the first atlas only. Derive which
// characters contribute from the exported font before reading either trace.
// A dynamic font can span multiple textures even with short ASCII labels.
const panelAlphabet=Array.from(new Set('CopperJadeLapisPearlOcean0123456789extraApply')).sort().join('');
export function panelPages(assets){
    const settings=assets.find(asset=>asset.type==='TMPro.TMP_Settings');
    const asset=assets[settings.fields.m_defaultFontAsset.$asset];
    assert.equal(asset.type,'TMPro.TMP_FontAsset');
    const font=asset.fields;
    const glyphs=new Map(font.m_GlyphTable.map(g=>[g.m_Index,g.m_AtlasIndex]));
    const chars=new Map(font.m_CharacterTable.map(c=>[c.m_Unicode,glyphs.get(c.m_GlyphIndex)]));
    const pages=Array.from(panelAlphabet,c=>chars.get(c.codePointAt(0)));
    const count=font.m_AtlasTextureIndex+1;
    assert(Number.isSafeInteger(count)&&count>0&&count<=font.m_AtlasTextures.length);
    assert(pages.every(p=>Number.isSafeInteger(p)&&p>=0&&p<count),'Missing panel glyph');
    return {alphabet:panelAlphabet,count,pages};
}
function firstMesh(proof){
    // The archived Unity 6.2 runs have one atlas and no page manifest.
    if(proof.unity.startsWith('6000.2.'))return text=>text.length*4;
    const {alphabet,count,pages}=proof.comparison.panelFont;
    assert.equal(alphabet,panelAlphabet);
    assert(Number.isSafeInteger(count)&&count>0);
    assert.equal(pages.length,alphabet.length);
    assert(pages.every(p=>Number.isSafeInteger(p)&&p>=0&&p<count));
    return text=>Array.from(text).reduce((total,ch)=>{
        const i=alphabet.indexOf(ch);
        assert(i>=0);
        return total+(pages[i]===0?4:0);
    },0);
}

export function compareTrace(id,proof){
    const test=cases[id],record=proof.comparison;
    assert(test&&record,'Incomplete comparison');
    requireComparison(proof,'pkg-'+id,'pkg'+id);
    assert.equal(record.clientSha256,hash('Validation/Packages/Runtime/'+test.name+'Trial.cs'));
    assert.equal(record.harnessSha256,hash('Validation/Packages/Runtime/PackageTrial.cs'));
    assert.equal(record.sceneSourceSha256,hash('Validation/Editor/'+(test.scene||'PackageScenes')+'.cs'));
    assert.equal(record.observerSha256,hash('Validation/Interop/PackageTrace.js'));
    assert(record.dependencyMethods>0&&record.dependencyMethods<=proof.methods&&record.owner===test.owner);
    assert(proof.checkpoints.includes('Package '+test.name+'Trial | '+test.checks+' checks, '+test.count+' measurements sampled'));
    assert.equal(record.checks,test.checks);assert.equal(record.count,test.count);
    const expected=unpack(record.playMode,test.count),actual=unpack(record.simulator,test.count);
    assert(new Set(expected).size>=3,'Constant reference');
    const errors=expected.map((v,i)=>Math.abs(v-actual[i]));
    const max=Math.max(...errors),metrics={max,dependencyEntered:verifyOwner(proof)};
    assert(max<=test.tolerance,'Difference '+max+' exceeds '+test.tolerance+' at sample '+errors.indexOf(max));
    if(id==='atlas'){
        metrics.pages=atlasStreams(actual);
        assert.deepEqual(metrics.pages,atlasStreams(expected));
    }
    if(id==='ticker'){
        const frames=Array.from({length:33},(_,i)=>actual.slice(i*87,i*87+87));
        const labels=frames.map(f=>String.fromCharCode(...f.slice(7,7+f[6])));
        const scores=frames.map(f=>f.slice(2,6).reduceRight((n,limb)=>n*65536n+BigInt(limb),0n));
        assert.equal(new Set(scores).size,17);
        assert.equal(scores[0],0x90123456789abcden);
        assert.equal(scores[16],scores[0]+0x123456n);
        assert.equal(labels[0],'<b>Go</b>');
        assert.equal(labels[16],'<color=#88ddff>Arc <b>12</b></color> + <i>PERFECT</i>');
        for(let i=0;i<=32;i++){
            assert.equal(frames[i][0],-8-1.5*Math.min(i,32-i));
            assert.equal(frames[i][1],Math.floor(i/16));
            assert.equal(scores[i],scores[32-i]);
            assert.equal(labels[i],labels[32-i]);
        }
    }
    if(id==='gait'){
        for(const values of [expected,actual]){
            const frames=Array.from({length:36},(_,i)=>values.slice(i*76,(i+1)*76));
            for(let i=0;i<frames.length;i++){
                const f=frames[i];
                assert.equal(f[75],1);
                assert(Math.abs(f[63]-(i>=12&&i<24 ? .012 : 0))<.00001);
                for(let j=0;j<63;j+=9){
                    const length=k=>Math.hypot(...f.slice(k,k+3));
                    assert(Math.abs(length(j+3)-1)<.0001);
                    assert(Math.abs(length(j+6)-1)<.0001);
                }
            }
            for(const channel of [10,19,28,46,55,69,72]){
                const path=frames.map(f=>f[channel]);
                assert(Math.max(...path)-Math.min(...path)>.04,'Missing motion in channel '+channel);
            }
        }
    }
    if(id==='pipeline'){
        const series=(length,add,start=0)=>Array.from({length},(_,i)=>(i+start)**2+add);
        assert.deepEqual(actual,[...series(32,17),10960,48,...series(12,-12,5),28,
            ...series(7,9,1),1,...series(32,3),10512]);
    }
    if(id==='dispatch'){
        assert(proof.diagnostics.includes('PS338'),'Missing cooperative queue notice');
        assert.deepEqual(actual,[1,3,6,10,4,15,32,7,34,...Array.from({length:24},(_,i)=>(i+2)**2),1,4,2,15,5,21,6]);
    }
    if(id==='panels'){
        const labels=['Copper','Jade','Lapis','Pearl'],vertices=firstMesh(proof);
        for(let i=1;i<=16;i++){
            const label=labels[i%4],n=label.length;
            assert.deepEqual(actual.slice((i-1)*20,i*20),[
                7,12,13,i%4,i/16,i,i,i,Math.ceil(i/4),
                String(i+9).charCodeAt(1),label.charCodeAt(0),
                n+13,3,vertices(label+'Ocean'+(i+9)+'extra'),n,1,vertices(label),5,1,vertices('Apply')]);
        }
    }
    if(id==='widgets'){
        for(let i=0;i<8;i++){
            const frame=actual.slice(i*17,(i+1)*17);
            assert.deepEqual(frame.slice(0,7),[7,48+i,2+i*3,i%2,(i+1)%3,(i+1)/8,0]);
            assert(Math.abs(frame[7]-(7-i)/8)<.000001);
            assert.deepEqual(frame.slice(8,12),[8,65+(i+1)%3,(2+3*i)/32,(2+3*i)/32]);
            assert(Math.abs(frame[12]-(i+1)/10)<.000001&&Math.abs(frame[13]-(i+3)/10)<.000001);
            assert.deepEqual(frame.slice(14),[14,1,0]);
        }
        assert.equal(actual.at(-1),1);
    }
    if(id==='focus'){
        const rows=['Elm','Oak','Cedar','Ash','Linden'];
        for(let i=0;i<2;i++){
            const start=i*31,selected=i?3:0,target=i?2:3;
            assert.deepEqual(actual.slice(start,start+3),[5,i,selected]);
            for(const [k,label] of rows.entries()){
                const j=start+3+k*5;
                assert.deepEqual(actual.slice(j,j+5),[+(selected===k),label.length,label.charCodeAt(0),+(k>0),+(k<4)]);
            }
            assert.deepEqual(actual.slice(start+28,start+31),[target,i+1,rows[target].length]);
        }
        assert.deepEqual(actual.slice(62),[5,115,1,6,49,2,6,49,2,5,115,3,6,50,4,1,1,1,4,0,7]);
    }
    if(id==='detail'){
        const lod=[0,1,2,2,1,0];
        for(let i=0;i<18;i++){
            const j=i*19,phase=Math.floor(i/3);
            assert.deepEqual(actual.slice(j,j+3),[phase,lod[phase],+(lod[phase]!==2)]);
            assert(Math.abs(actual[j+3]-Math.sqrt(lod[phase]===1?65:10))<.00001);
            const forward=actual.slice(j+16,j+19);
            assert(Math.abs(Math.hypot(...forward)-1)<.00001);
        }
        assert(new Set(actual.filter((_,i)=>i%19===4)).size>12);
    }
    if(id==='channels'){
        for(let n=2;n<=15;n++){
            const initial=n*(n+1)*(2*n+1)/6,a=initial+7*n,b=a+14,c=b+21*(1+Math.floor(n/2));
            assert.deepEqual(actual.slice((n-2)*8,(n-1)*8),[n,initial,a,a,b,b,c,c]);
        }
    }
    if(id==='catalog'){
        assert.deepEqual(actual.slice(0,14),[0,9,7,8,7,0,1,7,7,1,1,3,4,3]);
        assert.deepEqual(actual.slice(14,31),[16,13,9,5,1,14,10,6,2,15,11,7,3,16,12,8,4]);
        assert.equal(actual[57],12);
        assert.deepEqual(actual.slice(58,70),Array.from({length:12},(_,i)=>(i+1)*(2*((i+1)%4)+3)));
        assert.deepEqual(actual.slice(-7),[4,10,11,12,13,1,13]);
    }
    if(id==='reach'){
        assert(new Set(expected).size>500);
        function distance(offset){return Math.hypot(...errors.slice(offset,offset+3))}
        metrics.solvers=['FABRIK','CCD'].map((solver,n)=>{
            let meters=0,degrees=0,goalError=0;
            for(let frame=0;frame<40;frame++){
                const k=frame*56+n*28;
                assert(distance(k)<1e-5);
                for(let j=0;j<4;j++){
                    const index=k+j*6+3;
                    meters=Math.max(meters,distance(index));
                    const d=distance(index+3);
                    degrees=Math.max(degrees,2*Math.asin(d/2)*180/Math.PI);
                }
                goalError=Math.max(goalError,errors[k+27]);
            }
            assert(meters<=.001&&degrees<=.25&&goalError<=.0005,'Pose drift in '+solver);
            return {solver,meters,degrees,goalError};
        });
    }
    if(id==='ribbons'){
        assert.equal(actual.at(-1),12);
        for(const row of [expected,actual]){
            const samples=Array.from({length:18},(_,i)=>row.slice(78+68*i,78+68*(i+1)));
            for(const index of [0,1,2,3,4,5,6,7])assert(new Set(samples.map(q=>q[index])).size>10);
            assert.equal(samples[0][8],0);
            assert.equal(samples[4][8],5);
            assert.equal(samples[7][8],5);
            assert.equal(samples[7][18],4);
            assert.equal(samples[7][19],12);
            assert.equal(samples[16][18],5);
        }
    }
    if(id==='curves')assert.deepEqual(actual.slice(-6),[1,63,2,1,1,1]);
    if(id==='signals')assert.deepEqual(actual,[0,7,1,7,1,2,17,3,3,1,1,1,...Array.from({length:15},(_,i)=>(i+1)**2+1),7,89,0]);
    if(id==='prism'){
        for(const row of [expected,actual]){
            const frames=Array.from({length:33},(_,i)=>row.slice(i*72,i*72+72));
            for(const ch of [0,12,16,17,19,29,33,41,45,47,48,49,53,54,55,56,57,61,69,70])
                assert(new Set(frames.map(f=>f[ch])).size>5,'Missing motion on channel '+ch);
            for(const f of frames){
                for(let c=0;c<4;c++){
                    for(const base of [4,8])assert(Math.abs(f[c]-f[base+c])<1e-5,'Named color and main color diverged');
                    for(const base of [21,25])assert(Math.abs(f[17+c]-f[base+c])<1e-5,'Texture property mapping');
                    assert(Math.abs(f[57+c]-f[61+c])<1e-4,'Pixel and normalized view');
                }
            }
            assert.deepEqual(frames[16].slice(65,69),[21,15,9,2]);
            assert.equal(frames.at(-1)[71],2);
        }
    }
    if(id==='badges'){
        for(const row of [expected,actual]){
            assert(row.at(-1)>row.at(-2));
            assert.deepEqual(row.slice(-4,-2),[1,1]);
            for(let i=0;i<15;i++){
                const f=row.slice(i*27,i*27+27);
                assert(f[2]>0&&f[6]>0&&f[8]>0&&f[13]>0);
                assert(Math.abs(f[18]-(.1+i*.05)*.75)<1e-5);
                assert(Math.abs(f[26]-(.9-i*.05)*.5)<1e-5);
            }
        }
    }
    if(id==='hops'){
        for(let n=0;n<=64;n++){
            const i=n*28;
            assert.equal(actual[i+27],Math.floor(n/32));
            for(let j=0;j<27;j+=9){
                const k=i+j;
                assert(Math.max(...errors.slice(k,k+6))<.0001,'Pose difference on physics step '+n);
            }
        }
        assert(Math.abs(actual[32*28+2]-70)<.0001);
        assert(Math.abs(actual[32*28+18]-.71)<.0001);
    }
    if(id==='streams')assert.deepEqual(actual,[0,55,1,5,2,2,4,1,5,1,6,6,13,14,120,18]);
    if(id==='buffers')assert.deepEqual(actual.slice(-14),[9,12,15,18,35,40,45,50,2,54,170,2,11,50]);
    if(id==='batch')assert.deepEqual(actual,[21,32,111,1,2,3,47,41,28,20,4,2,7,31]);
    if(id==='asyncflow')assert.deepEqual(actual,[4,12,17,9,3,11,3,17,14,27,32,36,2,2,8]);
    if(id==='async')assert.deepEqual(actual,[7,4,5,8,1,23,0,200,1,404]);
    if(id==='timeline'){
        const normal=Array.from({length:80},(_,i)=>actual[i*15+13]);
        const late=normal.map((_,i)=>actual[i*15+14]);
        assert(new Set(normal).size>25&&new Set(late).size>40);
        assert(normal[79]===5&&late[79]===-3);
        assert.equal(new Set(normal.slice(10,18)).size,1);
    }
    if(id==='numbers'){
        assert(Number.isFinite(record.epoch)&&record.epoch>=0);
        // Mesh transform (metres), RectTransform (panel units) and both
        // normalized fade values are observed together on every LateUpdate.
        let meters=0,panel=0,opacity=0;
        for(const values of [expected,actual]){
            const curve=[];
            for(let frame=0;frame<120;frame++){
                const offset=8*frame+(frame<2?0:frame<5?4:5);
                curve.push(values.slice(offset,offset+8));
                meters=Math.max(meters,Math.hypot(...errors.slice(offset,offset+3)));
                panel=Math.max(panel,Math.hypot(...errors.slice(offset+3,offset+6)));
                opacity=Math.max(opacity,...errors.slice(offset+6,offset+8));
            }
            assert(new Set(curve.map(row=>row[0])).size>90&&new Set(curve.map(row=>row[4])).size>90,'Stationary popup');
            for(const channel of [6,7]){
                assert(curve[0][channel]===0&&curve[119][channel]>.99,'Incomplete fade');
                assert(new Set(curve.map(row=>row[channel])).size>=10);
            }
            // Gold has one world mesh and two UI text meshes.
            assert.deepEqual(values.slice(16,20),[56,125,1,2]);
            assert.equal(values[44],1);
            assert.deepEqual(values.slice(-3),[2,2,37]);
        }
        assert(meters<=.00001&&panel<=.0001&&opacity<=.00001);
        metrics.lifecycle={frames:162,animated:120,meters,panel,opacity};
    }
    if(id==='letter')metrics.ink=verifyInk(proof.ink);
    return metrics;
}

export function capturePackage(lines,proof,parent,report){
    const id=proof.label.slice(4),test=cases[id];
    const work=realpathSync('.work/CompatLab/Builds');
    assert(test&&dirname(realpathSync(parent))===work);
    assert.equal(readFileSync(resolve(work,'latest-pkg'+id+'.txt'),'utf8').trim(),realpathSync(parent));
    const ref=read(resolve(work,'reference-'+id+'.json'));
    assert.equal(ref.key,test.name);assert.equal(ref.unity,proof.unity);
    assert.equal(ref.observations.length,test.count);
    if(id==='numbers'){
        const script=readFileSync(resolve(parent,'Project/Assets/Bridge.js'),'utf8');
        const clock=/const epoch=([0-9.eE+-]+);/.exec(script);
        assert(clock&&Number(clock[1])===ref.epoch,'Rebuild this comparison after recording its Unity clock');
    }
    const rows=[],scene=read(resolve(parent,'scene.json'));
    const dependencyIds=captureOwner(proof,report,scene.symbols,test);
    const dependencyMethods=dependencyIds.length;
    assert(report.managedMethods?.[test.owner]>0,'Missing dependency method bodies');
    let size=0;
    for(const line of lines){
        const m=/^Package data (\d+) ([A-Za-z0-9+/]+=*)$/.exec(line);
        if(!m)continue;
        assert.equal(Number(m[1]),size);
        const raw=Buffer.from(m[2],'base64');
        assert.equal(raw.toString('base64'),m[2]);
        rows.push(raw);size+=raw.length;
    }
    assert.equal(size,test.count*4);
    proof.comparison={
        clientSha256:hash('Validation/Packages/Runtime/'+test.name+'Trial.cs'),
        harnessSha256:hash('Validation/Packages/Runtime/PackageTrial.cs'),
        sceneSourceSha256:hash('Validation/Editor/'+(test.scene||'PackageScenes')+'.cs'),
        observerSha256:hash('Validation/Interop/PackageTrace.js'),
        owner:test.owner,dependencyMethods,dependencyIds,checks:ref.checks,count:size/4,epoch:ref.epoch,
        playMode:pack(ref.observations),simulator:Buffer.concat(rows).toString('base64')
    };
    if(id==='panels'&&!proof.unity.startsWith('6000.2.'))proof.comparison.panelFont=panelPages(scene.assets);
    if(id==='letter')proof.ink=captureInk(lines,work);
    proof.comparison.metrics=compareTrace(id,proof);
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
    const selected=process.argv.slice(2);
    for(const id of selected.length?selected:Object.keys(cases)){
        assert(Object.hasOwn(cases,id),'Unrecognized dependency check');
        const proof=read('Validation/unity67-library/simulator/pkg-'+id+'.json');
        const metrics=compareTrace(id,proof);
        assert.deepEqual(proof.comparison.metrics,metrics);
        console.log(id,proof.comparison.count,metrics);
    }
}
