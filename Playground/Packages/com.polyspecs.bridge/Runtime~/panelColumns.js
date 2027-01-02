// Column state is shared by the list, its header and each recycled row.
// Display order is independent of logical indexing and of item identity.
function polyPanelColumns(M,S,{element,template,insert,remove,send,invalidate,dirty,controls,trees}){
    const api='UIElements.',name='unity-multi-column-view';
    const len=(value,unit=0)=>({$type:api+'Length',$struct:true,value,unit});
    const fail=(msg,type='ArgumentException')=>{throw S.exception(msg,'System.'+type)};
    const outside=()=>fail('Column index outside the collection','ArgumentOutOfRangeException');
    const protect=(x,i,extra=0)=>{if(!Number.isInteger(i)||i<0||i>=x.values.length+extra)outside()};
    const flag=x=>typeof x==='boolean'?+x:x??null;
    const kind=x=>x.$type===api+'Columns';
    const properties=new Set(['Column','Columns','SortColumnDescription','SortColumnDescriptions']);
    const multi=new Set(['MultiColumnListView','MultiColumnListViewController','MultiColumnTreeView','MultiColumnTreeViewController']);
    function construct(key,[a,b]){
        const $type=api+key;
        if(key==='Column')return {$type,name:null,title:null,visible:1,width:len(0),minWidth:len(35),
            maxWidth:len(8388608),stretchable:0,sortable:1,optional:1,resizable:1,bindingPath:null,collection:null};
        if(key==='SortColumnDescription')return {$type,columnIndex:typeof a==='number'?a:-1,
            columnName:typeof a==='string'?a:null,direction:b??0,column:null};
        const c={$type,values:[],display:[],stretchMode:1,primaryColumnName:null,reorderable:1,resizable:1,resizePreview:0};
        c.$sequence=()=>c.values.slice();
        return c;
    }
    function visible(columns){return columns.display.filter(col=>col.visible)}
    function primary(columns){
        const list=visible(columns);
        return columns.primaryColumnName?list.find(c=>c.name===columns.primaryColumnName):list[0];
    }
    function changed(x,k,order=false){
        const c=x.collection||x,e=c.view;
        if(e&&!e.list.multi.editing){
            const m=e.list.multi;
            m.headerDirty=true;
            if(order||!kind(c)||k==='comparison')sort(e,true);
            else invalidate(e,true);
        }
        if(x.propertyChanged)send(x.propertyChanged,x,{$type:api+'BindablePropertyChangedEventArgs',
            propertyName:S.panelData?.path(k,api+'BindingId')??k});
    }
    function add(c,i,item){
        if(!item)fail('Missing column','ArgumentNullException');
        protect(c,i,1);
        if(item.collection)fail('Column already belongs to a collection');
        item.collection=c;c.values.splice(i,0,item);c.display.splice(i,0,item);c.$version=(c.$version||0)+1;
        changed(c,'Count',true);
    }
    function erase(c,index,one=true){
        if(one)protect(c,index);
        const drop=one?c.values.splice(index,1):c.values.splice(0);
        for(const item of drop){
            c.display.splice(c.display.indexOf(item),1);
            item.collection=null;
            if(!kind(c))item.column=null;
        }
        c.$version=(c.$version||0)+1;
        changed(c,'Count',true);
    }
    function call(type,op,x,args){
        const [a,b]=args,k=op.slice(4);
        switch(op){
            case '.ctor':return construct(type,args);
            case 'get_Count':return x.values.length;
            case 'get_IsReadOnly':return 0;
            case 'get_Item':
                if(typeof a==='string')return x.values.find(c=>c.name===a)??null;
                protect(x,a);return x.values[a];
            case 'Contains':return +(typeof a==='string'?x.values.some(c=>c.name===a):x.values.includes(a));
            case 'IndexOf':return x.values.indexOf(a);
            case 'GetEnumerator':return {$enumerator:true,source:x,values:x.values,index:-1,version:x.$version||0};
            case 'Add':return add(x,x.values.length,a);
            case 'Insert':return add(x,a,b);
            case 'CopyTo':
                if(!a)fail('Destination is null','ArgumentNullException');
                if(b<0)outside();
                if(a.length-b<x.values.length)fail('Insufficient column capacity');
                for(let i=0;i<x.values.length;i++)a[b+i]=x.values[i];
                return;
            case 'Remove':{
                const i=x.values.indexOf(a);
                if(i<0)return 0;
                erase(x,i);return 1;
            }
            case 'RemoveAt':return erase(x,a);
            case 'Clear':return erase(x,0,false);
            case 'IsPrimary':return +(a.name===x.primaryColumnName||a===primary(x));
            case 'ReorderDisplay':{
                protect(x,a);protect(x,b);
                if(a===b)return;
                const col=x.display.splice(a,1)[0];
                x.display.splice(b,0,col);
                changed(x,'displayOrder');
                return;
            }
            case 'add_propertyChanged':case 'remove_propertyChanged':
                x.propertyChanged=S.combine(x.propertyChanged,a,op.startsWith('remove'));return;
        }
        if(op.startsWith('get_'))return flag(M.copy(x[k]));
        if(op.startsWith('set_')){
            if(x[k]===a)return;
            if(type==='SortColumnDescription'){
                if(k==='columnIndex')x.columnName=null;
                if(k==='columnName')x.columnIndex=-1;
            }
            x[k]=M.copy(a);
            changed(x,k);return;
        }
        fail(type+'.'+op,'NotSupportedException');
    }
    function setup(e,raw){
        const l=e.list;
        const m=l.multi={columns:construct('Columns',[]),descriptions:construct('SortColumnDescriptions',[]),
            sorted:[],mode:raw.sortingMode??0,order:null,inverse:null,headerDirty:true,editing:true,headers:[]};
        m.columns.view=m.descriptions.view=e;
        l.controller.$type=e.$type+'Controller';
        if(raw.columns){
            for(const k of ['stretchMode','primaryColumnName','resizable','resizePreview','reorderable'])
                if(raw.columns[k]!=null)m.columns[k]=raw.columns[k];
            for(const item of raw.columns.values){
                const col=Object.assign(construct('Column',[]),item);
                for(const key of ['width','minWidth','maxWidth'])if(Array.isArray(col[key]))col[key]=len(...col[key]);
                for(const key of ['cellTemplate','headerTemplate','icon'])if(col[key])col[key]=S.decode(col[key]);
                add(m.columns,m.columns.values.length,col);
            }
            for(const desc of raw.columns.sort||[])add(m.descriptions,m.descriptions.values.length,
                construct('SortColumnDescription',desc));
        }
        m.editing=false;
    }
    function adopt(e,columns){
        if(!columns)return;
        const m=e.list.multi;
        m.columns.view=null;
        if(columns.view&&columns.view!==e)fail('Columns belong to another view');
        m.columns=columns;columns.view=e;
    }
    const actual=(l,i)=>l.multi?.order?.[i]??i;
    const visibleIndex=(l,i)=>l.multi?.inverse?.[i]??i;
    function sort(e,notify=false){
        const l=e.list,m=l.multi;
        if(m.sorting||(!notify&&m.mode===2&&m.sorted.length))return;
        m.sorting=true;
        try{
            const columns=m.columns.values;
            m.sorted=[];
            for(const d of m.descriptions.values){
                d.column=d.columnName?columns.find(c=>c.name===d.columnName):columns[d.columnIndex];
                if(m.mode&&d.column?.sortable&&d.column.visible)m.sorted.push(d);
            }
            const selected=l.indices.map(i=>actual(l,i));
            m.inverse=m.order=null;
            const compare=(a,b)=>{
                for(const d of m.sorted){
                    const cb=d.column.comparison;
                    if(!cb)continue;
                    const result=send(cb,a,b);
                    if(result)return d.direction?-result:result;
                }
                return a-b;
            };
            const ordered=m.mode===1&&m.sorted.some(d=>d.column.comparison);
            if(l.tree){
                trees.sort(e,ordered?compare:null);
            }else{
                if(ordered&&l.itemsSource){
                    const order=Array.from({length:l.access?l.access.length:l.itemsSource.length},(_,i)=>i);
                    order.sort(compare);
                    const inverse=new Array(order.length);
                    order.forEach((source,i)=>{inverse[source]=i});
                    m.order=order;m.inverse=inverse;
                }
                l.indices=selected.map(i=>visibleIndex(l,i));
            }
            if(notify){
                m.headerDirty=true;
                send(l.columnSortingChanged);
            }
        }finally{m.sorting=false}
        if(notify)invalidate(e,true);
    }
    function sortBy(e,col){
        const m=e.list.multi;
        if(!col.sortable||!m.mode)return;
        const d=m.sorted.find(x=>x.column===col);
        const key=col.name||m.columns.values.indexOf(col);
        const order=!d?0:d.direction===0?1:null;
        m.editing=true;
        try{
            erase(m.descriptions,0,false);
            if(order!==null)add(m.descriptions,0,construct('SortColumnDescription',[key,order]));
        }finally{m.editing=false}
        sort(e,true);
    }
    function view(e,op,args){
        const l=e.list,m=l.multi;
        switch(op){
            case 'get_viewController':return l.controller;
            case 'get_columns':return m.columns;
            case 'get_sortColumnDescriptions':return m.descriptions;
            case 'get_sortedColumns':return m.sorted.slice();
            // The older sortingEnabled property runs the verified player
            // wrapper. It selects Custom and tests that exact mode.
            case 'get_sortingMode':return m.mode;
            case 'set_sortingMode':
                if(m.mode!==args[0]){
                    m.mode=args[0];
                    m.headerDirty=true;
                    invalidate(e,true);
                }
                return;
            case 'Dispose':dispose(e);return;
        }
        fail(op,'NotSupportedException');
    }
    function make(parent,col,header){
        const make=header?col.makeHeader:col.makeCell,asset=header?col.headerTemplate:col.cellTemplate;
        const item=make?send(make):asset?template(asset):element({type:api+'Label'});
        if(!item?.children||item.parent||item===parent)fail('Expected an unparented column element');
        item.classes.add(header?name+'__header-content':name+'__cell');
        insert(parent,item,parent.children.length);
        return {col,item,generated:!make&&!asset,destroy:header?col.destroyHeader:col.destroyCell};
    }
    function dispose(e){
        const m=e.list.multi;
        for(const {item,unbind,destroy} of m.headers){
            send(unbind,item);send(destroy,item);
        }
        m.headers.length=0;
        if(m.bar)remove(m.bar);
        m.bar=null;
    }
    function prepare(e){
        const m=e.list.multi;
        if(!m?.headerDirty)return;
        m.headerDirty=false;
        dispose(e);
        const bar=m.bar=element({type:api+'VisualElement',name:'unity-multi-column-header',
            classes:['unity-multi-column-header'],rect:[0,0,0,28]});
        bar.fixedInView=true;bar.listPart='columns';
        for(const col of visible(m.columns)){
            const button=element({type:api+'Button',name:col.name,classes:['unity-multi-column-header__column']});
            button.clickable.clicked={$nativeDelegate:()=>sortBy(e,col)};
            insert(bar,button,bar.children.length);
            const head=make(button,col,true);
            head.button=button;head.unbind=col.unbindHeader;
            const sorted=m.sorted.find(d=>d.column===col);
            if(head.generated)head.item.text=(col.title||col.name||'')+(sorted?sorted.direction?' ↓':' ↑':'');
            if(head.generated&&col.icon)head.item.style.backgroundImage=col.icon;
            send(col.bindHeader,head.item);
            m.headers.push(head);
        }
        insert(e,bar,0);
    }
    function create(e){
        const item=element({type:api+'VisualElement',classes:[name+'__row']});
        item.parts=visible(e.list.multi.columns).map(col=>make(item,col,false));
        return item;
    }
    function bind(e,item,index){
        const l=e.list,id=actual(l,index),value=l.access?l.access.get(id):l.itemsSource?.[id];
        for(const cell of item.parts){
            const c=cell.col,z=cell.item;
            cell.index=id;cell.unbind=c.unbindCell;
            if(c.bindCell)send(c.bindCell,z,id);
            else if(c.bindingPath&&S.panelData){
                z.dataSource=value;
                z.dataSourcePath=S.panelData.path(c.bindingPath);
                cell.bound=true;
            }
            if(!c.bindCell&&z.kind==='Label')z.text=String(value??'');
        }
    }
    function unbind(item){
        for(const cell of item.parts){
            send(cell.unbind,cell.item,cell.index);
            if(cell.bound){cell.item.dataSource=null;cell.item.dataSourcePath=undefined}
            cell.index=-1;
        }
    }
    function destroy(item){for(const cell of item.parts)send(cell.destroy,cell.item)}
    function metric(v,total){
        if(typeof v==='number')return v;
        return v?.unit===1?total*v.value/100:v?.value||0;
    }
    function widths(heads,w){
        let free=w;
        const segments=heads.map(({col})=>{
            const min=metric(col.minWidth,w),max=Math.max(min,metric(col.maxWidth,w));
            const size=M.clamp(metric(col.width,w),min,max);
            free-=size;return {size,max,min,stretch:col.stretchable};
        });
        // Redistribute leftover width as columns reach configured bounds.
        // A final stretch pass only includes columns that can still grow.
        for(let i=0;i<=segments.length&&Math.abs(free)>.01;i++){
            const next=segments.filter(s=>s.stretch&&(free>0?s.size<s.max:s.size>s.min));
            if(!next.length)break;
            const each=free/next.length;
            for(const s of next){
                const z=M.clamp(s.size+each,s.min,s.max);
                free-=z-s.size;s.size=z;
            }
        }
        return segments;
    }
    function arrange(e,w){
        const l=e.list,m=l.multi;
        if(!m.bar)return;
        const h=m.height;
        m.bar.slot=[0,l.top-h,w,h];
        const span=Math.max(0,w-(e.scrolling?.gutter||0)-(l.inset?.[0]||0)-(l.inset?.[1]||0));
        const segments=widths(m.headers,span);
        let x=0;
        for(let i=0;i<segments.length;i++){
            const head=m.headers[i],size=segments[i].size;
            head.button.slot=[x,0,size,h];head.item.slot=[4,0,Math.max(0,size-8),h];
            for(const row of l.visible.values()){
                const cell=(row.branch?.item||row).parts?.[i];
                if(cell)cell.item.slot=[x,0,size,row.row.height];
            }
            x+=size;
        }
    }
    return {properties,multi,call,setup,adopt,sort,actual,visibleIndex,view,create,prepare,arrange,dispose,bind,unbind,destroy};
}
