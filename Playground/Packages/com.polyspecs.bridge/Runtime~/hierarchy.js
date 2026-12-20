// Transform, TransformHandle and bulk GameObject operations share one
// component identity and one set of scene nodes. A handle is a value, not a
// reference to a node. Resolving it after unload cannot keep a hierarchy alive.
function polyHierarchy(M,S,transform){
    const type='TransformHandle';
    const ptr=h=>h?.key||0;
    const resolve=k=>S.resources.call('EntityIdToObject',k);
    const target=h=>ptr(h)?resolve(ptr(h))?.$node:null;
    function handle(n){
        const c=S.component(n,'Transform');
        return {$type:type,$struct:true,key:c?S.identity(c):0};
    }
    function root(n){while(n?.parent)n=S.map[n.parent];return n}
    function size(n){
        const stack=[n];
        let count=0;
        while(stack.length){
            const current=stack.pop();
            count++;
            const children=S.childrenForRead(current);
            if(children)for(const child of children)stack.push(child);
        }
        return count;
    }
    function capacity(n,count){return Math.max(count,n.hierarchyCapacity||0)}
    function storage(n,name,value){
        const r=root(n),count=size(r);
        if(name==='get_hierarchyCount')return count;
        if(name==='get_hierarchyCapacity')return capacity(r,count);
        if(value>=count)r.hierarchyCapacity=value;
    }
    function moving(n,next,added){
        // Unity stores a capacity on the root. Splits allocate a tightly
        // packed branch. Merging grows to twice the new size when needed.
        if(!S.doc.hierarchyCapacity)return;
        const from=root(n),to=root(next);
        if(from===to)return;
        if(from&&from!==n)from.hierarchyCapacity=capacity(from,size(from));
        if(!to){if(n)n.hierarchyCapacity=size(n);return}
        const old=size(to)-(added||0),total=old+(added??size(n));
        if(total>capacity(to,old))to.hierarchyCapacity=2*total;
        if(n)delete n.hierarchyCapacity;
    }
    function operation(n,name,[a,b]){
        if(name.startsWith('get_hierarchy')||name==='set_hierarchyCapacity')return storage(n,name,a);
        // Use the scalar projection, including nested non-uniform scale,
        // interpolated poses and Canvas space, for both overloads.
        const input=S.get(a),out=b==null?input:S.get(b);
        const count=input?.length||0;
        if(count!==(out?.length||0))throw S.exception('Source and destination must have equal lengths','System.InvalidOperationException');
        const inverse=name.startsWith('Inverse'),vector=!name.endsWith('Points'),direction=name.endsWith('Directions');
        for(let i=0;i<count;i++){
            S.step();
            const value=S.get(S.memoryViews?S.memoryViews.location(input,i):input.values[input.first+i]);
            const result=S.unityProject(n,value,inverse,vector,direction);
            if(S.memoryViews)S.write(S.memoryViews.location(out,i),result);
            else S.put(out.values,out.first+i,result);
        }
    }
    function cursor(n,recursive,boxed=false){
        const root=handle(n);
        const kind=type+(recursive?'+SubhierarchyEnumerator':'+DirectChildrenEnumerator');
        return {$type:kind,$enumerator:true,$hierarchy:true,$struct:!boxed,root,recursive,index:-1};
    }
    function advance(x){
        const n=target(x.root);
        if(!n||n.dead)return 0;
        let next;
        if(x.recursive){
            if(x.index<0)next=n;
            else{
                let p=target(x.current);
                if(!p)return 0;
                next=S.childrenForRead(p)?.values().next().value;
                while(!next&&p&&p!==n){
                    const parent=S.map[p.parent];
                    if(!parent)break;
                    const siblings=S.childNodes(parent),k=siblings.indexOf(p);
                    if(k<0)break;
                    next=siblings[k+1];p=parent;
                }
            }
        }else next=S.childNodes(n)[x.index+1];
        if(!next){if(!x.recursive)delete x.current;return 0}
        x.current=handle(next);
        x.index++;
        return 1;
    }
    function iter(x,name){
        if(name==='GetEnumerator')return cursor(target(x.root),x.recursive,true);
        if(name==='Reset'){x.index=-1;delete x.current;return}
        if(name==='Dispose')return;
        if(name==='MoveNext')return advance(x);
        if(name==='get_Current'){
            return M.copy(x.current||handle(null));
        }
        throw Error('Hierarchy enumerator.'+name);
    }
    function handleCall(kind,name,self,args,second){
        const x=S.get(self),[a,b]=args;
        if(kind!==type){
            if(name==='.ctor'){
                const val={$type:kind,$struct:true,$hierarchy:true,root:M.copy(a),recursive:kind.includes('Subhierarchy')};
                if(self?.$ref)S.write(self,val);
                return val;
            }
            return iter(x,name);
        }
        if(name==='get_None')return handle(null);
        if(name==='op_Equality'||name==='op_Inequality')return +((ptr(a)===ptr(b))===(name==='op_Equality'));
        if(name==='GetHashCode')return ptr(x);
        if(name==='Equals'){
            const value=a?.$box?a.value:a;
            return +(value?.$type===type&&ptr(x)===ptr(value));
        }
        if(name==='CompareTo')return Math.sign(ptr(x)-ptr(a));
        const n=target(x);
        if(name==='IsValid')return +!!n;
        if(!n)throw S.exception('Invalid transform handle','System.InvalidOperationException');
        if(name==='HasParent')return +!!n.parent;
        if(name==='get_Subhierarchy'||name==='get_DirectChildren')return {
            $type:type+'+'+name.slice(4)+'Enumerable',$struct:true,$hierarchy:true,root:M.copy(x),recursive:name==='get_Subhierarchy'};
        if(name==='GetDirectChildrenEnumerator'||name==='GetSubhierarchyEnumerator')
            return cursor(n,name==='GetSubhierarchyEnumerator');
        if(name==='get_root'||name==='get_parent'||name==='GetChild')
            return handle(transform(n,name,args,second)?.$node);
        if(name==='SetParent'||name==='set_parent'||name==='LookAt'||name==='IsChildOf'||name==='Translate'){
            args=args.map(q=>q?.$type===type?S.component(target(q),'Transform'):q);
        }
        return transform(n,name,args,second);
    }
    function object(id){
        const item=resolve(id);
        return item?.$type==='GameObject'?item:null;
    }
    function entities(name,args){
        const [first,b,c,d,scene]=args;
        if(name==='GetScene')return S.scenes.of(object(first)?.$node);
        if(name==='SetGameObjectsActive'){
            const view=S.get(first);
            const list=view?.$buffer?S.buffers.toArray(view):Array.from({length:view?.length||0},(_,i)=>view.values[view.first+i]);
            for(const id of list){
                S.step();
                const item=object(id);
                if(item)S.enable(item.$node,b);
            }
            return;
        }
        const original=object(first);
        if(!original||b<0||S.buffers.count(c)!==b||S.buffers.count(d)!==b)
            throw S.exception('Expected an existing GameObject and a matching pair of output arrays','System.ArgumentException');
        if(!b)return;
        S.buffers.check(c,true);S.buffers.check(d,true);
        for(let i=0;i<b;i++){
            S.step();
            const node=S.duplicate(original.$node,{scene,worldSpace:true});
            S.buffers.put(c,i,S.entityId(S.component(node,'GameObject')));
            S.buffers.put(d,i,S.entityId(S.component(node,'Transform')));
        }
    }
    return {handle,handleCall,operation,entities,iter,object,moving};
}
