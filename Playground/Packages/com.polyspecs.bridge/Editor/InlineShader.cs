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
            sealed class InlineMath
            {
                readonly Stage stage;
                readonly Dictionary<string,Expr> locals=new Dictionary<string,Expr>(StringComparer.Ordinal);
                readonly Dictionary<int,Expr> outputs=new Dictionary<int,Expr>();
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
                    }else if(sourceType==1)source=(string)node["m_FunctionBody"]??"";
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
                    }else if(Digit(Here)||Here=='.'&&Digit(Next)){
                        while(Digit(Here))position++;
                        if(Here=='.'){position++;while(Digit(Here))position++;}
                        if(Here=='e'||Here=='E'){
                            position++;
                            if(Here=='-'||Here=='+')position++;
                            if(!Digit(Here))throw Error("exponent");
                            while(Digit(Here))position++;
                        }
                        if(Here=='f'||Here=='F'||Here=='h'||Here=='H')position++;
                    }else{
                        char first=Here;position++;
                        if(Here=='='&&"<>=!+-*/".Contains(first)||Here==first&&(first=='&'||first=='|'))position++;
                    }
                    if(position-start>128)throw Error("token length");
                    token=source.Substring(start,position-start);
                }
                string Read(){string word=token;Advance();return word;}
                bool Take(string word){if(word!=token)return false;Advance();return true;}
                void Require(string word){if(!Take(word))throw Error("expected "+word);}
                static int Width(string word)
                {
                    foreach(string t in new[]{"float","half","$precision"}){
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
                    if(!stage.graph.mesh)throw Error("main light requires a mesh");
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
                void Block(bool top=false)
                {
                    if(++nesting>40)throw Error("nesting limit");
                    var declarations=new List<string>();
                    bool single=!top&&!Take("{");
                    if(single&&(token.Length==0||token=="}"))throw Error("missing statement");
                    while(token.Length>0&&(top||token!="}")){
                        if(Take("if")){
                            Require("(");var cond=Value();Require(")");
                            if(cond.width!=1)throw Error("vector condition");
                            var before=new HashSet<string>(assigned);
                            stage.Emit("if ("+stopped+" < 0.5 && ("+cond+") != 0.0) {");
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
                            Require(";");CheckOutputs();
                            stage.Emit(stopped+" = 1.0;");
                        }else if(Take("clip")){
                            if(stage.vert)throw Error("vertex clip");
                            Require("(");var arg=Value();Require(")");Require(";");
                            string condition=arg.width==1?"("+arg+") < 0.0":"any(lessThan("+arg+","+Type(arg.width)+"(0.0)))";
                            stage.Emit("if ("+stopped+" < 0.5 && "+condition+") discard;");
                        }else{
                            bool constant=Take("const");
                            bool light=Take("Light");
                            int width=light?0:Width(token);
                            if(width>0)Advance();
                            string id=Read();
                            if(!Name(id)||lights.ContainsKey(id)||coordinates.Contains(id))throw Error("identifier");
                            if(light){
                                if(locals.ContainsKey(id))throw Error("duplicate variable");
                                Require("=");Require("GetMainLight");lights[id]=MainLight();Require(";");
                                declarations.Add(id);
                                if(single)break;
                                continue;
                            }
                            if(width>0){
                                if(locals.ContainsKey(id))throw Error("duplicate variable");
                                declarations.Add(id);
                                locals[id]=stage.Temp(new Expr("0.0").Cast(width));
                            }else if(!locals.ContainsKey(id)||constant)throw Error("unknown local");
                            var target=locals[id];
                            if(width==0||token!=";"){
                                string op=Read();
                                if(op!="="&&op!="+="&&op!="-="&&op!="*="&&op!="/=")throw Error("assignment");
                                if(op!="="&&!assigned.Contains(target.code))throw Error("uninitialized assignment");
                                if(width==4&&op=="="&&(token=="TransformWorldToShadowCoord"||token=="GetShadowCoord")){
                                    ShadowPosition();coordinates.Add(id);Require(";");
                                    if(single)break;
                                    continue;
                                }
                                var rhs=Value();
                                stage.Emit("if ("+stopped+" < 0.5) { "+target+" "+op+" "+rhs.As(target.width)+"; }");
                                assigned.Add(target.code);
                            }
                            Require(";");
                        }
                        if(single)break;
                    }
                    if(!top&&!single)Require("}");
                    foreach(string local in declarations){locals.Remove(local);lights.Remove(local);coordinates.Remove(local);}
                    nesting--;
                }
                static int Rank(string op)
                {
                    switch(op){
                        case "||":return 1;case "&&":return 2;
                        case "==":case "!=":return 3;
                        case "<":case ">":case "<=":case ">=":return 4;
                        case "+":case "-":return 5;
                        case "*":case "/":return 6;
                        default:return 0;
                    }
                }
                Expr Value(int min=1)
                {
                    if(++nesting>40)throw Error("nesting limit");
                    Expr x;
                    if(Take("(")){x=Value();Require(")");}
                    else if(Take("-")){var y=Value(7);x=new Expr("-("+y+")",y.width);}
                    else if(Take("+"))x=Value(7);
                    else if(Take("!"))x=new Expr("(("+Value(7).As(1)+") == 0.0 ? 1.0 : 0.0)");
                    else{
                        string word=Read();
                        if(word=="GetMainLight")x=LightField(MainLight());
                        else if(lights.TryGetValue(word,out var shadows))x=LightField(shadows);
                        else if(Take("(")){
                            var args=new List<Expr>();
                            if(token!=")")do{args.Add(Value());}while(Take(","));
                            Require(")");x=Call(word,args.ToArray());
                        }else if(locals.TryGetValue(word,out var variable)){
                            if(!assigned.Contains(variable.code))throw Error("uninitialized local");
                            x=variable;
                        }else if(double.TryParse(word.TrimEnd('f','F','h','H'),NumberStyles.Float,CultureInfo.InvariantCulture,out var number))
                            x=new Expr(Scalar(number));
                        else throw Error("unknown value");
                    }
                    while(Take("."))x=stage.ChannelMask(x,new JObject{{"convertedMask",Read()}});
                    while(Rank(token)>=min){
                        string op=Read();int rank=Rank(op);
                        var y=Value(rank+1);
                        if(rank<=4){
                            if(x.width!=1||y.width!=1)throw Error("vector comparison");
                            string a=rank<=2?"("+x+" != 0.0)":x.code,b=rank<=2?"("+y+" != 0.0)":y.code;
                            x=new Expr("("+a+" "+op+" "+b+" ? 1.0 : 0.0)");
                        }else{
                            int width=Resolve(x,y);
                            x=new Expr("("+x.As(width)+" "+op+" "+y.As(width)+")",width);
                        }
                    }
                    if(min==1&&Take("?")){
                        if(x.width!=1)throw Error("vector condition");
                        var yes=Value();Require(":");var no=Value();int width=Resolve(yes,no);
                        x=new Expr("("+x+" != 0.0 ? "+yes.As(width)+" : "+no.As(width)+")",width);
                    }
                    nesting--;return x;
                }
                static Expr Call(string op,Expr[] args)
                {
                    if(args.Length==0||args.Length>4)throw Error("argument count");
                    int size=Width(op);
                    if(size>0){
                        if(args.Length==1)return args[0].Cast(size);
                        if(args.Sum(a=>a.width)!=size)throw Error("constructor width");
                        return new Expr(Type(size)+"("+string.Join(",",args.Select(a=>a.code))+")",size);
                    }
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
