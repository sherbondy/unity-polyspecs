import test from 'node:test';
import assert from 'node:assert/strict';
import {loadExample,play} from '../tools/runtime.mjs';

const rect=(x,y,width,height)=>({x,y,width,height});
const point=(x,y)=>({x,y});
const xy=p=>[p.x,p.y];
const box=r=>[r.x,r.y,r.width,r.height];
const near=(xs,ys,tolerance=.001)=>{
    assert.equal(xs.length,ys.length);
    assert(xs.every((n,i)=>Math.abs(n-ys[i])<tolerance),xs+' expected '+ys);
};
function session(draw,profile=null){
    const bundle=loadExample('../Validation/Fixtures/immediate');
    const {doc,program}=bundle;
    doc.clip=true;
    if(profile)doc.guiSkin=profile;
    const index=doc.types['PolySpecs.Checks.ImmediateProbe'].OnGUI;
    let app;
    const bind=key=>(name,...args)=>app.state.call(key,name,null,args);
    const ui=bind('GUI'),util=bind('GUIUtility'),layout=bind('GUILayout'),area=bind('GUILayoutUtility');
    program[index]=()=>{
        const s=app.state;
        const event=s.call('Event','get_current',null,[]);
        draw({s,event,ui,util,layout,area});
    };
    app=play(null,new Map(),{},bundle);
    return app;
}

// Values sampled in a Unity 6000.7.1f1 macOS player. GUIToScreenRect
// transforms its origin only. The inverse first removes the matrix,
// then the group. It need not be a round trip inside a scaled group.
test('Player coordinates, pivots, clip origins and inverse point conversion',()=>{
    let samples=0;
    const app=session(({event,ui,util})=>{
        const identity=ui('get_matrix');
        function sample(px,py,bx=2,by=5){
            const a=util('GUIToScreenPoint',point(2,5));
            near(xy(a),[px,py]);
            near(xy(util('ScreenToGUIPoint',a)),[bx,by]);
            const r=util('GUIToScreenRect',rect(2,5,17,23));
            near(box(r),[px,py,17,23]);
            near(box(util('ScreenToGUIRect',r)),[bx,by,17,23]);
            samples++;
        }
        sample(2,5);
        ui('BeginGroup',rect(13,7,225,204));sample(15,12);
        util('ScaleAroundPivot',point(2,.5),point(1,3));sample(3,14.5,-4.5,12);
        util('RotateAroundPivot',90,point(10,15));sample(50.5,-4,-7.5,-28);
        ui('EndGroup');sample(37.5,-11);
        ui('set_matrix',identity);
        ui('BeginClip',rect(3,8,90,70),point(2,6),point(11,10),false);sample(7,19);ui('EndClip');
        ui('BeginGroup',rect(6,3,100,120));
        ui('BeginClip',rect(3,8,90,70),point(2,6),point(11,10),true);sample(11,16);
        ui('EndClip');ui('EndGroup');
        util('RotateAroundPivot',90,point(1,3));sample(-1,4);
        util('ScaleAroundPivot',point(3,4),point(2,1));sample(-9,4);
        ui('set_matrix',identity);
        util('ScaleAroundPivot',point(2,3),point(4,5));sample(0,5);
        ui('BeginGroup',rect(10,20,90,50));sample(10,25,-3,-8.333);
        util('RotateAroundPivot',45,point(5,9));sample(31.364,21.423,2.607,-12.643);
        ui('EndGroup');
        assert([7,8].includes(event.type));
    });
    app.tick();
    assert.equal(samples,24);
});

