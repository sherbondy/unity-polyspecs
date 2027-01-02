// Value types shared by the AR managers and subsystem queries.
// UInt64 values must survive both CLI arithmetic and the mixed-endian
// System.Guid byte layout without conversion through a JS double.
function polyARValues(M,S){
    const sub='XR.ARSubsystems.',ar='XR.ARFoundation.',ng='Unity.Collections.NativeArray`1';
    const track=sub+'TrackableId',saved=sub+'SerializableGuid',statusType=sub+'XRResultStatus',resultType=sub+'Result`1';
    const labels=['UnqualifiedSuccess','PlatformError','UnknownError','ProviderUninitialized','ProviderNotStarted',
        'ValidationFailure','Unsupported','NotFound','NotTracking','LimitReached'];
    const value=(type,fields)=>({$type:type,$struct:true,...fields});
    const status=(code=0,native=0)=>value(statusType,{statusCode:code,nativeStatusCode:native});
    const result=(code,payload)=>value(resultType,{status:typeof code==='number'?status(code):code,value:payload});
    const id=(subId1=0,subId2=0)=>value(track,{subId1,subId2});
    const guid=(low=0,high=0)=>value(saved,{low,high});
    const fail=(t,s)=>{throw S.exception(s,'System.'+t+'Exception')};
    const raw=x=>x?.$box?x.value:x;
    const word=(data,i)=>data[i]|data[i+1]<<8|data[i+2]<<16|data[i+3]<<24;
    function fromGuid(item){
        const data=S.guids.call('ToByteArray',item,[]);
        return guid(S.i64.make(word(data,0),word(data,4)),S.i64.make(word(data,8),word(data,12)));
    }
    const lo=n=>typeof n==='number'?n>>>0:n.lo;
    const hi=n=>typeof n==='number'?Math.floor(n/4294967296)|0:n.hi;
    function bytes(a,b){
        const data=[];
        for(const word of [lo(a),hi(a),lo(b),hi(b)])data.push(word&255,word>>>8&255,word>>>16&255,word>>>24);
        return data;
    }
    const compose=item=>S.guids.call('.ctor',null,[bytes(item.low,item.high)]);
    const exact=n=>S.i64.string(n,true,'X16');
    function format(x){
        if(S.ar?.records?.owns(x.$type))return S.ar.records.label(x);
        if(x.$type===track)return exact(x.subId1)+'-'+exact(x.subId2);
        if(x.$type===saved)return exact(x.low)+'-'+exact(x.high);
        if(x.$type===statusType){
            const code=x.statusCode;
            const name=code===1?'PlatformQualifiedSuccess':labels[-code]??String(code);
            return '('+name+(code===1||code===-1?', '+x.nativeStatusCode:'')+')';
        }
        if(x.value==null)fail('NullReference','Result has no value');
        return '{\n  status: '+format(x.status)+'\n  value: '+S.call('System.Object','ToString',x.value,[])+'\n}';
    }
    function parseId(s){
        if(s==null)fail('ArgumentNull','Missing trackable ID');
        if(typeof s!=='string'||!/^[0-9a-f]{16}-[0-9a-f]{16}$/i.test(s))fail('Format','Invalid trackable ID');
        const half=at=>S.i64.make(parseInt(s.slice(at+8,at+16),16),parseInt(s.slice(at,at+8),16));
        return id(half(0),half(17));
    }
    const identical=(a,b)=>lo(a)===lo(b)&&hi(a)===hi(b);
    const combine=(a,b)=>Math.imul(a,486187739)+b|0;
    const hash64=n=>lo(n)^hi(n);
    const owns=type=>type===track||type===saved||type===statusType||type===resultType||!!S.ar?.records?.owns(type);
    function equal(a,b){
        a=raw(a);b=raw(b);
        if(!a||!b)return false;
        if(a.$type===resultType&&b.$type===statusType)return a.status.statusCode<0&&equal(a.status,b);
        if(a.$type!==b.$type)return false;
        if(S.ar?.records?.owns(a.$type))return S.ar.records.equal(a,b);
        switch(a.$type){
            case saved:return identical(a.low,b.low)&&identical(a.high,b.high);
            case track:return identical(a.subId1,b.subId1)&&identical(a.subId2,b.subId2);
            case statusType:return a.statusCode===b.statusCode&&a.nativeStatusCode===b.nativeStatusCode;
            case resultType:return equal(a.status,b.status)&&S.boxes.equal(a.value,b.value);
        }
        return false;
    }
    function hash(item){
        const a=raw(item);
        if(S.ar?.records?.owns(a.$type))return S.ar.records.hash(a);
        if(a.$type===track)return combine(hash64(a.subId1),hash64(a.subId2));
        if(a.$type===saved)return combine(hash64(a.low),hash64(a.high));
        if(a.$type===statusType)return combine(a.statusCode,a.nativeStatusCode);
        return combine(hash(a.status),S.boxes.hash(a.value));
    }
    function array(data,allocator,zero,stride){
        const a=S.buffers.make(ng,data.length,allocator,zero,stride);
        for(let i=0;i<data.length;i++)S.buffers.put(a,i,data[i]);
        return a;
    }
    function zero(type,arg){
        if(S.ar?.camera?.handles(type))return S.ar.camera.zero(type);
        if(S.ar?.records?.handles(type))return S.ar.records.initial(type);
        if(S.ar?.images?.handles(type))return S.ar.images.zero(type)??null;
        if(type===track)return id();
        if(type===saved)return guid();
        if(type===statusType)return status();
        if(type===resultType)return result(0,arg?S.zero(arg):null);
        if(type===ar+'ARRaycastHit')return value(type,{transform:null,hit:zero(sub+'XRRaycastHit'),distance:0,trackable:null});
        if(type===ar+'ARSaveOrLoadAnchorResult'||type===sub+'XREraseAnchorResult')
            return value(type,{resultStatus:status(),savedAnchorGuid:guid(),anchor:null});
        if(type===sub+'XRRaycastHit')return value(type,{trackableId:id(),distance:0,
            hitType:0,pose:{position:M.v(),rotation:M.q(0,0,0,0)}});
        return value(type,{});
    }
    function call(type,name,target,args,generic,param){
        const x=S.get(target),[a,b]=args;
        function write(v){if(target?.$ref)S.write(target,v);return v}
        if(S.ar?.records?.handles(type))return S.ar.records.call(type,name,target,args,generic);
        if(name==='Equals')return +equal(x,a);
        if(name==='op_Equality')return +equal(a,b);
        if(name==='op_Inequality')return +!equal(a,b);
        if(name==='GetHashCode')return hash(x);
        if(name==='ToString')return type===saved&&args.length?S.guids.format(compose(x),a):format(x);
        if(type===sub+'GuidUtil'&&name==='Compose')return compose(guid(a,b));
        if(type===sub+'PlaneAlignmentExtensions')return +(name==='IsVertical'?a===200:a===100||a===101);
        if(type===track){
            switch(name){
                case '.ctor':return write(args.length===1?parseId(a):id(a,b));
                case 'get_invalidId':return id();
                case 'get_subId1':return x.subId1;
                case 'get_subId2':return x.subId2;
                case 'set_subId1':x.subId1=a;return;
                case 'set_subId2':x.subId2=a;return;
                case 'op_Implicit':return id(a.low,a.high);
            }
        }
        if(type===saved){
            switch(name){
                case '.ctor':return write(args.length===1?fromGuid(a):guid(a,b));
                case 'get_guid':return compose(x);
                case 'get_empty':return guid();
                case 'op_Implicit':return guid(a.subId1,a.subId2);
                case 'AsByteNativeArray':return array(bytes(x.low,x.high),a,0,1);
            }
        }
        if(type===statusType){
            switch(name){
                case '.ctor':return write(args.length===2?status(a,b):
                    param==='System.Boolean'?status(a?0:-2):
                    param==='System.Int32'?status(Math.sign(a),a):status(a));
                case 'op_Implicit':return a?.$type===statusType?+(a.statusCode>=0):status(a?0:-2);
                case 'get_unqualifiedSuccess':return status();
                case 'get_statusCode':return x.statusCode;
                case 'get_nativeStatusCode':return x.nativeStatusCode;
                case 'IsSuccess':return +(x.statusCode>=0);
                case 'IsError':return +(x.statusCode<0);
                case 'HasNativeStatusCode':return +(Math.abs(x.statusCode)===1);
                case 'IsUnqualifiedSuccess':return +(x.statusCode===0);
                case 'CompareTo':return Math.sign(x.nativeStatusCode-a.nativeStatusCode)||Math.sign(x.statusCode-a.statusCode);
            }
        }
        if(type===resultType){
            if(name==='.ctor')return write(args.length===1?result(0,a):result(a,b));
            if(name==='get_status')return M.copy(x.status);
            if(name==='get_value')return M.copy(x.value);
        }
        throw Error(type+'.'+name);
    }
    return {sub,ar,track,saved,statusType,resultType,value,status,result,id,guid,fromGuid,compose,parseId,
        format,equal,hash,array,zero,owns,call};
}
