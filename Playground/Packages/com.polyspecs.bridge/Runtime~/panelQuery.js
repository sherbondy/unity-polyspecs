// Keep selectors until a terminal operation. A saved UQueryState must see
// later hierarchy changes, including recycled collection rows.
function polyPanelQuery(S,api,short,enabled,read,styleText,scrollers,hasState){
    const ids=new WeakMap();
    let next=1;
    function id(x){if(!x)return 0;if(!ids.has(x))ids.set(x,next++);return ids.get(x)}
    const builder=api+'UQueryBuilder`1',state=api+'UQueryState`1',iterator=state+'+Enumerator';
    const fail=(text,kind='InvalidOperationException')=>{throw S.exception(text,'System.'+kind)};
    const make=(root,steps,$type=builder)=>({$type,$struct:true,root,steps});
    const segment=how=>({how,filters:[]});
    function filter(s,mode,value){
        if(value!=null)s.filters.push([mode,value]);
    }
    function criteria(s,type,key,classes){
        if(type&&short(type)!=='VisualElement')filter(s,'type',type);
        if(key)filter(s,'name',key);
        if(classes!=null)for(const cls of Array.isArray(classes)?classes:[classes]){
            const name=styleText(cls);
            if(name)filter(s,'class',name);
        }
        return s;
    }
    function elementType(e,key){
        const kind=short(key);
        if(e.kind===kind||S.matches(e,key))return true;
        switch(kind){
            case 'TextElement':return ['Label','Button','FoldoutHeader','TextFieldLabel'].includes(e.kind);
            case 'BaseVerticalCollectionView':return !!e.list;
            case 'BaseTreeView':return !!e.list?.tree;
            case 'BaseListView':return !!e.list&&!e.list.tree;
        }
        return false;
    }
    function tested(e,mode,arg){
        switch(mode){
            case 'class':return e.classes.has(arg);
            case 'name':return e.name===arg;
            case 'type':return elementType(e,arg);
            case 'predicate':return !!S.broadcast(arg,[e]);
            case 'Visible':return !read(e,'visibility')===arg;
            case 'Enabled':return !!enabled(e)===arg;
            case 'Checked':case 'Selected':return !!(e.row?.selected||e.kind==='Toggle'&&e.value)===arg;
            case 'Focused':return (e.panel?.focus?.focusedElement===e)===arg;
            case 'Active':case 'Hovered':return !!(e.panel&&hasState?.(e,mode==='Active'?':active':':hover',null))===arg;
        }
        fail('Unknown selector '+mode);
    }
    function matches(e,steps,index){
        if(!e)return false;
        const step=steps[index];
        for(const [mode,value] of step.filters)if(!tested(e,mode,value))return false;
        if(!index)return true;
        if(step.how==='Children')return matches(e.parent,steps,index-1);
        for(let p=e.parent;p;p=p.parent)if(matches(p,steps,index-1))return true;
        return false;
    }
    // Use the hierarchy, including controls outside contentContainer. Avoid
    // allocating all matches for First, AtIndex and Q.
    function scan(q,fn){
        if(!q?.root)S.nullCall();
        // The viewport precedes the scroll bars in a ScrollView. Finish
        // visiting its content before enumerating the bar buttons. Those
        // buttons are TextElements too, so ordering matters for Q<T>().
        const stack=[q.root],steps=q.steps;
        let extras=null;
        while(stack.length){
            const e=stack.pop();
            if(Array.isArray(e)){
                for(const z of e)if(!extras.has(z)){
                    extras.add(z);
                    if(matches(z,steps,steps.length-1)&&fn(z))return;
                }
                continue;
            }
            if(extras?.has(e))continue;
            if(matches(e,steps,steps.length-1)&&fn(e))return;
            if(scrollers&&(e.bar||e.scrolling||e.scrollOwner)){
                extras??=new Set();
                const behind=[];
                for(const z of scrollers.controls(e.scrollOwner||e))if(z!==e&&!extras.has(z)){
                    if(z.bar||behind.length)behind.push(z);
                    else{
                        extras.add(z);
                        if(matches(z,steps,steps.length-1)&&fn(z))return;
                    }
                }
                if(behind.length)stack.push(behind);
            }
            for(let i=e.children.length-1;i>=0;i--)stack.push(e.children[i]);
        }
    }
    function nth(q,index){
        let item=null;
        if(index>=0)scan(q,e=>{if(!index--){item=e;return true}});
        return item;
    }
    function snapshot(q,items=[]){scan(q,e=>{items.push(e)});return items}
    function modify(q,name,args,generic){
        const steps=q.steps.slice(),now=steps.length-1,prev=steps[now];
        const [a,b]=args;
        let next=steps[now]={...prev,filters:prev.filters.slice()};
        switch(name){
            case 'Children':case 'Descendents':case 'OfType':{
                if(name!=='OfType'&&next.filters.length)steps.push(next=segment(name));
                if(args.length===1)criteria(next,generic,null,a);
                else criteria(next,generic,a,b);
                break;
            }
            case 'Class':filter(next,'class',styleText(a));break;
            case 'Name':filter(next,'name',a);break;
            case 'Where':filter(next,'predicate',a);break;
            default:{
                const neg=name.startsWith('Not');
                filter(next,neg?name.slice(3):name,!neg);
            }
        }
        return make(q.root,steps);
    }
    function iteratorCall(x,name){
        switch(name){
            case 'MoveNext':return +(++x.index<x.items.length);
            case 'get_Current':
                if(x.index<0||x.index>=x.items.length)fail('Enumeration is not on an item','ArgumentOutOfRangeException');
                return x.items[x.index];
            case 'Reset':x.index=-1;return;
            case 'Dispose':x.items=[];x.index=-1;return;
        }
        fail('Unknown selector enumerator '+name);
    }
    return function(kind,name,x,args,generic){
        const [a,b,c]=args;
        if(kind==='UQueryExtensions'){
            const q=make(a,[criteria(segment(null),generic,b,c)]);
            return name==='Q'?nth(q,0):q;
        }
        if(api+kind===iterator)return iteratorCall(x,name);
        switch(name){
            case 'Build':return make(x.root,x.steps,state);
            case 'RebuildOn':return make(a,x.steps,state);
            case 'op_Implicit':return nth(a,0);
            case 'First':return nth(x,0);
            case 'AtIndex':return nth(x,a);
            case 'Last':{let last=null;scan(x,e=>{last=e});return last}
            case 'ToList':if(args.length){snapshot(x,a);return}return snapshot(x);
            case 'ForEach':{
                const fn=b||a,items=b?a:generic?[]:null;
                scan(x,e=>{
                    const value=S.broadcast(fn,[e]);
                    if(items)items.push(value);
                });
                if(!b&&items)return items;
                return;
            }
            case 'GetEnumerator':return {$type:iterator,$struct:true,items:snapshot(x),index:-1};
            case 'Equals':{
                const y=a?.$box?a.value:a;
                return +(!!y&&x.$type===y.$type&&x.root===y.root&&x.steps===y.steps);
            }
            case 'GetHashCode':return (Math.imul(id(x.root),397)^id(x.steps))|0;
            default:return modify(x,name,args,generic);
        }
    };
}
