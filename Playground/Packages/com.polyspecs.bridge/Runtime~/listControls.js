// BaseListView editing follows the shape of its bound IList. A resize
// replaces a CLR array, but preserves a List<T> (and all its aliases).
// View and controller listeners are separate even for the same event name.
function polyListControls(M,S,{element,insert,remove,dirty,send,tag,selection,scroll,invalidate,setSource,count}){
    const api='UIElements.',prefix='unity-list-view';
    const runtime='System.Collections.Generic.List`1';
    const fail=(message,type='System.InvalidOperationException')=>{throw S.exception(message,type)};
    const fixed=x=>S.boxes?.name(x)?.endsWith(']');
    function editable(e,resize=true){
        const x=e.list.itemsSource;
        if(x==null)fail('ListView requires an itemsSource before editing.');
        const rows=e.list.access;
        if(resize&&rows?.fixed)fail('The items source has a fixed size.');
        if(!rows&&(x.$readOnly||x.$view!=null))fail('The items source is read-only.','System.NotSupportedException');
        return x;
    }
    function notify(e,name,...args){
        const l=e.list;
        send(l[name],...args);send(l.controller[name],...args);
    }
    function changed(e){
        const l=e.list;
        l.offsets=null;l.sizes.clear();
        invalidate(e);
        send(l.controller.itemsSourceSizeChanged);
    }
    function replace(e,x,items){
        S.boxes.inherit(x,items);setSource(e,items);
    }
    function add(e,n){
        if(n<=0)return;
        const x=editable(e),first=count(e),rows=e.list.access;
        if(!Number.isInteger(n)||n>1000000-first)fail('List length out of range','System.ArgumentOutOfRangeException');
        const zero=!rows&&S.boxes?S.boxes.store(x,null):null;
        if(rows){
            for(let i=0;i<n;i++){S.step();rows.add()}
        }else if(fixed(x)){
            const next=S.array(first+n,zero);
            for(let i=0;i<first;i++)next[i]=x[i];
            replace(e,x,next);
        }else for(let i=0;i<n;i++)S.collections.addList(x,M.copy(zero));
        const indices=Array.from({length:n},(_,i)=>first+i);
        notify(e,'itemsAdded',indices);changed(e);
    }
    function removeIndices(e,indices){
        const x=editable(e);
        if(!indices)return;
        const rows=e.list.access,size=count(e);
        indices.sort((a,b)=>a-b);
        for(let j=0;j<indices.length;j++){
            const i=indices[j];
            if(!Number.isInteger(i)||i<0||i>=size||i===indices[j-1])
                fail('Invalid index in RemoveItems','System.ArgumentOutOfRangeException');
        }
        notify(e,'itemsRemoved',indices.slice());
        if(rows){
            for(let j=indices.length-1;j>=0;j--){S.step();rows.remove(indices[j])}
        }else if(fixed(x)){
            const removed=new Set(indices);
            replace(e,x,x.filter((_,i)=>!removed.has(i)));
        }else{
            // A size-field edit can remove a long suffix in one operation.
            for(let j=indices.length-1;j>=0;){
                const end=indices[j];let start=end;
                while(--j>=0&&indices[j]===start-1)start--;
                S.collections.call(runtime,'RemoveRange',x,[start,end-start+1]);
            }
        }
        changed(e);
    }
    function clear(e){
        const x=e.list.itemsSource;
        if(!x)return;
        editable(e);
        if(fixed(x))fail('Collection has a fixed size','System.NotSupportedException');
        const n=count(e);
        if(!n)fail('Invalid range','System.ArgumentOutOfRangeException');
        // 6.7 constructs Range(0, Count - 1) before clearing the list.
        const old=Array.from({length:n-1},(_,i)=>i);
        if(e.list.access)e.list.access.clear();
        else S.collections.call(runtime,'Clear',x,[]);
        notify(e,'itemsRemoved',old);
        changed(e);
    }
    function move(e,a,b){
        const x=e.list.itemsSource;
        if(!x||a===b||Math.min(a,b)<0||Math.max(a,b)>=count(e))return;
        editable(e,false);
        const rows=e.list.access;
        if(rows){
            // BaseListViewController swaps the original index with every
            // destination in reverse order. Setters can publish each edit.
            for(let i=b,step=Math.sign(a-b);i!==a;i+=step){
                S.step();
                const other=rows.get(i,true),item=rows.get(a,true);
                rows.set(a,other,true);rows.set(i,item,true);
            }
        }else if(fixed(x)){
            const item=x[a],step=Math.sign(b-a);
            for(let i=a;i!==b;i+=step)x[i]=x[i+step];
            x[b]=item;
        }else{
            const item=x[a];
            S.collections.call(runtime,'RemoveAt',x,[a]);
            S.collections.call(runtime,'Insert',x,[b,item]);
        }
        invalidate(e);
        notify(e,'itemIndexChanged',a,b);
    }
    function action(e,plus){
        const l=e.list;
        if(!l.itemsSource||plus&&!l.allowAdd||!plus&&!l.allowRemove)return;
        const n=count(e);
        if(plus){
            if(l.overridingAddButtonBehavior)return send(l.overridingAddButtonBehavior,e,l.plus);
            if(l.onAdd)send(l.onAdd,e);
            else add(e,1);
            if(count(e)!==n&&count(e)){
                selection(e,[count(e)-1],true);scroll(e,-1);
            }
        }else if(l.onRemove)send(l.onRemove,e);
        else if(l.indices.length){
            removeIndices(e,l.indices.slice());selection(e,[],true);
        }else if(n)removeIndices(e,[n-1]);
        invalidate(e);
    }
    function changeSize(e,n){
        const before=count(e);
        if(!Number.isInteger(n)||n<0||n>1000000||!e.list.itemsSource)return;
        if(n>before)add(e,n-before);
        else if(n<before)removeIndices(e,Array.from({length:before-n},(_,i)=>i+n));
    }
    const listener=fn=>({$nativeDelegate:fn});
    function button(name,text,fn){
        const b=element({type:api+'Button',name,classes:[name],text});
        b.clickable.clicked=listener(fn);
        return b;
    }
    function mount(e,k,item){
        const l=e.list;
        if(item&&(!item.children||item===e||item.parent))fail('Expected a detached VisualElement for '+k);
        const prior=l[k];
        if(prior){remove(prior);prior.listPart=null}
        l[k]=item;
        if(item){
            item.listPart=k;item.fixedInView=true;
            if(k==='head')item.tabIndex=1;
            insert(e,item,k==='head'?0:e.children.length);
        }
        l.refresh=true;dirty(e);
    }
    function create(e,key){
        const item=send(e.list[key]);
        if(!item)fail(key+' must return a VisualElement');
        return item;
    }
    function header(e){
        const l=e.list;
        l.toggle=l.size=null;
        let head=null;
        if(l.makeHeader)head=create(e,'makeHeader');
        else if(l.showFoldoutHeader){
            head=element({type:api+'VisualElement',name:prefix+'__foldout-header',
                classes:[prefix+'__foldout-header'],rect:[0,0,0,24]});
            const toggle=l.toggle=button('unity-foldout-toggle',l.headerTitle||'',()=>{
                l.collapsed=!l.collapsed;l.refresh=true;dirty(e);
            });
            insert(head,toggle,0);
            if(l.showBoundCollectionSize){
                const size=l.size=element({type:api+'TextField',name:prefix+'__size-field',
                    classes:[prefix+'__size-field'],entry:{isDelayed:true},value:String(count(e))});
                size.handlers.Change=[{trickle:false,fn:listener(ev=>{changeSize(e,Number(ev.newValue));ev.stopped=true})}];
                insert(head,size,1);
            }
        }
        l.collapsed=false;
        tag(e,prefix+'--with-header',!!head);
        mount(e,'head',head);
    }
    function footer(e){
        const l=e.list;
        l.plus=l.minus=null;
        let foot=null;
        if(l.makeFooter)foot=create(e,'makeFooter');
        else if(l.showAddRemoveFooter){
            foot=element({type:api+'VisualElement',name:prefix+'__footer',classes:[prefix+'__footer'],rect:[0,0,0,24]});
            l.plus=button(prefix+'__add-button','+',()=>action(e,true));
            l.minus=button(prefix+'__remove-button','−',()=>action(e,false));
            insert(foot,l.plus,0);insert(foot,l.minus,1);
        }
        tag(e,prefix+'--with-footer',!!foot);
        mount(e,'foot',foot);
    }

    function populate(e){
        const l=e.list;
        if(!l.prepared){
            l.prepared=true;
            if((l.showFoldoutHeader||l.makeHeader)&&!l.head)header(e);
            if((l.showAddRemoveFooter||l.makeFooter)&&!l.foot)footer(e);
        }
        if(!count(e)&&l.itemsSource&&!l.collapsed){
            if(!l.none){
                const item=l.makeNoneElement?create(e,'makeNoneElement'):
                    element({type:api+'Label',text:'List is empty',classes:[prefix+'__empty-label']});
                mount(e,'none',item);
            }
        }else if(l.none)mount(e,'none',null);
        if(l.plus){
            l.plus.enabled=l.allowAdd&&!!l.itemsSource;
            l.minus.enabled=l.allowRemove&&count(e)>0;
        }
        if(l.toggle){
            l.toggle.text=(l.collapsed?'▸ ':'▾ ')+(l.headerTitle||'');
            if(l.size&&l.size.panel?.focus?.focusedElement!==l.size&&l.size.value!==String(count(e)))
                S.toolkit.fields.set(l.size,String(count(e)),false);
        }
    }
    function measure(e,w,h,measure){
        populate(e);
        const l=e.list;
        const height=z=>z&&(z.style.display??z.raw.display)!==1?Math.max(0,measure(z,w,22)):0;
        if(l.multi)S.toolkit?.lists?.columns.prepare(e);
        const top=l.top=Math.min(h,height(l.head)+(l.multi?(l.multi.height=28):0));
        const bottom=l.bottom=l.collapsed?h-top:Math.min(h-top,height(l.foot));
        return h-top-bottom;
    }
    function order(e,rows){
        const l=e.list;
        return [l.head,l.multi?.bar,...rows,l.none,l.foot].filter(Boolean);
    }
    function arrange(e,w,h){
        const {head,foot,none,top,bottom,toggle,size,plus,minus,collapsed}=e.list;
        if(head)head.slot=[0,0,w,top-(e.list.multi?.height||0)];
        if(foot){
            foot.slot=[0,h-bottom,w,collapsed?0:bottom];
            if(collapsed&&foot.node)S.enable(foot.node,false);
        }
        if(none)none.slot=[0,top,w,h-top-bottom];
        if(toggle){
            const n=size?Math.min(w*.35,64):0;
            toggle.slot=[0,0,w-n,top];
            if(size)size.slot=[w-n,0,n,top];
        }
        if(plus){
            const n=Math.min(w/2,32);
            plus.slot=[w-2*n,0,n,bottom];minus.slot=[w-n,0,n,bottom];
        }
    }
    const properties=new Set(['makeHeader','makeFooter','makeNoneElement','headerTitle','showAddRemoveFooter',
        'showFoldoutHeader','showBoundCollectionSize','allowAdd','allowRemove','overridingAddButtonBehavior','onAdd','onRemove']);
    function property(e,k,v){
        const l=e.list;
        if(typeof l[k]==='boolean')v=!!v;
        if(l[k]===v)return;
        l[k]=v;
        if(k==='makeHeader'||!l.makeHeader&&(k==='showFoldoutHeader'||k==='showBoundCollectionSize'&&l.showFoldoutHeader))header(e);
        if(k==='makeFooter'||!l.makeFooter&&k==='showAddRemoveFooter')footer(e);
        if(k==='makeNoneElement'){
            mount(e,'none',null);
            if(e.panel)populate(e);
        }
        S.panelData?.changed(e,k);
        dirty(e);
    }
    return {properties,property,populate,measure,arrange,order,add,removeIndices,clear,move,notify};
}
