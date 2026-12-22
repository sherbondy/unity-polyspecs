import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const group='UIElements.ConverterGroup',groups=group+'s',property='Unity.Properties.PropertyContainer';
const conversion='Unity.Properties.TypeConversion',int='System.Int32',str='System.String',float='System.Single';
const field=(type,readOnly=false)=>({type,readOnly,field:true,shape:[type]});
function model(){
    const types={$sources:{
        Captain:{members:{boat:field('Boat'),points:field(int)}},
        Boat:{members:{label:field(str),helm:field('Vector2'),ports:field('System.String[]'),type:field(str,true)}}
    }};
    const root={$type:'Captain',points:7,boat:{$type:'Boat',label:'Sky',type:'Skiff',helm:{x:2,y:4},ports:['Cat','Key']}};
    const s=polyScene({v:1,ui:true,panelData:true,toolkit:{graphic:{mesh:'unit'}},types,nodes:[]});
    const use=(t,k,x,...args)=>s.call(t,k,x,args);
    const ref=v=>s.ref([v],0);
    const out=ref(null),code=ref(-1),input=ref(root);
    const path=p=>ref(use('Unity.Properties.PropertyPath','.ctor',null,p));
    const local=use(group,'.ctor',null,'Cape','Cape',null);
    return {s,ref,root,out,code,input,path,local,use};
}
test('local, global UI and property conversion registrations have independent scopes',()=>{
    const {s,ref,local,out}=model(),source=ref(3);
    const convert=(t,x=null)=>s.call(t,'TryConvert',x,[source,out],int+'|'+str);
    const add=(t,x,name,prefix)=>s.call(t,name,x,[{$nativeDelegate:n=>prefix+s.get(n)}],int+'|'+str);
    add(groups,null,'RegisterGlobalConverter','count ');
    add(conversion,null,'Register','item ');
    assert.equal(convert(group,local),0);
    assert.equal(s.get(out),null);
    assert.equal(convert(groups),1);assert.equal(s.get(out),'count 3');
    assert.equal(convert(conversion),1);assert.equal(s.get(out),'item 3');
    s.call(group,'AddConverter',local,[{$nativeDelegate:n=>{
        s.write(n,s.get(n)+1);return 'local '+s.get(n);
    }}],int+'|'+str);
    assert.equal(convert(group,local),1);assert.equal(s.get(out),'local 4');
    assert.equal(s.get(source),4);
    assert.equal(convert(groups),1);assert.equal(s.get(out),'count 4');
});
test('binding converters write through nested property paths and skip invalid or read-only leaves',()=>{
    const {s,local,input,path,code,root}=model();
    let calls=0;
    const set=(t,x,p,value)=>s.call(t,t===groups?'TrySetValueGlobal':'TrySetValue',x,[input,path(p),value,code],'Captain|'+int);
    s.call(group,'AddConverter',local,[{$nativeDelegate:n=>{calls++;return 'ship '+s.get(n)}}],int+'|'+str);
    s.call(groups,'RegisterGlobalConverter',null,[{$nativeDelegate:n=>'leg '+s.get(n)}],int+'|'+str);
    assert.equal(set(group,local,'boat.label',28),1);
    assert.equal(root.boat.label,'ship 28');
    assert.equal(s.get(code),0);
    assert.equal(set(groups,null,'boat.ports[1]',8),1);
    assert.equal(root.boat.ports[1],'leg 8');
    assert.equal(set(property,null,'boat.label',11),1);
    assert.equal(root.boat.label,'11');
    for(const [key,expected] of [['boat.type',6],['',4],['boat.ports[6]',4],['boat.sky',4]]){
        assert.equal(set(group,local,key,5),0);
        assert.equal(s.get(code),expected);
    }
    assert.equal(calls,1);
    assert.equal(set(group,local,'boat.helm.y',3),1);
    assert.equal(root.boat.helm.y,3);
});
test('property discovery returns reusable leaf metadata and resets failed lookups',()=>{
    const {s,input,code,out,path}=model();
    const get=k=>s.call(property,'TryGetProperty',null,[input,path(k),out,code],'Captain');
    const item=()=>s.get(out);
    const info=name=>s.call('Unity.Properties.IProperty',name,item(),[]);
    assert.equal(get('boat.label'),1);
    assert.equal(info('get_Name'),'label');
    assert.equal(info('get_IsReadOnly'),0);
    assert.equal(info('DeclaredValueType'),str);
    assert.equal(s.call(property,'GetProperty',null,[input,path('boat.label')],'Captain')===item(),true);
    assert.equal(get('boat.type'),1);
    assert.equal(info('get_IsReadOnly'),1);
    assert.equal(get('boat.helm.y'),1);
    assert.equal(info('DeclaredValueType'),float);
    assert.equal(get('boat.unknown'),0);assert.equal(s.get(code),4);assert.equal(item(),null);
});

test('binding paths use the closed inline style type and the correct axis',()=>{
    const api='UIElements.',value='UIElements.StyleEnum`1';
    const paths={display:value+'<'+api+'DisplayStyle>',visibility:value+'<'+api+'Visibility>',
        backgroundColor:api+'StyleColor',paddingTop:api+'StyleLength',opacity:api+'StyleFloat'};
    const types={$stylePaths:paths,$sources:{Player:{members:{level:field(int),alpha:field(float)}}}};
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],ui:true,
        toolkit:{graphic:{mesh:'unit'}},panelData:true,aspect:1.6,ortho:1,types,
        nodes:[{id:1,document:{enabled:true,layout:{width:480,height:300,root:{rect:[0,0,480,300]}}}}]},[]);
    const player={$type:'Player',level:1,alpha:.5};
    const root=s.map[1].document.root;
    const call=(x,k,...args)=>s.call(api+'VisualElement',k,x,args);
    const card=s.call(api+'VisualElement','.ctor',null,[]);
    call(root,'Add',card);call(root,'set_dataSource',player);
    const make=(key,src,fn)=>{
        const b=s.call(api+'DataBinding','.ctor',null,[]);
        s.call(api+'DataBinding','set_bindingMode',b,[2]);
        const p=s.call('Unity.Properties.PropertyPath','.ctor',null,[src]);
        s.call(api+'DataBinding','set_dataSourcePath',b,[p]);
        if(fn)for(const target of ['display','visibility','backgroundColor']){
            s.call(group,'AddConverter',b.sourceToUiConverters,[{$nativeDelegate:x=>({$style:true,$struct:true,keyword:0,
                value:fn(target,s.get(x))})}],int+'|'+paths[target]);
        }
        call(card,'SetBinding','style.'+key,b);
    };
    const fill=(key,n)=>key==='backgroundColor'?{r:n,g:1-n,b:.5,a:1}:key==='display'?0:1-n;
    for(const key of ['display','visibility','backgroundColor'])make(key,'level',fill);
    make('opacity','alpha');make('paddingTop','level');
    const read=k=>s.call(api+'IStyle','get_'+k,card.style,[]).value;
    s.tick(.016);
    assert.equal(read('display'),0);assert.equal(read('visibility'),0);
    assert.equal(read('backgroundColor').r,1);assert.equal(read('opacity'),.5);
    assert.equal(read('paddingTop').value,1);
    player.level=0;player.alpha=.75;s.tick(.016);
    assert.equal(read('display'),0);assert.equal(read('visibility'),1);
    assert.equal(read('backgroundColor').g,1);assert.equal(read('opacity'),.75);
    assert.equal(read('paddingTop').value,0);
});
