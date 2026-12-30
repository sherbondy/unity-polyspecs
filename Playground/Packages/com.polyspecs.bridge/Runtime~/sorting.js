// Unity keeps all renderers of a SortingGroup contiguous. Only the outer
// group measures a camera distance. Children compare their own layers and
// orders, including nested groups, then use stable instance order for ties.
function polySorting(M,S){
    const {v,vec,copy,rotate,dot}=M;
    const layers=S.doc.sorting.map(([id,name,value])=>({id,name,value,$type:'SortingLayer',$struct:true}));
    const fallback=layers.find(l=>l.id===0)||{id:0,name:'Default',value:0};
    const byId=id=>layers.find(l=>l.id===id);
    const byName=name=>layers.find(l=>l.name===name);
    function lookup(name,x,a){
        switch(name){
            case 'get_layers':return layers.map(copy);
            case 'GetLayerValueFromID':return byId(a)?.value||0;
            case 'GetLayerValueFromName':return byName(a)?.value||0;
            case 'NameToID':return byName(a)?.id||0;
            case 'IDToName':return byId(a)?.name||'';
            case 'IsValid':return +!!byId(a);
            case 'get_id':case 'get_value':case 'get_name':return x[name.slice(4)];
        }
    }
    function layer(name,x,a){
        const dest=x.$type==='Rendering.SortingGroup'?x:x.$node;
        if(name.startsWith('get_')){
            const info=layers.find(l=>l.value===(dest.sortLayer||0))||fallback;
            return name.endsWith('ID')?info.id:info.name;
        }
        dest.sortLayer=(name.endsWith('ID')?byId(a):byName(a))?.value||0;
    }
    function attach(n,raw){
        const g=n.group=S.attach(n,'Rendering.SortingGroup');
        g.sortLayer=raw.layer||0;g.order=raw.order||0;g.root=!!raw.root;
        g.$enabled=raw.enabled!==false;g.drawList=[];
    }
    const top=[];
    let pass=0,camera,axis,eye,out;
    function tileDistance(n,point){
        const p=S.project(n,point);
        return axis?dot(axis,p):(p.x-eye.x)**2+(p.y-eye.y)**2+(p.z-eye.z)**2;
    }
    function distance(n,group){
        const pose=S.world(n);
        let p=pose.p;
        if(!group&&!n.sortPivot&&n.bounds?.center){
            const c=n.bounds.center;
            if(c[0]||c[1]||c[2]){
                const x=n.flipX?-c[0]:c[0],y=n.flipY?-c[1]:c[1],z=c[2],entry=n.sortCenter;
                if(entry?.pose===pose&&entry.x===x&&entry.y===y&&entry.z===z)p=entry.p;
                else{
                    p=S.project(n,v(x,y,z));
                    n.sortCenter={x,y,z,pose,p};
                }
            }
        }
        const bias=group?0:n.fx?.cfg.sortingFudge||0;
        if(axis)return dot(axis,p)+bias;
        const square=(p.x-eye.x)**2+(p.y-eye.y)**2+(p.z-eye.z)**2;
        if(!bias)return square;
        const distance=Math.sqrt(square)+bias;
        return distance*Math.abs(distance);
    }
    // Memoize the entire parent chain within this read-only traversal.
    // Reparenting and changes to sortAtRoot/enabled take effect next pass.
    function container(n){
        if(!n)return top;
        if(n.sortPass===pass)return n.container;
        const group=n.group;
        const parent=group?.$enabled&&group.root?top:container(S.map[n.parent]);
        n.sortPass=pass;
        if(!group?.$enabled)return n.container=parent;
        group.drawList.length=0;
        group.dist=parent===top?distance(n,true):0;
        group.instance=n.instance;
        parent.push(group);
        return n.container=group.drawList;
    }
    function compare(a,b){
        // For equal layer, order and depth, Unity draws the individual
        // tile pass over the sprite pass in both creation orders. Order
        // by pass before instance so comparisons stay transitive.
        const rank=a.sortLayer-b.sortLayer||a.order-b.order||b.dist-a.dist||
            (+!!a.board-+!!b.board)||a.instance-b.instance;
        return rank||((a.board&&a.board===b.board)?S.tiles.cellOrder(a.board,a.cell.p,b.cell.p):0);
    }
    function emit(list,outer){
        list.sort(compare);
        for(const item of list){
            const effective=outer===undefined?item.sortLayer:outer;
            if(item.board)S.tiles.ordered(item,out++,effective);
            else if(item.drawList)emit(item.drawList,effective);
            else{item.drawOrder=out++;item.lightLayer=effective}
        }
    }
    function update(){
        pass++;out=0;top.length=0;
        camera=S.map[S.doc.camera];
        const info=camera?.projection,w=camera&&S.world(camera);
        // When no quality controls were linked, the exported camera holds
        // the static pipeline. A runtime switch to a 3D renderer clears it.
        const selected=S.host?.rendererSorting;
        const config=selected===undefined?info?.rendererSorting:selected;
        const slot=camera?.universal?.rendererIndex??info?.rendererIndex??-1;
        const two=config&&config.slots[slot>=0&&slot<config.slots.length?slot:config.index];
        const local=info?.sortMode&&!info.sortReset;
        const global=S.cameras?.sorting;
        const mode=(two?two.mode:local?info.sortMode:global?.mode??info?.graphicsSortMode)||(info?.ortho?2:1);
        const custom=two?two.axis:local?info.sortAxis:global?.axis??info?.graphicsSortAxis;
        axis=mode===3?vec(custom||[0,0,1]):mode===2?rotate(w.q,v(0,0,1)):null;
        eye=w?.p||v();
        for(const n of S.visible){
            if(n.ui||!n.kind||n.culled||!n.visible||n.forceRenderingOff||n.sprite===null)continue;
            if(!n.kind.endsWith('Renderer')&&n.kind!=='TextMesh')continue;
            const list=container(n);
            if(n.tilemap?.renderer.mode===1){
                S.tiles.enqueue(n.tilemap,list,list===top?tileDistance:null);
                continue;
            }
            n.dist=list===top?distance(n,false):0;
            list.push(n);
        }
        emit(top);
    }
    return {update:()=>S.readSpace(update),lookup,layer,attach};
}
