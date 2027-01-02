// Split panes keep the draggable divider outside the public content
// container. Its hit area is wider than its visible line. Pointer motion
// is measured in the split view's own coordinates even under a transform.
function polyPanelPanes(M,S,{element,insert,remove,enabled,dirty,read,size,coords,spacing,constrained}){
    const api='UIElements.',view='unity-two-pane-split-view',box='unity-help-box';
    const handles=k=>k==='TwoPaneSplitView'||k==='HelpBox';
    const changed=(e,k)=>{dirty(e);S.panelData?.changed(e,k)};
    function part(owner,kind,css,values={}){
        const child=element({type:api+kind,classes:[css],...values},owner);
        if(owner)owner.children.push(child);
        return child;
    }
    function visible(e,on){
        if(!e)return;
        const display=on?0:1;
        if(e.style.display!==display)e.style.display=display;
    }
    function configure(e){
        const r=e.split;
        for(const [item,key] of [[e,view],[r.grip,view+'__dragline-anchor'],[r.line,view+'__dragline']]){
            item.classes.delete(key+(r.orientation?'--horizontal':'--vertical'));
            item.classes.add(key+(r.orientation?'--vertical':'--horizontal'));
        }
        r.drag=null;
        r.wanted=null;
        dirty(e);
    }
    function parts(e){
        const r=e.split,a=e.content.children;
        if(a.length!==2)return [null,null];
        return [a[r.fixedPaneIndex],a[1-r.fixedPaneIndex]];
    }
    function collapse(e,i){
        const r=e.split;
        if(i!==-1&&i!==1&&i!==0)return;
        // CollapseChild adjusts the inset with the anchor hidden.
        // When UnCollapse runs, the last measured anchor still has
        // zero extent. Do not reuse the original theme measurement.
        r.inset=0;
        r.collapsed=i;
        r.drag=null;
        visible(r.grip,i===-1);
        for(let j=0;j<2;j++)visible(e.content.children[j],j!==i);
        dirty(e);
    }
    function setupSplit(e,children){
        e.classes.add(view);
        const body=e.content=part(e,'VisualElement',view+'__content-container',{name:'unity-content-container'});
        body.splitOwner=e;
        for(const c of children){c.parent=body;body.children.push(c)}
        const grip=part(e,'VisualElement',view+'__dragline-anchor',{name:'unity-dragline-anchor'});
        const line=part(grip,'VisualElement',view+'__dragline',{name:'unity-dragline',ignore:true,background:[.48,.5,.56,1]});
        const raw=e.raw;
        grip.divider=e;
        e.split={grip,line,orientation:raw.orientation??0,collapsed:-1,
            fixedPaneIndex:raw.fixedPaneIndex??0,fixedPaneInitialDimension:raw.fixedPaneInitialDimension??100};
        configure(e);
    }
    function divide(e,w,h){
        const r=e.split,v=r.orientation===1;
        const p=spacing(e,'padding',w),width=Math.max(0,w-p[0]-p[2]),height=Math.max(0,h-p[1]-p[3]);
        e.content.slot=[p[0],p[1],width,height];
        const [fixed,flex]=parts(e);
        if(!fixed||!flex||r.collapsed!==-1){r.grip.slot=[0,0,0,0];return}
        const span=v?height:width;
        const pos=(r.fixedPaneIndex?span-(r.extent||0):(r.extent||0))+(v?p[1]:p[0]);
        const key=v?'height':'width',range=size(r.grip.style[key],span,10);
        r.grip.slot=v?[p[0],pos-range*.5,width,range]:[pos-range*.5,p[1],range,height];
    }
    function arrange(e,w,h){
        const parent=e.splitOwner,r=parent.split;
        const [fixed,flex]=parts(parent);
        if(!fixed||!flex)return;
        const i=r.orientation===1?1:0,span=i?h:w;
        // OnPostDisplaySetup measures the drag-line anchor, not its
        // larger pointer hit area. It offsets the second child and
        // reserves exactly the same space at the end of the container.
        if(r.inset==null)r.inset=parent.panel?.defaults?.$divider?.[i]??0;
        const axis=i?'paddingBottom':'paddingRight';
        const gap=Math.min(span,Math.max(0,size(e.style[axis],span,r.inset)));
        const n=span-gap;
        const m=e.children.map(c=>spacing(c,'margin',w));
        const first=r.fixedPaneIndex===0,a=first?0:1,b=1-a;
        const f=m[a][i]+m[a][i+2],g=m[b][i]+m[b][i+2];
        const minimum=constrained(flex,i,n,0)+g;
        const want=r.wanted??r.fixedPaneInitialDimension;
        r.extent=Math.min(n,Math.max(0,f+constrained(fixed,i,n,Math.min(want,n-minimum-f))));
        r.size=r.extent-f;
        const boundary=first?r.extent:n-r.extent;
        for(let k=0;k<2;k++){
            const start=r.collapsed!==-1||k===0?0:boundary+gap;
            const end=r.collapsed!==-1||k===1?span:boundary;
            const [l,t,right,bottom]=m[k];
            e.children[k].slot=[l+(i?0:start),t+(i?start:0),
                Math.max(0,(i?w:end-start)-l-right),Math.max(0,(i?end-start:h)-t-bottom)];
        }
        // The parent places this sibling immediately after the body.
        const s=r.grip.slot,c=e.slot;
        if(s&&c)s[i]=c[i]+boundary-s[2+i]*.5;
    }
    function pointer(item,kind,data,capture){
        if(data.defaultPrevented||data.immediate)return;
        if(item.helpLink){
            if((kind==='Click'||kind==='NavigationSubmit')&&enabled(item)&&item.helpLink.linkHref)
                S.host.application('OpenURL',item.helpLink.linkHref);
            return;
        }
        const e=item.divider,r=e.split,id=data.pointerId??0;
        const coord=()=>coords(e,data.position,-1)[r.orientation?'y':'x'];
        if(kind==='PointerDown'&&!r.drag&&r.collapsed===-1&&(data.button??0)===0&&enabled(item)&&Number.isFinite(r.size)){
            r.drag={id,start:coord(),size:r.size};
            capture(id,item);
            data.stopped=true;
        }else if(r.drag?.id===id){
            if(kind==='PointerMove'){
                const value=r.drag.size+(coord()-r.drag.start)*(r.fixedPaneIndex?-1:1);
                if(Number.isFinite(value)){r.wanted=value;dirty(e)}
            }else if(kind==='PointerUp'||kind==='PointerCancel'||kind==='PointerCaptureOut'){
                r.drag=null;
                if(kind!=='PointerCaptureOut')capture(id,null);
            }else return;
            data.stopped=true;
        }
    }
    const levels=['','info','warning','error'];
    function status(e){
        const h=e.help,a=h.icon,cls=box+'__icon';
        for(const tag of levels.slice(1))a.classes.delete(cls+'--'+tag);
        const tag=levels[h.messageType];
        if(!tag){
            h.label.classes.delete(box+'__label--with-icon');
            if(a.parent)remove(a);
        }else{
            h.label.classes.add(box+'__label--with-icon');
            a.classes.add(cls+'--'+tag);
            h.badge.text=['','i','!','×'][h.messageType];
            a.raw={...a.raw,background:[[0,0,0,0],[.12,.34,.58,1],[.64,.36,.04,1],[.63,.13,.13,1]][h.messageType]};
            if(!a.parent)insert(h.top,a,0);
        }
        dirty(e);
    }
    function action(h,text){
        if(!text){
            if(h.button){remove(h.button);h.button=null}
            return;
        }
        if(!h.button){
            h.button=part(null,'Button',box+'__button',{background:[.16,.19,.24,1]});
            insert(h.bottom,h.button,0);
        }
        h.button.text=text;
    }
    function hyperlink(h){
        if(!h.linkText&&!h.linkHref){
            if(h.link){remove(h.link);h.link=null}
            return;
        }
        if(!h.link){
            h.link=part(null,'Label',box+'__link',{color:[.46,.75,1,1]});
            h.link.helpLink=h;
            insert(h.bottom,h.link,h.bottom.children.length);
        }
        const label=h.linkText||h.linkHref;
        h.link.text=h.linkHref?'<a href='+h.linkHref+'>'+label+'</a>':label;
        h.link.focusable=!!h.linkHref;
    }
    function setupHelp(e,children){
        e.classes.add(box);
        const raw=e.raw;
        const top=part(e,'VisualElement',box+'__top-container');
        const label=part(top,'Label',box+'__label',{text:e.text});
        const bottom=part(e,'VisualElement',box+'__bottom-container');
        const icon=part(null,'VisualElement',box+'__icon');
        const badge=part(icon,'Label',box+'__glyph',{ignore:true,fontSize:14});
        const h=e.help={top,label,bottom,icon,badge,messageType:raw.messageType||0,
            buttonText:raw.buttonText||'',linkText:raw.linkText||'',linkHref:raw.linkHref||''};
        top.helpHead=bottom.helpFoot=icon.helpIcon=h;
        status(e);
        action(h,h.buttonText);
        hyperlink(h);
        e.children.push(...children);
    }
    function helpLayout(e,w,h){
        if(e.help){
            const r=e.help,space=spacing(e,'padding',w);
            const x=space[0],y=space[1],width=Math.max(0,w-x-space[2]),height=Math.max(0,h-y-space[3]);
            const depth=r.bottom.children.length?Math.min(height*.5,32):0;
            r.top.slot=[x,y,width,height-depth];
            r.bottom.slot=[x,y+height-depth,width,depth];
        }else if(e.helpHead){
            const {icon,label}=e.helpHead;
            const n=icon.parent?Math.min(w,h,20):0,left=n?Math.min(w,n+6):0;
            if(n)icon.slot=[0,(h-n)/2,n,n];
            label.slot=[left,0,w-left,h];
        }else if(e.helpFoot){
            const {button,link}=e.helpFoot;
            const n=button?Math.min(link?w*.5:w,size(button.style.width,w,Math.max(58,button.text.length*8+20))):0;
            if(button)button.slot=[0,0,n,h];
            if(link)link.slot=[n,0,w-n,h];
        }else if(e.helpIcon)e.helpIcon.badge.slot=[0,0,w,h];
    }
    function setup(e,children){
        if(e.kind==='HelpBox')setupHelp(e,children);else setupSplit(e,children);
    }
    function construct(e,a){
        if(e.split&&a.length){
            e.split.fixedPaneIndex=a[0];
            e.split.fixedPaneInitialDimension=a[1];
            e.split.orientation=a[2];
            configure(e);
        }else if(e.help&&a.length){
            e.help.label.text=e.text=a[0]??'';
            e.help.messageType=a[1]||0;
            status(e);
        }
    }
    function layout(e,w,h){
        if(e.split)divide(e,w,h);
        else if(e.splitOwner)arrange(e,w,h);
        else if(e.divider){
            const r=e.divider.split;
            r.line.slot=r.orientation?[0,h*.5-1,w,2]:[w*.5-1,0,2,h];
        }else if(e.help||e.helpHead||e.helpFoot||e.helpIcon)helpLayout(e,w,h);
    }
    function call(e,name,a){
        const h=e.help,r=e.split;
        const k=name.slice(4);
        if(h){
            if(name==='add_onButtonClicked'||name==='remove_onButtonClicked'){
                if(!h.button&&name==='add_onButtonClicked')action(h,'Action Button');
                if(h.button){
                    const c=h.button.clickable;
                    c.clicked=S.combine(c.clicked,a,name==='remove_onButtonClicked');
                }
                return;
            }
            if(name.startsWith('get_'))return k==='text'?h.label.text:h[k];
            if(name.startsWith('set_')){
                if(k==='text'){
                    if(h.label.text===a)return;
                    h.label.text=e.text=a??'';
                }else{
                    if(h[k]===a)return;
                    h[k]=a;
                    if(k==='messageType')status(e);
                    if(k==='buttonText')action(h,a);
                    if(k==='linkText'||k==='linkHref')hyperlink(h);
                }
                return changed(e,k);
            }
        }
        if(r){
            switch(name){
                case 'get_contentContainer':return e.content;
                case 'get_fixedPane':return parts(e)[0];
                case 'get_flexedPane':return parts(e)[1];
                case 'CollapseChild':if(a===0||a===1)collapse(e,a);return;
                case 'UnCollapse':if(r.collapsed!==-1)collapse(e,-1);return;
            }
            if(name.startsWith('get_'))return r[k];
            if(name.startsWith('set_')){
                if(r[k]===a)return;
                if(k==='orientation'&&r.inset!=null)r.inset=0;
                r[k]=a;
                configure(e);
                return changed(e,k);
            }
        }
        throw S.exception('Unknown pane control operation '+name,'System.NotSupportedException');
    }
    return {handles,setup,construct,layout,pointer,call,collapse};
}
