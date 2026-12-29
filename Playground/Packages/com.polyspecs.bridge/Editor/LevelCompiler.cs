using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<int,LODGroup> levelOwners=new Dictionary<int,LODGroup>();
        void CaptureLevels(LODGroup group,JObject node,string path)
        {
            data["lodGroups"]=true;
            var levels=new JArray();
            foreach(var row in group.GetLODs()){
                var links=new JArray();
                foreach(var renderer in row.renderers){
                    if(!renderer){links.Add(0);continue;}
                    int id=Id(renderer.transform);
                    if(id==0){
                        report.Error("PS185",path,"LOD renderer "+renderer.name+" is outside the exported hierarchy.");
                        links.Add(0);continue;
                    }
                    if(levelOwners.TryGetValue(id,out var other)&&other!=group)
                        report.Error("PS185",path,"Renderer "+renderer.name+" belongs to multiple LOD groups.");
                    levelOwners[id]=group;
                    links.Add(id);
                }
                levels.Add(new JObject{{"height",row.screenRelativeTransitionHeight},{"width",row.fadeTransitionWidth},{"ids",links}});
            }
            node["lod"]=new JObject{
                {"size",group.size},{"point",V(group.localReferencePoint)},{"enabled",group.enabled},
                {"animated",group.animateCrossFading},{"billboard",group.lastLODBillboard},
                {"fade",(int)group.fadeMode},{"levels",levels}
            };
            if(group.globalIlluminationLOD!=-1)node["lod"]["gi"]=group.globalIlluminationLOD;
            if(group.fadeMode!=LODFadeMode.None||group.lastLODBillboard)
                report.Warn("PS186",path,"LOD levels switch at the projected height threshold. Shader cross-fades and automatic billboard rotation require a custom material.");
        }
    }
}
