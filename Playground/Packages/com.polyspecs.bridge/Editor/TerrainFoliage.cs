using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Position and tint are stored independently of the prefab. Do not
        // expand the scene hierarchy or copy script components per tree.
        void CaptureFoliage(TerrainData tile,JObject record,string path)
        {
            record["scatter"]=(int)tile.detailScatterMode;
            record["grassTint"]=V(tile.wavingGrassTint);
            record["grassSpeed"]=tile.wavingGrassSpeed;
            record["grassStrength"]=tile.wavingGrassStrength;
            record["grassAmount"]=tile.wavingGrassAmount;
            var trees=tile.treePrototypes;
            var details=tile.detailPrototypes;
            if(trees.Length==0&&details.Length==0&&tile.treeInstanceCount==0)return;
            data["foliage"]=true;
            JToken Prefab(GameObject o) => o?Reference(o,path+" / "+o.name):JValue.CreateNull();
            var sources=new JArray();
            foreach(var p in trees)sources.Add(new JObject{
                {"prefab",Prefab(p.prefab)},{"bendFactor",p.bendFactor},{"navMeshLod",p.navMeshLod}});
            record["treeModels"]=sources;
            if(tile.treeInstanceCount>0){
                using var output=new MemoryStream();
                using var stream=new BinaryWriter(output);
                void Pack(Color32 c){stream.Write(c.r);stream.Write(c.g);stream.Write(c.b);stream.Write(c.a);}
                foreach(var t in tile.treeInstances){
                    stream.Write(t.prototypeIndex);
                    stream.Write(t.position.x);stream.Write(t.position.y);stream.Write(t.position.z);
                    stream.Write(t.widthScale);stream.Write(t.heightScale);stream.Write(t.rotation);
                    Pack(t.color);Pack(t.lightmapColor);
                }
                stream.Flush();record["treeItems"]=Convert.ToBase64String(output.ToArray());
                report.assets["terrainTrees/"+tile.name+"/"+heightIds[tile]]=(int)output.Length;
            }
            var patches=new JArray();
            int left=16384;
            for(int i=0;i<details.Length;i++){
                var d=details[i];
                var p=new JObject{
                    {"prototype",Prefab(d.prototype)},
                    {"prototypeTexture",d.prototypeTexture?assets.TextureId(d.prototypeTexture):null},
                    {"minWidth",d.minWidth},{"maxWidth",d.maxWidth},{"minHeight",d.minHeight},{"maxHeight",d.maxHeight},
                    {"healthyColor",V(d.healthyColor)},{"dryColor",V(d.dryColor)},{"renderMode",(int)d.renderMode},
                    {"holeEdgePadding",d.holeEdgePadding},{"alignToGround",d.alignToGround},{"positionJitter",d.positionJitter},
                    {"noiseSpread",d.noiseSpread},{"noiseSeed",d.noiseSeed},{"density",d.density},
                    {"useDensityScaling",d.useDensityScaling},{"useInstancing",d.useInstancing},
                    {"usePrototypeMesh",d.usePrototypeMesh},{"targetCoverage",d.targetCoverage}};
                var cells=new JArray();
                int edge=tile.detailResolutionPerPatch,total=0;
                for(int z=0;z<tile.detailPatchCount;z++)for(int x=0;x<tile.detailPatchCount;x++){
                    var a=tile.GetDetailLayer(x*edge,z*edge,edge,edge,i);
                    var bytes=new byte[edge*edge];
                    bool used=false;
                    for(int y=0;y<edge;y++)for(int u=0;u<edge;u++){
                        int n=a[y,u];
                        if(n==0)continue;
                        bytes[y*edge+u]=checked((byte)n);
                        used=true;
                    }
                    if(!used)continue;
                    total+=bytes.Length;
                    var cell=new JArray(z*tile.detailPatchCount+x,Convert.ToBase64String(bytes));
                    // Keep the player's exact scattered transforms for modest
                    // authored patches. Edited patches use the runtime scatterer.
                    if(left>0&&d.Validate()){
                        var instances=tile.ComputeDetailInstanceTransforms(x,z,i,1f,out var bounds);
                        if(instances.Length<=left){
                            left-=instances.Length;
                            using var raw=new MemoryStream();
                            using var writer=new BinaryWriter(raw);
                            foreach(var entry in instances){
                                writer.Write(entry.posX);writer.Write(entry.posY);writer.Write(entry.posZ);
                                writer.Write(entry.scaleXZ);writer.Write(entry.scaleY);writer.Write(entry.rotationY);
                            }
                            writer.Flush();total+=(int)raw.Length;
                            cell.Add(Convert.ToBase64String(raw.ToArray()));
                            cell.Add(V(bounds.center));cell.Add(V(bounds.size));
                        }
                    }
                    cells.Add(cell);
                }
                p["patches"]=cells;
                float coverage=d.Validate()?tile.ComputeDetailCoverage(i):0f;
                if(!float.IsNaN(coverage)&&!float.IsInfinity(coverage))p["coverage"]=coverage;
                patches.Add(p);
                report.assets["terrainDetails/"+tile.name+"/"+heightIds[tile]+"/"+i]=total;
            }
            record["detailModels"]=patches;
            report.Warn("PS188",path,"Terrain vegetation uses static meshes and cards. Authored detail transforms have a shared 16,384 instance budget per tile. Edits and other densities use deterministic scatter. Check distance culling, density, materials and tree collisions. SpeedTree wind and billboard transitions need adaptation.");
        }
    }
}