test('Layout reserves rectangles, maintains IDs and routes hot and keyboard events',()=>{
    const passes=[],seen=[];
    const app=session(({event,util,area,layout,s})=>{
        passes.push(event.type);
        const a=util('GetControlID',923,2,rect(4,2,8,8)),b=util('GetControlID',923,2,rect(4,2,8,8));
        seen.push([a,b]);
        const first=area('GetRect',40,20,[layout('Width',60),layout('Height',35)]);
        const next=area('GetAspectRect',2,[layout('Width',92)]);
        layout('BeginHorizontal',[layout('Width',200)]);
        const c=area('GetRect',24,10);
        const d=area('GetRect',49,21);
        layout('EndHorizontal');
        if(event.type===8){
            for(const r of [first,next,c,d])near(box(r),[0,0,1,1]);
        }else{
            near(box(first),[0,0,60,35]);
            near(box(next),[0,35,92,46]);
            near(box(c),[0,81,88,10]);
            near(box(d),[88,81,112,21]);
            near(box(area('GetLastRect')),[0,81,200,21]);
        }
        if(event.type===0){
            util('set_hotControl',a);
            assert.equal(s.call('Event','GetTypeForControl',event,[a]),0);
            assert.equal(s.call('Event','GetTypeForControl',event,[b]),11);
            util('set_keyboardControl',b);
            assert.equal(util('get_keyboardControl'),b);
        }
        if(event.type===1){
            assert.equal(util('get_hotControl'),a);
            util('set_hotControl',0);
        }
    });
    app.tick();app.tap(.5,.5);
    assert.deepEqual(passes,[8,7,8,0,8,7,8,1,8,7]);
    assert(seen.every(([x,y])=>x!==y&&x===seen[0][0]&&y===seen[0][1]));
});

test('Group and scroll masks prevent buttons outside the viewport from receiving panel clicks',()=>{
    const taps=[0,0],frames=[];
    let scroll=point(0,0),request=false;
    const app=session(({event,ui})=>{
        ui('BeginGroup',rect(120,60,500,300));
        scroll=ui('BeginScrollView',rect(20,50,220,120),scroll,rect(0,0,200,360));
        if(ui('Button',rect(10,0,150,60),'First'))taps[0]++;
        if(ui('Button',rect(10,204,150,60),'Second'))taps[1]++;
        if(request)ui('ScrollTo',rect(10,204,150,60));
        ui('EndScrollView');ui('EndGroup');
        if(event.type===7)frames.push(scroll.y);
    });
    const tap=(x,y)=>app.tap(x/1280,1-y/720);
    app.tick(2);
    tap(205,140);tap(205,340);
    assert.deepEqual(taps,[1,0]);
    request=true;app.tick(3);request=false;
    assert.equal(frames.at(-1),144);
    tap(205,202);
    assert.deepEqual(taps,[1,1]);
    const n=app.state.nodes.length;
    app.tick(22);
    assert.equal(app.state.nodes.length,n);
    app.script('ImmediateProbe').$enabled=false;
    app.tick(2);
    assert(!app.state.nodes.some(n=>n.name.startsWith('IMGUI ')));
});

test('Scaled controls route through their transformed hit area and hide typed characters',()=>{
    let clicks=0,password='cat';
    const app=session(({ui,util})=>{
        util('ScaleAroundPivot',point(2,2),point(0,0));
        if(ui('Button',rect(100,100,120,60),'Launch'))clicks++;
        password=ui('PasswordField',rect(10,15,100,30),password,35,5);
    });
    app.tick(2);
    app.tap(160/1280,1-130/720);
    assert.equal(clicks,0);
    app.tap(300/1280,1-260/720);
    assert.equal(clicks,1);
    const n=app.state.nodes.find(n=>n.control?.edit);
    assert.equal(n.label.text,'###');
    assert.equal(password,'cat');
    assert.equal(n.control.edit.limit,5);
});

test('Window delegate gets its own clip and layout, modal focus blocks controls behind it',()=>{
    let active=true,a=0,b=0;
    const app=session(({ui,util,event})=>{
        if(ui('Button',rect(30,60,150,60),'Outside'))a++;
        if(!active)return;
        const callback={$nativeDelegate:id=>{
            assert.equal(id,7);
            assert.equal(util('get_hasModalWindow'),1);
            if(ui('Button',rect(10,40,140,60),'Inside'))b++;
        }};
        near(box(ui('ModalWindow',7,rect(240,70,200,150),callback,'Status')),[240,70,200,150]);
    });
    const tap=(x,y)=>app.tap(x/1280,1-y/720);
    app.tick(2);tap(90,86);tap(290,140);
    assert.deepEqual([a,b],[0,1]);
    active=false;app.tick(3);
    tap(90,86);assert.equal(a,1);
});

