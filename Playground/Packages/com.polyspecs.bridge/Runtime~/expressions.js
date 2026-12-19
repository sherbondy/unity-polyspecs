// Retain field-selector expressions as typed metadata. No source strings,
// eval, player assemblies or generated functions are needed on the Lens.
function polyExpressions(S){
    const prefix='System.Linq.Expressions.';
    const fail=(s,t='ArgumentException')=>{throw S.exception(s,'System.'+t)};
    const need=(arg,name)=>arg??fail(name,'ArgumentNullException');
    const node=(name,kind,type,properties)=>({$type:prefix+name,kind,type,...properties});
    function accepts(type,actual){
        return type===actual||type==='System.Object'||S.matches({$type:actual},type);
    }
    function access(expr,owner,value){
        let f=need(value,'field');
        if(typeof f==='string'){
            if(!owner)owner=need(expr,'expression').type;
            const get=visibility=>S.call('System.Type','GetField',owner,[value,(expr?4:8)|65|visibility]);
            f=get(16)||get(32);
        }
        if(!f||f.$type!=='System.Reflection.FieldInfo')fail('Field does not exist');
        if(f.flags&8){
            if(expr)fail('A static field needs a null instance');
        }else if(!expr||!accepts(f.owner,expr.type))fail('Incompatible field receiver');
        return node('MemberExpression',23,f.fieldType,{expression:expr,member:f});
    }
    function lambda(signature,args){
        const body=need(args[0],'body');
        let name=null,tailCall=0,parameters=[];
        for(let i=1;i<args.length;i++){
            const p=args[i];
            switch(signature.signature[i]){
                case 'System.Boolean':tailCall=+!!p;break;
                case 'System.String':name=p;break;
                default:parameters=p==null?[]:Array.isArray(p)?p.slice():S.collections.items(p).slice();break;
            }
        }
        if(parameters.length!==signature.parameters.length||new Set(parameters).size!==parameters.length)
            fail('Lambda parameter count or identity mismatch');
        for(const [i,p] of parameters.entries())
            if(need(p,'parameter').kind!==38||!accepts(p.type,signature.parameters[i]))
                fail('Lambda parameter type mismatch');
        if(signature.result!=='System.Void'&&!accepts(signature.result,body.type))
            fail('Lambda result type mismatch');
        return node('Expression`1',18,signature.delegate,{body,parameters,name,tailCall,result:signature.result});
    }
    return function(name,x,args,generic){
        const [a,b,c]=args;
        switch(name){
            case 'Parameter':case 'Variable':
                if(need(a,'type')==='System.Void'||name==='Variable'&&a.endsWith('&'))fail('Invalid parameter type');
                return node('ParameterExpression',38,a.replace(/&$/,''),{name:b??null,byRef:+a.endsWith('&')});
            case 'Field':return args.length===3?access(a,need(b,'type'),c):access(a,null,b);
            case 'Lambda':return lambda(generic,args);
            case 'Constant':{
                const type=args.length===1?(a==null?'System.Object':S.boxes.name(a)):need(b,'type');
                if(type==='System.Void'||a!=null&&!S.matches(a,type))fail('Constant type mismatch');
                return node('ConstantExpression',9,type,{value:a});
            }
            case 'Default':return node('DefaultExpression',51,need(a,'type'));
            case 'Convert':case 'ConvertChecked':{
                need(a,'expression');need(b,'type');
                if(c!=null)fail('User-defined expression conversions are not retained','NotSupportedException');
                if(a.type==='System.Void'||b==='System.Void')fail('Invalid conversion','InvalidOperationException');
                return node('UnaryExpression',name==='Convert'?10:11,b,{operand:a});
            }
            case 'get_Value':return x.value;
            case 'get_NodeType':return x.kind;
            case 'get_Type':return x.type;
            case 'get_CanReduce':return 0;
            case 'get_Name':return x.name;
            case 'get_IsByRef':return x.byRef;
            case 'get_Expression':return x.expression;
            case 'get_Member':return x.member;
            case 'get_Operand':return x.operand;
            case 'get_Method':return null;
            case 'get_IsLifted':return +[x.type,x.operand.type].some(t=>t.startsWith('System.Nullable`1'));
            case 'get_IsLiftedToNull':return +x.type.startsWith('System.Nullable`1');
            case 'get_Body':return x.body;
            case 'get_TailCall':return x.tailCall;
            case 'get_ReturnType':return x.result;
            case 'get_Parameters':return x.list||(x.list=S.collections.readOnly(x.parameters));
            default:fail('Unsupported expression operation '+name,'NotSupportedException');
        }
    };
}
