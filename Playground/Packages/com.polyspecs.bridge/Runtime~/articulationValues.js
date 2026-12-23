// Unity exposes three scalar slots by value. A copy of a reduced space
// must not share writable storage with the articulation or another copy.
function polyArticulationValue(type,a=[]){
    const x={$type:type,$struct:true};
    if(type==='ArticulationReducedSpace')return {...x,dofCount:a.length,0:a[0]??0,1:a[1]??0,2:a[2]??0};
    if(type==='ArticulationJacobian')return {...x,rows:0,columns:0,elements:null};
    return {...x,lowerLimit:0,upperLimit:0,stiffness:0,damping:0,forceLimit:0,target:0,targetVelocity:0,driveType:0};
}
function polyArticulationMember(S,type,name,target,args){
    if(name==='.ctor'){
        const value=polyArticulationValue(type,args);
        if(target?.$ref)S.write(target,value);
        return value;
    }
    const x=S.get(target),[i,j,a]=args;
    if(name.endsWith('_Item')){
        const get=name==='get_Item';
        if(type==='ArticulationReducedSpace'){
            if(!(i>=0&&i<Math.min(3,x.dofCount)))throw S.exception('Invalid reduced coordinate','System.IndexOutOfRangeException');
            if(get)return x[i];
            x[i]=j;
        }else{
            if(!(i>=0&&i<x.rows&&j>=0&&j<x.columns))
                throw S.exception('Index outside Jacobian dimensions','System.IndexOutOfRangeException');
            const k=i*x.columns+j;
            if(!x.elements)S.nullCall();
            if(k<0||k>=x.elements.length)throw S.exception('Invalid Jacobian index','System.ArgumentOutOfRangeException');
            if(get)return x.elements[k];
            x.elements[k]=a;x.elements.$version=(x.elements.$version||0)+1;
        }
    }else if(name.startsWith('get_'))return x[name.slice(4)];
    else x[name.slice(4)]=i;
    if(target?.$ref)S.write(target,x);
}
