// Reuse the portable scroll view, masks and pointer capture. Keep a pool of
// visible elements plus two rows. The rest of the source stays as data.
function polyListViews(M,S,element,template,insert,remove,dirty,enabled,unit,findAt,coords){
    const api='UIElements.',{clamp,v2}=M;
    const watched=new Set();
    const fail=msg=>{throw S.exception('ListView: '+msg)};
    const kinds=new Set(['TreeView','BaseTreeView','TreeViewController','BaseTreeViewController','ListView','BaseListView','BaseVerticalCollectionView','CollectionViewController','ListViewController','BaseListViewController']);
    const length=l=>l.access?l.access.length:l.itemsSource?.length||0;
    const count=e=>length(e.list);
    function itemValue(e,i,boxed=false){
        const l=e.list;
        if(!Number.isInteger(i)||i<0||i>=length(l))return null;
        const index=l.multi?columns.actual(l,i):i;
        if(l.access)return l.access.get(index,boxed);
        const v=l.itemsSource[index]??null;
        return boxed&&S.boxes?S.boxes.load(l.itemsSource,v):v;
    }
    const source=(e,i)=>itemValue(e,i,true);
    const row=(e,i)=>e.list.visible.get(i)||null;
    const send=(fn,...args)=>fn==null?undefined:S.broadcast(fn,args);
    const tag=(item,key,value)=>{if(value)item.classes.add(key);else item.classes.delete(key)};
    const controls=polyListControls(M,S,{element,insert,remove,dirty,send,tag,selection,scroll,invalidate,setSource,count});
    const trees=S.doc.trees?polyTreeViews(M,S,{element,insert,template,send,selection,invalidate,scroll}):null;
    const columns=S.doc.columns?polyPanelColumns(M,S,{element,template,insert,remove,send,invalidate,dirty,controls,trees}):null;
    const drag=S.doc.listDrag?polyListDrag(M,S,{send,tag,selection,top,indexAt,count,source,controls,trees,columns,enabled,dirty,findAt,coords,unit}):null;
    function frame(e,w,h,alpha,order){
        if(drag)drag.frame(e,w,h,alpha,order);
        const l=e.list;
        if(!l.showBorder&&!l.edges)return;
        if(!l.edges){
            l.edges=Array.from({length:4},()=>S.makeNode({
                parent:e.node.id,name:'Frame',kind:'UI.Image',rect:[-.5,-.5,1,1],
                ui:{ray:false,base:[-.5,-.5,1,1],toolkit:true},
                parts:[{mesh:unit.mesh,color:[0,0,0,0],transparent:true,overlay:true}]
            }));
        }
        l.edges.forEach((edge,index)=>{
            S.enable(edge,!!l.showBorder);
            if(!l.showBorder)return;
            const sign=index&1?1:-1;
            edge.order=edge.ui.order=order+1;
            edge.rect=index<2?[-w/2,-.5,w,1]:[-.5,-h/2,1,h];
            edge.p=index<2?M.v(0,(h-1)*.5*sign):M.v((w-1)*.5*sign,0);
            edge.parts[0].color=M.color(.5,.6,.7,.8*alpha);
        });
    }
    function setup(e,raw){
        const data=raw.list||{};
        e.list={reorderable:false,reorderMode:0,horizontalScrollingEnabled:false,allowAdd:true,allowRemove:true,showBoundCollectionSize:true,showFoldoutHeader:false,
            showAddRemoveFooter:false,headerTitle:null,top:0,bottom:0,fixedItemHeight:22,selectionType:1,virtualizationMethod:0,showBorder:false,
            showAlternatingRowBackgrounds:0,bindingSourceSelectionMode:0,itemsSource:null,
            itemTemplate:null,...data,indices:[],visible:new Map(),sizes:new Map(),offsets:null,
            height:0,bodyHeight:0,first:0,last:0,refresh:true,sourceCount:0,
            controller:{$type:api+'ListViewController',view:e}};
        e.mode=e.list.horizontalScrollingEnabled?2:0;
        if(trees&&e.kind.endsWith('TreeView'))trees.setup(e);
        if(columns&&e.kind.startsWith('MultiColumn'))columns.setup(e,raw);
        if(data.template)e.list.itemTemplate=data.template.$asset===true?data.template:S.decode(data.template);
        e.focusable=raw.focusable??true;
    }
    function construct(e,args){
        const [source,height,make,bind]=args,l=e.list;
        if(l.multi){columns.adopt(e,source);return}
        if(height>0)l.fixedItemHeight=height;
        l.makeItem=make;l.bindItem=bind;
        if(source)setSource(e,source);
    }
    function selection(e,values,notify,force=false,preserveIds=false){
        if(e.list.itemsSource==null)return;
        const l=e.list,indices=[],seen=new Set();
        for(const i of values){
            if(!Number.isInteger(i)||seen.has(i))continue;
            seen.add(i);indices.push(i);
        }
        if(l.tree&&!preserveIds)l.tree.selected=indices.map(i=>l.tree.order[i]?.id??-1);
        if(!force&&l.indices.length===indices.length&&indices.every((x,i)=>x===l.indices[i]))return;
        l.indices=indices;
        for(const [i,item] of l.visible)mark(l,item,i);
        dirty(e);
        if(notify){
            send(l.selectionChanged,indices.map(i=>source(e,i)));
            send(l.selectedIndicesChanged,indices.slice());
        }
    }
    function mark(l,item,index){
        const selected=l.indices.includes(index),alternate=!!l.showAlternatingRowBackgrounds&&(index&1);
        item.row.selected=selected;item.row.alternate=alternate;
        tag(item,'unity-collection-view__item--selected',selected);
        tag(item,'unity-collection-view__item--alternative-background',alternate);
    }
    function activate(item){
        const r=item.row;
        if(!r)return;
        const e=r.view,l=e.list,i=r.index;
        if(!enabled(e)||!l.selectionType||row(e,i)!==item)return;
        selection(e,[i],true);
        const now=S.time.unscaledTime;
        if(l.lastIndex===i&&now-l.chosenAt<.32){
            send(l.itemsChosen,l.indices.map(k=>source(e,k)));
            l.lastIndex=-1;
        }else{l.chosenAt=now;l.lastIndex=i}
    }
    function invalidate(e,reset=false){
        const l=e.list;
        if(reset){l.sizes.clear();l.offsets=null;l.rebuild=true}
        l.refresh=true;
        dirty(e);
        // Queries from the same callback already see the new empty
        // element or its removal before the next layout pass.
        if(!l.updating){if(l.multi)columns.prepare(e);controls.populate(e)}
        if(e.panel&&l.height&&!l.updating)update(e,l.height);
    }
    function setSource(e,source){
        const l=e.list;
        if(l.itemsSource===source)return;
        const access=S.collections.indexed(source);
        if(source!=null&&!access&&!Array.isArray(source))fail('Expected an IList for itemsSource');
        l.itemsSource=source??null;
        l.access=access;
        if(l.multi)columns.sort(e);
        l.lastIndex=-1;
        if(source==null){l.savedIndices=l.indices;l.indices=[]}
        else if(l.savedIndices?.length){
            selection(e,l.savedIndices,true);
            l.savedIndices=null;
        }
        if(S.panelData)S.panelData.changed(e,'itemsSource');
        l.sizes.clear();l.offsets=null;
        invalidate(e);
        controls.notify(e,'itemsSourceChanged');
    }
    function create(e){
        const l=e.list;
        let item=l.multi?columns.create(e):l.makeItem?send(l.makeItem):l.itemTemplate?template(l.itemTemplate):element({type:api+'Label'});
        if(!item?.children||item.parent||item===e)fail('makeItem must return a separate, detached VisualElement');
        if(l.tree)item=trees.create(e,item);
        item.classes.add('unity-collection-view__item');
        if(!l.tree)item.classes.add('unity-list-view__item');
        item.row={view:e,index:-1,selected:false};
        insert(e,item,e.children.length);
        return item;
    }
    function bind(e,item,index){
        const l=e.list;
        item.row.index=index;
        item.row.dragOffset=0;
        if(drag)drag.reflect(e,item);
        if(l.bindingSourceSelectionMode===1){
            // Preserve the collection identity. Hierarchical bindings and
            // PropertyContainer write through the indexed path on rebind.
            item.dataSource=l.itemsSource;
            item.dataSourcePath=S.panelData?.path('['+index+']');
            item.row.auto=true;
        }
        if(l.tree)trees.bind(e,item,index);
        else if(l.multi)columns.bind(e,item,index);
        else if(l.bindItem)send(l.bindItem,item,index);
        else if(!l.itemTemplate&&!l.makeItem)item.text=String(itemValue(e,index)??'');
        mark(l,item,index);
        item.row.unbind=l.unbindItem;
        if(l.virtualizationMethod===1){
            const size=item.style.height?.value??item.style.height??item.raw.rect?.[3];
            if(size>0&&Number.isFinite(size)&&size!==l.sizes.get(index)){
                l.sizes.set(index,size);l.offsets=null;dirty(e);
            }
        }
    }
    // A bind callback can add or remove USS classes on the item. Apply
    // those rules before computing offsets, including recycled items.
    // The measured template already reserves its original margins.
    function measureRows(e,measure,width){
        const l=e.list;
        if(l.virtualizationMethod!==1||!l.visible.size)return;
        let changed=false;
        for(const [index,item] of l.visible){
            const value=measure(item,width,l.fixedItemHeight);
            if(!(value>0)||!Number.isFinite(value)||value===l.sizes.get(index))continue;
            l.sizes.set(index,value);
            changed=true;
        }
        if(!changed)return;
        l.offsets=null;
        l.bodyHeight=top(l,count(e));
        for(const [index,item] of l.visible){
            item.row.top=top(l,index);
            item.row.height=top(l,index+1)-item.row.top;
        }
        dirty(e);
    }
    function unbind(item){
        const r=item.row;
        if(r.index>=0&&r.view.list.multi)columns.unbind(item.branch?.item||item);
        else if(r.index>=0)send(r.unbind,item.branch?.item||item,r.index);
        if(r.auto){item.dataSource=null;item.dataSourcePath=undefined;r.auto=false}
        r.index=-1;
    }
    function destroy(e,item){
        remove(item);
        item.row=null;
        if(e.list.multi)columns.destroy(item.branch?.item||item);
        else send(e.list.destroyItem,item.branch?.item||item);
    }
    function clear(e){
        const l=e.list;
        const items=Array.from(l.visible.values());
        l.visible.clear();
        for(const item of items)unbind(item);
        for(const item of items)destroy(e,item);
    }
    // Dynamic rows start at fixedItemHeight. Recompute the ordered offsets
    // only when a newly measured height changes the estimate.
    function top(l,i){
        if(!l.virtualizationMethod)return i*l.fixedItemHeight;
        const count=length(l);
        if(count>65536)fail('Use fixed height for more than 65536 variable rows');
        if(!l.offsets||l.offsets.length!==count+1){
            const a=l.offsets=new Float64Array(count+1);
            for(let j=0;j<count;j++)a[j+1]=a[j]+(l.sizes.get(j)||l.fixedItemHeight);
        }
        return l.offsets[Math.min(i,count)];
    }
    function indexAt(l,y){
        if(!l.virtualizationMethod)return Math.floor(y/l.fixedItemHeight);
        let lo=0,hi=length(l);
        while(lo<hi){
            const middle=(lo+hi)>>>1;
            if(top(l,middle+1)<=y)lo=middle+1;
            else hi=middle;
        }
        return lo;
    }
    function scroll(e,i){
        const l=e.list;
        if(!l.height){l.scroll=i;return}
        const n=count(e),current=e.pendingScroll?.y??e.body?.p.y??0;
        let y=current;
        if(i===-1)y=top(l,n);
        else if(i<0||i>=n)return;
        else if(top(l,i)<current)y=top(l,i);
        else if(top(l,i+1)>current+l.height)y=top(l,i+2)-l.height;
        else return;
        if(e.node?.scroll)e.node.scroll.velocity=v2();
        e.pendingScroll=v2(0,clamp(y,0,Math.max(0,top(l,n)-l.height)));
        dirty(e);
    }
    function update(e,height){
        const l=e.list;
        if(l.updating)return;
        l.height=height;
        if(l.scroll!=null&&height>0){const i=l.scroll;l.scroll=null;scroll(e,i)}
        const n=count(e);
        if(!(l.fixedItemHeight>0)||!Number.isFinite(l.fixedItemHeight))fail('Expected a positive fixedItemHeight');
        const total=l.bodyHeight=top(l,n);
        const y=clamp(e.pendingScroll?.y??e.body?.p.y??0,0,Math.max(0,total-height));
        const first=Math.min(indexAt(l,y),n);
        const last=height>0?Math.min(n,l.virtualizationMethod?indexAt(l,y+height)+2:
            first+Math.floor(height/l.fixedItemHeight)+2):first;
        l.sourceCount=n;
        if(last-first>256)fail('At most 256 visible rows per ListView');
        if(!l.refresh&&first===l.first&&last===l.last)return;
        const refresh=l.refresh;
        l.refresh=false;l.updating=true;l.first=first;l.last=last;
        try{
            if(l.rebuild){l.rebuild=false;clear(e)}
            const free=[];
            for(const [index,item] of l.visible){
                if(index>=first&&index<last)continue;
                free.push(item);
                l.visible.delete(index);
            }
            const ordered=[];
            for(let i=first;i<last;i++){
                let item=l.visible.get(i);
                if(!item){
                    item=free.shift();
                    if(item){inputRelease(item);unbind(item)}else item=create(e);
                    l.visible.set(i,item);
                    bind(e,item,i);
                }else if(refresh){
                    unbind(item);bind(e,item,i);
                }
                mark(l,item,i);
                const r=item.row;r.top=top(l,i);r.height=top(l,i+1)-r.top;
                ordered.push(item);
            }
            for(const item of free){unbind(item);destroy(e,item)}
            e.children=controls.order(e,ordered);
            l.bodyHeight=top(l,count(e));
            l.visible=new Map(ordered.map(z=>[z.row.index,z]));
            return true;
        }finally{l.updating=false}
    }
    function inputRelease(item){
        // A recycled row cannot retain an old press or keyboard session.
        for(const p of S.ui.slots){
            if(p.capture?.element===item)p.capture=null;
            if(p.press?.element===item){
                p.press=p.clickOwner=null;
                if(p.data)p.data.eligibleForClick=0;
            }
        }
        S.toolkit.input.detach(item);
        for(const child of item.children)inputRelease(child);
    }
    function attach(e){if(e.list){watched.add(e);dirty(e)}}
    function detach(e){
        if(!e.list)return;
        watched.delete(e);
        if(drag)drag.detach(e);
        e.list.edges=null;
        if(!e.list.updating)clear(e);
        e.list.refresh=true;
    }
    function tick(){
        if(drag)drag.tick();
        for(const e of watched){
            const l=e.list;
            if(!e.panel||!e.body||!e.panel.shown)continue;
            if(drag)drag.animate(e);
            const y=clamp(e.pendingScroll?.y??e.body.p.y,0,Math.max(0,l.bodyHeight-l.height));
            if(l.refresh||indexAt(l,y)!==l.first||l.sourceCount!==count(e)){
                if(l.sourceCount!==count(e)){l.refresh=true;l.sourceCount=count(e)}
                dirty(e);
            }
        }
    }
    function call(x,name,args,generic,kind){
        const e=x.view||x,l=e.list,[a,b]=args,k=name.slice(4);
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const key=name.slice(name.indexOf('_')+1);
            const target=x.view?x:l;
            target[key]=S.combine(target[key],a,name.startsWith('remove_'));
            return;
        }
        if(l.multi&&columns.multi.has(kind)&&(name.startsWith('get_')||name.startsWith('set_')||name==='Dispose'))
            return columns.view(e,name,args);
        if(l.tree&&(trees.special.has(name)||
            ((kind==='BaseTreeView'||kind==='BaseTreeViewController')&&
                !name.startsWith('get_')&&!name.startsWith('set_'))))return trees.get(e,name,args,generic);
        if(l.multi){
            switch(name){
                case 'RefreshItems':case 'Refresh':case 'Rebuild':columns.sort(e);break;
                case 'GetIdForIndex':return columns.actual(l,a);
                case 'GetIndexForId':return columns.visibleIndex(l,a);
                case 'get_selectedIds':return l.indices.map(i=>columns.actual(l,i));
                case 'GetItemForId':return source(e,columns.visibleIndex(l,a));
                case 'GetRootElementForId':return row(e,columns.visibleIndex(l,a));
                case 'ScrollToId':case 'ScrollToItemById':return scroll(e,columns.visibleIndex(l,a));
            }
        }
        if(name.startsWith('set_')&&controls.properties.has(k))return controls.property(e,k,a);
        switch(name){
            case 'AddItems':return controls.add(e,a);
            case 'Move':return controls.move(e,a,b);
            case 'RemoveItem':return controls.removeIndices(e,[a]);
            case 'RemoveItems':return controls.removeIndices(e,a);
            case 'ClearItems':return controls.clear(e);
            case 'get_contentContainer':return null;
            case 'get_viewController':return l.controller;
            case 'GetItemsCount':return count(e);
            case 'GetIdForIndex':case 'GetIndexForId':return a;
            case 'GetItemForIndex':case 'GetItemForId':return source(e,a);
            case 'GetRootElementForId':case 'GetRootElementForIndex':return row(e,a);
            case 'get_selectedIndex':return l.indices[0]??-1;
            case 'get_selectedItem':return source(e,l.indices[0]);
            case 'get_selectedItems':return l.indices.map(i=>source(e,i));
            case 'get_selectedIndices':case 'get_selectedIds':return l.indices.slice();
            case 'set_selectedIndex':return selection(e,a<0?[]:[a],true);
            case 'SetSelection':case 'SetSelectionWithoutNotify':
                return selection(e,typeof a==='number'?(a<0?[]:[a]):a==null?[]:S.collections.items(a),name==='SetSelection');
            case 'AddToSelection':return selection(e,[...l.indices,a],true,true);
            case 'RemoveFromSelection':return selection(e,l.indices.filter(i=>i!==a),true,true);
            case 'ClearSelection':return selection(e,[],true);
            case 'set_selectionType':
                if(l.selectionType===a)return;
                l.selectionType=a;
                if(a===0)selection(e,[],true);
                else if(a===1&&l.indices.length>1)selection(e,[l.indices[0]],true);
                return;
            case 'set_horizontalScrollingEnabled':
                l.horizontalScrollingEnabled=!!a;
                e.mode=a?2:0;
                if(!a&&e.body)e.pendingScroll=v2(0,e.pendingScroll?.y??e.body.p.y);
                dirty(e);return;
            case 'set_reorderable':case 'set_reorderMode':{
                const value=k==='reorderable'?!!a:a;
                if(l[k]===value)return;
                l[k]=value;
                if(drag)drag.changed(e);
                invalidate(e,true);return;
            }
            case 'set_itemsSource':return setSource(e,a);
            case 'set_itemHeight':case 'set_fixedItemHeight':
                if(!(a>0)||!Number.isFinite(a))fail('Expected a positive fixedItemHeight');
                if(l.fixedItemHeight!==a){l.fixedItemHeight=a;invalidate(e)}
                return;
            case 'get_itemHeight':return Math.trunc(l.fixedItemHeight);
            case 'get_resolvedItemHeight':return l.fixedItemHeight;
            case 'RefreshItem':{
                const item=row(e,a);
                if(!item||l.updating)return;
                l.updating=true;
                try{unbind(item);bind(e,item,a);dirty(e)}finally{l.updating=false}
                return;
            }
            case 'Refresh':case 'RefreshItems':return invalidate(e);
            case 'Rebuild':return invalidate(e,true);
            case 'ScrollToItemById':case 'ScrollToItem':case 'ScrollToId':return scroll(e,a);
            case 'ScrollTo':
                for(let item=a;item;item=item.parent)
                    if(item.row?.view===e)return scroll(e,item.row.index);
                return;
        }
        if(name.startsWith('get_'))return typeof l[k]==='boolean'?+l[k]:l[k]??null;
        if(name.startsWith('set_')){
            if(l[k]===a)return;
            l[k]=a;
            if(k==='itemTemplate')l.makeItem=null;
            invalidate(e,['itemTemplate','makeItem','virtualizationMethod'].includes(k));
            return;
        }
        fail(name);
    }
    return {drag,trees,columns,setup,frame,construct,attach,detach,update,measureRows,controls,tick,activate,handles:k=>kinds.has(k)||columns?.multi.has(k),call};
}