test('Disposable GUI blocks nest by owner and release through IDisposable',()=>{
    const samples=[],p=point;
    const app=session(({s,util,event})=>{
        const start=(kind,...args)=>s.call(kind,'.ctor',null,args);
        const take=()=>{if(event.type===7)samples.push(xy(util('GUIToScreenPoint',p(0,0))))};
        take();
        const a=start('GUI+GroupScope',rect(40,43,300,230));
        take();
        const b=start('GUI+ScrollViewScope',rect(20,17,115,95),p(5,8),rect(0,0,360,210));
        assert.equal(s.call(b.$type,'get_handleScrollWheel',b,[]),1);
        s.call(b.$type,'set_handleScrollWheel',b,[0]);
        assert.deepEqual(xy(s.call(b.$type,'get_scrollPosition',b,[])),[5,8]);
        assert.equal(s.call(b.$type,'get_handleScrollWheel',b,[]),0);
        take();
        s.release(b);s.release(b);take();
        s.call('GUI+Scope','Dispose',a,[]);take();
        const c=start('GUILayout+AreaScope',rect(60,77,180,110));
        const d=start('GUILayout+VerticalScope',[]);
        const e=start('GUILayout+HorizontalScope',[]);
        take();
        for(const i of [e,d,c])s.release(i);
        take();
    });
    app.tick(2);
    assert.deepEqual(samples.slice(-7),[[0,0],[40,43],[55,52],[40,43],[0,0],[60,77],[0,0]]);
    assert.equal(app.state.exceptionCount,0);
});
test('Texture scale modes, UV crops, explicit color, hollow borders and pooled geometry',()=>{
    let bordered=true;
    const texture={$type:'Texture2D',id:'sample',sourceWidth:400,sourceHeight:200};
    const tint={r:.7,g:.1,b:.3,a:.66};
    const app=session(({ui})=>{
        ui('DrawTexture',rect(4,10,100,100),texture,2);
        ui('DrawTexture',rect(4,122,100,100),texture,1,false);
        const r=rect(120,135,160,90);
        if(bordered)ui('DrawTexture',r,texture,0,true,0,tint,{x:1,y:2,z:3,w:4},{x:9,y:11,z:13,w:15});
        else ui('DrawTexture',r,texture);
        ui('DrawTextureWithTexCoords',rect(120,235,40,20),texture,rect(.1,.6,.2,.4),true);
        ui('DrawTexture',rect(1,220,84,32),texture,0,true,0,tint,0,6);
    });
    app.tick(2);
    const [fit,crop,edge,part,fill]=app.state.nodes.filter(n=>n.name.startsWith('DrawTexture')&&!n.dead);
    near(fit.rect,[-50,-25,100,50]);
    near(xy(fit.p),[54-640,360-60]);
    near(crop.parts[0].uv,[.5,1,.25,0]);
    assert(!crop.parts[0].transparent);
    assert.deepEqual({...edge.parts[0].color},tint);
    near(part.parts[0].uv,[.2,.4,.1,.6]);
    const shape=edge.parts[0].picture;
    assert(edge.ui.painted&&shape.indices.length>=48);
    const area=mesh=>{
        const v=mesh.vertices;
        const inds=mesh.indices;
        let sum=0;
        for(let k=0;k<inds.length;k+=3){
            const [a,b,c]=inds.slice(k,k+3).map(i=>i*mesh.stride);
            const delta=(v[b]-v[a])*(v[c+1]-v[a+1])-(v[c]-v[a])*(v[b+1]-v[a+1]);
            assert(delta<0);sum-=delta*.5;
        }
        return sum;
    };
    assert(area(shape)>1050&&area(shape)<1320);
    assert(area(fill.parts[0].picture)>2500&&area(fill.parts[0].picture)<2688);
    app.tick(4);
    assert.equal(edge.parts[0].picture,shape);
    bordered=false;app.tick(1);
    assert(!edge.parts[0].picture&&!edge.ui.painted);
});

