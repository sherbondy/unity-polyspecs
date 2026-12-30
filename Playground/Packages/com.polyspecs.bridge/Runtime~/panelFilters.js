// The C# structs (including bounds, equality, value copying and parameter
// validation) run from the installed UI Toolkit assembly. The renderer reads
// a compact immutable snapshot of the stack, in author order.
function polyPanelFilters(M,S,{dirty}){
    const {color}=M;
    const value=(type,fields)=>({$type:'UIElements.'+type,$struct:true,...fields});
    const resolve=v=>v==null||v.$asset===true?v:S.decode(v);
    const definitions=new Map();
    function definition(kind){
        const record=S.doc?.panelFilterDefs?.[kind];
        if(!record)return null;
        if(!definitions.has(kind)){
            definitions.set(kind,{$type:'UIElements.FilterFunctionDefinition',$asset:true,
                m_FilterName:record[0],m_Parameters:record[1].map(([name,interpolation,initial])=>
                    value('FilterParameterDeclaration',{m_Name:name,m_InterpolationDefaultValue:parameter(interpolation),
                        defaultValue:parameter(initial)})),m_Passes:[]});
        }
        return definitions.get(kind);
    }
    // USS retains the authored unit for round trips, but floatValue is
    // normalized. Inline FilterParameter values are already in these units.
    function dimension(n,unit){
        const f=Math.fround;
        switch(unit){
            case 2:return f(n*f(.01)); // %
            case 4:return f(n*f(.001)); // ms
            case 5:return f(n*f(Math.PI/180)); // deg
            case 6:return f(f(n*f(Math.PI))/200); // grad
            case 8:return f(n*f(Math.PI))*2; // turn
            default:return n;
        }
    }
    function parse(key,tokens){
        if(tokens.length===1&&(tokens[0][0]===1||tokens[0][0]===7)&&
            ['none','initial','unset'].includes(tokens[0][1]))return {[key]:[]};
        const stack=[];
        for(const [tag,id,items] of tokens){
            if(tag!==10||!(id>=5&&id<=14)||!Array.isArray(items))return;
            const kind=id-4,input=[];
            let definition=null;
            for(const [token,v,u] of items){
                if(token===11)continue;
                if(kind===1&&!definition){
                    if(token!==6||!(definition=resolve(v)))return;
                }else if(input.length>=4)return;
                else if(token===4||token===7&&Array.isArray(u))input.push([1,token===4?v:u,0]);
                else if((token===2||token===3)&&Number.isFinite(v))input.push([0,token===3?dimension(v,u):v,token===3?u:0]);
                else return;
            }
            if(kind===1&&!definition)return;
            const args=S.doc?.panelFilterDefs?.[kind]?.[1];
            // Only style-sheet construction reconciles the argument list.
            // A C# caller may build an incomplete FilterFunction explicitly.
            const reconciled=args?args.map(([,neutral,initial],i)=>
                input[i]?.[0]===neutral[0]?input[i]:initial):input;
            stack.push([kind,reconciled,definition]);
        }
        return {[key]:stack};
    }
    function setup(e,raw){
        for(const k of ['filter','backdropFilter']){
            const inline=raw[k+'Inline'];
            if(inline!=null)e.style[k]=inline;
        }
    }
    function parameter([kind,v,unit=0]){
        return value('FilterParameter',{m_Type:kind,m_Unit:unit,m_FloatValue:kind?0:v,
            m_ColorValue:kind?color(...v):color(0,0,0,0)});
    }
    function unpack([type,inputs,definition=null]){
        const slots=value('Layout.FixedBuffer4`1<UnityEngine.UIElements.FilterParameter>',{});
        for(let i=0;i<inputs.length;i++)slots['__'+i]=parameter(inputs[i]);
        return value('FilterFunction',{m_Type:type,m_ParameterCount:inputs.length,
            m_CustomDefinition:resolve(definition),m_Parameters:slots});
    }
    function pack(row){
        const args=[];
        for(let i=0;i<row.m_ParameterCount;i++){
            const item=row.m_Parameters['__'+i],c=item.m_ColorValue;
            args.push([item.m_Type,item.m_Type?[c.r,c.g,c.b,c.a]:item.m_FloatValue,item.m_Unit||0]);
        }
        return [row.m_Type,args,row.m_CustomDefinition??null];
    }
    function stack(e,k){
        const inline=e.style[k];
        if(inline!=null)return inline.keyword?[]:inline;
        return e.skin&&!e.raw.inline?.includes(k)?[]:e.raw[k]??[];
    }
    function style(e,k,resolved,get,a){
        if(!get){
            const keyword=a?.keyword??0;
            if(keyword===1)delete e.style[k];
            else if(keyword)e.style[k]={keyword};
            else e.style[k]=(a?.value||[]).map(pack);
            dirty(e,k);
            return;
        }
        if(resolved)return stack(e,k).map(unpack);
        const inline=S.own(e.style,k)?e.style[k]:null,keyword=inline==null?1:inline.keyword||0;
        return {$struct:true,$style:true,$type:'UIElements.StyleList`1',keyword,
            value:keyword?null:inline.map(unpack)};
    }
    // Each isolated subtree is a single composite in its parent's paint
    // order. A backdrop reads only earlier UI in that same isolation group.
    // No camera feed or physical-world surface is bound to the stack.
    const candidates=new Set();
    function place(e){
        if(stack(e,'filter').length||stack(e,'backdropFilter').length)candidates.add(e);
        else candidates.delete(e);
    }
    function forget(e){candidates.delete(e)}
    const number=(args,i,fallback)=>args[i]?.[0]===0?args[i][1]:fallback;
    const rgba=(args,i,fallback)=>args[i]?.[0]===1?args[i][1]:fallback;
    const identity=()=>[[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
    const weight=[.2126,.7152,.0722];
    const sepia=[[.393,.769,.189],[.349,.686,.168],[.272,.534,.131]];
    // Alpha is stored premultiplied in render targets. In the matrices
    // the final column is therefore multiplied by coverage, never by one.
    function transform(type,args){
        const m=identity(),v=number(args,0,1);
        const t=M.clamp(v);
        switch(type){
            case 2:{
                const c=rgba(args,0,[1,1,1,1]);
                for(let i=0;i<3;i++)m[i][i]=c[i]*c[3];
                m[3][3]=c[3];break;
            }
            case 3:for(let i=0;i<4;i++)m[i][i]=t;break;
            case 4:for(let i=0;i<3;i++){m[i][i]=1-2*t;m[i][3]=t}break;
            case 5:case 6:
                for(let i=0;i<3;i++)for(let j=0;j<3;j++)
                    m[i][j]=(i===j?1-t:0)+t*(type===5?weight[j]:sepia[i][j]);
                break;
            case 8:{
                const factor=Math.max(0,v);
                for(let i=0;i<3;i++){m[i][i]=factor;m[i][3]=.5*(1-factor)}
                break;
            }
            case 9:{
                const c=Math.cos(v),s=Math.sin(v);
                const axis=[[-.213,-.715,.928],[.143,.140,-.283],[-.787,.715,.072]];
                const axisWeight=[.213,.715,.072];
                for(let i=0;i<3;i++)for(let j=0;j<3;j++)
                    m[i][j]=(i===j?c:0)+(1-c)*axisWeight[j]+s*axis[i][j];
                break;
            }
        }
        return m;
    }
    function multiply(a,b){
        return a.map(row=>row.map((_,j)=>row[0]*b[0][j]+row[1]*b[1][j]+row[2]*b[2][j]+row[3]*b[3][j]));
    }
    function uniform(value,width,fallback){
        if(value==null)return fallback;
        if(width===1&&typeof value==='number')return [value,0,0,0];
        if(value.r!==undefined)return [value.r,value.g,value.b,value.a];
        if(value.x!==undefined)return [value.x,value.y,value.z??0,value.w??0];
        if(Array.isArray(value))return [value[0]??0,value[1]??0,value[2]??0,value[3]??0];
        throw S.exception('Invalid UI filter uniform');
    }
    function customPasses(out,definition,inputs){
        if(!definition)throw S.exception('Missing custom UI filter definition');
        for(const pass of definition.m_Passes||[]){
            if(!pass)continue;
            const material=pass.m_Material;
            const index=pass.m_PassIndex??0,id=material?.id??material?.$skyKey;
            const code=S.doc?.panelKernels?.[id]?.[index];
            if(!code)throw S.exception('No exported UI filter pass '+index+' for '+(material?.name||definition.name||'material'));
            const [slot,fields]=code;
            const values=fields.map(([name,width,fallback])=>uniform(material.values?.['@'+name],width,fallback));
            // Bind at draw time. The material and its serialized bindings
            // can be shared by controls with different inline parameters.
            // Unity 6.7's default filter writer pairs the two arrays by
            // position. The serialized index is still visible to scripts.
            const bindings=pass.m_ParameterBindings||[];
            for(let pos=0;pos<bindings.length&&pos<inputs.length;pos++){
                const binding=bindings[pos];
                const i=fields.findIndex(([name])=>name===binding.m_Name);
                if(i<0)throw S.exception('Missing UI filter uniform '+binding.m_Name);
                const row=inputs[pos];
                if(row&&row[0]===(fields[i][1]===1?0:1))values[i]=uniform(row[1],fields[i][1],values[i]);
            }
            if(values.some(value=>value.length!==4||!value.every(Number.isFinite)))throw S.exception('Non-finite UI filter input');
            out.push({custom:slot,values});
        }
    }
    function operations(stack){
        const out=[];
        let matrix=null;
        const flush=()=>{if(matrix){out.push({matrix});matrix=null}};
        for(const [type,inputs,definition] of stack){
            if(!type)continue;
            if(type===7||type===10){
                const radius=Math.max(0,number(inputs,type===7?0:2,0));
                if(!radius&&type===7)continue;
                flush();
                if(radius)out.push({horizontal:true,radius});
                const tail={radius};
                if(type===10){
                    tail.ink=rgba(inputs,3,[0,0,0,1]);
                    tail.offset=[number(inputs,0,0),number(inputs,1,0)];
                }
                out.push(tail);
            }else if(type===1){
                flush();
                customPasses(out,resolve(definition),inputs);
            }else{
                const m=transform(type,inputs);
                matrix=matrix?multiply(m,matrix):m;
                // Keep the clamp between passes that can overshoot the
                // representable range and those that bring it back in.
                if(type===6||type===8||type===9)flush();
            }
        }
        flush();
        return out;
    }
    function plan(){
        if(!candidates.size)return null;
        const hosts=new Map(),groups=new Map(),jobs=[],ordered=[];
        for(const e of candidates){
            if(!e.node||!e.panel){forget(e);continue}
            if(e.panel.shown&&e.panel.draw&&e.node.on&&S.active(e.node)&&e.bounds?.width>0&&e.bounds.height>0)
                ordered.push(e);
        }
        ordered.sort((a,b)=>a.node.order-b.node.order);
        for(const e of ordered){
            const panel=e.panel,order=e.node.order;
            let root=groups.get(panel);
            if(!root){
                root={panel,items:[],backdrops:[]};
                groups.set(panel,root);
            }
            let parent=null;
            for(let p=e.parent;p&&!parent;p=p.parent)parent=hosts.get(p);
            parent=parent||root;
            const front=operations(stack(e,'filter')),back=operations(stack(e,'backdropFilter'));
            const scope=front.length?{panel,e,order,items:[],backdrops:[],steps:front,to:parent}:null;
            if(back.length){
                // The filtered backdrop is painted immediately below this
                // element. Its own filter isolates only the foreground.
                const read={panel,e,order:order-1,steps:back,to:parent,behind:true};
                parent.backdrops.push(read);
                parent.items.push(read);
            }
            if(scope){
                hosts.set(e,scope);
                parent.items.push(scope);
            }
        }
        function finish(group){
            for(const item of group.items){
                if(!item.behind)finish(item);
                jobs.push(item);
            }
        }
        for(const root of groups.values())finish(root);
        if(!jobs.length)return null;
        function group(n){
            for(let p=n;p;p=S.map[p.parent]){
                if(p.element){
                    const root=groups.get(p.element.panel);
                    if(!root)return null;
                    for(let e=p.element;e;e=e.parent){
                        const host=hosts.get(e);
                        if(host)return host;
                    }
                    return root;
                }
                if(p.raw?.panelProxy)return null;
            }
            return null;
        }
        return {jobs,group};
    }
    // Project the element's local rectangle into UV coordinates on the
    // panel. The inverse affine map also handles scaled or rotated controls.
    function crop(job){
        const {panel,e}=job,w=e.bounds.width,h=e.bounds.height;
        function point(u,v){
            return S.project(e.node,S.project(panel.draw,M.v((u-.5)*panel.width,(v-.5)*panel.height,0)),true);
        }
        const p=point(0,0),a=point(1,0),b=point(0,1);
        return [[(a.x-p.x)/w,(b.x-p.x)/w,.5+p.x/w,0],[(a.y-p.y)/h,(b.y-p.y)/h,.5+p.y/h,0]];
    }
    // Each pass has its own render target. Use the same input UVs as
    // Unity's sub-rectangle, including when a group is rotated or clipped
    // at a panel edge. Pixel bounds are outward-rounded exactly once.
    function region(job,w,h){
        const {panel,e}=job;
        let x0=w,x1=0,y0=h,y1=0;
        function extend(item){
            const dx=item.bounds.width*.5,dy=item.bounds.height*.5;
            for(const x of [-dx,dx])for(const y of [-dy,dy]){
                const p=S.project(panel.draw,S.project(item.node,M.v(x,y,0)),true);
                const px=(.5+p.x/panel.width)*w,py=(.5+p.y/panel.height)*h;
                x0=Math.min(x0,px);x1=Math.max(x1,px);
                y0=Math.min(y0,py);y1=Math.max(y1,py);
            }
            if(job.behind||item.raw?.clip)return;
            for(const child of item.children||[]){
                if(child.node?.on&&child.bounds?.width>0&&child.bounds.height>0&&S.active(child.node))extend(child);
            }
        }
        extend(e);
        x0=Math.max(0,Math.min(w-1,Math.floor(x0+1e-6)));
        y0=Math.max(0,Math.min(h-1,Math.floor(y0+1e-6)));
        x1=Math.max(x0+1,Math.min(w,Math.ceil(x1-1e-6)));
        y1=Math.max(y0+1,Math.min(h,Math.ceil(y1-1e-6)));
        return [x0/w,y0/h,(x1-x0)/w,(y1-y0)/h];
    }
    return {pack,unpack,definition,stack,style,setup,parse,place,forget,operations,plan,crop,region};
}
