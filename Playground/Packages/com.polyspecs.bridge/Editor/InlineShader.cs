using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        sealed partial class Stage
        {
            // Inline Custom Function math is parsed, never pasted into a Lens.
            // Ports, declarations and temporaries receive fresh names. Includes,
            // loops, macros, references to global state and unknown ops fail at
            // export, before the generated program can reach the shader compiler.
            sealed partial class InlineMath
            {
                Stage stage;
                readonly Dictionary<string,Term> locals=new Dictionary<string,Term>(StringComparer.Ordinal);
                readonly Dictionary<int,Expr> outputs=new Dictionary<int,Expr>();
                // Shader Graph preview symbols are always absent in a player.
                // Limit preprocessing to these symbols and simple boolean
                // tests. An unknown condition must keep the graph diagnostic.
                static string PlayerBody(string body)
                {
                    if(body.Length>16384)throw Error("function size");
                    if(!body.Contains("#"))return body;
                    var text=new System.Text.StringBuilder();
                    bool open=false,emit=true,alternate=false;
                    foreach(var raw in body.Split('\n')){
                        string line=raw.Trim();
                        if(!line.StartsWith("#",StringComparison.Ordinal)){
                            if(emit)text.AppendLine(raw);
                            continue;
                        }
                        var words=line.Substring(1).Trim().Split(new[]{' ','\t'},2,StringSplitOptions.RemoveEmptyEntries);
                        if(words.Length==1&&words[0]=="else"&&open&&!alternate){
                            emit=!emit;alternate=true;continue;
                        }
                        if(words.Length==1&&words[0]=="endif"&&open){
                            emit=true;open=false;alternate=false;continue;
                        }
                        if(open||words.Length!=2||words[0] is not ("if" or "ifdef" or "ifndef"))
                            throw Error("unsupported preprocessor directive");
                        string condition=words[1].Replace(" ","").Replace("\t","");
                        if(words[0]!="if")condition=(words[0]=="ifndef"?"!":"")+"defined("+condition+")";
                        bool Term(string token)
                        {
                            bool negate=token.StartsWith("!",StringComparison.Ordinal);
                            string name=negate?token.Substring(1):token;
                            if(name is not ("defined(SHADERGRAPH_PREVIEW)" or "defined(SHADERGRAPH_PREVIEW_MAIN)"))
                                throw Error("conditional compilation needs player defines");
                            return negate;
                        }
                        open=true;
                        emit=false;
                        foreach(var group in condition.Split(new[]{"||"},StringSplitOptions.None)){
                            bool all=true;
                            foreach(var term in group.Split(new[]{"&&"},StringSplitOptions.None))all&=Term(term);
                            emit|=all;
                        }
                    }
                    if(open)throw Error("unterminated preview directive");
                    return text.ToString();
                }
                readonly string source;
                readonly Expr stopped;
                HashSet<string> assigned=new HashSet<string>();
                int position,budget=2048,nesting;
                string token;
                static Exception Error(string why)=>Gap("inline shader math: "+why);
                static bool Letter(char c)=>c=='_'||(c>='a'&&c<='z')||(c>='A'&&c<='Z');
                static bool Digit(char c)=>c>='0'&&c<='9';
                static bool Name(string s)=>!string.IsNullOrEmpty(s)&&s.Length<=128&&Letter(s[0])&&s.All(c=>Letter(c)||Digit(c));
                char Here=>position<source.Length?source[position]:'\0';
                char Next=>position+1<source.Length?source[position+1]:'\0';

                static int Number(JObject obj,string field,string where)
                {
                    var token=obj?[field];
                    if(token?.Type!=JTokenType.Integer||
                        !int.TryParse(token.ToString(),NumberStyles.Integer,CultureInfo.InvariantCulture,out int n))
                        throw Error(where+" needs an integer "+field);
                    return n;
                }

                internal InlineMath(Stage owner,Context c,JObject node)
                {
                    stage=owner;
                    if(!(node["m_Slots"] is JArray slots)||slots.Count==0)throw Error("missing ports");
                    var ids=new HashSet<int>();
                    var ports=new List<JObject>();
                    for(int i=0;i<slots.Count;i++){
                        string where="port "+(i+1);
                        if(!(slots[i] is JObject link)||link["m_Id"]?.Type!=JTokenType.String)
                            throw Error(where+" has no reference");
                        JObject p;
                        try{p=c.source.Follow(link);}
                        catch(KeyNotFoundException){throw Error(where+" has an unresolved reference");}
                        int id=Number(p,"m_Id",where),direction=Number(p,"m_SlotType",where);
                        if(!ids.Add(id))throw Error(where+" duplicates id "+id);
                        if(direction!=0&&direction!=1)throw Error(where+" must be an input or output");
                        ports.Add(p);
                    }
                    // Keep serialized order within each group for HLSL argument matching.
                    var pins=ports.OrderBy(p=>(int)p["m_SlotType"]).ToArray();
                    string[] aliases=null;
                    int slot=0,sourceType=Number(node,"m_SourceType","custom function");
                    if(sourceType==0){
                        var library=ShaderFunctions.Read((string)node["m_FunctionSource"]);
                        source=ShaderFunctions.Body(library,(string)node["m_FunctionName"],(int?)node["m_Precision"]??0,
                            pins.Select(p=>Dimension(Kind(p))*((int)p["m_SlotType"]==0?1:-1)).ToArray(),out aliases);
                    }else if(sourceType==1)source=PlayerBody((string)node["m_FunctionBody"]??"");
                    else throw Error("unknown custom function source");
                    if(source.Length==0||source.Length>16384)throw Error("function size");
                    foreach(var pin in pins){
                        int id=(int)pin["m_Id"],width=Dimension(Kind(pin));
                        string name=aliases?[slot++]??(string)pin["m_ShaderOutputName"]??(string)pin["m_DisplayName"];
                        if(!Name(name)||locals.ContainsKey(name)||width<1||width>4)throw Error("port");
                        bool input=(int)pin["m_SlotType"]==0;
                        var v=input?stage.Input(c,node,id).Cast(width):new Expr("0.0").Cast(width);
                        var register=stage.Temp(v);
                        locals.Add(name,register);
                        if(input)assigned.Add(register.code);else outputs.Add(id,register);
                    }
                    if(outputs.Count==0)throw Error("missing output");
                    stopped=stage.Temp(new Expr("0.0"));
                    Advance();
                    Block(true);
                    CheckOutputs();
                }
                internal void Publish(Context c,JObject node)
                {
                    foreach(var pair in outputs)c.registers[Key(Id(node),pair.Key)]=pair.Value;
                }
                void CheckOutputs()
                {
                    if(outputs.Values.Any(v=>!assigned.Contains(v.code)))throw Error("output may be unassigned");
                }
                void Advance()
                {
                    if(--budget<0)throw Error("token limit");
                    for(;;){
                        while(char.IsWhiteSpace(Here))position++;
                        if(Here!='/'||(Next!='/'&&Next!='*'))break;
                        if(Next=='/'){
                            while(position<source.Length&&Here!='\r'&&Here!='\n')position++;
                        }else{
                            int end=source.IndexOf("*/",position+2,StringComparison.Ordinal);
                            if(end<0)throw Error("unterminated comment");
                            position=end+2;
                        }
                    }
                    if(position==source.Length){token="";return;}
                    int start=position;
                    if(Here=='$'&&source.Substring(position).StartsWith("$precision",StringComparison.Ordinal))position++;
                    if(Letter(Here)){
                        while(Letter(Here)||Digit(Here))position++;
                    }else if(Here=='0'&&(Next=='x'||Next=='X')){
                        position+=2;
                        int digits=position;
                        while(Digit(Here)||(Here>='A'&&Here<='F')||(Here>='a'&&Here<='f'))position++;
                        if(digits==position)throw Error("hexadecimal digit");
                        if(Here=='u'||Here=='U')position++;
                    }else if(Digit(Here)||Here=='.'&&Digit(Next)){
                        while(Digit(Here))position++;
                        if(Here=='.'){position++;while(Digit(Here))position++;}
                        if(Here=='e'||Here=='E'){
                            position++;
                            if(Here=='-'||Here=='+')position++;
                            if(!Digit(Here))throw Error("exponent");
                            while(Digit(Here))position++;
                        }
                        if(Here=='f'||Here=='F'||Here=='h'||Here=='H'||Here=='U'||Here=='u')position++;
                    }else{
                        char first=Here;position++;
                        if(Here==first&&(first=='<'||first=='>')){
                            position++;
                            if(Here=='=')position++;
                        }else if(Here=='='&&"<>=!+-*/&^|%".Contains(first)||Here==first&&(first=='&'||first=='|'))position++;
                    }
                    if(position-start>128)throw Error("token length");
                    token=source.Substring(start,position-start);
                }
                string Read(){string word=token;Advance();return word;}
                bool Take(string word){if(word!=token)return false;Advance();return true;}
                void Require(string word){if(!Take(word))throw Error("expected "+word);}
                static int Width(string word)
                {
                    foreach(string t in new[]{"float","half","fixed","$precision","int","uint"}){
                        if(word==t)return 1;
                        if(word.Length==t.Length+1&&word.StartsWith(t,StringComparison.Ordinal)&&word.Last()>='1'&&word.Last()<='4')
                            return word.Last()-'0';
                    }
                    return 0;
                }
                // The receiver is sampled in the fragment being shaded. No
                // arbitrary UV offset, cascade or baked shadow-mask lookup
                // can be expressed by a Lens Shadow Sample node.
                readonly Dictionary<string,bool> lights=new Dictionary<string,bool>(StringComparer.Ordinal);
                readonly HashSet<string> coordinates=new HashSet<string>(StringComparer.Ordinal);
                // Shader Graph ports are floats, including numeric booleans.
                // Keep 32-bit intermediates typed until they reach such a port.
                // In particular a float cannot represent every uint bit pattern.
                enum Family { Real, Integer, Unsigned }
                static Family Group(string type)=>type.StartsWith("uint",StringComparison.Ordinal)?Family.Unsigned:
                    type.StartsWith("int",StringComparison.Ordinal)?Family.Integer:Family.Real;
                static Family Promote(Family a,Family b)=>a==Family.Real||b==Family.Real?Family.Real:
                    a==Family.Unsigned||b==Family.Unsigned?Family.Unsigned:Family.Integer;
                static string NativeType(int n,Family kind)=>kind==Family.Integer?(n==1?"int":"ivec"+n):
                    kind==Family.Unsigned?(n==1?"uint":"uvec"+n):Type(n);
                readonly struct Term
                {
                    internal readonly Expr value;
                    internal readonly Family kind;
                    internal Term(Expr value,Family kind=Family.Real){this.value=value;this.kind=kind;}
                    internal int width=>value.width;
                    internal string code=>value.code;
                    internal string As(int n,Family target)
                    {
                        if(n<1||n>4||width<1||width>4)throw Error("numeric width");
                        if(n==width&&target==kind)return code;
                        string x=width>n?value.As(n):code;
                        if(width==1||width>=n)return width>n&&target==kind?x:NativeType(n,target)+"("+x+")";
                        throw Error("widening a vector requires explicit components");
                    }
                    internal Expr Real()=>kind==Family.Real?value:new Expr(As(width,Family.Real),width);
                    internal string Truth(){
                        if(width!=1)throw Error("vector condition");
                        string zero=kind==Family.Real?"0.0":kind==Family.Unsigned?"0u":"0";
                        return "("+code+" != "+zero+")";
                    }
                    public static implicit operator Term(Expr x)=>new Term(x);
                }
                static Term LiteralTerm(string word)
                {
                    bool hex=word.StartsWith("0x",StringComparison.OrdinalIgnoreCase);
                    bool suffix=word.EndsWith("u",StringComparison.OrdinalIgnoreCase);
                    if(hex||suffix||word.All(Digit)){
                        string digits=word.Substring(hex?2:0,word.Length-(hex?2:0)-(suffix?1:0));
                        if(!uint.TryParse(digits,hex?NumberStyles.AllowHexSpecifier:NumberStyles.None,
                            CultureInfo.InvariantCulture,out var literal))throw Error("integer literal");
                        bool unsigned=suffix||literal>int.MaxValue;
                        return new Term(new Expr(literal.ToString(CultureInfo.InvariantCulture)+(unsigned?"u":"")),
                            unsigned?Family.Unsigned:Family.Integer);
                    }
                    if(double.TryParse(word.TrimEnd('f','F','h','H'),NumberStyles.Float,CultureInfo.InvariantCulture,out var number))
                        return new Expr(Scalar(number));
                    throw Error("unknown value");
                }
                static Term ConvertTo(int n,Family type,List<Term> args)
                {
                    if(args.Count==1)return new Term(new Expr(args[0].As(n,type),n),type);
                    if(args.Count==0||args.Sum(a=>a.width)!=n)throw Error("constructor width");
                    return new Term(new Expr(NativeType(n,type)+"("+string.Join(",",args.Select(a=>a.As(a.width,type)))+")",n),type);
                }
                Term Channel(Term x,string name)
                {
                    if(name.Length<1||name.Length>4||name.Any(c=>"xyzwrgba".IndexOf(c)<0||
                        "xyzwrgba".IndexOf(c)%4>=x.width))throw Error("swizzle channel");
                    var mask=new string(name.Select(c=>"xyzw"["xyzwrgba".IndexOf(c)%4]).ToArray());
                    string code=x.width==1?x.As(mask.Length,x.kind):"("+x.code+")."+mask;
                    return new Term(new Expr(code,mask.Length),x.kind);
                }
                Term Local(int n,Family type)
                {
                    if(type==Family.Real)return stage.Temp(new Expr("0.0").Cast(n));
                    string t=NativeType(n,type);
                    var x=new Expr(t+"(0)",n);
                    return new Term(stage.Declare(x,t),type);
                }
                readonly HashSet<string> constants=new HashSet<string>();
                // Evaluate the angle once before writing either output.
                // This matters when an output is also an input or a component
                // of a vector from which the angle was calculated.
                void SinCos()
                {
                    Require("(");
                    var angle=stage.Temp(Value().Real());
                    void Output(string function)
                    {
                        Require(",");
                        if(!locals.TryGetValue(Read(),out var target)||target.kind!=Family.Real)
                            throw Error("sincos output");
                        string mask=Take(".")?Read():null;
                        if((mask?.Length??target.width)!=angle.width)throw Error("sincos width");
                        Store(target,mask,"=",new Expr(function+"("+angle+")",angle.width));
                    }
                    Output("sin");
                    Output("cos");
                    Require(")");Require(";");
                }
                void Store(Term target,string mask,string op,Term rhs)
                {
                    if(constants.Contains(target.code))throw Error("constant assignment");
                    string left=target.code;
                    int width=target.width;
                    if(mask!=null){
                        var fields=Channel(target,mask);
                        if(target.width==1||mask.Select(c=>"xyzwrgba".IndexOf(c)%4).Distinct().Count()!=mask.Length)
                            throw Error("write mask");
                        left=fields.code;width=fields.width;
                    }
                    if(op!="="&&!assigned.Contains(target.code))throw Error("uninitialized assignment");
                    if((op=="&="||op=="^="||op=="|="||op=="%="||op=="<<="||op==">>=")&&
                        (target.kind==Family.Real||rhs.kind==Family.Real))throw Error("integral assignment");
                    // GLSL compound assignments have stricter implicit
                    // conversions. Promote first and narrow at the store.
                    if(op!="="){
                        rhs=Binary(new Term(new Expr(left,width),target.kind),op.Substring(0,op.Length-1),rhs);
                    }
                    stage.Emit("if ("+stopped+" < 0.5) { "+left+" = "+rhs.As(width,target.kind)+"; }");
                    if(mask==null)assigned.Add(target.code);
                    else{
                        foreach(char c in mask)assigned.Add(target.code+"."+("xyzwrgba".IndexOf(c)%4));
                        if(Enumerable.Range(0,target.width).All(i=>assigned.Contains(target.code+"."+i)))
                            assigned.Add(target.code);
                    }
                }
                void ShadowPosition()
                {
                    if(Take("TransformWorldToShadowCoord")){
                        Require("(");
                        if(Value().width!=3)throw Error("world position");
                        Require(")");
                    }else if(Take("GetShadowCoord")){
                        Require("(");Require("GetVertexPositionInputs");Require("(");
                        if(Value().width!=3)throw Error("object position");
                        Require(")");Require(")");
                    }else throw Error("use the current surface for shadow coordinates");
                }
                bool MainLight()
                {
                    if(stage.graph==null||!stage.graph.mesh)throw Error("main light requires a mesh");
                    Require("(");
                    if(Take(")"))return false;
                    if(coordinates.Contains(token))Advance();else ShadowPosition();
                    bool receive=true;
                    if(Take(",")){
                        if(!Take("true")){Require("false");receive=false;}
                        Require(",");
                        if(!Take("false")&&!Take("true"))throw Error("surface type");
                    }
                    Require(")");
                    return receive;
                }
                Expr LightField(bool shadows)
                {
                    Require(".");
                    switch(Read()){
                        case "direction":
                            stage.SunUniform("sunDirection");
                            return new Expr("(-sunDirectionInput.xyz)",3);
                        case "color":
                            stage.SunUniform("sunRadiance");
                            return new Expr("sunRadianceInput.rgb",3);
                        case "distanceAttenuation":
                            stage.SunUniform("sunRadiance");
                            return new Expr("sunRadianceInput.w");
                        case "shadowAttenuation":
                            if(!shadows)return new Expr("1.0");
                            if(stage.vert)throw Error("a shadow receiver needs a fragment");
                            stage.graph.shadowSample=true;
                            return new Expr("dot(shadowReceiver.rgb, vec3(0.2126, 0.7152, 0.0722))");
                        default:throw Error("unknown light field");
                    }
                }
                void Block(bool top=false,bool opened=false)
                {
                    if(++nesting>40)throw Error("nesting limit");
                    var declarations=new List<string>();
                    bool single=!top&&!opened&&!Take("{");
                    if(single&&(token.Length==0||token=="}"))throw Error("missing statement");
                    while(token.Length>0&&(top||token!="}")){
                        if(raster!=null&&SurfaceStatement()){
                            if(single)break;
                            continue;
                        }
                        if(Take("if")){
                            Require("(");var cond=Value();Require(")");
                            if(cond.width!=1)throw Error("vector condition");
                            var before=new HashSet<string>(assigned);
                            stage.Emit("if ("+stopped+" < 0.5 && "+cond.Truth()+") {");
                            Block();
                            var after=assigned;
                            assigned=before;
                            if(Take("else")){
                                stage.Emit("} else {");
                                Block();
                            }
                            stage.Emit("}");
                            assigned.IntersectWith(after);
                        }else if(Take("return")){
                            if(filter!=null){FilterReturn();break;}
                            if(raster!=null){SurfaceReturn();break;}
                            Require(";");CheckOutputs();
                            stage.Emit(stopped+" = 1.0;");
                        }else if(Take("sincos"))SinCos();
                        else if(Take("clip")){
                            if(stage.vert)throw Error("vertex clip");
                            Require("(");var arg=Value().Real();Require(")");Require(";");
                            string condition=arg.width==1?"("+arg+") < 0.0":"any(lessThan("+arg+","+Type(arg.width)+"(0.0)))";
                            stage.Emit("if ("+stopped+" < 0.5 && "+condition+") discard;");
                        }else{
                            bool constant=Take("const");
                            bool light=Take("Light");
                            int width=light?0:Width(token);
                            var family=Group(token);
                            if(width>0)Advance();
                            string id=Read();
                            if(!Name(id)||lights.ContainsKey(id)||coordinates.Contains(id))throw Error("identifier");
                            if(light){
                                if(raster!=null)throw Error("lighting in unlit pass");
                                if(locals.ContainsKey(id))throw Error("duplicate variable");
                                Require("=");Require("GetMainLight");lights[id]=MainLight();Require(";");
                                declarations.Add(id);
                                if(single)break;
                                continue;
                            }
                            do{
                                if(width>0){
                                    if(!Name(id)||lights.ContainsKey(id)||coordinates.Contains(id)||locals.ContainsKey(id))
                                        throw Error("invalid or duplicate local");
                                    if(raster!=null&&SurfaceAlias(id))throw Error("mesh input or output name reused");
                                    declarations.Add(id);
                                    locals[id]=Local(width,family);
                                }else if(!locals.ContainsKey(id)||constant)throw Error("unknown local");
                                var target=locals[id];
                                string mask=width==0&&Take(".")?Read():null;
                                if(width==0||token!=";"&&token!=","){
                                    string op=Read();
                                    if(op is not ("=" or "+=" or "-=" or "*=" or "/=" or "%=" or "^=" or "&=" or "|=" or "<<=" or ">>="))
                                        throw Error("assignment");
                                    if(width==4&&family==Family.Real&&op=="="&&(token=="TransformWorldToShadowCoord"||token=="GetShadowCoord")){
                                        ShadowPosition();coordinates.Add(id);
                                    }else Store(target,mask,op,Value());
                                }else if(constant)throw Error("missing constant initializer");
                                if(constant)constants.Add(target.code);
                                if(width==0||!Take(","))break;
                                id=Read();
                            }while(true);
                            Require(";");
                        }
                        if(single)break;
                    }
                    if(!top&&!single)Require("}");
                    foreach(string local in declarations){locals.Remove(local);lights.Remove(local);coordinates.Remove(local);}
                    nesting--;
                }
                static int Rank(string op)=>op switch {
                    "||"=>1,"&&"=>2,"|"=>3,"^"=>4,"&"=>5,"==" or "!="=>6,
                    "<" or ">" or "<=" or ">="=>7,"<<" or ">>"=>8,
                    "+" or "-"=>9,"*" or "/" or "%"=>10,_=>0
                };
                static Term Binary(Term x,string op,Term y)
                {
                    int rank=Rank(op);
                    if(rank==0)throw Error("binary operator");
                    if(rank<=2)return new Expr("("+x.Truth()+" "+op+" "+y.Truth()+" ? 1.0 : 0.0)");
                    var type=Promote(x.kind,y.kind);
                    if(rank==6||rank==7){
                        if(x.width!=1||y.width!=1)throw Error("vector comparison");
                        return new Expr("("+x.As(1,type)+" "+op+" "+y.As(1,type)+" ? 1.0 : 0.0)");
                    }
                    if(rank==8||rank<=5||op=="%"){
                        if(type==Family.Real)throw Error("integral operator");
                        if(rank==8)type=x.kind;
                    }
                    int width=Resolve(x.value,y.value);
                    return new Term(new Expr("("+x.As(width,type)+" "+op+" "+y.As(width,type)+")",width),type);
                }
                Term Value(int min=1)
                {
                    if(++nesting>40)throw Error("nesting limit");
                    Term x;
                    if(Take("(")){
                        int width=Width(token);
                        if(width>0){
                            var type=Group(Read());Require(")");
                            x=ConvertTo(width,type,new List<Term>{Value(11)});
                        }else{x=Value();Require(")");}
                    }else if(token=="-"||token=="~"){
                        string op=Read();
                        var y=Value(11);
                        if(op=="~"&&y.kind==Family.Real)throw Error("integral operator");
                        x=new Term(new Expr(op+"("+y.code+")",y.width),y.kind);
                    }else if(Take("+"))x=Value(11);
                    else if(Take("!"))x=new Expr("("+Value(11).Truth()+" ? 0.0 : 1.0)");
                    else{
                        string word=Read();
                        if(raster!=null&&MeshValue(word,out var meshValue))x=meshValue;
                        else if(filter!=null&&(word==pixelIn||word is ("tex2D" or "mul" or "GetFilterUVRect" or
                            "UIEGetFilterInputScaleOffset" or "UIEGetFilterInputUVRect" or "UIEClampToFilterSource")))
                            x=FilterInput(word);
                        else if(word=="GetMainLight")x=LightField(MainLight());
                        else if(lights.TryGetValue(word,out var shadows))x=LightField(shadows);
                        else if(Take("(")){
                            var args=new List<Term>();
                            if(token!=")")do{args.Add(Value());}while(Take(","));
                            Require(")");
                            int width=Width(word);
                            if(width>0)x=ConvertTo(width,Group(word),args);
                            else if((word=="min"||word=="max"||word=="clamp")&&args.All(a=>a.kind!=Family.Real)){
                                if(args.Count!=(word=="clamp"?3:2))throw Error("argument count");
                                int size=Resolve(args.Select(a=>a.value).ToArray());
                                var kind=args.Any(a=>a.kind==Family.Unsigned)?Family.Unsigned:Family.Integer;
                                x=new Term(new Expr(word+"("+string.Join(",",args.Select(a=>a.As(size,kind)))+")",size),kind);
                            }else if(word is "fwidth" or "ddx" or "ddy"){
                                if(stage.vert||args.Count!=1)throw Error("fragment derivative");
                                var value=stage.Result(args[0].Real());
                                x=new Expr(word=="fwidth"?"(abs(dFdx("+value+"))+abs(dFdy("+value+")))":
                                    (word=="ddx"?"dFdx(":"dFdy(")+value+")",value.width);
                            }else x=Call(word,args.Select(a=>a.Real()).ToArray());
                        }else if(locals.TryGetValue(word,out var variable)){
                            if(!assigned.Contains(variable.code))throw Error("uninitialized local");
                            x=variable;
                        }else if(word=="true"||word=="false")x=new Expr(word=="true"?"1.0":"0.0");
                        else x=LiteralTerm(word);
                    }
                    while(Take("."))x=Channel(x,Read());
                    while(Rank(token)>=min){
                        string op=Read();
                        x=Binary(x,op,Value(Rank(op)+1));
                    }
                    if(min==1&&Take("?")){
                        var yes=Value();Require(":");var no=Value();
                        int width=Resolve(yes.value,no.value);
                        var type=Promote(yes.kind,no.kind);
                        x=new Term(new Expr("("+x.Truth()+" ? "+yes.As(width,type)+" : "+no.As(width,type)+")",width),type);
                    }
                    nesting--;return x;
                }
                static Expr Call(string op,Expr[] args)
                {
                    if(args.Length==0||args.Length>4)throw Error("argument count");
                    int width=Resolve(args);
                    Expr Fn(string name,int count,int result=0){
                        if(args.Length!=count)throw Error("argument count");
                        return new Expr(name+"("+string.Join(",",args.Select(a=>a.As(width)))+")",result>0?result:width);
                    }
                    switch(op){
                        case "dot":case "distance":return Fn(op,2,1);
                        case "length":return Fn(op,1,1);
                        case "cross":if(width!=3)throw Error("cross width");return Fn(op,2);
                        case "sin":case "cos":case "tan":case "asin":case "acos":case "atan":
                        case "abs":case "sign":case "ceil":case "floor":case "normalize":
                        case "sqrt":case "exp":case "exp2":case "log":case "log2":
                        case "radians":case "degrees":return Fn(op,1);
                        case "saturate":if(args.Length!=1)throw Error("saturate");return new Expr("clamp("+args[0]+",0.0,1.0)",width);
                        case "round":if(args.Length!=1)throw Error("round");return RoundEven(args[0]);
                        case "rsqrt":return Fn("inversesqrt",1);
                        case "frac":return Fn("fract",1);
                        case "atan2":return Fn("atan",2);
                        case "min":case "max":case "pow":case "step":case "reflect":return Fn(op,2);
                        case "clamp":case "smoothstep":return Fn(op,3);
                        case "lerp":return Fn("mix",3);
                        default:throw Error("unsupported function");
                    }
                }
            }
            void SunUniform(string slot)
            {
                if(slot=="sunDirection")graph.mainLight=true;
                else graph.sunRadiance=true;
                var value=graph.inputs.FirstOrDefault(i=>i.slot==slot);
                if(value==null){
                    value=new PanelShader.Input{key=slot,kind="forward",slot=slot,width=4};
                    graph.inputs.Add(value);
                }
                if(vert)value.vertex=true;else value.pixel=true;
            }
            Expr Inline(Context c,JObject node,int port)
            {
                var fn=new InlineMath(this,c,node);
                fn.Publish(c,node);
                if(!c.registers.TryGetValue(Key(Id(node),port),out var result))throw Gap("inline shader output");
                return result;
            }
        }
    }
}
