// Input System's public JSON format is different from JsonUtility's
// serialization of the asset. Accept named maps and the flat action list.
// Keep original bindings in declaration order even after runtime overrides.
function polyActionJson(S,h,B,setup,processors){
    const kinds=['Value','Button','PassThrough'];
    const text=x=>typeof x==='string'?x:'';
    const lower=x=>text(x).toLowerCase();
    const key=x=>lower(x).replace(/^\{([^{}]+)\}$/,'$1');
    const fail=(type,msg)=>{throw S.exception(msg,'System.'+type+'Exception')};
    const list=x=>Array.isArray(x)?x:[];
    function parse(json){
        if(json==null||json==='')fail('ArgumentNull','Input Action JSON is required.');
        let obj;
        try{obj=JSON.parse(json)}
        catch(_){fail('Argument','Invalid Input Action JSON.')}
        if(!obj||Array.isArray(obj)||typeof obj!=='object')fail('Argument','Expected an Input Action object.');
        return obj;
    }
    function kind(a){
        if(!a.type){
            if(a.passThrough)return 2;
            return !a.initialStateCheck&&['Button','Key'].includes(a.expectedControlLayout||a.expectedControlType)?1:0;
        }
        const n=kinds.findIndex(t=>lower(t)===lower(a.type).trim());
        if(n!==-1)return n;
        if(/^[0-2]$/.test(a.type))return +a.type;
        fail('Argument','Unknown InputActionType '+a.type);
    }
    // Input System schema 1 migrated the processor list on each action.
    // Versionless action assets encode enum ordinals. A private field, an
    // unregistered processor or an explicit version 1 must keep its number.
    function primitive(v){
        if(v==null)return 'true';
        if(!v)return '';
        if(/^(true|false)$/i.test(v))return v.toLowerCase();
        if(/^[-+]?\d+$/.test(v)){
            const digits=v.replace(/^[-+]?0*/,'')||'0';
            return v[0]==='-'&&digits!=='0'?'-'+digits:digits;
        }
        const n=Number(v);
        if(!Number.isFinite(n)){
            if(/^[-+]?Infinity$/.test(v))return String(n);
            fail('NotImplemented','Expected a number or boolean processor parameter.');
        }
        if(!n)return '0';
        const round=Number(n.toPrecision(15));
        if(Math.abs(round)<1e-4||Math.abs(round)>=1e15)
            return round.toExponential().replace(/e([+-])(\d+)$/,(_,s,e)=>'E'+s+e.padStart(2,'0'));
        return String(round);
    }
    function migrate(raw){
        const result=[];
        let at=0;
        while(at<raw.length){
            while(at<raw.length&&/[\s,;]/.test(raw[at]))at++;
            if(at===raw.length)break;
            const start=at;
            while(at<raw.length&&!/[\s(,;]/.test(raw[at]))at++;
            const name=raw.slice(start,at);
            if(!name)fail('Argument','Expected a processor name.');
            while(at<raw.length&&/\s/.test(raw[at]))at++;
            const fields=processors?.parameters(name);
            const args=[];
            if(raw[at]==='('){
                const close=raw.indexOf(')',at+1);
                if(close===-1)fail('Argument','Unclosed processor parameters.');
                for(const arg of raw.slice(at+1,close).split(',')){
                    if(!arg.trim())continue;
                    const i=arg.indexOf('='),id=(i<0?arg:arg.slice(0,i)).trim();
                    let v=primitive(i<0?null:arg.slice(i+1).trim());
                    const field=fields?.[lower(id)];
                    if(field&&field[0]===id&&field[2]&&/^\d+$/.test(v)&&+v<field[2].length){
                        v=field[2][+v];
                        if(v<-2147483648||v>2147483647)fail('Overflow','Processor enum exceeds Int32.');
                    }
                    args.push(id+'='+v);
                }
                at=close+1;
            }
            result.push(args.length?name+'('+args.join(',')+')':name);
        }
        return result.join(';');
    }
    function read(obj,asAsset){
        const legacy=asAsset&&S.doc.actionJson&&!(obj.version>=1);
        const maps=[],byName=new Map();
        let count=0;
        function getMap(name,guid){
            const id=lower(name);
            let m=byName.get(id);
            if(!m){
                m=setup.map(name);
                if(guid)m.guid=key(guid);
                m.order=[];m.unassigned=[];
                byName.set(id,m);maps.push(m);
            }
            return m;
        }
        // Build descriptors first. A failing LoadFromJson must leave the
        // installed asset and any independently enabled maps untouched.
        function addBinding(m,b,action){
            const name=text(b.name),path=text(b.path);
            const row={id:key(b.id)||B.id(),noId:!b.id,action:action?.name||text(b.action),
                groups:text(b.groups)||null,name:name||null,processors:text(b.processors)||null,interaction:text(b.interactions)||null};
            if(b.isComposite)row.composite=path;
            else row.path=path;
            if(b.isPartOfComposite)row.part=name;
            m.order.push(row.id);
            if(action)action.bindings.push(row);
            else m.unassigned.push(row);
        }
        function add(m,a,name){
            if(!name)fail('InvalidOperation','An action needs a name.');
            if(++count>4096)fail('InvalidOperation','Too many Input Actions.');
            const type=kind(a),raw=text(a.processors);
            const x={type:'action',kind:type,name,map:m,bindings:[],guid:key(a.id)||B.id(),noId:!a.id,
                expected:text(a.expectedControlLayout)||text(a.expectedControlType)||null,
                processors:(legacy?migrate(raw):raw)||null,interaction:text(a.interactions)||null,
                priority:S.doc.actionJson>=2?Math.min(65535,Math.max(0,a.priority|0)):0,wantsInitialStateCheck:type===0||!!a.initialStateCheck};
            m.actions.push(x);
            for(const b of list(a.bindings))addBinding(m,b||{},x);
        }
        if(!asAsset)for(const a of list(obj.actions)){
            const name=text(a?.name),i=name.indexOf('/');
            add(getMap(i<0?null:name.slice(0,i)),a,name.slice(i+1));
        }
        for(const row of list(obj.maps)){
            if(!text(row?.name))fail('InvalidOperation','An action map needs a name.');
            const m=getMap(row.name,row.id);
            for(const a of list(row.actions))add(m,a,text(a?.name));
            for(const b of list(row.bindings))addBinding(m,b||{},null);
        }
        for(const m of maps){
            const names=new Map();
            for(const a of m.actions){
                if(!names.has(lower(a.name)))names.set(lower(a.name),a);
                names.set(a.guid,a);
            }
            const missing=[];
            for(const b of m.unassigned){
                const a=names.get(key(b.action));
                if(a)a.bindings.push(b);
                else missing.push(b);
            }
            m.unassigned=missing;
            for(const a of m.actions)h.create(a,true);
        }
        return maps;
    }
    function load(x,json){
        const data=parse(json);
        const schemes=list(data.controlSchemes).map(s=>({
            name:text(s?.name)||null,bindingGroup:text(s?.bindingGroup)||null,
            requirements:list(s?.devices).map(r=>({controlPath:text(r?.devicePath)||null,isOptional:!!r?.isOptional,isOR:!!r?.isOR}))
        }));
        const maps=read(data,true);
        for(const map of maps)map.asset=x;
        x.name=text(data.name);
        x.maps=maps;
        x.schemes=schemes;
        h.dirty();
    }
    function writeMap(m){
        if(!m)fail('ArgumentNull','An action map is required.');
        const actions=m.actions.map(a=>({name:text(a.name),type:kinds[a.kind],id:a.noId?'':text(a.guid),
            expectedControlType:text(a.expected),processors:text(a.processors),interactions:text(a.interaction),
            initialStateCheck:a.kind===0||!!a.wantsInitialStateCheck}));
        if(S.doc.actionJson>=2)for(let i=0;i<actions.length;i++)actions[i].priority=m.actions[i].priority||0;
        const bindings=B.entries(m,true).map(({binding:b})=>{
            const v=B.view(b);
            return {name:text(v.name),id:b.noId?'':text(b.id),path:text(v.path),interactions:text(v.interactions),
                processors:text(v.processors),groups:text(v.groups),action:text(v.action),
                isComposite:v.isComposite,isPartOfComposite:v.isPartOfComposite};
        });
        return {name:text(m.name),id:text(m.guid),actions,bindings};
    }
    function save(x){
        const maps=x.maps.map(writeMap);
        const controlSchemes=(x.schemes||[]).map(s=>({name:text(s.name),bindingGroup:text(s.bindingGroup),
            devices:s.requirements.map(r=>({devicePath:text(r.controlPath),isOptional:!!r.isOptional,isOR:!!r.isOR}))}));
        const version=S.doc.actionJson?{version:maps.length||controlSchemes.length?1:0}:{};
        return JSON.stringify({...version,name:text(x.name),maps,controlSchemes},null,4);
    }
    function call(type,name,x,a){
        if(name==='LoadFromJson')return load(x,a);
        if(type==='InputSystem.InputActionAsset'){
            if(name==='ToJson')return save(x);
            const result=setup.asset();
            load(result,a);
            return result;
        }
        if(name==='FromJson')return read(parse(a),false);
        if(!x&&a==null)fail('ArgumentNull','Expected action maps.');
        const maps=x?[x]:Array.isArray(a)?a:S.collections.items(a);
        return JSON.stringify({maps:maps.map(writeMap)},null,4);
    }
    return {call};
}
