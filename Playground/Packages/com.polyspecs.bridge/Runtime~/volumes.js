// POSIX names over three game volumes. These roots are virtual. A path
// produced by a script is never passed to an operating-system file API.
function polyVolumes(S){
    const fs=S.storage,home=fs.root,stream='/data/StreamingAssets';
    const roots=new Set(['/','/data',stream,home,'/cache']);
    if(S.fontEngine?.files?.size)roots.add('/data/Fonts');
    const io='IO.IOException',missing='IO.DirectoryNotFoundException',denied='UnauthorizedAccessException';
    const date='System.DateTime';
    const error=(message,type=io)=>{throw S.exception(message,'System.'+type)};
    const pathError=()=>error('Invalid game file path','ArgumentException');
    const persistent=p=>p.startsWith(home+'/');
    const parents=p=>p==='/'?null:p.slice(0,p.lastIndexOf('/'))||'/';
    const leaf=p=>p==='/'?p:p.slice(p.lastIndexOf('/')+1);
    const dot=p=>leaf(p).startsWith('.');
    const time=()=>S.civil?.call(date,'get_UtcNow',null,[]).ticks;
    const frozen=p=>p===stream||p.startsWith(stream+'/')||p==='/data/Fonts'||p.startsWith('/data/Fonts/');
    const userWrite=p=>{if(roots.has(p)||frozen(p))error('Read-only volume',denied);};
    let cwd=home;
    function text(path){
        if(path==null)error('Path cannot be null','ArgumentNullException');
        if(typeof path!=='string'||!path.trim()||path.includes('\0'))pathError();
        if(path.length>4096)error('Path too long','IO.PathTooLongException');
        return path;
    }
    function relative(path){
        text(path);
        return path.startsWith('/')?path:cwd+(cwd==='/'?'':'/')+path;
    }
    function full(path,keep=false){
        path=relative(path);
        const parts=[];
        for(const part of path.split('/')){
            if(!part||part==='.')continue;
            if(part==='..')parts.pop();
            else parts.push(part);
        }
        return '/'+parts.join('/')+(keep&&parts.length&&path.endsWith('/')?'/':'');
    }
    function valid(path){
        const p=full(path);
        if(!roots.has(p))fs.fileKey(p);
        return p;
    }
    function localFile(path){
        // A relative save is relative to the virtual working directory.
        // Raw File paths keep the same traversal guard as URL downloads.
        path=relative(path);
        fs.fileKey(path);
        return full(path);
    }
    let entries=new Map();
    const initial=(directory=false,at=time())=>({directory,ctime:at,mtime:at,atime:at,attributes:0});
    for(const root of roots)entries.set(root,initial(true));
    function infer(path,dir,source){
        if(!path||entries.has(path))return;
        const list=[];
        for(let p=parents(path);p&&!entries.has(p);p=parents(p))list.push(p);
        for(const p of list.reverse())entries.set(p,initial(true));
        entries.set(path,source||initial(dir));
    }
    function number(pair){
        if(pair==null)return undefined;
        if(!Array.isArray(pair)||pair.length!==2||!pair.every(Number.isInteger))error('Invalid game file timestamp');
        return S.i64.make(pair[0],pair[1]);
    }
    const pair=t=>t==null?null:[t?.$i64?t.lo:t>>>0,t?.$i64?t.hi:Math.floor(t/4294967296)];
    const known=fs.catalogue();
    if(known){
        let rows;
        try{rows=JSON.parse(known);}catch{error('Invalid file catalogue');}
        if(!Array.isArray(rows)||rows.length>16384)error('Invalid file catalogue');
        for(const row of rows){
            if(!Array.isArray(row)||row.length!==6)error('Invalid file record');
            const [p,d,a,c,m,r]=row;
            if(typeof p!=='string'||!persistent(p)||valid(p)!==p||!Number.isInteger(a))error('Invalid file record');
            entries.set(p,{directory:!!d,attributes:a,ctime:number(c),mtime:number(m),atime:number(r)});
        }
    }
    for(const path of fs.paths())infer(path,false);
    function save(){
        const rows=[];
        for(const [p,x] of entries){
            if(!persistent(p))continue;
            rows.push([p,+x.directory,x.attributes,pair(x.ctime),pair(x.mtime),pair(x.atime)]);
        }
        if(rows.length>16384)error('Too many game files');
        fs.catalogue(rows.length?JSON.stringify(rows):'');
    }
    function commit(paths,files,body){
        const old=entries;
        entries=new Map(old);
        try{
            return fs.transaction(files,raw=>{
                const value=body(raw);
                if(paths.some(persistent))save();
                return value;
            });
        }catch(e){entries=old;throw e;}
    }
    function exists(p,dir){
        return !!p&&entries.get(p)?.directory===dir;
    }
    function need(p,dir){
        if(!exists(p,dir)){
            if(!entries.has(parents(p))||dir)error('Directory not found',missing);
            error('File not found','IO.FileNotFoundException');
        }
        return entries.get(p);
    }
    function writable(path){
        userWrite(path);
        if(entries.get(path)?.attributes&1)error('Read-only file',denied);
    }
    function open(path,access){
        const p=localFile(path);
        if(exists(p,true))error('Expected a file',denied);
        if(access&2)writable(p);
    }
    function changed(p,replacement){
        const old=entries.get(p),at=time();
        if(replacement)entries.set(p,{...replacement});
        else if(old)entries.set(p,{...old,mtime:at});
        else entries.set(p,initial(false,at));
    }
    function file(name,args,raw){
        if(name==='Exists'){
            try{return +exists(localFile(args[0]),false);}catch{return 0;}
        }
        const p=localFile(args[0]);
        if(exists(p,true))error('Expected a file',denied);
        if(name==='ReadAllBytes'||name==='ReadAllText'){
            const meta=need(p,false);
            const value=raw(name,[p]);
            if(S.civil)entries.set(p,{...meta,atime:time()});
            return value;
        }
        if(name==='Delete'){
            writable(p);
            if(!entries.has(p))return;
            return commit([p],[p],base=>{base(name,[p]);entries.delete(p);});
        }
        const transfer=name==='Copy'||name==='Move';
        const dest=transfer?localFile(args[1]):p;
        writable(dest);
        need(parents(dest),true);
        if(exists(dest,true))error('Destination is a directory');
        if(transfer)need(p,false);
        if(name==='Move')writable(p);
        const paths=name==='Move'?[p,dest]:[dest];
        return commit(paths,paths,base=>{
            const result=base(name,transfer?[p,dest,args[2]]:[p,args[1]]);
            changed(dest,transfer?entries.get(p):null);
            if(name==='Move')entries.delete(p);
            return result;
        });
    }
    function attributes(path,meta){
        return (meta.attributes|(meta.directory?16:0)|(dot(path)?2:0)|(frozen(path)?1:0))||128;
    }
    function create(path){
        const p=valid(path);
        if(exists(p,true))return p;
        userWrite(p);
        const list=[];
        for(let dir=p;!exists(dir,true);dir=parents(dir)){
            if(!dir||entries.has(dir))error('Path is a file');
            list.push(dir);
        }
        commit([p],[],()=>{for(const dir of list.reverse())entries.set(dir,initial(true));});
        return p;
    }
    function descendants(p){
        const prefix=p==='/'?'/':p+'/';
        return Array.from(entries.keys()).filter(x=>x!==p&&x.startsWith(prefix));
    }
    function remove(p,recursive){
        userWrite(p);need(p,true);
        const items=descendants(p);
        if(items.length&&!recursive)error('Directory is not empty');
        const files=items.filter(x=>!entries.get(x).directory);
        for(const k of files)writable(k);
        S.fileStreams?.reserve(files);
        commit([p],files,raw=>{
            for(const item of files)raw('Delete',[item]);
            for(const item of items)entries.delete(item);
            entries.delete(p);
        });
    }
    function move(from,to){
        userWrite(from);userWrite(to);
        if(!entries.has(from))error('Missing directory',missing);
        if(exists(from,false))return fs.file('Move',[from,to]);
        if(entries.has(to)||to.startsWith(from+'/'))error('Invalid destination directory');
        need(parents(to),true);
        const items=[from,...descendants(from)],target=item=>to+item.slice(from.length);
        const files=items.filter(x=>!entries.get(x).directory);
        S.fileStreams?.reserve(files);
        commit([from,to],files.concat(files.map(target)),raw=>{
            for(const item of files)raw('Move',[item,target(item)]);
            for(const item of items){
                entries.set(target(item),entries.get(item));entries.delete(item);
            }
        });
    }
    function replace(source,dest,backup){
        const src=localFile(source),dst=localFile(dest),copy=backup==null?null:localFile(backup);
        need(src,false);need(dst,false);
        const paths=copy?[src,dst,copy]:[src,dst];
        if(new Set(paths).size!==paths.length)error('Replacement paths must be distinct');
        for(const p of paths){writable(p);need(parents(p),true);if(exists(p,true))error('Path is a directory');}
        S.fileStreams?.reserve(paths);
        commit(paths,paths,raw=>{
            if(copy){raw('Copy',[dst,copy,true]);entries.set(copy,entries.get(dst));}
            raw('Move',[src,dst,true]);entries.set(dst,entries.get(src));entries.delete(src);
        });
    }
    // Directory search accepts a filename pattern, never a JavaScript
    // regular expression. Match iteratively with bounded work.
    function wildcard(pattern,value,ignorant,win){
        if(win&&(!pattern||pattern==='*.*'))return true;
        if(ignorant){pattern=pattern.toUpperCase();value=value.toUpperCase();}
        let i=0,j=0,star=-1,mark=0,steps=0;
        while(j<value.length){
            if(++steps>1048576)error('Search pattern is too complex');
            if(pattern[i]==='*'){star=i++;mark=j;continue;}
            if(pattern[i]==='?'||pattern[i]===value[j]){i++;j++;continue;}
            if(star<0)return false;
            i=star+1;j=++mark;
        }
        while(pattern[i]==='*'||win&&pattern[i]==='?')i++;
        return i===pattern.length||win&&pattern.slice(i)==='.*';
    }
    function enumerate(start,pattern,options,method,fromInfo){
        let p=valid(start);
        need(p,true);
        if(pattern===undefined)pattern='*';
        if(pattern==null)error('Missing search pattern','ArgumentNullException');
        if(pattern.startsWith('/')||pattern.includes('\0'))pathError();
        const slash=pattern.lastIndexOf('/');
        if(slash>=0){
            start=start+'/'+pattern.slice(0,slash);
            p=valid(start);need(p,true);pattern=pattern.slice(slash+1);
        }
        if(typeof options==='number'&&options!==0&&options!==1)
            error('Invalid search option','ArgumentOutOfRangeException');
        if(options===null)error('Missing enumeration options','ArgumentNullException');
        const flag=(name,zero)=>options?.['<'+name+'>k__BackingField']??zero;
        const recurse=flag('RecurseSubdirectories',options===1),skip=flag('AttributesToSkip',0);
        const casing=flag('MatchCasing',0),match=flag('MatchType',1),special=flag('ReturnSpecialDirectories',0);
        if(casing<0||casing>2||match<0||match>1)error('Invalid search mode','ArgumentOutOfRangeException');
        const wantFiles=!method.endsWith('Directories'),wantFolders=!method.endsWith('Files');
        const out=[],pathPrefix=p==='/'?'/':p+'/',prefix=start.endsWith('/')?start:start+'/';
        const check=(n,path,dir,name)=>{
            if((dir?wantFolders:wantFiles)&&wildcard(pattern,n,casing===2,match===1))
                out.push(fromInfo?info(path,dir):prefix+name);
        };
        if(special){check('.',p,true,'.');check('..',parents(p)||p,true,'..');}
        for(const item of descendants(p)){
            const name=item.slice(pathPrefix.length);
            if(!recurse&&name.includes('/'))continue;
            const meta=entries.get(item);
            if(skip&attributes(item,meta))continue;
            let ignored=false;
            if(skip)for(let parent=parents(item);parent&&parent!==p;parent=parents(parent))
                if(skip&attributes(parent,entries.get(parent))){ignored=true;break;}
            if(!ignored)check(leaf(item),item,meta.directory,name);
        }
        return out;
    }
    function info(path,dir){
        const p=full(path);
        return {$type:dir?'System.IO.DirectoryInfo':'System.IO.FileInfo',path:p,original:path,
            directory:dir,toString(){return this.original;}};
    }
    function metadata(p,method,arg){
        const writing=method.startsWith('Set')||method.startsWith('set_');
        const key=method.replace(/^(?:get_|set_|Get|Set)/,'');
        let item=entries.get(p);
        if(!item&&(writing||key==='Attributes'||key==='IsReadOnly'||key==='Length'))
            error('File does not exist','IO.FileNotFoundException');
        if(key==='Length'){
            need(p,false);
            return fs.bytes(p).length;
        }
        const attr=key==='Attributes'||key==='IsReadOnly';
        if(!writing&&attr)return key==='Attributes'?attributes(p,item):attributes(p,item)&1;
        if(writing)userWrite(p);
        if(attr){
            const flags=key==='IsReadOnly'?(item.attributes&~1)|(arg?1:0):arg&~(16|128);
            return commit([p],[],()=>entries.set(p,{...item,attributes:flags}));
        }
        const kind=key.startsWith('Creation')?'ctime':key.startsWith('LastWrite')?'mtime':'atime';
        if(!S.civil)error('Missing time metadata');
        const utc=key.endsWith('Utc');
        if(writing){
            const stamp=utc?arg.ticks:S.civil.call(date,'ToUniversalTime',arg,[]).ticks;
            return commit([p],[],()=>entries.set(p,{...item,[kind]:stamp}));
        }
        const value=item?.[kind]!=null?{$type:date,$struct:true,ticks:item[kind],kind:1}:
            S.civil.call(date,'FromFileTimeUtc',null,[0]);
        return utc?value:S.civil.call(date,'ToLocalTime',value,[]);
    }
    function randomFile(){
        const bytes=S.guids.entropy(11),chars='abcdefghijklmnopqrstuvwxyz012345';
        let result='';
        for(let i=0;i<11;i++)result+=(i===8?'.':'')+chars[bytes[i]&31];
        return result;
    }
    function call(type,name,target,args){
        const x=S.get(target),[a,b,c]=args;
        if(type==='Path'){
            if(name==='GetRandomFileName')return randomFile();
            if(name==='InsecureGetFullPath')return full(a,true);
        }
        const dir=type==='Directory',instance=type.endsWith('Info');
        if(name==='.ctor')return info(a,type==='DirectoryInfo');
        if(name==='GetCurrentDirectory')return cwd;
        if(name==='GetLogicalDrives')return ['/'];
        if(name==='get_FullName'||name==='get_NormalizedPath')return x.path;
        if(name==='get_Name')return leaf(x.path);
        if(name==='get_Extension'){
            const part=leaf(x.path),at=part.lastIndexOf('.');
            return at<0?'':part.slice(at);
        }
        if(name==='ToString')return x.original;
        if(name==='get_DirectoryName')return parents(x.path);
        if(name==='get_Root')return info('/',true);
        if(name==='get_Directory'||name==='get_Parent'||name==='GetParent'){
            const p=parents(instance?x.path:full(a));
            return p?info(p,true):null;
        }
        if(name==='GetDirectoryRoot'){full(a);return '/';}
        if(name==='Refresh')return;
        if(name==='Exists'||name==='get_Exists'){
            try{return +exists(valid(instance?x.path:a),instance?x.directory:dir);}catch{return 0;}
        }
        const input=instance?x.path:a,p=valid(input);
        if(name==='SetCurrentDirectory'){need(p,true);cwd=p;return;}
        if(name.includes('Time')||name.endsWith('Attributes')||name.endsWith('_IsReadOnly')||name==='get_Length')
            return metadata(p,name,instance?a:b);
        if(name==='CreateDirectory')return info(create(p),true);
        if(name==='Create'){create(p);return;}
        if(name==='CreateSubdirectory'){
            if(text(a).startsWith('/'))pathError();
            const sub=valid(p+'/'+a);
            if(!sub.startsWith(p+'/'))error('Subdirectory outside the parent','ArgumentException');
            return info(create(sub),true);
        }
        if(name.startsWith('Enumerate')||/^Get(Directories|Files|FileSystem)/.test(name))
            return enumerate(input,instance?a:b,instance?b:c,name,instance);
        if(name==='Delete'){
            if(x?.directory||dir)return remove(p,instance?a:b);
            return fs.file('Delete',[p]);
        }
        if(name==='Replace'){
            const dst=instance?a:b,backup=instance?b:c;
            replace(p,dst,backup);
            if(instance)return info(dst,false);
            return;
        }
        if(name==='CopyTo'){fs.file('Copy',[p,a,b]);return info(a,false);}
        if(name==='Move')return move(p,valid(b));
        if(name==='MoveTo'){
            const next=valid(a);
            if(x.directory)move(p,next);else fs.file('Move',[p,next]);
            x.original=a;x.path=next;return;
        }
        error('Unsupported volume method '+type+'.'+name,'NotSupportedException');
    }
    return {relative,file,open,call};
}
