// Query the registration hierarchy exported by this Unity project. Layout
// names need not be managed type names. Comparisons ignore casing.
function polyInputLayouts(S){
    const rows=S.doc.inputLayouts.slice(),bases=new Map(),declared=new Map();
    for(const [name,parent] of rows){
        const key=name.toLowerCase();
        bases.set(key,parent||null);declared.set(key,name);
    }
    const title=name=>{
        if(!name)throw S.exception('A layout name is required.','System.ArgumentNullException');
        return name.toLowerCase();
    };
    const hierarchy=new Map();
    function basedOn(name,base,self=true){
        const k=title(name),p=title(base);
        if(k===p)return self;
        if(!bases.has(k))return false;
        let parents=hierarchy.get(k);
        if(!parents){
            parents=new Set();
            let next=bases.get(k);
            while(next){
                const key=next.toLowerCase();
                if(parents.has(key))break;
                parents.add(key);
                next=bases.get(key);
            }
            hierarchy.set(k,parents);
        }
        return parents.has(p);
    }
    function call(name,[a,b]){
        switch(name){
            case 'IsFirstLayoutBasedOnSecond':return +basedOn(a,b);
            case 'GetNameOfBaseLayout':return bases.get(title(a))||null;
            case 'ListLayouts':return rows.map(r=>r[0]);
            case 'ListLayoutsBasedOn':
                title(a);
                return rows.filter(r=>basedOn(r[0],a,false)).map(r=>r[0]);
        }
    }
    function gamepad(proposed){
        const candidate=typeof proposed==='string'&&proposed&&declared.get(proposed.toLowerCase());
        return candidate&&basedOn(candidate,'Gamepad')?candidate:'Gamepad';
    }
    const keys=new Map([['shareButton','select'],['optionsButton','start'],['L1','leftShoulder'],
        ['L2','leftTrigger'],['L3','leftStickPress'],['R1','rightShoulder'],['R2','rightTrigger'],['R3','rightStickPress']]);
    const dual='InputSystem.DualShock.';
    const isPad=type=>type===dual+'IDualShockHaptics'||type===dual+'DualShockGamepad';
    function padMatches(device,type){
        if(device?.device!=='gamepad'||!device.$device)return false;
        if(type==='InputSystem.Gamepad'||type==='InputSystem.Haptics.IHaptics'||type==='InputSystem.Haptics.IDualMotorRumble')return true;
        return isPad(type)&&basedOn(device.layout,'DualShockGamepad');
    }
    function register(name,base,remove=false){
        const k=title(name),i=rows.findIndex(r=>title(r[0])===k);
        if(!remove&&base&&(title(base)===k||basedOn(base,name)))
            throw S.exception('Cycle in input layout '+name+'.','System.InvalidOperationException');
        if(remove){
            if(i<0)return;
            rows.splice(i,1);bases.delete(k);declared.delete(k);
        }else{
            rows[i<0?rows.length:i]=[name,base||''];bases.set(k,base||null);declared.set(k,name);
        }
        hierarchy.clear();
    }
    return {call,basedOn,gamepad,isPad,padMatches,button:k=>keys.get(k),register,
        parent:name=>bases.get(title(name)),resolve:name=>declared.get(title(name))};
}
