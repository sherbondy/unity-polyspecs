// Tab headers move between the page and the view's viewport. Keep a single
// physical element per part so UQuery, style inheritance, focus and captured
// pointers see the same hierarchy. Public mutations go to contentContainer.
function polyPanelTabs(M,S,{element,insert,remove,dirty,enabled,background,validate,emit,read,size,coords}){
    const api='UIElements.',tab='unity-tab',view='unity-tab-view',header=tab+'__header',
        handle=tab+'__reorderable-handle',group='unity-toggle-button-group',button='unity-button-group__button';
    const changed=(e,k)=>S.panelData?.changed(e,k);
    const part=(owner,name,kind='VisualElement',raw={})=>{
        const item=element({type:api+kind,name,classes:[name],...raw},owner);
        owner?.children.push(item);
        return item;
    };
    function toggle(e,c,on){
        if(e.classes.has(c)===!!on)return;
        if(on)e.classes.add(c);else e.classes.delete(c);
        dirty(e);
    }
    function check(e,on){
        if(e.checkedState===on)return;
        e.checkedState=on;
        dirty(e);
    }
    function label(e,value,notify=true){
        const {title,image}=e.page;
        if(notify&&value===title.text)return;
        title.text=value??'';
        toggle(title,header+'-label--empty',!value);
        toggle(image,header+'-image--standalone',!value);
        title.repaint=true;
        dirty(title);
        if(notify)changed(e,'label');
    }
    function icon(e,value,notify=true){
        const b=background(value),p=e.page;
        const source=b.texture||b.sprite||b.renderTexture||b.vectorImage||null;
        if(notify&&p.image.image===source&&p.icon.gradient===b.gradient)return;
        p.icon=M.copy(b);
        p.image.image=source;
        if(b.gradient||p.image.style.backgroundImage)p.image.style.backgroundImage=b.gradient?p.icon:undefined;
        toggle(p.image,header+'-image--empty',!source&&!b.gradient);
        dirty(p.image);
        if(notify)changed(e,'iconImage');
    }
    function closeable(e,on,notify=true){
        const p=e.page;
        if(p.closeable===!!on)return;
        p.closeable=!!on;
        toggle(p.head,tab+'__closeable',on);
        if(on)insert(p.head,p.close,p.head.children.length);
        else remove(p.close);
        if(notify)changed(e,'closeable');
    }
    function draggable(e,on){
        const p=e.page;
        toggle(p.head,tab+'__reorderable',on);
        if(!!on===!!p.grip.parent)return;
        if(on)insert(p.head,p.grip,0);
        else remove(p.grip);
    }
    function makeTab(e){
        const raw=e.raw;
        e.classes.add(tab);
        const head=part(e,header,'VisualElement',{direction:2,focusable:true,background:[.18,.19,.22,1]});
        const grip=part(null,handle);
        for(let i=0;i<2;i++)part(grip,handle+'-bar','VisualElement',{ignore:true,background:[.74,.77,.81,.9]});
        const image=part(head,header+'-image','Image',{ignore:true});
        const title=part(head,header+'-label','Label',{ignore:true});
        const line=part(head,header+'-underline','VisualElement',{ignore:true,background:[.29,.71,1,1]});
        const close=part(null,tab+'__close-button');
        part(close,tab+'__close-mark','Label',{text:'×',ignore:true});
        const body=e.content=part(e,tab+'__content-container');
        e.page={head,grip,image,title,line,close,body,closeable:false,owner:null};
        head.tabHit=grip.tabHit=close.tabHit=e;
        label(e,raw.label,false);
        const b=background(raw.tabIcon?S.decode(raw.tabIcon):null);
        if(raw.tabGradient)b.gradient=S.toolkit.surfaces.gradient(raw.tabGradient);
        icon(e,b,false);
        closeable(e,raw.closeable,false);
    }
    function makeView(e){
        e.classes.add(view);
        const viewport=part(e,view+'__content-viewport','VisualElement',{ignore:true,overflow:1});
        const headers=part(viewport,view+'__header-container','VisualElement',{direction:2});
        const body=e.content=part(e,view+'__content-container');
        const next=part(viewport,view+'__next-button','RepeatButton',{display:1});
        const previous=part(viewport,view+'__previous-button','RepeatButton',{display:1});
        previous.tabStep=-1;next.tabStep=1;
        for(const z of [previous,next]){
            z.raw={...z.raw,background:[.15,.16,.18,1]};
            part(z,z.name+'-arrow','Label',{ignore:true,text:z===previous?'‹':'›'});
        }
        e.pages={owner:e,viewport,headers,body,next,previous,tabs:[],active:null,offset:0};
        body.tabHost=e;
        viewport.viewportOf=e;
        e.pages.select={receiver:e,$nativeDelegate:t=>{if(t.page?.owner===e)select(e,t)}};
        reorderable(e,e.raw.reorderable,false);
    }
    function arrange(e,on){
        check(e,on);check(e.page.head,on);
        // The default runtime theme hides inactive pages with a USS rule.
        // Leave explicit application styles and the authored record intact.
        show(e,!e.page.owner||on);
        show(e.page.line,on);
        dirty(e);
    }
    function select(e,t){
        const v=e.pages;
        if(!t&&v.tabs.length)throw S.exception('An active page is required','System.NullReferenceException');
        if(!v.tabs.includes(t))throw S.exception('The selected page must belong to this TabView','System.Exception');
        const previous=v.active;
        if(previous===t)return;
        if(previous)arrange(previous,false);
        v.active=t;arrange(t,true);
        changed(e,'activeTab');changed(e,'selectedTabIndex');
        S.broadcast(e.activeTabChanged,[previous,t]);
    }
    function reorderable(e,on,notify=true){
        const v=e.pages;
        if(v.reorderable===!!on)return;
        v.reorderable=!!on;
        toggle(e,view+'__reorderable',on);
        for(const t of v.tabs)draggable(t,on);
        if(notify)changed(e,'reorderable');
    }
    function reorder(e,from,to){
        const v=e.pages,t=S.at(v.tabs,from);
        if(!v.reorderable||from===to||read(t.page.head,'visibility')===1)return;
        S.at(v.tabs,to);
        function move(list,value){
            list.splice(list.indexOf(value),1);
            list.splice(to,0,value);
        }
        move(v.tabs,t);
        move(v.headers.children,t.page.head);
        move(v.body.children,t);
        dirty(v.headers);dirty(v.body);
        changed(e,'selectedTabIndex');
        S.broadcast(e.tabReordered,[from,to]);
    }
    function join(e,t){
        if(!t.page)return;
        const v=e.pages,p=t.page;
        const i=v.body.children.slice(0,v.body.children.indexOf(t)).filter(z=>z.page).length;
        p.owner=e;
        v.tabs.splice(i,0,t);
        insert(v.headers,p.head,i);
        draggable(t,v.reorderable);
        t.selected=S.combine(t.selected,v.select);
        if(!v.active)select(e,t);
        else arrange(t,false);
    }
    function leave(e,t){
        if(t.page?.owner!==e)return;
        const v=e.pages,p=t.page,i=v.tabs.indexOf(t);
        if(i<0)return;
        t.selected=S.combine(t.selected,v.select,true);
        p.owner=null;
        t.slot=null;
        v.tabs.splice(i,1);
        draggable(t,false);
        insert(t,p.head,0);
        arrange(t,false);
        if(!v.tabs.length)v.active=null;
        else if(v.active===t)select(e,v.tabs[0]);
    }
    function requestClose(t){
        if(t.closing&&!S.broadcast(t.closing,[]))return;
        const e=t.page.owner,i=e?.pages.tabs.indexOf(t);
        remove(t);
        if(e)S.broadcast(e.tabClosed,[t,i]);
        S.broadcast(t.closed,[t]);
    }
    // State methods run as managed code. Cross the native control boundary
    // using the same two-word unsigned value as C# array and span access.
    const stateType=api+'ToggleButtonGroupState';
    function state(n,at){
        let lo=0,hi=0;
        for(let i=0;i<n;i++)if(at(i)){
            if(i<32)lo|=1<<i;
            else hi|=1<<(i-32);
        }
        return {$struct:true,$type:stateType,m_Length:n,m_Data:S.i64.make(lo,hi)};
    }
    function has(v,i){
        const bits=v.m_Data;
        const word=typeof bits==='number'?(i<32?bits:Math.floor(bits/4294967296)):(i<32?bits.lo:bits.hi);
        return i>=0&&i<v.m_Length&&!!(word&(1<<(i&31)));
    }
    const same=(a,b)=>a.m_Length===b.m_Length&&!S.i64.compare(a.m_Data,b.m_Data,true);
    function first(v){
        for(let i=0;i<v.m_Length;i++)if(has(v,i))return i;
        return -1;
    }
    function paintGroup(e){
        const g=e.options;
        for(let i=0;i<g.buttons.length;i++){
            const item=g.buttons[i];
            check(item,!e.mixed&&has(e.value,i));
            if(!item.raw.background||item.groupInk){
                item.raw={...item.raw,background:item.checkedState?[.19,.47,.77,1]:[.25,.25,.25,1]};
                item.groupInk=true;
            }
        }
        if(!e.value.m_Length){
            if(!g.empty)g.empty=part(null,'unity-button-group__empty-label','Label',{text:'Group has no buttons.'});
            if(!g.empty.parent)insert(e.content,g.empty,0);
        }else if(g.empty?.parent)remove(g.empty);
        dirty(e);
    }
    function assign(e,value,notify){
        const previous=e.value;
        if(!value||value.m_Length<0||value.m_Length>64)
            throw S.exception('Invalid toggle button state','System.ArgumentOutOfRangeException');
        value=M.copy(value);
        if(e.validators?.length)value=validate(e,value);
        const fire=notify&&(e.mixed||!same(previous,value));
        if(fire)e.mixed=false;
        e.value=value;
        paintGroup(e);
        if(fire&&e.panel){
            changed(e,'value');
            emit(e,'Change',{previousValue:M.copy(previous),newValue:M.copy(value),valueType:stateType});
        }
    }
    function choose(e,b){
        const g=e.options,index=g.buttons.indexOf(b);
        if(index<0||index>=e.value.m_Length)return;
        const old=e.mixed?state(e.value.m_Length,()=>false):e.value;
        let count=0;
        for(let i=0;i<old.m_Length;i++)if(has(old,i))count++;
        if(!g.allowEmpty&&count===1&&has(old,index)&&g.multiple)return;
        const next=state(old.m_Length,i=>{
            if(g.multiple)return i===index?!has(old,i):has(old,i);
            return i===index&&!(g.allowEmpty&&count===1&&has(old,index));
        });
        assign(e,next,true);
    }
    function rules(e,multiple,on){
        const g=e.options,key=multiple?'multiple':'allowEmpty';
        if(g[key]===!!on)return;
        g[key]=!!on;
        if(g.buttons.length){
            const v=e.value,id=first(v);
            if(multiple&&id!==-1)assign(e,state(v.m_Length,i=>i===id),false);
            if(!multiple&&!on&&id===-1)assign(e,state(v.m_Length,i=>i===0),false);
        }
        changed(e,multiple?'isMultipleSelection':'allowEmptySelection');
    }
    function styleButtons(g){
        const n=g.buttons.length;
        for(let i=0;i<n;i++){
            const b=g.buttons[i],side=n===1?'standalone':i===0?'left':i===n-1?'right':'mid';
            for(const position of ['standalone','left','mid','right'])toggle(b,button+'--'+position,position===side);
        }
    }
    function addOption(e,b){
        const g=e.options;
        if(g.empty===b)return;
        if(b.kind!=='Button'){insert(e,b,e.children.length);return}
        if(g.buttons.length>=64){
            S.adapter.log?.('ToggleButtonGroup supports up to 64 selectable buttons.');
            return;
        }
        b.classes.add(button);
        b.optionChanged={receiver:g,$nativeDelegate:()=>choose(e,b)};
        b.clickable.clickedWithEventInfo=S.combine(b.clickable.clickedWithEventInfo,b.optionChanged);
        g.buttons=e.content.children.filter(x=>x.optionChanged);
        styleButtons(g);
        const v=e.value,n=Math.max(v.m_Length,g.buttons.length);
        const select=!g.allowEmpty&&first(v)===-1;
        if(n!==v.m_Length||select)assign(e,state(n,i=>select?i===0:has(v,i)),true);
        else paintGroup(e);
    }
    function removeOption(e,b){
        const g=e.options,i=g.buttons.indexOf(b);
        if(i<0)return;
        if(b.clickable)b.clickable.clickedWithEventInfo=S.combine(b.clickable.clickedWithEventInfo,b.optionChanged,true);
        b.optionChanged=null;
        b.slot=null;
        if(b.groupInk){b.raw={...b.raw,background:undefined};b.groupInk=false}
        check(b,false);
        g.buttons.splice(i,1);
        styleButtons(g);
        if(!g.buttons.length){assign(e,state(0,()=>false),false);return}
        const old=e.value,selected=has(old,i);
        let next=state(g.buttons.length,k=>has(old,k+(k>=i?1:0)));
        if(selected&&!g.allowEmpty&&first(next)===-1)next=state(next.m_Length,k=>k===0);
        assign(e,next,selected);
    }
    function makeGroup(e){
        const raw=e.raw;
        e.options={buttons:[],multiple:!!raw.multiple,allowEmpty:!!raw.allowEmpty};
        const container=e.content=e.fieldBody;
        container.ignore=false;
        container.classes.add('unity-button-group');
        container.name=group+'__container';
        container.raw={...container.raw,direction:2};
        container.optionsOf=e;
        e.value=state(raw.options?.length??64,i=>!!raw.options?.[i]);
        paintGroup(e);
    }
    function added(parent,e){
        if(parent.tabHost)join(parent.tabHost,e);
        else if(parent.optionsOf)addOption(parent.optionsOf,e);
    }
    function removed(parent,e){
        if(parent.tabHost)leave(parent.tabHost,e);
        else if(parent.optionsOf)removeOption(parent.optionsOf,e);
    }
    function setup(e,children){
        if(e.kind==='Tab')makeTab(e);
        else if(e.kind==='TabView')makeView(e);
        else makeGroup(e);
        for(const z of children){
            z.parent=e.content;e.content.children.push(z);
            added(e.content,z);
        }
        if(e.pages){
            const t=e.pages.tabs[e.raw.selectedTabIndex];
            if(t)select(e,t);
        }
    }
    function show(e,visible){
        const display=visible?0:1;
        if(e.raw.display!==display)e.raw={...e.raw,display};
    }
    function layout(e,w,h){
        if(e.pages){
            const v=e.pages;
            const vertical=v.vertical=e.classes.has(view+'__vertical');
            const extent=vertical?h:w,span=vertical?w:h;
            const depth=Math.min(span,size(v.viewport.style[vertical?'width':'height'],span,vertical?124:32));
            v.viewport.slot=vertical?[0,0,depth,h]:[0,0,w,depth];
            v.body.slot=vertical?[depth,0,w-depth,h]:[0,depth,w,h-depth];
            let end=0;
            for(const t of v.tabs){
                const p=t.page;
                const visible=read(p.head,'display')!==1;
                const icon=p.image.image||p.icon.gradient;
                const natural=18+(p.title.text?.length||0)*8+(v.reorderable?14:0)+(p.closeable?20:0)+(icon?20:0);
                const d=visible?Math.max(0,size(p.head.style[vertical?'height':'width'],extent,vertical?32:Math.max(64,natural))):0;
                p.head.slot=vertical?[0,end,depth,d]:[end,0,d,depth];
                t.slot=[0,0,v.body.slot[2],v.body.slot[3]];
                end+=d;
            }
            const overflow=end>extent,step=overflow?Math.min(extent/3,23):0;
            v.limit=overflow?end-extent+step*2:0;
            v.offset=M.clamp(v.offset,0,v.limit);
            v.headers.slot=vertical?[0,step-v.offset,depth,end]:[step-v.offset,0,end,depth];
            v.next.slot=vertical?[0,h-step,depth,step]:[w-step,0,step,depth];
            v.previous.slot=vertical?[0,0,depth,step]:[0,0,step,depth];
            show(v.previous,overflow&&v.offset>0);
            show(v.next,overflow&&v.offset<v.limit);
        }else if(e.page){
            const p=e.page;
            const height=p.owner?0:Math.min(32,h);
            if(!p.owner)p.head.slot=[0,0,w,height];
            p.body.slot=[0,height,w,h-height];
        }else if(e.tabHit?.page.head===e){
            const p=e.tabHit.page;
            let x=6;
            if(p.grip.parent){
                p.grip.slot=[0,0,14,h];
                p.grip.children.forEach((b,i)=>b.slot=[4+i*4,h*.3,2,h*.4]);
                x+=14;
            }
            const icon=!!(p.image.image||p.icon.gradient);
            p.image.slot=[x,(h-16)/2,icon?16:0,icon?16:0];
            if(icon)x+=20;
            p.title.slot=[x,0,Math.max(0,w-x-(p.closeable?22:4)),h];
            p.line.slot=[0,h-2,w,2];
            if(p.closeable)p.close.slot=[w-22,0,22,h];
        }else if(e.tabHit?.page.close===e||e.tabStep){
            if(e.children.length)e.children[0].slot=[0,0,w,h];
        }else if(e.optionsOf){
            const items=e.optionsOf.options.buttons;
            if(!items.length)return;
            let flexible=0,space=w;
            for(const b of items){
                const d=size(b.style.width,w,-1);
                if(d<0)flexible++;else space-=d;
            }
            let x=0;
            for(const b of items){
                const d=size(b.style.width,w,Math.max(0,space)/Math.max(1,flexible));
                b.slot=[x,0,d,h];x+=d;
            }
        }
    }
    // A tab reacts to PointerDown. The close affordance and the grip own
    // their events, including captures that leave the header strip.
    function pointer(item,kind,data,capture){
        if(data.defaultPrevented||data.immediate)return;
        if(item.tabStep&&kind==='PointerDown'){
            const e=item.parent.viewportOf,v=e.pages;
            v.offset=M.clamp(v.offset+item.tabStep*(v.vertical?32:96),0,v.limit);
            dirty(e);return;
        }
        const t=item.tabHit;
        if(!t)return;
        const p=t.page,e=p.owner,v=e?.pages;
        if(item===p.grip){
            const id=data.pointerId??0;
            if(kind==='PointerDown'&&v?.reorderable&&enabled(item)&&(data.button??0)===0){
                p.drag=id;
                capture(id,item);
                toggle(p.head,tab+'--dragging',true);
                data.stopped=true;
            }else if(p.drag===id&&(kind==='PointerUp'||kind==='PointerCancel'||kind==='PointerCaptureOut')){
                p.drag=null;
                toggle(p.head,tab+'--dragging',false);
                if(kind!=='PointerCaptureOut')capture(id,null);
                if(kind!=='PointerUp'||!v?.reorderable||!data.position)return;
                const at=coords(v.headers,data.position,-1),cursor=v.vertical?at.y:at.x;
                const from=v.tabs.indexOf(t);
                let to=0;
                for(const other of v.tabs){
                    const rect=other.page.head.slot;
                    if(!rect||other===t)continue;
                    const middle=v.vertical?rect[1]+rect[3]/2:rect[0]+rect[2]/2;
                    if(cursor>middle)to++;
                }
                if(from>=0)reorder(e,from,to);
            }
            return;
        }
        if(kind!=='PointerDown'&&kind!=='NavigationSubmit'||!enabled(item)||!enabled(t))return;
        if(item===p.close){
            data.stopped=true;
            requestClose(t);
        }else if(item===p.head)S.broadcast(t.selected,[t]);
    }
    function construct(e,a,b){
        if(e.page){
            if(typeof a==='string')label(e,a);
            const value=typeof a==='string'||a==null?b:a;
            if(value)icon(e,value);
        }else if(e.options){
            const value=typeof a==='string'||a==null?b:a;
            if(value)assign(e,value,false);
        }
    }
    const events=new Set(['selected','closing','closed','activeTabChanged','tabReordered','tabClosed']);
    function call(e,name,a,b){
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const key=name.slice(name.indexOf('_')+1);
            if(events.has(key)){
                e[key]=S.combine(e[key],a,name.startsWith('remove_'));
                return;
            }
        }
        const v=e.pages;
        switch(name){
            case 'get_label':return e.page.title.text;
            case 'set_label':return label(e,a);
            case 'get_tabHeader':return e.page.head;
            case 'get_iconImage':return M.copy(e.page.icon);
            case 'set_iconImage':return icon(e,a);
            case 'get_closeable':return +e.page.closeable;
            case 'set_closeable':return closeable(e,a);
            case 'get_contentContainer':return e.content;
            case 'get_contentViewport':return v.viewport;
            case 'get_reorderable':return +v.reorderable;
            case 'set_reorderable':return reorderable(e,a);
            case 'get_activeTab':return v.active;
            case 'set_activeTab':return select(e,a);
            case 'get_selectedTabIndex':return v.tabs.indexOf(v.active);
            case 'set_selectedTabIndex':if(v.tabs[a])select(e,v.tabs[a]);return;
            case 'ReorderTab':return reorder(e,a,b);
            case 'GetTab':return v.tabs[a]??null;
            case 'GetTabHeader':return v.tabs[a]?.page.head??null;
            case 'get_isMultipleSelection':return +e.options.multiple;
            case 'set_isMultipleSelection':return rules(e,true,a);
            case 'get_allowEmptySelection':return +e.options.allowEmpty;
            case 'set_allowEmptySelection':return rules(e,false,a);
            case 'GetButton':return e.options.buttons[a]??null;
            case 'get_value':case 'get_rawValue':return M.copy(e.value);
            case 'set_value':return assign(e,a,true);
            case 'set_rawValue':case 'SetValueWithoutNotify':return assign(e,a,false);
        }
        throw S.exception('Unknown page control operation '+name,'System.NotSupportedException');
    }
    const handles=k=>k==='Tab'||k==='TabView'||k==='ToggleButtonGroup';
    return {handles,setup,construct,added,removed,layout,pointer,assign,paintGroup,call,same};
}
