// EventSystem selection and spatial navigation. Keep selection independent
// from the individual hover/press states of both hands.
function polyNavigation(M,S,controls,slots,usable,text){
    const {v,rotate,inv,dot,unit,add,mul,sub}=M;
    const modules=S.doc.moduleInput?polyModuleInput(M,S,slots):null;
    const systems=[],directions=['Left','Up','Right','Down'];
    const axes=[v(-1),v(0,1),v(1),v(0,-1)];
    const game=n=>S.component(n,'GameObject');
    const current=()=>systems.find(x=>x.$enabled&&S.active(x.$node))||null;
    const valid=c=>c.$enabled&&S.active(c.$node);
    const base=()=>({$type:'EventSystems.BaseEventData',used:0});
    function attach(n,raw){
        if(!raw.events)return;
        const c=S.attach(n,'EventSystems.EventSystem');
        const source=raw.events;
        c.$enabled=source.enabled!==false;
        c.pixelDragThreshold=source.threshold??10;
        c.sendNavigationEvents=source.navigate!==false;
        c.currentSelectedGameObject=null;
        if(source.module&&!raw.scripts?.some(s=>s.type===source.module)){
            const module=S.attach(n,source.module);
            n.components['EventSystems.BaseInputModule']=module;
            c.currentInputModule=module;
            module.eventSystem=c;
            if(modules&&source.module==='InputSystem.UI.InputSystemUIInputModule'&&raw.moduleInput)
                modules.attach(n,c,module);
        }
        systems.push(c);
    }
    function create(n){
        if(n.components['EventSystems.EventSystem'])return null;
        n.raw={...n.raw,events:{enabled:true,navigate:true,threshold:10,first:0}};
        attach(n,n.raw);
        return n.components['EventSystems.EventSystem'];
    }
    function hydrate(n,map){
        const system=n.components['EventSystems.EventSystem'];
        if(n.uiModule)modules.hydrate(n,map);
        if(system){
            system.firstSelectedGameObject=game(S.map[map(n.raw.events.first)]);
            for(const script of n.scripts)if(script.$type===n.raw.events.module||script.$type==='XR.Interaction.Toolkit.UI.XRUIInputModule'){
                script.eventSystem=system;
                if(script.$type===n.raw.events.module||!system.currentInputModule){
                    n.components['EventSystems.BaseInputModule']=script;
                    if(script.$enabled)system.currentInputModule=script;
                }
            }
        }
        if(n.control)hydrateControl(n.control,map);
    }
    function hydrateControl(c,map){
        const config=c.config.nav,links=config?.links||[];
        c.nav={...S.zero('UI.Navigation'),mode:config?.mode??3,wrapAround:!!config?.wrap};
        for(let i=0;i<4;i++)c.nav['selectOn'+directions[i]]=S.component(S.map[map(links[i])],'UI.Selectable');
    }
    function choose(system,object,data,activate){
        if(!system||system.alreadySelecting)return;
        const last=system.currentSelectedGameObject,next=object?.$node||null;
        if(next?.dead)return;
        if(last===object){
            if(activate&&next?.control?.edit&&next.control.edit.shouldActivateOnSelect!==false)text.open(next.control);
            return;
        }
        // A script has already made a selection, even if it clears
        // that selection again before the module processes its first tick.
        system.started=true;
        if(!data)data=base();
        system.alreadySelecting=true;
        try{
            if(text)text.blurExcept(next?.control);
            if(last?.$node?.control)last.$node.control.selectionEvent=null;
            if(next?.control)next.control.selectionEvent=null;
            if(last?.$node&&!last.$node.dead)S.hook(last.$node,'OnDeselect',[data]);
            system.currentSelectedGameObject=next&&!next.dead?object:null;
            if(last?.$node?.control&&!last.$node.dead)S.ui.transition(last.$node.control);
            if(system.currentSelectedGameObject&&S.active(next)){
                if(next.control)S.ui.transition(next.control);
                S.hook(next,'OnSelect',[data]);
                if(activate&&next.control?.edit&&next.control.edit.shouldActivateOnSelect!==false)text.open(next.control);
            }
        }finally{system.alreadySelecting=false}
    }
    function select(c,data,activate=true){
        const system=current();
        if(!system){
            if(text){
                text.blurExcept(c);
                if(activate&&c?.edit)text.open(c);
            }
            return;
        }
        choose(system,game(c?.$node),data,activate);
    }
    function press(nodes,data){
        const target=nodes.find(n=>n.control||n.triggers?.some(c=>c.$enabled)||n.scripts.some(s=>s.$enabled&&S.doc.types?.[s.$type]?.OnSelect!==undefined));
        const c=target?.control;
        if(!data.button&&c&&usable(c)&&c.nav.mode!==0)select(c,data,false);
        else if((target||current()?.currentInputModule?.deselectOnBackgroundClick!==false&&
            current()?.currentInputModule?.deselectOnBackgroundClick!==0)&&
            current()?.currentSelectedGameObject!==game(target))select(null,data,false);
    }
    function check(tick=false){
        const sys=current();
        if(!sys)return;
        if(!sys.started&&tick){
            sys.started=true;
            if(!sys.currentSelectedGameObject&&sys.firstSelectedGameObject)
                choose(sys,sys.firstSelectedGameObject,null,true);
        }
        const n=sys.currentSelectedGameObject?.$node;
        const m=sys.$node.uiModule;
        if(m&&m!==sys.currentInputModule)return;
        let used=false;
        if(n&&(!S.active(n)||n.control&&!usable(n.control)))choose(sys,null,null,false);
        else if(n&&tick&&!sys.currentInputModule?.$record){
            const data=base();
            if(n.control?.$type==='UI.InputField')text.call(n.control,'OnUpdateSelected',data);
            S.hook(n,'OnUpdateSelected',[data]);
            used=data.used;
        }
        if(tick&&m)modules.process(m,used);
    }
    function dispose(n){
        if(n.uiModule)modules.dispose(n);
        const i=systems.findIndex(x=>x.$node===n);
        if(i!==-1)systems.splice(i,1);
        for(const s of systems){
            if(s.currentSelectedGameObject?.$node===n)s.currentSelectedGameObject=null;
            if(s.firstSelectedGameObject?.$node===n)s.firstSelectedGameObject=null;
        }
    }
    // Unity scores candidate centres from the edge of the current rect.
    // Use world-space distances so rotated panels have the same neighbours.
    function location(n,dir){
        const w=S.world(n),r=n.rect;
        if(!r)return w.p;
        const p=v(r[0]+r[2]*.5,r[1]+r[3]*.5);
        if(dir){
            const d=rotate(inv(w.q),dir),scale=Math.max(Math.abs(d.x),Math.abs(d.y));
            if(scale>0){p.x+=r[2]*.5*d.x/scale;p.y+=r[3]*.5*d.y/scale}
        }
        return add(w.p,rotate(w.q,mul(w.s,p)));
    }
    function nearest(c,dir){
        dir=unit(dir);
        const edge=location(c.$node,dir),wrap=c.nav.wrapAround&&(c.nav.mode===1||c.nav.mode===2);
        let best=null,score=0,last=null,farthest=0;
        for(const other of controls){
            if(other===c||!usable(other)||!other.nav.mode)continue;
            const line=sub(location(other.$node),edge),along=dot(dir,line),squared=dot(line,line);
            if(along>0&&along/squared>score){best=other;score=along/squared}
            if(wrap&&-along*squared>farthest){last=other;farthest=-along*squared}
        }
        return best||last;
    }
    function neighbour(c,direction){
        if(c.nav.mode===4)return c.nav['selectOn'+direction]||null;
        const i=directions.indexOf(direction);
        if(i===-1||!(c.nav.mode&(i%2?2:1)))return null;
        if(c.nav.mode===3&&(c.$type==='UI.Slider'||c.$type==='UI.Scrollbar')&&
           (i%2===0)===(c.direction<2))return null;
        return nearest(c,rotate(S.world(c.$node).q,axes[i]));
    }
    function call(type,name,x,args){
        const [a,b]=args,key=name.slice(4);
        if(type==='EventSystems.BaseEventData'&&name==='get_currentInputModule')
            return (x.system||current())?.currentInputModule||null;
        if(type==='EventSystems.BaseInputModule'){
            const pointer=args[0];
            switch(name){
                case '.ctor':x.m_RaycastResultCache=[];return;
                case 'get_eventSystem':return x.eventSystem||x.$node?.components['EventSystems.EventSystem']||null;
                case 'OnEnable':
                    x.eventSystem=x.$node.components['EventSystems.EventSystem'];
                    if(x.eventSystem&&!x.eventSystem.currentInputModule)x.eventSystem.currentInputModule=x;
                    return;
                case 'OnDisable':
                    if(x.eventSystem?.currentInputModule===x)x.eventSystem.currentInputModule=null;
                    return;
                case 'GetBaseEventData':{
                    const obj=x.baseEventData??={...base(),system:x.eventSystem};
                    obj.used=0;
                    return obj;
                }
                case 'FindFirstRaycast':return a.find(item=>item.gameObject&&!item.gameObject.$node.dead)||S.zero('EventSystems.RaycastResult');
                case 'FindCommonRoot':
                    for(let n=a?.$node;n;n=S.map[n.parent])
                        for(let q=b?.$node;q;q=S.map[q.parent])if(n===q)return game(n);
                    return null;
                case 'get_input':
                    if(x.inputOverride)return x.inputOverride;
                    return x.$node.components['EventSystems.BaseInput']||S.attach(x.$node,'EventSystems.BaseInput');
                case 'get_inputOverride':return x.inputOverride||null;
                case 'set_inputOverride':x.inputOverride=a;return;
                case 'IsPointerOverGameObject':
                    if(x.$node.uiModule===x)return modules.call(name,x,args);
                    return +!!slots[pointer===-1?0:pointer]?.hit;
                case 'IsModuleSupported':return 1;
                case 'ShouldActivateModule':return +(x.$enabled&&S.active(x.$node));
                case 'ActivateModule':x.eventSystem.currentInputModule=x;return;
                case 'DeactivateModule':
                    if(x.eventSystem.currentInputModule===x)x.eventSystem.currentInputModule=null;
                    return;
                case 'ConvertPointerEventScrollDeltaToTicks':return M.copy(a);
            }
        }
        if(type==='EventSystems.EventSystem'){
            if(name==='get_current')return current();
            if(name==='set_current'){
                const index=systems.indexOf(a);
                if(index>0&&a.$enabled&&S.active(a.$node)){systems.splice(index,1);systems.unshift(a)}
                return;
            }
            if(name==='SetSelectedGameObject')return choose(x,a,b,true);
            if(name==='IsPointerOverGameObject'){
                const i=a??-1;
                if(x.$node.uiModule)return modules.call(name,x.$node.uiModule,[i]);
                return +!!slots[i===-1?0:i]?.hit;
            }
            if(name==='get_alreadySelecting')return +!!x.alreadySelecting;
            if(name==='get_sendNavigationEvents')return +!!x.sendNavigationEvents;
            if(name.startsWith('get_'))return x[key]??null;
            if(name.startsWith('set_')){x[key]=a;return}
        }
        if(name==='get_selectedObject')return current()?.currentSelectedGameObject||null;
        if(name==='set_selectedObject')return choose(current(),a,x,true);
        const publicControl=c=>c?.derived||c||null;
        if(name==='get_allSelectablesArray')return controls.filter(valid).map(publicControl);
        if(name==='get_allSelectableCount')return controls.filter(valid).length;
        if(name==='AllSelectablesNoAlloc'){
            let count=0;
            for(const c of controls)if(valid(c)&&count<a.length)a[count++]=publicControl(c);
            return count;
        }
        const c=x?.$node?.control;
        if(!c)return null;
        if(name==='Select')return select(c);
        if(name==='OnMove'){
            const dir=['Left','Up','Right','Down'][a.moveDir];
            const range=c.$type==='UI.Slider'||c.$type==='UI.Scrollbar';
            const horizontal=a.moveDir===0||a.moveDir===2;
            const along=range&&horizontal===(c.direction<2);
            // On its own axis the automatic Slider/Scrollbar consumes
            // movement. An explicit neighbour can still take the focus.
            const dest=dir&&neighbour(c,dir);
            if(dir&&along&&!dest&&usable(c)){
                const step=c.$type==='UI.Scrollbar'?
                    (c.config.steps>1?1/(c.config.steps-1):.1):c.whole?1:(c.max-c.min)*.1;
                const up=a.moveDir===1||a.moveDir===2;
                return S.ui.call(c.$type,'set_value',c,[c.value+(up!==!!(c.direction&1)?step:-step)]);
            }
            if(dest&&valid(dest))choose(current(),game(dest.$node),a,false);
            return;
        }
        if(name==='get_navigation')return {...c.nav};
        if(name==='set_navigation'){c.nav={...a};return}
        if(name==='FindSelectable')return publicControl(nearest(c,a));
        if(name.startsWith('FindSelectableOn'))return publicControl(neighbour(c,name.slice(16)));
        throw Error('Unsupported navigation API '+type+'.'+name);
    }
    return {attach,create,hydrate,hydrateControl,press,dispose,check,select,call,modules,
        module:()=>current()?.currentInputModule,
        input:()=>current()?.$node.uiModule,
        threshold:data=>{
            const sys=current(),scale=data?.pointerType===3?sys?.currentInputModule?.trackedDeviceDragThresholdMultiplier:1;
            return (sys?.pixelDragThreshold??5)*Math.sqrt(Math.max(0,scale??1));
        },
        selected:c=>current()?.currentSelectedGameObject?.$node===c.$node};
}
