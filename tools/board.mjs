// Private project validation only. Use the original five-scene Build Settings
// export with audio and effects. Never distribute its scripts or assets.
import assert from 'node:assert/strict';
import {checkClips} from './track-check.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {fromProject,polyMath,polyScreenMapping} from './runtime.mjs';
const base=process.argv[2];
if(!base||process.argv.includes('--verify')&&process.argv.includes('--write'))
    throw Error('Usage: node tools/board.mjs <private project> [--verify | --write]');
const read=name=>readFileSync(join(base,'Builds',name),'utf8').trim();
const folder=read('latest-full.txt');
const report=JSON.parse(readFileSync(join(folder,'report.json'),'utf8'));
assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25000000);
const clips=checkClips(folder,11,report);
assert(!report.issues.some(i=>i.code==='PS154'),'Bake visual effects after import');
assert.equal(report.issues.filter(i=>i.code==='PS155').length,23,'Complete set of baked planar effects');
assert.equal(createHash('sha256').update(readFileSync(join(folder,'PolySpecs.spk'))).digest('hex'),report.sha256);
const metrics=read('expected-hud.txt').split(/\r?\n/).map(row=>row.split(' ').map(Number));
const M=polyMath();
// Observe the board like a player. Prefer clears next to a damageable
// objective and avoid wasting several hits on the same remaining unit.
function selectMove(board,level){
    const types=new Set(level.Goals.filter(g=>g.Count>0).map(g=>g.Gem.GemType));
    const cells=new Map();
    for(const {Key:p,Value:cell} of board.CellContent.map.values())
        if(cell.ContainingGem)cells.set(p.x+','+p.y,cell.ContainingGem);
    const at=(x,y)=>cells.get(x+','+y);
    const neighbors=[[0,1],[1,0],[0,-1],[-1,0]];
    function score({StartPosition:p,Direction:d}){
        const x=p.x+d.x,y=p.y+d.y;
        const gem=(a,b)=>a===x&&b===y?at(p.x,p.y):a===p.x&&b===p.y?at(x,y):at(a,b);
        let points=0,proximity=0;
        const goals=Array.from(cells).filter(([,item])=>item.CanBeDestroyedWithAdjacentMatch&&types.has(item.GemType)).map(([cell])=>cell.split(',').map(Number));
        const near=new Set(),cleared=new Set();
        for(const [i,j] of [[p.x,p.y],[x,y]]){
            const type=gem(i,j)?.GemType;
            if(type==null)continue;
            for(const [u,v] of [[1,0],[0,1]]){
                const line=[[i,j]];
                for(const sign of [-1,1])for(let k=sign;gem(i+k*u,j+k*v)?.GemType===type;k+=sign)
                    line.push([i+k*u,j+k*v]);
                if(line.length<3)continue;
                points+=line.length>=4?20:1;
                for(const [a,b] of line){
                    cleared.add(a+','+b);
                    for(const [gx,gy] of goals)proximity+=1/(1+Math.abs(gx-a)+Math.abs(gy-b));
                    for(const [dx,dy] of neighbors){
                        const item=gem(a+dx,b+dy);
                        if(item?.CanBeDestroyedWithAdjacentMatch&&types.has(item.GemType))near.add(item);
                    }
                }
            }
        }
        return near.size*100+cleared.size+points+proximity;
    }
    let best=board.m_PossibleSwaps[board.m_PickedSwap],value=score(best);
    for(const swap of board.m_PossibleSwaps){
        const v=score(swap);
        if(v>value){best=swap;value=v}
    }
    return best;
}
// Force startup stalls before, between and after the menu's initial yields.
// A spurious completion of the first style would load an unselected level.
const startup=[];
for(const frames of [[1/60,2.1],[1/60,0,2.1],[1/60,1/60,2.1],[1/60,.001,0,2.1],[3,.2,.2,2.1],[1/60,1/60,1/60,2.1]]){
    const {state:s,tick,logs}=fromProject(join(folder,'Project'));
    assert.equal(s.doc.name,'Init');
    for(const dt of [...frames,1/60,1/60,2.1])tick(1,dt);
    const menu=s.nodes.filter(n=>!n.prefab&&s.active(n)).flatMap(n=>n.scripts)
        .find(x=>x.$type.endsWith('.MainMenu')&&x.m_Cover);
    assert.equal(s.doc.name,'Main');
    assert.equal(menu.m_TargetLevel,-1);
    assert.equal(s.call('UIElements.IStyle','get_opacity',menu.m_Cover.style,[]).value,0);
    assert.equal(s.call('UIElements.IResolvedStyle','get_opacity',menu.m_Cover.resolved,[]),0);
    assert.equal(s.nodes.filter(n=>!n.prefab&&s.active(n)&&n.name==='LevelEntry'&&n.control).length,3);
    assert.equal(s.exceptionCount,0);assert.equal(logs.length,0);
    startup.push({stepsMs:frames.map(dt=>Math.round(dt*1000)),entries:3,unselected:true,cover:0,exceptions:0});
}
const rows=[],objective=[];
// Preserve the original 60 Hz gesture cadence. Scale the waits in real
// seconds for other rates. Keep every terminal result including a loss.
const rates=[60,30,15,90,120];
for(const hz of rates)for(const choice of [1,2,3,'target']){
    const target=choice==='target',level=target?2:choice;
    const {state:s,script,tick,logs,audio}=fromProject(join(folder,'Project'));
    let high=0,frames=0,peak=0;
    const advance=(units,single=false)=>{
        let count=single?1:Math.max(1,Math.round(units*hz/60));
        while(count--){tick(1,1/hz);frames++;high=Math.max(high,s.lastWork);peak=Math.max(peak,s.nodes.length)}
    };
    function viewport(position){
        const view=s.component(s.map[s.doc.camera],'Camera');
        return s.call('Camera','WorldToViewportPoint',view,[position]);
    }
    function aim(p,held=false){
        const panel=polyScreenMapping(s.doc.aspect);
        const hit=panel.map([0,0,0,panel.width*(p.x-.5),panel.height*(p.y-.5),panel.distance]);
        assert(hit,'pointer ray must intersect the physical panel');
        s.spatial.update({slot:2,...hit,held,mode:0});
        advance(1,true);
    }
    function click(n){
        const point=viewport(s.world(n).p);
        aim(point);assert.equal(s.ui.slots[2].hover?.$node.id,n.id);
        aim(point,true);aim(point);
    }
    const shown=name=>s.nodes.filter(n=>!n.prefab&&s.active(n)&&n.name===name);
    advance(90);
    const entries=shown('LevelEntry').filter(n=>n.control);
    assert.equal(entries.length,3);click(entries[level-1]);advance(350);
    const b=script('Board'),lv=script('LevelData');
    assert.equal(s.doc.name,'Level'+level);
    assert(b.m_InputEnabled&&b.m_BoardWasInit);
    const activeGoals=shown('GoalGemTemplate').filter(n=>n.element?.kind==='VisualElement');
    const portrait=shown('RenderTarget').find(n=>n.element?.image)?.element;
    assert(portrait&&s.doc.textureInfo[portrait.image.id].target);
    const rect=value=>[value.x,value.y,value.width,value.height];
    const layout=[...activeGoals.flatMap(n=>rect(n.element.bounds)),...rect(portrait.local),...rect(portrait.parent.bounds)];
    const expected=metrics[activeGoals.length-1];
    assert.equal(layout.length,expected.length);
    const maxLayoutError=Math.max(...layout.map((x,i)=>Math.abs(x-expected[i])));
    assert(maxLayoutError<=.51,'HUD error '+maxLayoutError);
    assert.equal(new Set(activeGoals.map(n=>n.parts[0].texture+'/'+n.parts[0].mesh)).size,activeGoals.length);
    const moves=()=>lv['<RemainingMove>k__BackingField'],goals=()=>lv['<GoalLeft>k__BackingField'];
    const initial=moves(),goalCount=goals(),cells=b.CellContent.map.size;
    let gestures=0,consumed=0;
    // Follow the sample's hint on all three levels. Compare a separate
    // objective-aware pass on level two through the same panel input.
    // An animation can reject a gesture. Never call gameplay to force it.
    while(moves()>0&&goals()>0&&gestures<initial*2){
        const hint=target?selectMove(b,lv):b.m_PossibleSwaps[b.m_PickedSwap];assert(hint);
        const point=cell=>viewport(s.call('Grid','GetCellCenterWorld',b.m_Grid,[cell]));
        const p=point(hint.StartPosition),q=point(M.add(hint.StartPosition,hint.Direction));
        const before=moves();
        aim(p);aim(p,true);advance(3);aim(q,true);advance(2);aim(q);advance(160);
        assert(before===moves()||before===moves()+1);
        consumed+=before-moves();gestures++;
    }
    advance(530);
    assert(goals()===0||moves()===0);assert(consumed>0);
    const result=goals()===0?'won':'out of moves';
    const remaining=moves(),goalsLeft=goals();
    click(shown('ReplayButton').find(n=>n.control));advance(430);
    assert.equal(s.doc.name,'Level'+level);
    assert.notEqual(script('LevelData'),lv);assert.notEqual(script('Board'),b);
    assert.equal(script('LevelData')['<RemainingMove>k__BackingField'],initial);
    assert(script('Board').m_InputEnabled&&script('Board').m_BoardWasInit);
    assert.equal(logs.length,0);
    const row={hz,level,playback:clips.playback(audio),cells,goalCount,gestures,consumed,remaining,goalsLeft,result,replay:true,frames,
        maxLayoutError,checkedRects:layout.length/4,peakNodes:peak,peakBlocks:high};
    console.log(row);(target?objective:rows).push(row);
}
const summary={sample:'Gem Hunter Match',runner:'Generated Bridge.js, offline ray input and replay. Rows follow hints. Objective trials prefer legal matches near remaining level-two objectives.',rates,unity:report.unity,
    methods:report.methods,packageBytes:report.packageBytes,sha256:report.sha256,
    audio:true,soundtrack:clips.metadata,signatureVerified:report.signatureVerified,startup,rows,objective};
if(process.argv.includes('--verify')){
    assert.deepEqual(summary,JSON.parse(readFileSync('Validation/board.json','utf8')),
        'A fresh replay differs from the recorded signed game. Inspect individual runs before updating the receipts.');
    console.log('All 20 replay records matched the signed game.');
}
if(process.argv.includes('--write'))writeFileSync('Validation/board.json',JSON.stringify(summary,null,2)+'\n');
