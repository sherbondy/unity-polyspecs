// Unity has two different multipart encoders. WWWForm writes MIME encoded
// parameter names and puts Content-Type first. IMultipartFormSection uses
// its own header order, default types and unquoted boundary parameter.
function polyWebForms(S,codec,urls){
    const fail=msg=>{throw S.exception(msg)};
    const urlType='application/x-www-form-urlencoded',binaryType='application/octet-stream';
    const fileType='Networking.MultipartFormFileSection';
    function boundary(){
        const chars='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
        return Array.from({length:40},()=>chars.charCodeAt(Math.floor(Math.random()*chars.length)));
    }
    function section(type,args,signature){
        const [a,b,c,d]=args;
        let sectionName=null,fileName=null,contentType=null,sectionData;
        if(type===fileType){
            if(args.length===4){sectionName=a;sectionData=b;fileName=c?.webName?d:c}
            else if(args.length===3){sectionData=a;fileName=c}
            else if(typeof b==='string'||signature==='System.String|System.String'){sectionData=a;fileName=b}
            else if(args.length===2){sectionData=b;fileName=a}
            else sectionData=a;
            if(typeof sectionData==='string'){
                const enc=c?.webName||b?.webName||'utf-8';
                sectionData=codec.encode(sectionData,enc);
                fileName=fileName||'file.txt';
                contentType='text/plain; charset='+enc;
            }else{
                fileName=fileName||'file.dat';
                contentType=d||binaryType;
            }
        }else{
            sectionName=args.length>1?a:null;
            sectionData=args.length>1?b:a;
            if(typeof sectionData==='string'){
                const enc=c?.webName||'utf-8',mime=args.length>3?d:args.length===3?c:'text/plain';
                sectionData=codec.encode(sectionData,enc);
                contentType=mime?mime+'; encoding='+enc:mime??null;
            }else contentType=c??null;
        }
        if(!sectionData?.length)fail('Cannot create a multipart form section without body data');
        return {$type:type,sectionName,fileName,contentType,sectionData};
    }
    function clean(value){
        if(value!=null&&/[\r\n\0]/.test(value))fail('Invalid multipart header');
        return value;
    }
    function mime(value){
        if(value==null||!/([^\x20-\x7e]|=\?)/.test(value))return value;
        let out='';
        for(const n of polyUtf8(value)){
            const c=String.fromCharCode(n);
            out+=c===' '?'_':n>=33&&n<=126&&!/[=?_]/.test(c)?c:'='+('0'+n.toString(16)).slice(-2).toUpperCase();
        }
        return '=?utf-8?Q?'+out+'?=';
    }
    const simple=dict=>polyUtf8(S.collections.items(dict).map(({Key,Value})=>
        urls.escape(Key,undefined,'%20')+'='+urls.escape(Value,undefined,'%20')).join('&'));
    function multipart(sections,bound,legacy=false){
        if(!sections?.length||!bound?.length)return null;
        const data=[];
        function add(bytes){for(let i=0;i<bytes.length;i++)data.push(bytes[i])}
        function divider(){add([13,10,45,45]);add(bound)}
        for(let part of sections){
            if(!part)fail('Multipart section is null');
            if(S.doc.types?.$multipart?.[part.$type]){
                const getters=S.doc.types.$multipart[part.$type],instance=part;
                part={};
                for(const key of Object.keys(getters))part[key]=S.run(getters[key],[instance]);
            }
            const name=clean(legacy?mime(part.sectionName):part.sectionName);
            const file=clean(legacy?mime(part.fileName):part.fileName);
            const type=clean(part.contentType);
            let disposition=(legacy?'Content-disposition':'Content-Disposition')+': form-data';
            if(name||legacy)disposition+='; name="'+(name??'')+'"';
            if(file)disposition+='; filename="'+file+'"';
            const ct=type?'Content-Type: '+type+'\r\n':'';
            divider();
            add(polyUtf8('\r\n'+(legacy?ct:'')+disposition+'\r\n'+(legacy?'':ct)+'\r\n'));
            if(!part.sectionData)fail('Missing multipart section bytes');
            add(part.sectionData);
        }
        divider();add([45,45,13,10]);return data;
    }
    function legacy(x){
        return x.binary?multipart(x.sections,x.boundary,true):
            polyUtf8(x.sections.map(p=>urls.escape(p.sectionName,undefined,'%20')+'='+urls.escape(p.sectionData,undefined,'%20')).join('&'));
    }
    const content=x=>x.binary?'multipart/form-data; boundary="'+codec.decode(x.boundary)+'"':urlType;
    function dict(entries,insensitive=false){
        const type='System.Collections.Generic.Dictionary'+String.fromCharCode(96)+'2';
        const result=S.collections.call(type,'.ctor',null,[]);
        if(insensitive)result.$ignoreCase=true;
        for(const [key,value] of entries)S.collections.call(type,'set_Item',result,[key,value]);
        return result;
    }
    function call(type,name,x,args,signature){
        const [a,b,c,d]=args;
        if(type!=='WWWForm'){
            if(name==='.ctor')return section(type,args,signature);
            const prop=name.slice(4),get=S.doc.types?.$multipart?.[x.$type]?.[prop];
            return get!=null?S.run(get,[x]):x[prop];
        }
        switch(name){
            case '.ctor':return {$type:type,sections:[],boundary:boundary(),binary:false};
            case 'AddField':{
                const enc=c?.webName||'utf-8';
                x.sections.push({sectionName:a,sectionData:codec.encode(String(b),enc),fileName:null,
                    contentType:'text/plain; charset="'+enc+'"'});
                return;
            }
            case 'AddBinaryData':{
                if(b==null)fail('Expected binary form data');
                const png=b.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
                x.binary=true;
                x.sections.push({sectionName:a,sectionData:b,fileName:c??a+(png?'.png':'.dat'),
                    contentType:d??(png?'image/png':binaryType)});
                return;
            }
            case 'get_data':return legacy(x);
            case 'get_headers':return dict([['Content-Type',content(x)]]);
        }
        fail('Unsupported form operation');
    }
    function post(args,signature){
        const [,body,param]=args,kind=signature?.split('|')[1]||'';
        if(kind==='WWWForm'||body?.$type==='WWWForm')
            return body?{data:legacy(body),header:content(body)}:{};
        if(kind.endsWith('Dictionary'+String.fromCharCode(96)+'2')||body?.map&&typeof body.map!=='function')
            return body?{data:simple(body),contentType:urlType}:{};
        if(Array.isArray(body)||kind.includes('Generic.List')){
            const bound=args.length===3?param:boundary();
            if(!body?.length)return {};
            if(!bound?.length)fail('Expected multipart boundary');
            return {data:multipart(body,bound),contentType:'multipart/form-data; boundary='+clean(codec.decode(bound))};
        }
        if(args.length===3)return body?{data:polyUtf8(body),contentType:param}:{header:param};
        return body?{data:polyUtf8(urls.escape(body,undefined,'%20')),contentType:urlType}:{};
    }
    return {call,dict,simple,boundary,multipart,post};
}
