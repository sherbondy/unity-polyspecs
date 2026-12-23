// Separate permanent item identity from the current visible order. Expanding
// and collapsing branches may recycle every visible row without replacing
// the selected data or the user's expansion state.
function polyTreeViews(M,S,{element,insert,template,send,selection,invalidate,scroll}){
    const api='UIElements.',nodeType=api+'TreeViewItemData`1';
    const fail=(msg,type='ArgumentException')=>{throw S.exception(msg,'System.'+type)};
    const items=a=>a==null?[]:Array.isArray(a)?a:S.collections.items(a);
    let nextNode=0;
    const identity=()=>({$struct:true,$type:'Unity.Hierarchy.HierarchyNode',Id:++nextNode,Version:1});
    const node=(id,data,children)=>({$type:nodeType,$struct:true,id,data:M.copy(data),children});
    const ids=nodes=>nodes.map(x=>x.id);
    function value(name,target,args,set){
        const [a,b,c]=args;
        if(name==='.ctor')return set(node(a,b,c??[]));
        if(name==='get_data')return M.copy(target.data);
        if(name==='get_children')return target.children;
        if(name==='get_hasChildren')return +(items(target.children).length>0);
        if(name==='get_id')return target.id;
        fail(name,'NotSupportedException');
    }
    function setup(e){
        const l=e.list;
        l.controller={$type:api+'TreeViewController',view:e};
        l.tree={data:[],visible:[],roots:[],byId:new Map(),order:[],index:new Map(),selected:[],open:new Set(),revision:0};
        l.autoExpand=!!l.autoExpand;
        l.itemsSource=[];
    }
    // Take a shallow copy of every child list. The payload stays typed and
    // reference elements retain their identity. Reject cycles and duplicate
    // ids before modifying the live view.
    function build(roots,previous){
        const map=new Map(),list=[],queue=[];
        const push=(source,parent)=>{
            const all=items(source);
            for(let i=all.length-1;i>=0;i--)queue.push([all[i],parent]);
        };
        push(roots,null);
        while(queue.length){
            const [entry,parent]=queue.pop();
            if(entry==null||!Number.isInteger(entry.id)||entry.id===-1)fail('Expected a valid tree item id');
            if(map.has(entry.id)||previous?.has(entry.id))fail('Duplicate tree item id '+entry.id);
            const n={id:entry.id,identity:identity(),source:entry,parent,children:[],depth:parent?parent.depth+1:0};
            map.set(n.id,n);(parent?.children??list).push(n);
            push(entry.children,n);
        }
        return {map,list};
    }
    function walk(roots,fn,compare=null){
        const stack=(compare?roots.slice().sort(compare):roots.slice()).reverse();
        while(stack.length){
            const n=stack.pop();
            if(fn(n)===false)continue;
            const children=compare&&n.children.length>1?n.children.slice().sort(compare):n.children;
            for(let j=children.length-1;j>=0;j--)stack.push(children[j]);
        }
    }
    function project(e,refresh=true){
        const l=e.list,t=l.tree;
        t.order=[];t.index.clear();
        walk(t.roots,n=>{
            t.index.set(n.id,t.order.length);
            t.order.push(n);
            return t.open.has(n.id);
        },t.compare);
        // itemsSource enumerates visible hierarchy nodes. Binding and
        // selection read the associated payload instead. IDs can outlive
        // their visible row when a parent is collapsed or unloaded.
        t.visible=t.order.map(n=>n.identity);
        l.itemsSource=t.order.map(n=>n.source.data);
        const visible=t.selected.map(id=>t.index.get(id)).filter(i=>i!=null);
        l.sizes.clear();l.offsets=null;l.lastIndex=-1;
        t.revision++;
        if(refresh)invalidate(e);
        selection(e,visible,refresh,t.selected.length!==visible.length,true);
    }
    function roots(e,source,type){
        const t=e.list.tree,next=build(source);
        t.byId=next.map;t.roots=next.list;t.data=source;t.kind=type?.key??type;t.shape=type?.shape;
        for(const id of t.open)if(!t.byId.has(id))t.open.delete(id);
        if(e.list.autoExpand)for(const n of t.byId.values())if(n.children.length)t.open.add(n.id);
        project(e);
        send(e.list.itemsSourceChanged);
    }
    function entry(t,id){return t.byId.get(id)}
    function branch(t,id){return id===-1?t.roots:entry(t,id)?.children}
    function place(e,n,parentId,index,refresh,newItems){
        const t=e.list.tree,target=branch(t,parentId),parent=entry(t,parentId);
        if(!target)return;
        for(let m=parent;m;m=m.parent)if(m===n)return;
        if(!newItems){
            const old=n.parent?n.parent.children:t.roots;
            const at=old.indexOf(n);
            if(old===target&&at<index)index--;
            old.splice(at,1);
            if(n.parent&&!old.length)t.open.delete(n.parent.id);
        }else for(const [id,item] of newItems)t.byId.set(id,item);
        n.parent=parent??null;
        target.splice(index<0?target.length:Math.min(target.length,index),0,n);
        walk([n],x=>{x.depth=x.parent?x.parent.depth+1:0});
        if(newItems&&e.list.autoExpand)walk([n],x=>{if(x.children.length)t.open.add(x.id)});
        project(e,refresh);
        if(!newItems)send(e.list.itemIndexChanged,n.id,parentId);
    }
    function drop(e,id,refresh){
        const t=e.list.tree,n=entry(t,id);
        if(!n)return 0;
        const from=n.parent?n.parent.children:t.roots;
        from.splice(from.indexOf(n),1);
        if(n.parent&&!from.length)t.open.delete(n.parent.id);
        walk([n],x=>{t.byId.delete(x.id);t.open.delete(x.id)});
        project(e,refresh);return 1;
    }
    function expand(e,id,open,deep,refresh){
        const l=e.list,t=l.tree,n=entry(t,id);
        if(!n||!n.children.length)return;
        let change=false;
        const set=x=>{
            if(!x.children.length||t.open.has(x.id)===open)return;
            if(open)t.open.add(x.id);else t.open.delete(x.id);
            change=true;
        };
        if(deep)walk([n],set);else set(n);
        if(!change)return;
        project(e,refresh);
        send(l.itemExpandedChanged,{$type:api+'TreeViewExpansionChangedArgs',$struct:true,id,
            isExpanded:+open,isAppliedToAllChildren:+deep});
    }
    function all(e,open,deep){
        const l=e.list,t=l.tree;
        if(open){
            if(!deep){
                for(const n of t.roots)expand(e,n.id,true,false,false);
                project(e);return;
            }
            for(const n of t.byId.values())t.open.add(n.id);
        }else t.open.clear();
        project(e);
        send(l.itemExpandedChanged,{$type:api+'TreeViewExpansionChangedArgs',$struct:true,id:-1,
            isExpanded:+open,isAppliedToAllChildren:1});
    }
    function reveal(e,which,notify){
        const t=e.list.tree;let update=false;
        const wanted=typeof which==='number'?[which]:items(which);
        for(const id of wanted)for(let n=entry(t,id)?.parent;n;n=n.parent)if(!t.open.has(n.id)){
            expand(e,n.id,true,false,false);update=true;
        }
        if(update)project(e);
        selection(e,wanted.map(id=>t.index.get(id)??-1),notify);
    }
    function get(e,op,args,generic){
        const l=e.list,t=l.tree,[a,b,c,d]=args;
        const byIndex=Number.isInteger(a)?t.order[a]:null,byId=entry(t,a);
        switch(op){
            case 'SetRootItems':return roots(e,a,generic);
            case 'GetRootIds':case 'GetRootItemIds':return ids(t.roots);
            case 'GetTreeItemsCount':case 'GetTreeCount':return t.byId.size;
            case 'GetAllItemIds':{
                const result=[];
                if(a==null)walk(t.roots,n=>result.push(n.id));
                else for(const id of items(a)){
                    const n=entry(t,id);
                    if(n){walk(n.children,x=>result.push(x.id));result.push(id)}
                }
                return result;
            }
            case 'GetIdForIndex':return byIndex?.id??-1;
            case 'GetIndexForId':return t.index.get(a)??-1;
            case 'GetParentIdForIndex':return byIndex?.parent?.id??-1;
            case 'GetParentId':return byId?.parent?.id??-1;
            case 'GetChildrenIdsForIndex':case 'GetChildrenIdsByIndex':return ids(byIndex?.children||[]);
            case 'GetChildrenIds':return ids(byId?.children||[]);
            case 'HasChildren':return +!!byId?.children.length;
            case 'CanChangeExpandedState':return 1;
            case 'HasChildrenByIndex':return +!!byIndex?.children.length;
            case 'Exists':return +!!byId;
            case 'GetChildIndexForId':return byId?(byId.parent?.children??t.roots).indexOf(byId):-1;
            case 'GetIndentationDepth':return byId?.depth??-1;
            case 'GetIndentationDepthByIndex':return byIndex?.depth??-1;
            case 'GetItemDataForIndex':case 'GetItemDataForId':{
                const n=op==='GetItemDataForId'?byId:byIndex;
                if(t.kind!=null&&generic!=null&&(generic.key??generic)!==t.kind)fail('Tree item data type mismatch');
                return n?M.copy(n.source.data):generic?.initial??null;
            }
            case 'GetItemForId':case 'GetItemForIndex':{
                const n=op==='GetItemForId'?byId:byIndex;
                if(!n)return null;
                return S.boxes&&t.shape?S.boxes.toObject(n.source.data,t.shape):n.source.data;
            }
            case 'GetSelectedItems':return t.selected.map(id=>entry(t,id)).filter(Boolean).map(n=>M.copy(n.source));
            case 'get_itemsSource':return t.visible;
            case 'GetRootElementForId':return l.visible.get(t.index.get(a))||null;
            case 'get_selectedIds':return t.selected.slice();
            case 'SetSelectionById':case 'SetSelectionByIdWithoutNotify':return reveal(e,a,op==='SetSelectionById');
            case 'AddToSelectionById':return reveal(e,[...t.selected,a],true);
            case 'RemoveFromSelectionById':return reveal(e,t.selected.filter(id=>id!==a),true);
            case 'IsExpandedByIndex':return +t.open.has(byIndex?.id);
            case 'IsExpanded':return +t.open.has(a);
            case 'ExpandItemByIndex':case 'CollapseItemByIndex':return expand(e,byIndex?.id,op==='ExpandItemByIndex',!!b,c!==0);
            case 'ExpandItem':case 'CollapseItem':return expand(e,a,op==='ExpandItem',!!b,c!==0);
            case 'ExpandRootItems':return all(e,true,false);
            case 'ExpandAll':case 'CollapseAll':return all(e,op==='ExpandAll',true);
            case 'AddItem':{
                const add=build([a],t.byId);
                return place(e,add.list[0],b??-1,c??-1,d!==0,add.map);
            }
            case 'Move':if(byId)place(e,byId,b??-1,c??-1,d!==0);return;
            case 'TryRemoveItem':return drop(e,a,b!==0);
            case 'RebuildTree':return project(e);
            case 'ScrollToItemById':case 'ScrollToId':if(t.index.has(a))scroll(e,t.index.get(a));return;
        }
        fail(op,'NotSupportedException');
    }
    function create(e,item){
        const root=element({type:api+'VisualElement',classes:['unity-tree-view__item'],flexDirection:2});
        const toggle=element({type:api+'Button',classes:['unity-tree-view__item-toggle'],name:'unity-tree-view__item-toggle'});
        toggle.clickable.clicked={$nativeDelegate:()=>{
            const t=e.list.tree,n=t.order[root.row?.index];
            if(n)expand(e,n.id,!t.open.has(n.id),false,true);
        }};
        insert(root,toggle,0);insert(root,item,1);root.branch={toggle,item};
        return root;
    }
    function bind(e,item,index){
        const l=e.list,t=l.tree,n=t.order[index],b=item.branch;
        if(!n)return;
        const step=Math.min(l.fixedItemHeight,22);
        b.toggle.text=n.children.length?t.open.has(n.id)?'−':'+':'';
        b.toggle.enabled=n.children.length!==0;
        b.toggle.ignore=!b.toggle.enabled;
        b.toggle.style.marginLeft=n.depth*step;b.toggle.style.width=step;
        b.toggle.style.height=l.fixedItemHeight;
        b.item.style.flexGrow=1;
        item.row.id=n.id;
        if(l.multi)S.toolkit.lists.columns.bind(e,b.item,index);
        else if(l.bindItem)send(l.bindItem,b.item,index);
        else if(!l.itemTemplate&&!l.makeItem)b.item.text=String(n.source.data??'');
    }
    const special=new Set(['get_itemsSource','GetIdForIndex','GetIndexForId','GetItemForIndex','GetItemForId','GetRootElementForId',
        'get_selectedIds','ScrollToItemById','ScrollToId','Move','TryRemoveItem','GetChildrenIds','GetParentId']);
    function sort(e,comparer){
        const t=e.list.tree;
        if(!comparer)t.compare=null;
        else{
            let i=0;walk(t.roots,n=>{n.unsorted=i++});
            t.compare=(a,b)=>comparer(a.unsorted,b.unsorted);
        }
        project(e,false);
    }
    return {sort,setup,value,get,create,bind,special};
}
