import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
function graphFixture(name){
    const doc=JSON.parse(readFileSync('Validation/Fixtures/'+name+'/scene.json','utf8'));
    for(const n of doc.nodes) delete n.scripts;
    doc.statics={};doc.init=[];
    const s=polyScene(doc,[]);
    return {s,actor:s.find(name==='clips'?'Movement':'Override')};
}
function compose(s,target){
    const graph=s.call('Playables.PlayableGraph','Create',null,[]);
    const command=(name,...args)=>s.call('Playables.PlayableGraph',name,graph,args);
    const make=(type,...args)=>s.call('Animations.'+type+'Playable','Create',null,[graph,...args]);
    const edit=(name,...args)=>s.call('Playables.PlayableExtensions',name,null,args);
    const output=(name,...args)=>s.call('Playables.PlayableOutputExtensions',name,null,args);
    const stream=(name,out,...args)=>s.call('Animations.AnimationPlayableOutput',name,out,args);
    function channel(i,at){
        const clip=s.clipPlayer.asset({$clip:i,$type:'AnimationClip',name:s.doc.clipLibrary[i].name});
        const playable=make('AnimationClip',clip);
        const out=s.call('Animations.AnimationPlayableOutput','Create',null,[graph,clip.name,target]);
        output('SetSourcePlayable',out,playable);
        edit('SetTime',playable,at);
        return {playable,out};
    }
    return {graph,command,edit,make,output,stream,channel};
}

function descendants(s,p){
    const child=(h,i)=>s.call('Playables.PlayableExtensions','GetInput',null,[h,i]);
    return Array.from({length:4}).reduce(items=>[...items,child(items.at(-1),0)],[p]);
}

test('An attached Animator exposes a live controller graph and unbinds the whole tree on replacement',()=>{
    const {s,actor}=graphFixture('overrides'),c=actor.animator;
    const animator=(m,...args)=>s.call('Animator',m,c,args);
    const graph=()=>animator('get_playableGraph');
    const cmd=(g,m,...args)=>s.call('Playables.PlayableGraph',m,g,args);
    const handle=graph();
    assert.equal(cmd(handle,'GetOutputCount'),1);
    assert.equal(cmd(handle,'GetPlayableCount'),10);
    assert.equal(cmd(handle,'GetRootPlayableCount'),1);
    assert(cmd(handle,'IsPlaying'));
    const output=cmd(handle,'GetOutput',0);
    assert.equal(s.call('Animations.AnimationPlayableOutput','GetSortingOrder',output,[]),65535);
    const tree=descendants(s,cmd(handle,'GetRootPlayable',0));
    assert.deepEqual(tree.map(h=>s.call('Playables.Playable','GetPlayableType',h,[])),[
        'AnimatorController','AnimationLayerMixer','AnimationMixer','AnimationMixer','AnimationClip'
    ].map(t=>'Animations.'+t+'Playable'));
    const saved=c.asset;
    assert.equal(s.call('Animations.AnimationClipPlayable','GetAnimationClip',tree.at(-1),[]),saved.clips[0]);
    animator('set_runtimeAnimatorController',null);
    assert(!cmd(handle,'IsValid'));
    assert(!cmd(graph(),'IsValid'));
    for(const h of tree)assert(!s.call('Playables.PlayableExtensions','IsValid',null,[h]));
    assert(!s.call('Playables.PlayableOutputExtensions','IsOutputValid',null,[output]));
    animator('set_runtimeAnimatorController',saved);
    assert.equal(cmd(graph(),'GetPlayableCount'),10);
    assert(!cmd(handle,'IsValid'));
});

test('Destroying one controller frees its mixer and leaf nodes while the second controller stays live',()=>{
    const {s,actor}=graphFixture('overrides');
    const {command,edit,make}=compose(s,actor.animator);
    const first=make('AnimatorController',actor.animator.asset);
    const second=make('AnimatorController',actor.animator.asset);
    const one=descendants(s,first),two=descendants(s,second);
    assert.deepEqual(one.map(h=>edit('GetInputCount',h)),[1,1,3,2,0]);
    assert.equal(command('GetPlayableCount'),20);
    command('DestroyPlayable',first);
    assert.equal(command('GetPlayableCount'),10);
    assert(one.every(h=>!edit('IsValid',h)));
    assert(two.every(h=>edit('IsValid',h)));
    command('DestroySubgraph',second);
    assert.equal(command('GetPlayableCount'),0);
    assert(two.every(h=>!edit('IsValid',h)));
    assert(command('IsValid'));
});

test('Several outputs can target the same rig with independent times, stable sorting and fractional weights',()=>{
    const {s,actor}=graphFixture('clips');
    const {command,channel,output,stream}=compose(s,actor.animator);
    const a=channel(0,.5),b=channel(1,.5);
    const sample=(x,y)=>{
        command('Evaluate',0);
        assert(Math.abs(x-actor.p.x)<1e-6);
        assert(Math.abs(y-actor.p.y)<1e-6);
    };
    assert.equal(stream('GetSortingOrder',a.out),100);
    assert.equal(stream('GetAnimationStreamSource',b.out),0);
    sample(-.1,.25);
    output('SetWeight',b.out,.5);
    sample(.025,.175);
    stream('SetAnimationStreamSource',b.out,1);
    assert.equal(stream('GetAnimationStreamSource',b.out),1);
    sample(.025,.175);
    stream('SetSortingOrder',a.out,120);
    sample(.15,.1);
    stream('SetSortingOrder',a.out,100);
    sample(.025,.175);
    command('DestroyOutput',b.out);
    assert(!output('IsOutputValid',b.out));
    sample(.15,.1);
});
