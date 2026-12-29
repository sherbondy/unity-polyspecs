using System;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class PanelShader
    {
        // Select the active URP target, not stale subtargets still serialized
        // in a graph edited with another render pipeline.
        bool ConfigureMesh()
        {
            var target=Universal(root);
            if(target==null||target["m_ActiveSubTarget"]==null)throw Gap("missing universal mesh target");
            var model=root.Follow(target["m_ActiveSubTarget"]);
            bool lighting=Kind(model)=="UniversalLitSubTarget";
            if(!lighting&&Kind(model)!="UniversalUnlitSubTarget")throw Gap("unsupported mesh lighting target");
            if((bool?)model["m_ClearCoat"]==true)throw Gap("clear coat");
            specular=lighting&&(int?)model["m_WorkflowMode"]==0;
            normalSpace=(int?)model["m_NormalDropOffSpace"]??0;
            preserve=(bool?)model["m_BlendModePreserveSpecular"]??false;
            transparent=(int?)target["m_SurfaceType"]==1;
            clip=(bool?)target["m_AlphaClip"]??false;
            overrideSurface=(bool?)target["m_AllowMaterialOverride"]??false;
            blend=(int?)target["m_AlphaMode"]??0;
            face=(int?)target["m_RenderFace"]??2;
            zwrite=(int?)target["m_ZWriteControl"]??0;
            ztest=(int?)target["m_ZTestMode"]??4;
            if(normalSpace<0||normalSpace>2||blend<0||blend>3||face<0||face>2||
                ztest!=2&&ztest!=4&&ztest!=8||zwrite<0||zwrite>2)
                throw Gap("render state");
            return lighting;
        }

        sealed partial class Stage
        {
            // Ports carry Unity's serialized default even if an edge has
            // just been disconnected. Missing blocks use the URP defaults.
            Expr Surface(string name,Expr fallback)
            {
                name="SurfaceDescription."+name;
                var node=main.source.nodes.FirstOrDefault(n=>Kind(n)=="Block"&&(string)n["m_Name"]==name);
                if(node==null)return fallback;
                var pin=main.source.Pins(node).First();
                int id=(int)pin["m_Id"];
                if(main.source.Edge(node,id)!=null)return Input(main,node,id).Cast(fallback.width);
                return pin["m_Value"]==null?fallback:SlotValue(pin,fallback.width);
            }

            void BuildMesh()
            {
                rgb=Surface("BaseColor",new Expr("vec3(0.5)",3));
                alpha=graph.transparent||graph.clip||graph.overrideSurface?Surface("Alpha",new Expr("1.0")):new Expr("1.0");
                if(graph.clip||graph.overrideSurface){
                    var threshold=Surface("AlphaClipThreshold",new Expr("0.5"));
                    string condition=graph.overrideSurface?Binding("_AlphaClip","value",1,0)+" > 0.5 && ":"";
                    Emit("if ("+condition+alpha+" < "+threshold+") discard;");
                }
                var emission=Surface("Emission",new Expr("vec3(0.0)",3));
                if(!graph.forward){
                    Emit("vec4 surface = vec4("+rgb+" + "+emission+", "+alpha+");");
                    return;
                }
                Emit("vec3 albedo = "+rgb+";");
                Emit("float coverage = "+alpha+";");
                Emit("vec3 emissive = "+emission+";");
                if(graph.specular){
                    var spec=Surface("Specular",new Expr("vec3(0.04)",3));
                    Emit("vec3 specColor = clamp("+spec+",0.0,1.0);");
                    Emit("float reflectivity = max(specColor.r,max(specColor.g,specColor.b));");
                }else Emit("float metal = clamp("+Surface("Metallic",new Expr("0.0"))+",0.0,1.0);");
                Emit("float rough = 1.0 - clamp("+Surface("Smoothness",new Expr("0.5"))+",0.0,1.0);");
                Emit("float ao = clamp("+Surface("Occlusion",new Expr("1.0"))+",0.0,1.0);");
                string slot=graph.normalSpace==0?"NormalTS":graph.normalSpace==1?"NormalOS":"NormalWS";
                if(!Wired("SurfaceDescription."+slot)){
                    Emit("vec3 basisN = normalize(system.getSurfaceNormalWorldSpace());");
                    return;
                }
                normal=Surface(slot,new Expr("vec3(0.0,0.0,1.0)",3));
                if(graph.normalSpace==0){
                    graph.tangent=true;
                    Emit("vec3 basisN = normalize(system.getSurfaceTangentWorldSpace())*"+normal+".x + "+
                        "normalize(system.getSurfaceBitangentWorldSpace())*"+normal+".y + normalize(system.getSurfaceNormalWorldSpace())*"+normal+".z;");
                }else{
                    var world=graph.normalSpace==1?Transform(normal,0,2,2,true):normal;
                    Emit("vec3 basisN = "+ToLens(world)+";");
                }
            }

            internal void FinishMesh(int lights,bool fog,bool probes,bool baked,int cookies,bool fixedExposure)
            {
                void Uniform(string key,int width)=>graph.inputs.Add(new PanelShader.Input{
                    slot=key,key=key,kind="forward",width=width,pixel=true});
                if(graph.indirect||baked&&graph.forward){
                    Uniform("bakeST",4);Uniform("bakeInfo",4);Uniform("bakeTex",0);Uniform("bakeDir",0);
                }
                if(!graph.forward){
                    if(graph.indirect)for(int i=0;i<7;i++)Uniform("sky"+i,4);
                    if(graph.axes){
                        Uniform("axisX",4);Uniform("axisY",4);Uniform("axisZ",4);
                        if(graph.viewDirection)Uniform("viewAxis",4);
                    }
                    Finish(null);
                    return;
                }
                foreach(string key in LensBuild.ForwardKeys(lights,fog,probes,cookies,fixedExposure))Uniform(key,4);
                LensBuild.ShadeForward(lights,false,fog,probes,(key,label)=>Uniform(key,0),Emit,null,graph.specular,baked,cookies,fixedExposure);
            }

            // X,Y,Z are rows of the inverse placement matrix. Its uniform
            // scale cancels after normalization. Unity and Lens use opposite Z.
            Expr RotateBasis(string expr,bool normalize)
            {
                if(!graph.mesh||vert)throw Gap("scene axes outside a mesh fragment");
                graph.axes=true;
                return new Expr(normalize?"normalize("+expr+")":"(("+expr+")/max(length(axisXInput.xyz),0.0000001))",3);
            }
            Expr ToScene(string basis,bool normalize=true)
            {
                var n=Temp(new Expr(basis,3));
                return RotateBasis("vec3(dot(axisXInput.xyz,"+n+"),dot(axisYInput.xyz,"+n+"),dot(axisZInput.xyz,"+n+"))",normalize);
            }
            Expr ToLens(Expr n,bool normalize=true)
            {
                var v=Temp(n.Cast(3));
                return RotateBasis("axisXInput.xyz*"+v+".x + axisYInput.xyz*"+v+".y + axisZInput.xyz*"+v+".z",normalize);
            }
            Expr OutOfTangent(Expr input,bool normalize)
            {
                if(vert)throw Gap("vertex tangent space");
                graph.tangent=true;
                var v=Temp(input.Cast(3));
                return ToScene("normalize(system.getSurfaceTangentWorldSpace())*"+v+".x + "+
                    "normalize(system.getSurfaceBitangentWorldSpace())*"+v+".y + normalize(system.getSurfaceNormalWorldSpace())*"+v+".z",normalize);
            }
            Expr InTangent(Expr lens)
            {
                if(vert)throw Gap("vertex tangent space");
                graph.tangent=true;
                string v=lens.As(3);
                return new Expr("vec3(dot("+v+",normalize(system.getSurfaceTangentWorldSpace())),dot("+v+
                    ",normalize(system.getSurfaceBitangentWorldSpace())),dot("+v+",normalize(system.getSurfaceNormalWorldSpace())))",3);
            }
            Expr Tangent(int space,bool secondary)
            {
                graph.tangent=true;
                string label=secondary?"Bitangent":"Tangent";
                var local=new Expr("(system.getSurface"+label+"ObjectSpace() * vec3(1.0,1.0,-1.0))",3);
                if(space==0)return local;
                if(space==3)return new Expr(secondary?"vec3(0.0,1.0,0.0)":"vec3(1.0,0.0,0.0)",3);
                if(space==2||space==4)return vert||!graph.forward?Transform(local,0,2,1,true):ToScene("system.getSurface"+label+"WorldSpace()");
                throw Gap("tangent space");
            }
            Expr Normal(int space)
            {
                var local=new Expr("(system.getSurfaceNormalObjectSpace() * vec3(1.0,1.0,-1.0))",3);
                if(space==0)return local;
                if(space==3)return new Expr("vec3(0.0,0.0,1.0)",3);
                if(space==2||space==4)return vert||!graph.forward?Transform(local,0,2,2,true):ToScene("system.getSurfaceNormalWorldSpace()");
                throw Gap("normal space");
            }
            Expr View(int space)
            {
                if(vert)throw Gap("vertex view direction");
                graph.viewDirection=true;
                var lens=ToScene("system.getViewVector()");
                var world=new Expr("(viewAxisInput.w>0.5?viewAxisInput.xyz:"+lens.code+")",3);
                if(space==3)return InTangent(ToLens(world));
                return space==2||space==4?world:Transform(world,2,space,1,true);
            }

            Expr Keyword(Context c,JObject node)
            {
                var item=c.source.Follow(node["m_Keyword"]);
                string key=(string)item["m_OverrideReferenceName"];
                if(string.IsNullOrEmpty(key))key=(string)item["m_DefaultReferenceName"];
                if(string.IsNullOrEmpty(key)||key.Length>256||Kind(item)!="ShaderKeyword")throw Gap("keyword reference");
                Expr Switch(string label,Expr on,Expr off){
                    var flag=Binding(label,"keyword",1,0);
                    if((int?)item["m_KeywordScope"]==0)
                        graph.inputs.First(p=>p.key==label&&p.kind=="keyword").global=true;
                    int size=Resolve(on,off);
                    return new Expr("("+flag+" > 0.5 ? "+on.As(size)+" : "+off.As(size)+")",size);
                }
                int type=(int?)item["m_KeywordType"]??0;
                if(type==0)return Switch(key,Input(c,node,1),Input(c,node,2));
                var list=item["m_Entries"] as JArray;
                if(type!=1||list==null||list.Count<2||list.Count>16)throw Gap("keyword kind");
                var result=Input(c,node,(int)list[0]["id"]);
                for(int i=list.Count-1;i>0;i--){
                    string entry=(string)list[i]["referenceName"];
                    if(string.IsNullOrEmpty(entry)||entry.Length>256)throw Gap("enum keyword");
                    result=Switch(key+"_"+entry,Input(c,node,(int)list[i]["id"]),result);
                }
                return result;
            }

            Expr ChannelMask(Expr input,JObject node)
            {
                string mask=(string)node["convertedMask"]??(string)node["_maskInput"];
                if(string.IsNullOrEmpty(mask)||mask.Length>4)throw Gap("swizzle");
                string fields="";
                foreach(char c in mask.ToLowerInvariant()){
                    int index="xyzwrgba".IndexOf(c);
                    if(index<0||index%4>=input.width)throw Gap("swizzle channel");
                    fields+="xyzw"[index%4];
                }
                return input.width==1?input.Cast(mask.Length):new Expr("("+input+")."+fields,mask.Length);
            }
        }
    }
}