// The player distributes a constrained row between its minimum and
// maximum widths first. Remaining width goes to stretchable controls.
// Measured separately in the 6000.7.1f1 player at 800 x 600.
test('nested groups propagate margins, interpolate ranges and round origin and size independently',()=>{
    let calls=0;
    const app=session(({s,event,layout:L,area:U})=>{
        const custom=(left,right,top,bottom)=>({
            ...s.call('GUIStyle','.ctor',null,[]),margin:{left,right,top,bottom}
        });
        const a=custom(2,7,3,11),b=custom(5,13,9,17);
        const W=n=>L('Width',n),H=n=>L('Height',n);
        for(const [w,slots] of [
            [107,[[0,3,28,20],[35,9,35,19],[83,0,24,10]]],
            [157,[[0,3,44,20],[51,9,60,19],[124,0,33,10]]],
            [220,[[0,3,65,20],[72,9,84,19],[170,0,50,10]]]
        ]){
            L('BeginArea',rect(30,40,300,340));
            L('BeginHorizontal',[W(w),H(50)]);
            const got=[U('GetRect',21,51,10,20,a),U('GetRect',24,70,7,19,b),U('GetRect',20,36,9,10)];
            L('EndHorizontal');
            if(event.type===7){
                got.forEach((v,i)=>near(box(v),slots[i]));
                near(box(U('GetLastRect')),[0,0,w,50]);
                calls++;
            }
            L('EndArea');
        }
        L('BeginArea',rect(30,40,300,340));
        L('BeginHorizontal',[W(239),H(88)]);
        L('Label','A',a,[W(45),H(13)]);
        L('Label','B',b,[W(15),H(8),L('ExpandWidth',true),L('ExpandHeight',true)]);
        if(event.type===7)near(box(U('GetLastRect')),[52,9,125,62]);
        L('Label','C',b,[W(49),H(19)]);
        if(event.type===7)near(box(U('GetLastRect')),[190,9,49,19]);
        L('EndHorizontal');
        L('EndArea');
    });
    app.tick();
    assert.equal(calls,3);
});

test('Game skin measurements share pair spacing with cursors and wrap without consuming rich tags',()=>{
    const f={sample:10,scale:1,ascent:9,descent:-2,height:12,
        advances:[2,8,7,3,4,8,8],pairs:[65*65536+86,-1]};
    const skin={characters:' AVix',fonts:{default:f},styles:{label:[
        0,0,1,0,1,1,10,0,0,1,0,[0,0,0,0],[4,4,4,4],[0,0,3,3],[0,0,0,0]
    ]}};
    let observed=false;
    const app=session(({s,event,ui})=>{
        if(event.type!==7)return;
        const style=ui('get_skin').label;
        const call=(name,...args)=>s.call('GUIStyle',name,style,args);
        const r=rect(9,8,160,40);
        const c={text:'AVi'},d={text:'<color=red>AV</color><size=20>i</size>'};
        assert.equal(call('get_lineHeight'),12);
        near(xy(call('CalcSize',c)),[17.01,17.01]);
        // Unity measures the opening font for preferred height even when
        // a larger run moves the cursor down on the same line.
        near(xy(call('CalcSize',d)),[20.01,17.01]);
        near(xy(call('GetCursorPixelPosition',r,d,d.text.length)),[29,21]);
        near([call('CalcHeight',{text:'<size=5>AA</size>'},6)],[23.51]);
        near([call('CalcHeight',{text:'<size=5>A</size>\nA'},30)],[23.51]);
        near([call('CalcHeight',{text:'A\n<size=5>A</size>'},30)],[29.01]);
        near([call('CalcHeight',{text:'AV AV'},14)],[41.01]);
        near([call('CalcHeight',{text:'A'},7)],[29.01]);
        near(xy(call('GetCursorPixelPosition',r,c,1)),[16,10]);
        near(xy(call('GetCursorPixelPosition',r,c,3)),[26,10]);
        assert.equal(call('GetCursorStringIndex',r,c,point(22,12)),2);
        near([call('CalcHeight',{text:'AV AV'},21)],[29.01]);
        const out=[-1,-1];
        call('CalcMinMaxWidth',{text:'AV AV AV'},s.ref(out,0),s.ref(out,1));
        near(out,[32,46.01]);
        const photo={text:'AV',image:{sourceWidth:21,sourceHeight:19}};
        style.imagePosition=2;
        near(xy(call('CalcSize',photo)),[21,25]);
        call('CalcMinMaxWidth',photo,s.ref(out,0),s.ref(out,1));
        near(out,[21,21]);
        observed=true;
    },skin);
    app.tick();
    assert.ok(observed);
});
