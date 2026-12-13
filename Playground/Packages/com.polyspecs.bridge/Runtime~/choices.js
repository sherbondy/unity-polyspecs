// uGUI selection groups and dropdown lists. Runtime options are objects,
// so editing a name or icon through options[i] mutates the original entry.
function polyChoices(M,S,controls,fade,pictures){
    const {color,copy,clamp}=M;
    const groups=new Set();
    const at=id=>S.map[id];
    const get=(id,type)=>S.component(at(id),type);
    const alive=c=>!!c&&c.$enabled&&S.active(c.$node)&&!c.$node.dead;
    const owner=c=>get(c.group,'UI.ToggleGroup');
    function group(n){
        const g=n.components['UI.ToggleGroup'];
        g.$enabled=n.ui.groupEnabled!==false;
        g.members=new Set();groups.add(g);
    }
    function track(c,join=false){
        const g=alive(c)?owner(c):null;
        if(c.member===g)return;
        if(c.member)c.member.members.delete(c);
        if(g)g.members.add(c);
        c.member=g;
        if(join&&g&&c.value)notifyOthers(g,c,true);
    }
    function visibility(n){
        const c=n.control;
        if(c?.choice&&c.$type==='UI.Toggle'){
            track(c,true);
            if(alive(c))paintToggle(c,true);
        }
        const g=n.components['UI.ToggleGroup'];
        if(g?.members){
            if(!alive(g))g.ready=false;
            else if(g.started&&!g.ready){g.ready=true;ensure(g)}
        }
    }
    function dispose(n){
        const c=n.control;
        if(c?.choice&&c.$type==='UI.Toggle'){
            const g=owner(c);
            if(c.member)c.member.members.delete(c);
            c.member=null;
            if(g&&!g.$node.dying)ensure(g);
        }
        if(n.ui?.allowOff!==undefined)groups.delete(n.components['UI.ToggleGroup']);
    }
    function members(g){return [...g.members].filter(alive)}
    const active=g=>members(g).filter(c=>c.value);
    function notifyOthers(g,on,send){
        if(!g.members.has(on))throw S.exception('Toggle is not registered with this ToggleGroup');
        for(const c of members(g))if(c!==on&&c.value)flip(c,false,send);
    }
    function paintToggle(c,instant=false){
        const mark=c.graphic?.$node;
        if(!mark?.ui)return;
        const tint=(mark.ui.tint||[1,1,1,1]).slice();
        tint[3]=+!!c.value;
        fade(mark,tint,instant||!c.toggleTransition?0:.1,true);
    }
    function flip(c,on,send=true){
        on=+!!on;
        if(on===c.value)return;
        c.value=on;
        track(c);
        const g=c.member;
        if(alive(g)&&(on||!g.$node.ui.allowOff&&!active(g).length)){
            c.value=1;
            notifyOthers(g,c,send);
        }
        // Reselecting the sole required toggle still emits its true value.
        paintToggle(c);
        if(send)S.signal(c,'onValueChanged',[c.value]);
    }
    function ensure(g){
        const set=active(g);
        if(set.length>1)notifyOthers(g,set[0],true);
        else if(!set.length&&!g.$node.ui.allowOff){
            const first=members(g)[0];if(first)flip(first,true);
        }
    }
    function refresh(){
        animate();
        if(!groups.size)return;
        for(const g of groups){
            const on=alive(g);
            if(on&&!g.ready){g.started=g.ready=true;ensure(g)}
            else if(!on)g.ready=false;
        }
    }
    function groupCall(g,name,args){
        const [a,b]=args;
        switch(name){
            case 'get_allowSwitchOff':return +!!g.$node.ui.allowOff;
            case 'set_allowSwitchOff':g.$node.ui.allowOff=!!a;return;
            case 'RegisterToggle':g.members.add(a);return;
            case 'UnregisterToggle':g.members.delete(a);return;
            case 'AnyTogglesOn':return +!!active(g).length;
            case 'GetFirstActiveToggle':return active(g)[0]||null;
            case 'ActiveToggles':return {$sequence:()=>active(g)};
            case 'NotifyToggleOn':return notifyOthers(g,a,b??true);
            case 'EnsureValidState':return ensure(g);
            case 'SetAllTogglesOff':{
                const u=g.$node.ui,previous=u.allowOff;
                u.allowOff=true;
                try{for(const c of members(g))flip(c,false,a??true)}finally{u.allowOff=previous}
                return;
            }
        }
        throw Error('Unknown ToggleGroup operation '+name);
    }
    const tmp='TMPro.TMP_Dropdown';
    const dataType=c=>c.$type+'+OptionData';
    function option(type,text=null,image=null,ink=null){
        return {$type:type,text,image,color:ink?copy(ink):color()};
    }
    function record(type,name,x,args){
        const [a,b,c]=args;
        if(name==='.ctor'){
            if(type.endsWith('DataList'))return {$type:type,options:[]};
            return a?.$type==='Sprite'?option(type,null,a):option(type,a,b,c);
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return key==='color'?copy(x.color):x[key]??null;
        x[key]=key==='color'?copy(a):a;
    }
    function setup(c,map){
        const d=c.config;
        if(c.$type==='UI.Toggle'){
            c.graphic=get(c.graphic,'UI.Graphic');
            c.toggleTransition=d.toggleTransition??1;
            c.choice=true;
            return;
        }
        if(!c.options||c.$type!=='UI.Dropdown'&&c.$type!==tmp)return;
        c.choice=true;
        for(const key of ['template','item','itemText','itemImage','captionImage','placeholder'])c[key]=map(d[key]);
        c.multiple=!!d.multiple;c.fadeSpeed=d.fadeSpeed??.15;
        c.options=d.options.map(o=>typeof o==='string'?option(dataType(c),o):
            option(dataType(c),o?.text,S.visual.sprites[o?.sprite],o?.color?color(...o.color):null));
    }
    function toggle(c,name,a){
        if(name==='get_group')return owner(c);
        if(name==='set_group'){
            if(c.member)c.member.members.delete(c);
            c.member=null;
            c.group=a?.$node?.id||0;track(c,true);
            paintToggle(c,true);return;
        }
        if(name==='OnPointerClick'||name==='OnSubmit'){
            if(alive(c)&&c.interactable&&(name!=='OnPointerClick'||!a?.button))flip(c,!c.value);
            return;
        }
        throw Error('Unknown Toggle operation '+name);
    }
    function full(c){return c.options.length>=32?-1:(1<<c.options.length)-1}
    function caption(c){
        if(!c.options.length)return null;
        if(!c.multiple)return c.value<0?null:c.options[Math.min(c.value,c.options.length-1)];
        const all=full(c),value=c.value&all;
        if(!value)return {text:'Nothing'};
        if(value===all)return {text:'Everything'};
        if(value>0&&(value&(value-1))===0)return c.options[Math.log2(value)];
        return {text:'Mixed...'};
    }
    function paint(c,entry,label,icon){
        if(label?.label)label.label.text=entry?.text??'';
        if(icon?.parts){
            const image=entry?.image;
            pictures?.assign(icon,image||null);
            if(c.$type===tmp)icon.parts[0].color=copy(entry?.color||color());
            const visible=!!image&&(c.$type!==tmp||icon.parts[0].color.a>0);
            icon.visible=visible;
            if(icon.components['UI.Image'])icon.components['UI.Image'].$enabled=visible;
        }
    }
    function update(c){
        if(c.$type==='UI.Toggle'){paintToggle(c,true);return}
        paint(c,caption(c),at(c.caption),at(c.captionImage));
        const placeholder=at(c.placeholder);
        if(placeholder){
            placeholder.visible=!c.options.length||c.value===-1;
            if(placeholder.components[placeholder.kind])placeholder.components[placeholder.kind].$enabled=placeholder.visible;
        }
    }
    function set(c,value,send){
        if(!c.options.length||c.value===value)return;
        c.value=c.multiple?value|0:clamp(value|0,c.placeholder?-1:0,c.options.length-1);
        update(c);
        if(send)S.signal(c,'onValueChanged',[c.value]);
    }
    const slots={template:'template',itemText:'itemText',itemImage:'itemImage',captionText:'caption',
        captionImage:'captionImage',placeholder:'placeholder'};
    function dropdown(c,name,a){
        const prop=name.slice(4),key=slots[prop],read=name.startsWith('get_');
        if(key){
            if(read)return get(c[key],key==='template'?'RectTransform':key==='placeholder'?'UI.Graphic':
                key.endsWith('Image')?'UI.Image':c.$type===tmp?'TMPro.TMP_Text':'UI.Text');
            c[key]=a?.$node?.id||0;
            if(key==='template')c.item=0;
            update(c);return;
        }
        switch(name){
            case 'get_options':return c.options;
            case 'set_options':c.options=a||[];break;
            case 'get_MultiSelect':return +c.multiple;
            case 'set_MultiSelect':c.multiple=!!a;return;
            case 'get_alphaFadeSpeed':return c.fadeSpeed;
            case 'set_alphaFadeSpeed':c.fadeSpeed=a;return;
            case 'AddOptions':
                for(const entry of a.slice())c.options.push(entry?.$type===dataType(c)?entry:record(dataType(c),'.ctor',null,[entry]));
                c.options.$version=(c.options.$version||0)+1;break;
            case 'ClearOptions':c.options.length=0;c.options.$version=(c.options.$version||0)+1;c.value=c.placeholder?-1:0;break;
            case 'RefreshShownValue':break;
            default:throw Error('Unknown dropdown operation '+name);
        }
        update(c);
    }
    const popups=new Set();
    function descendants(n,fn){
        fn(n);
        for(const child of S.childNodes(n))descendants(child,fn);
    }
    function contains(menu,n){
        for(let p=n;p;p=at(p.parent))if(p===menu.root)return true;
        return false;
    }
    function optionRows(c){
        if(!c.multiple)return c.options.map((data,index)=>({index,data}));
        return [{index:-2,data:{text:'Nothing'}},{index:-1,data:{text:'Everything'}},
            ...c.options.map((data,index)=>({index,data}))];
    }
    function checked(c,i){
        if(!c.multiple)return +(i===c.value);
        if(i===-2)return +(c.value===0);
        if(i===-1)return +((c.value&full(c))===full(c));
        return +!!(c.value&(1<<i));
    }
    function flipOutside(root){
        let canvas=null;
        for(let n=at(root.parent);n;n=at(n.parent))if(n.ui?.canvas)canvas=n;
        if(!canvas||!S.canvasSpace)return;
        const r=root.rect,b=canvas.rect;
        const corners=[0,1,2,3].map(i=>S.project(canvas,S.project(root,M.v(
            r[0]+(i&1)*r[2],r[1]+(i>>1)*r[3])),true));
        for(let i=0;i<2;i++){
            const key=i?'y':'x';
            if(corners.some(p=>p[key]<b[i]-.0001||p[key]>b[i]+b[i+2]+.0001))
                S.canvasSpace.call('RectTransformUtility','FlipLayoutOnAxis',null,[root.components.Transform,i,false,false]);
        }
    }
    function open(c){
        if(c.expanded)remove(c.expanded);
        const template=at(c.template);
        if(!template?.ui||!template.parent||!S.layout)return null;
        let item=null,nodes=0,count=0;
        descendants(template,n=>{
            nodes++;
            if(n!==template&&n.control?.$type==='UI.Toggle'&&(!item||n.id===c.item))item=n;
        });
        if(!item||item.parent===0||!item.rect||!at(item.parent)?.rect)return null;
        const data=optionRows(c);
        descendants(item,()=>count++);
        if(S.nodes.length+nodes+data.length*count>16384)throw S.exception('Dropdown exceeds the scene object limit');
        let ids;
        const root=S.duplicate(template,[at(template.parent).components.Transform,false],(n,links)=>{
            ids=links;n.name='Dropdown List';
            if(!n.ui.canvas){n.ui.canvas=true;S.attach(n,'Canvas')}
            n.ui.overrideSorting=true;n.ui.sorting=30000;n.ui.menuRoot=true;
            S.ui.masks?.attach(n);
        });
        const menu={owner:c,root,rows:[],fade:Math.max(0,c.fadeSpeed),frame:-1};
        const content=at(ids[item.parent]),prototype=at(ids[item.id]);
        try{
            S.enable(prototype,false);
            S.layout.reparent(root,false);
            const h=prototype.rect[3],r=content.rect;
            const bottom=prototype.p.y+prototype.rect[1]-r[1];
            const padding=r[3]-h;
            const height=data.length*h+padding;
            S.layout.anchors(content,1,content.ui.anchorMin.y,content.ui.anchorMax.y,height);
            const extra=root.rect[3]-content.rect[3];
            if(extra>0)S.layout.anchors(root,1,root.ui.anchorMin.y,root.ui.anchorMax.y,root.ui.size.y-extra);
            flipOutside(root);
            for(const {index,data:entry} of data){
                const row=S.duplicate(item,[content.components.Transform,false],(n,links)=>{
                    n.name='Option '+index;
                    n.control.owner=c;n.control.index=index;
                    n.control.value=checked(c,index);
                    paintToggle(n.control,true);
                    paint(c,entry,at(links[c.itemText]),at(links[c.itemImage]));
                    S.layout.reparent(n,false);
                });
                const y=bottom+h*(data.length-menu.rows.length-1+row.ui.pivot.y);
                S.layout.anchors(row,1,0,0,h,y);
                menu.rows.push(row);
                S.enable(row,true);
            }
            for(let i=0;i<menu.rows.length;i++){
                const nav=menu.rows[i].control.nav;
                if(!nav)continue;
                nav.mode=4;
                nav.selectOnUp=nav.selectOnLeft=menu.rows[i-1]?.control||null;
                nav.selectOnDown=nav.selectOnRight=menu.rows[i+1]?.control||null;
            }
            let sequence=0;
            descendants(root,n=>{
                if(n.ui){
                    n.ui.order=30000+(++sequence);
                    n.order=30000+sequence*2;
                }
            });
            c.expanded=menu;
            root.ui.menuAlpha=menu.fade?0:1;
            popups.add(menu);
            S.enable(root,true);
            S.layout.rebuild(root);
            const current=menu.rows.find(row=>row.control.value)||menu.rows[0];
            if(current)S.ui.navigation?.select(current.control,null,false);
            return menu;
        }catch(err){remove(menu);throw err}
    }
    function remove(menu){
        popups.delete(menu);
        if(menu.owner.expanded===menu)menu.owner.expanded=null;
        if(!menu.root.dead&&!menu.root.dying)S.dispose(menu.root);
    }
    function close(menu){
        const root=menu.root;
        if(root.dead||root.dying||!alive(menu.owner)||!menu.fade){remove(menu);return}
        root.ui.menuClosed=true;
        S.ui.navigation?.select(menu.owner,null,false);
        for(const row of menu.rows)row.control.interactable=false;
    }
    function animate(){
        for(const menu of popups){
            const u=menu.root.ui;
            if(!alive(menu.owner)||menu.root.dead){remove(menu);continue}
            if(menu.frame===S.time.frameCount)continue;
            menu.frame=S.time.frameCount;
            const amount=menu.fade?S.time.unscaledDeltaTime/menu.fade:1;
            u.menuAlpha=clamp(u.menuAlpha+(u.menuClosed?-amount:amount));
            if(u.menuClosed&&!u.menuAlpha)remove(menu);
        }
    }
    function pick(menu,item){
        const c=menu.owner,i=item.index;
        if(c.multiple){
            set(c,i===-2?0:i===-1?full(c):c.value^(1<<i),true);
            for(const row of menu.rows){
                row.control.value=checked(c,row.control.index);
                paintToggle(row.control);
            }
            return false;
        }
        flip(item,true,true);
        set(c,i,true);
        return true;
    }
    return {group,groupCall,setup,visibility,refresh,dispose,flip,update,set,record,toggle,dropdown,open,close,contains,pick};
}
