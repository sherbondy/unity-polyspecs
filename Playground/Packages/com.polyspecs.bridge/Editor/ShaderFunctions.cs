using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using UnityEditor;

namespace PolySpecs.Editor
{
    // Resolve an imported function as data. Compiler directives are never
    // forwarded to the Lens or to an external compiler. The selected body
    // still goes through the same expression parser as a String node.
    internal static class ShaderFunctions
    {
        static readonly TimeSpan timeout=TimeSpan.FromMilliseconds(120);
        static Match Match(string s,string pattern)=>Regex.Match(s,pattern,RegexOptions.CultureInvariant,timeout);
        static Exception Error(string reason)=>new NotSupportedException("Shader Graph file function: "+reason);
        internal static string Read(string asset)
        {
            if(Guid.TryParseExact(asset,"N",out _))asset=AssetDatabase.GUIDToAssetPath(asset);
            if(string.IsNullOrEmpty(asset)||asset.Length>1024||
                !(asset.StartsWith("Assets/",StringComparison.Ordinal)||asset.StartsWith("Packages/",StringComparison.Ordinal))||
                asset.Split('/').Any(x=>x.Length==0||x=="."||x=="..")||asset.IndexOfAny(new[]{'\\',':','\0'})>=0||
                !asset.EndsWith(".hlsl",StringComparison.OrdinalIgnoreCase)||string.IsNullOrEmpty(AssetDatabase.AssetPathToGUID(asset)))
                throw Error("use an imported .hlsl asset");
            var path=FileUtil.GetPhysicalPath(asset);
            if(!File.Exists(path)||new FileInfo(path).Length>262144)throw Error("missing or oversized file");
            return File.ReadAllText(path,Encoding.UTF8);
        }

        // An import guard can wrap a library of related functions. Treat a
        // different #ifndef as a variant, never assume its condition is true.
        static string Visible(string content)
        {
            if(string.IsNullOrEmpty(content)||content.Length>262144||content.IndexOf('\0')>=0)throw Error("source size");
            string source=Regex.Replace(content,@"//[^\r\n]*|/\*[\s\S]*?\*/"," ",RegexOptions.CultureInvariant,timeout);
            if(source.Contains("/*")||source.Contains("*/"))throw Error("comment");
            var lines=source.Replace("\r\n","\n").Replace('\r','\n').Split('\n')
                .Select(line=>line.Trim()).Where(line=>line.Length>0).ToArray();
            int start=0,end=lines.Length;
            if(start<end&&Match(lines[start],@"^#\s*pragma\s+once$").Success)start++;
            if(end-start>=3){
                var g=Match(lines[start],@"^#\s*ifndef\s+([A-Za-z_]\w*)$");
                string key=g.Groups[1].Value;
                if(g.Success&&key!="SHADERGRAPH_PREVIEW"&&key.Length<=128&&
                    Match(lines[start+1],@"^#\s*define\s+"+key+@"(?:\s+1)?$").Success&&
                    Match(lines[end-1],@"^#\s*endif$").Success){
                    start+=2;end--;
                }
            }
            var output=new StringBuilder();
            var stack=new Stack<(bool parent,bool used)>();
            bool include=true;
            for(int i=start;i<end;i++){
                var line=lines[i];
                if(line[0]!='#'){
                    if(include)output.AppendLine(line);
                    continue;
                }
                var test=Match(line,@"^#\s*(?:(ifdef|ifndef)\s+SHADERGRAPH_PREVIEW|if\s+(!?)\s*defined\s*(?:\(\s*SHADERGRAPH_PREVIEW\s*\)|\s+SHADERGRAPH_PREVIEW))$");
                if(test.Success){
                    if(stack.Count>=16)throw Error("too many conditions");
                    stack.Push((include,false));
                    include&=test.Groups[1].Value=="ifndef"||test.Groups[2].Value=="!";
                }else if(Match(line,@"^#\s*else$").Success){
                    if(stack.Count==0||stack.Peek().used)throw Error("unmatched else");
                    bool parent=stack.Pop().parent;
                    stack.Push((parent,true));include=parent&&!include;
                }else if(Match(line,@"^#\s*endif$").Success){
                    if(stack.Count==0)throw Error("unmatched endif");
                    include=stack.Pop().parent;
                }else if(!Match(line,@"^#\s*include\s+""Packages/com\.unity\.render-pipelines\.universal/ShaderLibrary/(?:Core|Lighting|RealtimeLights|Shadows)\.hlsl""$").Success)
                    throw Error("unresolved preprocessor directive");
            }
            if(stack.Count!=0)throw Error("unterminated condition");
            return output.ToString();
        }

        // Shader Graph binds input ports in declaration order and then
        // output ports. The names in the .hlsl signature can differ from
        // display names. Reject narrowing or reordering of the signature.
        internal static string Body(string content,string name,int precision,int[] ports,out string[] names)
        {
            if(string.IsNullOrEmpty(name)||!Match(name,@"^[A-Za-z_][A-Za-z_0-9]{0,127}\z").Success||
                precision<0||precision>3||ports.Length>64)throw Error("signature");
            string text=Visible(content);
            var methods=Regex.Matches(text,@"\bvoid\s+"+name+@"_(half|float)\s*\(([^(){};]*)\)\s*\{",
                RegexOptions.CultureInvariant,timeout).Cast<Match>().ToList();
            string suffix=precision==2?"half":"float";
            var selected=methods.Where(m=>m.Groups[1].Value==suffix).ToList();
            if(selected.Count==0&&(precision==0||precision==3))selected=methods;
            if(selected.Count!=1)throw Error("missing or ambiguous precision overload");
            var signature=selected[0];
            var args=signature.Groups[2].Value.Split(',');
            if(args.Length!=ports.Length)throw Error("argument count");
            names=new string[args.Length];
            for(int i=0;i<args.Length;i++){
                var parameter=Match(args[i],@"^\s*(?:(in|out)\s+)?(?:float|half)([1-4]?)\s+([A-Za-z_][A-Za-z_0-9]{0,127})\s*$");
                var width=parameter.Groups[2].Value;
                int size=width.Length==0?1:width[0]-'0';
                if(!parameter.Success||ports[i]!=(parameter.Groups[1].Value=="out"?-size:size))
                    throw Error("parameter "+(i+1)+" does not match the port");
                names[i]=parameter.Groups[3].Value;
            }
            if(names.Distinct(StringComparer.Ordinal).Count()!=names.Length)throw Error("duplicate argument");
            int a=signature.Index+signature.Length,depth=1;
            for(int i=a;i<text.Length;i++){
                if(text[i]=='{'&&++depth>40)throw Error("nested scope");
                if(text[i]=='}'&&--depth==0)return text.Substring(a,i-a);
            }
            throw Error("missing closing brace");
        }
    }
}
