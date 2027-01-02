// A drag belongs to the source view, never to its recycled row. Hit testing
// and scrolling continue in panel coordinates, even for captured world UI.
function polyListDrag(M,S,api){
    const {v,v2,clamp}=M;
    const {send,tag,selection,top,indexAt,count,source,controls,trees,columns,enabled,dirty,findAt,coords,unit}=api;
    const ns='UIElements.',key='__unity-drag-and-drop__source-view';
    const kinds=new Set(['HandleDragAndDropArgs','StartDragArgs','DragAndDropData','IDragAndDropData']);
    const start=(title,visualMode)=>({$type:ns+'StartDragArgs',title,visualMode,assets:null,paths:null,generic:null});
    function setData(x,k,value){
        if(k==null)throw S.exception('A drag data key cannot be null.','ArgumentNullException');
        (x.generic||(x.generic=new Map())).set(k,value);
    }
    function call(type,op,x,args,set){
        const [a,b]=args;
        if(op==='.ctor')return set(start(a,b));
        if(op==='GetGenericData')return x.generic?.get(a)??null;
        if(op==='SetGenericData'){setData(x,a,b);set(x);return}
        if(op==='SetUnityObjectReferences'){
            x.assets=a==null?null:S.collections.items(a).map(o=>o?S.entityId(o):S.zero('EntityId'));
            set(x);return;
        }
        if(op==='SetEntityIds'){x.assets=a;set(x);return}
        if(op==='SetPaths'){x.paths=a;set(x);return}
        if(op==='get_source'||op==='get_userData')return x.generic?.get(key)??null;
        if(op==='get_entityIds')return x.assets??[];
        if(op==='get_unityObjectReferences')return x.assets?S.collections.items(x.assets).map(o=>S.resources.call('EntityIdToObject',o)):[];
        if(op==='get_position')return v2(x.position.x,x.position.y);
        return x[op.slice(4)]??null;
    }
    // A second ray can keep clicking other controls, but cannot take over a
    // pending drag or steal the payload in the middle of a drop callback.
    let drag=null;
    function idAt(l,i){
        if(l.tree)return l.tree.order[i]?.id??-1;
        return l.multi?columns.actual(l,i):i;
    }
    const idsOf=(l,indices)=>indices.map(i=>idAt(l,i));
    function viewFor(node){
        while(node&&!node.list)node=node.parent;
        return node;
    }
    function title(row){
        if(row.kind==='Label')return row.text;
        for(const child of row.children){
            const name=title(child);
            if(name!=null)return name;
        }
    }
    function arm(node,ev){
        if(drag||ev.button!==0||ev.defaultPrevented||ev.stopped)return;
        let item=node;
        while(item&&!item.row){
            if(item.list||item.entry||item.clickable||item.kind==='Button'||item.kind==='Toggle')return;
            item=item.parent;
        }
        if(!item)return;
        const {view:e,index:i}=item.row,l=e.list;
        if(!enabled(e)||!e.panel||(!l.canStartDrag&&!l.reorderable)||i<0)return;
        // The collection handles primary selection before asking whether
        // the selected rows are draggable. A drag veto leaves that ordinary
        // selection in place. Pressing a selected row preserves its group.
        if(l.selectionType&&!l.indices.includes(i))selection(e,[i],true);
        if(!e.panel||l.visible.get(i)!==item)return;
        const id=idAt(l,i);
        if(l.canStartDrag&&!send(l.canStartDrag,{$type:ns+'CanStartDragArgs',
            draggedElement:item,id,selectedIds:l.indices.length?idsOf(l,l.indices):[id],modifiers:ev.modifiers}))return;
        if(!e.panel||l.visible.get(i)!==item)return;
        drag={pointer:ev.pointerId,from:e,panel:e.panel,origin:v2(ev.position.x,ev.position.y),
            index:i,source:l.itemsSource,count:count(e),item,started:false};
    }
    function begin(d,ev,capture){
        const {from:e,index:i,item}=d,l=e.list;
        if(l.visible.get(i)!==item||d.source!==l.itemsSource||d.count!==count(e))return false;
        if(l.selectionType&&(!l.indices.includes(i)||l.reorderMode===1))selection(e,[i],true);
        if(drag!==d||!e.panel||l.visible.get(i)!==item)return false;
        const indices=d.indices=(l.indices.length?l.indices:[i]).slice().sort((a,b)=>a-b);
        const ids=d.ids=idsOf(l,indices);
        const label=indices.length>1?'<Multiple>':title(item)??'Item '+ids[0];
        let args=start(label,l.reorderable?2:3);
        if(l.setupDragAndDrop)args=send(l.setupDragAndDrop,{$type:ns+'SetupDragAndDropArgs',
            draggedElement:item,selectedIds:ids.slice(),startDragArgs:args});
        if(!args||drag!==d||!e.panel||!enabled(e)||!args.visualMode||args.visualMode===3)return false;
        const payload=d.payload={...args,$type:ns+'DragAndDropData',generic:new Map(args.generic)};
        setData(payload,key,e);
        d.started=true;d.point=ev.position;
        capture(d.pointer,e);
        dirty(e);
        return drag===d;
    }
    function position(d,pos){
        const e=viewFor(findAt(d.panel,pos));
        if(!e?.body||!enabled(e)||!e.list.height)return null;
        const l=e.list,n=count(e),p=coords(e,pos,-1),y=p.y-l.top;
        if(y<0||y>=l.height||p.x<0||p.x>=e.bounds.width-(e.scrolling?.gutter||0))return null;
        const offset=e.pendingScroll?.y??e.body.p.y;
        const itemY=y+offset,index=clamp(indexAt(l,itemY),0,n);
        let at=index,drop=2,target=null,parent=-1,child=-1;
        const tree=l.tree;
        if(index<n){
            const hi=top(l,index),lo=top(l,index+1);
            // Unity reserves the first and last five panel pixels for
            // insertion. A custom controller can also accept a drop on a row.
            if(lo-itemY<=5){at++;drop=1}
            else if(itemY-hi<5)drop=1;
            else{drop=0;target=source(e,index)}
            if(!tree&&l.reorderMode===1&&!drop){at+=+(itemY>=(lo+hi)*.5);drop=1;target=null}
        }
        if(tree){
            const row=tree.order[index];
            if(drop===0){parent=row.id;child=-1}
            else{
                // At a subtree boundary the pointer's horizontal position
                // picks an ancestor. Don't insert between a parent and its
                // visible children as though they were root siblings.
                const next=tree.order[at],previous=tree.order[at-1];
                let anchor=previous;
                const depth=Math.max(next?.depth??0,Math.floor((p.x-(l.inset?.[0]||0))/16));
                while(anchor?.parent&&anchor.depth>depth)anchor=anchor.parent;
                if(previous&&next?.parent===previous){parent=previous.id;child=0}
                else if(anchor){
                    parent=anchor.parent?.id??-1;
                    child=(anchor.parent?.children??tree.roots).indexOf(anchor)+1;
                }else child=0;
            }
        }
        return {view:e,y,offset,args:{$type:ns+'HandleDragAndDropArgs',position:v2(pos.x,pos.y),
            dragAndDropData:d.payload,insertAtIndex:at,target,dropPosition:drop,parentId:parent,childIndex:child}};
    }
    function defaultMode(d,e,args){
        const l=e.list;
        if(!l.reorderable||e!==d.from||d.payload.generic.get(key)!==e||
            d.source!==l.itemsSource||d.count!==count(e)||l.multi?.sorted?.length)return 3;
        if(!l.tree)return args.dropPosition?2:3;
        if(d.ids.some(id=>!l.tree.byId.has(id)))return 3;
        for(let p=l.tree.byId.get(args.parentId);p;p=p.parent)
            if(d.ids.includes(p.id))return 3;
        return 2;
    }
    function reorder(d,e,args){
        const l=e.list,at=args.insertAtIndex;
        if(l.tree){
            const tree=l.tree;
            const moving=new Set(d.ids);
            const roots=d.ids.filter(id=>{
                for(let p=tree.byId.get(id)?.parent;p;p=p.parent)
                    if(moving.has(p.id))return false;
                return true;
            });
            const branch=tree.byId.get(args.parentId)?.children??tree.roots;
            let index=args.childIndex;
            for(let i=0;i<roots.length;i++){
                const id=roots[i],item=tree.byId.get(id);
                if(!item||e.list.tree!==tree)break;
                trees.get(e,'Move',[id,args.parentId,index,+(i===roots.length-1)]);
                if(index>=0)index=branch.indexOf(item)+1;
            }
            if(!args.dropPosition&&args.parentId>=0)trees.get(e,'ExpandItem',[args.parentId,0]);
            return;
        }
        // Move right-to-left. Each move before the insertion point
        // shortens the prefix. Moves after it shift the unread suffix.
        let before=0,after=0;
        for(let i=d.indices.length-1;i>=0;i--){
            let from=d.indices[i],to=at-before;
            if(from>=at)from+=after++;
            else if(from<to){before++;to--}
            controls.move(e,from,to);
            if(l.itemsSource!==d.source||count(e)!==d.count)return;
        }
        selection(e,l.selectionType?d.indices.map((_,i)=>at-before+i):[],false);
    }
    function reflect(e,item){
        const l=e.list;
        const i=item.row.index,d=drag;
        const active=d?.started&&d.from===e&&d.indices.includes(i);
        const over=d?.hit?.view===e&&!d.hit.args.dropPosition&&i===d.hit.args.insertAtIndex&&d.mode!==3;
        tag(item,'unity-collection-view__item--drag-hover',over);
        tag(item,'unity-collection-view__item--dragging',active);
        item.row.dragging=!!active;item.row.over=!!over;
    }
    function paint(e){
        if(!e?.list)return;
        for(const row of e.list.visible.values())reflect(e,row);
        dirty(e);
    }
    function cancel(id){
        const d=drag;
        if(!d||id!==d.pointer)return;
        drag=null;
        if(d.started){
            paint(d.from);
            if(d.hit?.view!==d.from)paint(d.hit?.view);
        }
    }
    function update(d,point,drop=false,starting=false){
        d.point=point;
        const prev=d.hit?.view,hit=position(d,point);
        d.hit=hit;
        if(prev&&prev!==hit?.view)paint(prev);
        if(!hit){d.payload.visualMode=3;d.mode=3;paint(d.from);return}
        const {view:e,args}=hit,l=e.list;
        // A threshold-crossing move starts the drag. It can paint and
        // autoscroll, but only subsequent moves and release notify the
        // destination. A one-move drag still gets its update before drop.
        const mode=(!starting&&send(l.dragAndDropUpdate,{...args}))||defaultMode(d,e,args);
        if(drag!==d||!e.panel)return;
        d.mode=d.payload.visualMode=mode;
        if(drop){
            const handled=send(l.handleDrop,{...args});
            if(!handled&&drag===d&&e.panel&&defaultMode(d,e,args)===2)reorder(d,e,args);
        }else{
            paint(e);
            if(e!==d.from)paint(d.from);
        }
    }
    function pointer(node,event,ev,capture){
        if(event==='PointerDown'){arm(node,ev);return}
        const d=drag;
        if(!d||d.pointer!==ev.pointerId)return;
        if(event==='PointerCancel'||event==='PointerCaptureOut'&&node===d.from){cancel(d.pointer);return}
        if(event==='PointerUp'){
            try{if(d.started&&!ev.defaultPrevented)update(d,ev.position,true)}finally{cancel(d.pointer)}
            return;
        }
        if(event!=='PointerMove'||ev.defaultPrevented)return;
        if(d.panel!==d.from.panel||!enabled(d.from)){cancel(d.pointer);return}
        if(!d.started){
            const x=d.origin.x-ev.position.x,y=d.origin.y-ev.position.y;
            if(x*x+y*y<=100)return;
            if(!begin(d,ev,capture)){cancel(d.pointer);return}
            return update(d,ev.position,false,true);
        }
        update(d,ev.position);
    }
    function tick(){
        const d=drag,hit=d?.hit;
        if(!hit||!d.started||d.lastScroll===S.time.frameCount)return;
        d.lastScroll=S.time.frameCount;
        const e=hit.view,l=e.list;
        if(!e.panel||!e.body||!enabled(e)){cancel(d.pointer);return}
        const band=Math.min(20,l.height*.25);
        const speed=clamp((hit.y+band-l.height)/band,0,1)-clamp((band-hit.y)/band,0,1);
        if(!speed)return;
        const old=e.pendingScroll?.y??e.body.p.y;
        const step=450*Math.min(.05,S.time.unscaledDeltaTime??1/60);
        const y=clamp(old+speed*step,0,Math.max(0,l.bodyHeight-l.height));
        if(y===old)return;
        e.pendingScroll=v2(e.pendingScroll?.x??-e.body.p.x,y);
        dirty(e);
        update(d,d.point);
    }
    function frame(e,w,h,alpha,order){
        const d=drag,hit=d?.hit,l=e.list;
        const show=!!(hit?.view===e&&d.mode!==3&&hit.args.dropPosition&&!l.reorderMode);
        if(!show&&!l.insertMark)return;
        if(!l.insertMark)l.insertMark=S.makeNode({
            parent:e.node.id,name:'Insertion',kind:'UI.Image',rect:[-.5,-.5,1,1],
            ui:{ray:false,base:[-.5,-.5,1,1],toolkit:true},
            parts:[{mesh:unit.mesh,color:[0,0,0,0],transparent:true,overlay:true}]
        });
        const mark=l.insertMark;
        S.enable(mark,show);
        if(!show)return;
        const indent=l.tree?((l.tree.byId.get(hit.args.parentId)?.depth??-1)+1)*16:0;
        const extent=Math.max(0,w-indent-(e.scrolling?.gutter||0));
        const y=clamp(top(l,hit.args.insertAtIndex)-hit.offset,1,l.height-1);
        mark.order=mark.ui.order=order+1;
        mark.rect=[-extent*.5,-1,extent,2];
        mark.p=v(-w*.5+indent+extent*.5,h*.5-l.top-y,0);
        mark.parts[0].color=M.color(.25,.78,1,alpha);
    }
    function animate(e){
        const d=drag,l=e.list,moving=d?.from===e&&d.started&&!!l.reorderMode;
        if(!moving&&!l.settling||l.lastAnimation===S.time.frameCount)return;
        l.lastAnimation=S.time.frameCount;
        let settling=false;
        const to=moving&&d.hit?.view===e&&d.mode!==3?d.hit.args.insertAtIndex:-1;
        const height=moving?top(l,d.index+1)-top(l,d.index):0;
        const dt=Math.max(.001,S.time.unscaledDeltaTime??1/60);
        for(const [index,item] of l.visible){
            const r=item.row;
            let target=0;
            if(moving&&index===d.index){
                target=coords(e,d.point,-1).y-l.top+e.body.p.y-r.top-height*.5;
            }else if(to>=0){
                if(index>d.index&&index<to)target=-height;
                if(index<d.index&&index>=to)target=height;
            }
            const delta=(r.dragOffset||0)-target;
            r.dragOffset=moving&&index===d.index||Math.abs(delta)<.25?target:target+delta*Math.exp(-dt*27);
            if(r.dragOffset!==target||target)settling=true;
        }
        if(l.settling||settling)dirty(e);
        l.settling=settling;
    }
    function changed(e){
        if(drag&&(drag.from===e||drag.hit?.view===e))cancel(drag.pointer);
    }
    function detach(e){
        changed(e);
        e.list.insertMark=null;
    }
    const owner=id=>drag?.pointer===id?drag.from:null;
    return {handles:t=>kinds.has(t),call,owner,pointer,cancel,reflect,frame,detach,changed,tick,animate,
        active:id=>!!(drag?.pointer===id&&drag.started)};
}
