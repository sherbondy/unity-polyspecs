using System;
using System.IO;
using System.Text;

namespace PolySpecs.Editor
{
    public static partial class LensBuild
    {
        // Bind fixed parameter types in a copy of the developer's local Code
        // Node template. UI labels and node IDs from Unity stay out of it.
        internal static string PanelProgram(string preset,PanelShader shader)
        {
            int Locate(string s){
                int index=preset.IndexOf(s,StringComparison.Ordinal);
                if(index<0)throw new InvalidDataException("Incompatible Lens Studio Code Node preset.");
                return index;
            }
            int a=Locate("    Node0:\n"),b=Locate("    Node1:\n"),c=Locate("    Node2:\n"),d=Locate("    Node3:\n");
            int begin=Locate("            input_texture_2d "),end=Locate("        CustomCodeNodeAsset:");
            int ports=Locate("        baseTexture:\n"),ui=Locate("        ngs_Height:\n");
            int flags=Locate("  IsSubGraph0: true");
            if(preset.Contains("    Node4:\n")||!(a<b&&b<c&&c<begin&&begin<end&&end<ports&&ports<ui&&ui<d&&d<flags))
                throw new InvalidDataException("Check the Code Node graph format installed with Lens Studio.");
            string Range(int from,int to)=>preset.Substring(from,to-from);
            string template=Range(a,b),parameter=Range(b,c);
            int Level(int i)=>i==4?3:i;
            var extra=new StringBuilder();
            var tags=new StringBuilder();
            string NewNode(string node,int current,int id,int level)
            {
                tags.AppendLine("  IsSubGraph"+id+": true");
                return node.Replace("    Node"+current+":\n","    Node"+id+":\n")
                    .Replace("      DependencyIndex: "+current+"\n","      DependencyIndex: "+id+"\n")
                    .Replace("      LevelID: "+(2-current)+"\n","      LevelID: "+level+"\n");
            }
            for(int i=0;i<shader.inputs.Count;i++){
                var input=shader.inputs[i];
                int id=i+4;
                var text=NewNode(input.Sampler?template:parameter,input.Sampler?0:1,id,Level(id))
                    .Replace(input.Sampler?"baseTex":"baseColor",input.slot)
                    .Replace(input.Sampler?"Base Tex":"Base Color","Parameter "+i)
                    .Replace("PositionY: "+(input.Sampler?54:176),"PositionY: "+(-210*(i+1)));
                extra.Append(text);
            }
            // The built-in Shadow Sample is evaluated on the receiver.
            // Keep the shader input separate from material parameters.
            int nextId=4+shader.inputs.Count;
            int receiver=-1;
            if(shader.shadowSample){
                int id=nextId++;receiver=Level(id);
                tags.AppendLine("  IsSubGraph"+id+": true");
                extra.AppendLine("    Node"+id+":");
                extra.AppendLine("      DependencyIndex: "+id);
                extra.AppendLine("      LevelID: "+receiver);
                extra.AppendLine("      NodeCount: 0");
                extra.AppendLine("      NodeType: 1");
                extra.AppendLine("      Ports:");
                extra.AppendLine("        Color:");
                extra.AppendLine("          ClassType1: COLOR");
                extra.AppendLine("          IOType: 1");
                extra.AppendLine("          Variable: [1.0, 1.0, 1.0, 1.0]");
                extra.AppendLine("      PositionX: -640");
                extra.AppendLine("      PositionY: "+(-210*(shader.inputs.Count+1)));
                extra.AppendLine("      TemplateID: node_function_util_sampleshadow");
                extra.AppendLine("      Title1: Shadow Sample");
            }
            // The MeshBuilder channels below are four-component attributes.
            // Keep them separate from the two-component primary UV and from
            // the material parameters. Interpolate only fragment inputs.
            int Node(string kind,string title,string fields)
            {
                int id=nextId++,level=Level(id);
                tags.AppendLine("  IsSubGraph"+id+": true");
                extra.AppendLine("    Node"+id+":");
                extra.AppendLine("      DependencyIndex: "+id);
                extra.AppendLine("      LevelID: "+level);
                extra.AppendLine("      NodeCount: 0");
                extra.AppendLine("      NodeType: 1");
                extra.AppendLine("      Ports:");
                extra.Append(fields);
                extra.AppendLine("      PositionX: -980");
                extra.AppendLine("      PositionY: "+(-210*(id-2)));
                extra.AppendLine("      TemplateID: "+kind);
                extra.AppendLine("      Title1: "+title);
                return level;
            }
            int Interpolate(int from,string port,bool flat)
            {
                return Node("nodes_main_interpolate","Interpolate",
                    "        Flat:\n          Variable: "+(flat?"true":"false")+"\n"+
                    "        Input0:\n          Connection0:\n            NodeLevelID: "+from+"\n            PortID: "+port+"\n"+
                    "          Variable: [0.0, 0.0, 0.0, 0.0]\n"+
                    "        Output:\n          IOType: 1\n          Variable: [0.0, 0.0, 0.0, 0.0]\n"+
                    "        Type0:\n          ItemIndex: 1\n          ItemList: \"auto : xyzw : rgba : xyz : rgb : xy : x\"\n");
            }
            var attributes=new int[4];
            var interpolated=new int[4];
            for(int i=1;i<=3;i++){
                int bit=1<<(i-1);
                if(((shader.vertexChannels|shader.pixelChannels)&bit)==0)continue;
                string name="psChannel"+i;
                attributes[i]=Node("node_effect_global_custom_vertex_attribute","Custom Vertex Attribute",
                    "        Name:\n          String: "+name+"\n"+
                    "        Type:\n          ItemIndex: 3\n          ItemList: \"float : vec2 : vec3 : vec4\"\n"+
                    "        _Attribute:\n          IOType: 1\n          Variable: [0.0, 0.0, 0.0, 0.0]\n");
                if((shader.pixelChannels&bit)!=0)interpolated[i]=Interpolate(attributes[i],"_Attribute",false);
            }
            var varyings=new int[shader.varyings.Count];
            string Stage(bool vertex)
            {
                var code=new StringBuilder();
                var links=new StringBuilder();
                void Connect(string name,int level,bool sampler,string port=null)
                {
                    code.Append("            input_").Append(sampler?"texture_2d ":"vec4 ").Append(name).AppendLine(";");
                    links.Append("        ").Append(name).AppendLine(":");
                    if(sampler)links.AppendLine("          ClassType2: TEXTURE_OBJECT_2D");
                    links.AppendLine("          Connection0:");
                    links.Append("            NodeLevelID: ").AppendLine(level.ToString());
                    links.Append("            PortID: ").AppendLine(port??(sampler?"Texture":"Output"));
                    if(!sampler)links.AppendLine("          Variable: [0.0, 0.0, 0.0, 0.0]");
                }
                if(!vertex)Connect("baseTexture",2,true);
                Connect("colorInput1",1,false);
                if(!vertex&&shader.shadowSample)Connect("shadowReceiver",receiver,false,"Color");
                for(int i=0;i<shader.inputs.Count;i++){
                    var param=shader.inputs[i];
                    if(vertex?param.vertex:param.pixel)Connect(param.slot+"Input",Level(i+4),param.Sampler);
                }
                for(int i=1;i<=3;i++){
                    int mask=vertex?shader.vertexChannels:shader.pixelChannels;
                    if((mask&(1<<(i-1)))!=0)Connect("psUV"+i,vertex?attributes[i]:interpolated[i],false,vertex?"_Attribute":"Output");
                }
                if(!vertex)for(int i=0;i<varyings.Length;i++)Connect("psReceive"+i,varyings[i],false);
                if(vertex){
                    for(int i=0;i<varyings.Length;i++)code.AppendLine("            output_vec4 psSend"+i+";");
                    foreach(var outputPort in shader.vertexOutputs)
                        code.Append("            output_vec3 ").Append(outputPort.slot).AppendLine(";");
                }else code.AppendLine("            output_vec4 result;");
                code.Append(shader.Glsl(vertex));
                code.AppendLine("            void main() {");
                code.Append(vertex?shader.Vertex:shader.Pixel);
                code.AppendLine("            }");
                var block=Range(c,begin)+code+Range(end,ports)+links+Range(ui,d);
                if(!vertex)return block;
                int output=block.IndexOf("        result:\n",StringComparison.Ordinal);
                int next=block.IndexOf("      PositionX:",output,StringComparison.Ordinal);
                var vertexPorts=new StringBuilder();
                foreach(var entry in shader.vertexOutputs)
                    vertexPorts.Append("        ").Append(entry.slot).Append(":\n          IOType: 1\n          Variable: [0.0, 0.0, 0.0]\n");
                for(int i=0;i<varyings.Length;i++)
                    vertexPorts.AppendLine("        psSend"+i+":\n          IOType: 1\n          Variable: [0.0, 0.0, 0.0, 0.0]");
                block=block.Substring(0,output)+vertexPorts+block.Substring(next);
                return block.Replace("Stage:\n          ItemIndex: 1","Stage:\n          ItemIndex: 0")
                    .Replace("ID:\n          Variable: 0","ID:\n          Variable: 1").Replace("PositionY: 91","PositionY: -480");
            }
            string final=Range(d,flags);
            if(shader.Vertex.Length>0){
                int id=nextId++,level=Level(id);
                extra.Append(NewNode(Stage(true),2,id,level));
                for(int i=0;i<varyings.Length;i++)
                    varyings[i]=Interpolate(level,"psSend"+i,(shader.flatChannels&(1<<i))!=0);
                foreach(var entry in shader.vertexOutputs){
                    string slot="        "+entry.port+":\n";
                    if(!final.Contains(slot))throw new InvalidDataException("No vertex output in this Lens Studio preset.");
                    final=final.Replace(slot,slot+"          Connection0:\n            NodeLevelID: "+level+"\n            PortID: "+entry.slot+"\n");
                }
            }
            return Range(0,c)+Stage(false)+final+extra+preset.Substring(flags).Replace("  IsSubGraph3: true\n","  IsSubGraph3: true\n"+tags);
        }
    }
}
