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

                internal InlineMath(Stage owner,Context c,JObject node)
                {
                    stage=owner;
                    if((int?)node["m_SourceType"]!=1)throw Gap("external shader function");
                    source=(string)node["m_FunctionBody"]??"";
                    if(source.Length==0||source.Length>16384)throw Error("function size");
                    foreach(var pin in c.source.Pins(node)){
                        int id=(int)pin["m_Id"],width=Dimension(Kind(pin));
                        string name=(string)pin["m_ShaderOutputName"]??(string)pin["m_DisplayName"];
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
                            int width=Width(token);
                            if(width>0)Advance();
                            string id=Read();
                            if(!Name(id))throw Error("identifier");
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
                                var rhs=Value();
                                stage.Emit("if ("+stopped+" < 0.5) { "+target+" "+op+" "+rhs.As(target.width)+"; }");
                                assigned.Add(target.code);
                            }
                            Require(";");
                        }
                        if(single)break;
                    }
                    if(!top&&!single)Require("}");
                    foreach(string local in declarations)locals.Remove(local);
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
                        if(Take("(")){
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
