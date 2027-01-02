using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Keep one copy of every grid whether referenced from a field, a
        // collider or a renderer. Unity stores normalized heights in 0..32766.
        readonly Dictionary<TerrainData,int> heightIds=new Dictionary<TerrainData,int>();
        readonly Dictionary<TerrainLayer,int> layerIds=new Dictionary<TerrainLayer,int>();
        readonly List<(JObject shape,MeshCollider source,string path)> capturedColliders=
            new List<(JObject,MeshCollider,string)>();
        readonly JArray heights=new JArray(),splatLayers=new JArray();
        readonly HashSet<int> countedTiles=new HashSet<int>();
        void EnableCooking()
        {
            data["cooking"]=true;
            if(data["collisionMeshes"]==null)data["collisionMeshes"]=new JArray();
        }
        void EnableTerrain()
        {
            assets.forward=true;
            // Newtonsoft clones a token that already has a parent. Attach
            // each array once so later layers and streamed weight pages
            // remain part of the scene for every renderer and collider.
            data["terrainData"]??=heights;
            data["terrainLayers"]??=splatLayers;
            if(data["mutableMeshes"]==null)data["mutableMeshes"]=editableMeshes;
            EnableCooking();
        }
        void CaptureCollisionMeshes()
        {
            EnableCooking();
            if(!scripts.ReadsColliderMeshes)return;
            foreach(var entry in capturedColliders)if(entry.source&&entry.source.sharedMesh)
                entry.shape["editable"]=EditableId(entry.source.sharedMesh,entry.path);
        }
        int TerrainLayerId(TerrainLayer layer)
        {
            if(!layer)return -1;
            if(layerIds.TryGetValue(layer,out int number))return number;
            number=splatLayers.Count;layerIds.Add(layer,number);
            splatLayers.Add(new JObject{{"name",layer.name},{"tileSize",V(layer.tileSize)},{"tileOffset",V(layer.tileOffset)},
                {"metallic",layer.metallic},{"smoothness",layer.smoothness},{"normalScale",layer.normalScale},
                {"specular",V(layer.specular)}});
            return number;
        }
        // The stored values are the same 15-bit heights queried by Unity.
        // Prefix nonzero zigzag deltas with their value, zeros with a run
        // length. Keep raw little-endian data when it compresses better.
        static byte[] EncodeHeights(byte[] grid,JObject record)
        {
            var encoded=new List<byte>(Math.Min(grid.Length,262144));
            void Number(int n){
                while(n>=128){encoded.Add((byte)((n&127)|128));n>>=7;}
                encoded.Add((byte)n);
            }
            int prev=0,repeat=0;
            for(int k=0;k<grid.Length;k+=2){
                int value=grid[k]|(grid[k+1]<<8),delta=value-prev;
                if(delta==0){repeat++;continue;}
                if(repeat>0){Number(0);Number(repeat);repeat=0;}
                Number((delta<<1)^(delta>>31));prev=value;
                if(encoded.Count>=grid.Length)return grid;
            }
            if(repeat>0){Number(0);Number(repeat);}
            if(encoded.Count>=grid.Length)return grid;
            record["heightDeltas"]=true;
            return encoded.ToArray();
        }

        // Alpha queries must read the authored resolution even when the
        // final material is baked into a much smaller texture. Only scripts
        // which read layer weights need these lossless 32x32 pages.
        static JObject TerrainTargetProfile()
        {
            return new JObject{
                {"heightmapFormat",(int)Terrain.heightmapFormat},
                {"normalmapFormat",(int)Terrain.normalmapFormat},
                {"normalmapTextureFormat",(int)Terrain.normalmapTextureFormat},
                {"normalmapRenderTextureFormat",(int)Terrain.normalmapRenderTextureFormat},
                {"heightmapRenderTextureFormat",(int)Terrain.heightmapRenderTextureFormat},
                {"heightmapTextureFormat",(int)Terrain.heightmapTextureFormat},
                {"holesFormat",(int)Terrain.holesFormat},
                {"holesRenderTextureFormat",(int)Terrain.holesRenderTextureFormat},
                {"compressedHolesFormat",(int)Terrain.compressedHolesFormat},
                {"compressedHolesTextureFormat",(int)Terrain.compressedHolesTextureFormat}
            };
        }

        void CaptureTerrainPaint()
        {
            // Request the layer textures before sealing the asset catalogue.
            // A read-only heightmap does not link the painter or its CPU data.
            data["terrainPaint"]=new JObject{
                {"limit",Mathf.Clamp(assets.Limit,16,1024)},
                {"linear",QualitySettings.activeColorSpace==ColorSpace.Linear}
            };
            foreach(var pair in layerIds){
                var layer=pair.Key;
                var target=(JObject)splatLayers[pair.Value];
                target["diffuseRemapMin"]=V((Color)layer.diffuseRemapMin);
                target["diffuseRemapMax"]=V((Color)layer.diffuseRemapMax);
                target["maskMapRemapMin"]=V((Color)layer.maskMapRemapMin);
                target["maskMapRemapMax"]=V((Color)layer.maskMapRemapMax);
                target["smoothnessSource"]=(int)layer.smoothnessSource;
                if(layer.diffuseTexture)target["diffuseTexture"]=assets.TextureId(layer.diffuseTexture);
                if(layer.normalMapTexture)target["normalMapTexture"]=assets.TextureId(layer.normalMapTexture);
                if(layer.maskMapTexture)target["maskMapTexture"]=assets.TextureId(layer.maskMapTexture);
            }
        }

        void CaptureAlphaPages()
        {
            foreach(var pair in heightIds){
                var tile=pair.Key;
                int n=tile.alphamapResolution,channels=tile.alphamapLayers;
                if(channels==0)continue;
                var record=(JObject)heights[pair.Value];
                if(channels!=(record["layers"] as JArray).Count)
                    throw new InvalidOperationException("Terrain layer count changed during export.");
                if(n<=32){
                    record["weights"]=Convert.ToBase64String(AlphaBytes(tile,0,0,n,channels));continue;
                }
                var pages=new JArray();
                var lookup=new Dictionary<string,int>(StringComparer.Ordinal);
                var ids=new JArray();
                int bytes=0;
                for(int y=0;y<n;y+=32)for(int x=0;x<n;x+=32){
                    var page=AlphaBytes(tile,x,y,32,channels);
                    var str=Convert.ToBase64String(page);
                    if(!lookup.TryGetValue(str,out var id)){
                        bytes+=page.Length;
                        id=pages.Count;lookup.Add(str,id);pages.Add(str);
                    }
                    ids.Add(id);
                }
                record["pages"]=pages;record["weightMap"]=ids;
                report.assets["terrainAlpha/"+tile.name+"/"+pair.Value]=bytes;
            }
        }
        static byte[] AlphaBytes(TerrainData tile,int left,int top,int edge,int channels)
        {
            var output=new byte[edge*edge*channels];
            int i=0;
            for(int y=0;y<edge;y+=32){
                int rows=Math.Min(32,edge-y);
                var input=tile.GetAlphamaps(left,top+y,edge,rows);
                for(int j=0;j<rows;j++)for(int x=0;x<edge;x++)for(int k=0;k<channels;k++)
                    output[i++]=(byte)Mathf.Clamp(Mathf.RoundToInt(input[j,x,k]*255),0,255);
            }
            return output;
        }
        int TerrainId(TerrainData tile,string path)
        {
            if(!tile)return -1;
            if(heightIds.TryGetValue(tile,out int old))return old;
            EnableTerrain();
            int id=heights.Count;
            heightIds.Add(tile,id);
            var n=tile.heightmapResolution;
            int resolution=n,side=n-1;
            int density=Math.Min(128,side);
            var record=new JObject{{"name",tile.name},{"size",V(tile.size)},{"n",resolution},
                {"density",density},{"trees",tile.treeInstanceCount},{"details",tile.detailResolution},
                {"patch",tile.detailResolutionPerPatch},{"baseMap",tile.baseMapResolution}};
            heights.Add(record);
            // Avoid an O(samples × levels) scan on the first frame of a
            // large authored heightfield. Include all parents in Unity's
            // row-major order. Height edits invalidate only touched branches.
            if(n>density+1){
                var extents=tile.GetPatchMinMaxHeights();
                var errors=tile.GetMaximumHeightError();
                int count=0;
                for(int patches=side>>4;patches>0;patches>>=1)count+=patches*patches;
                if(extents.Length==count&&errors.Length==count){
                    using var memory=new System.IO.MemoryStream(count*8);
                    using var writer=new System.IO.BinaryWriter(memory);
                    for(int i=0;i<count;i++){
                        writer.Write((ushort)Mathf.Clamp(Mathf.RoundToInt(extents[i].min*32766),0,32766));
                        writer.Write((ushort)Mathf.Clamp(Mathf.RoundToInt(extents[i].max*32766),0,32766));
                        writer.Write(errors[i]);
                    }
                    writer.Flush();
                    record["patchTable"]=Convert.ToBase64String(memory.ToArray());
                    report.assets["terrainPatches/"+tile.name+"/"+id]=count*8;
                }
                report.Warn("PS187",path,
                    $"Terrain queries and collision use all {n}×{n} heights. Display detail uses up to 64 patches per tile and navigation samples {density}×{density} cells. Split large tiles for finer slopes or holes.");
            }
            CaptureFoliage(tile,record,path);
            record["compressHoles"]=tile.enableHolesTextureCompression;
            var size=tile.size;
            if(!(size.x>0&&size.y>0&&size.z>0&&float.IsFinite(size.sqrMagnitude)))
                report.Error("PS189",path,"Terrain size must be positive and finite on every axis.");
            var grid=new byte[resolution*resolution*2];
            var holes=new byte[(side*side+7)/8];
            int at=0;
            for(int y=0;y<resolution;y++){
                var values=tile.GetHeights(0,y,n,1);
                for(int x=0;x<resolution;x++){
                    int height=Mathf.Clamp(Mathf.RoundToInt(values[0,x]*32766),0,32766);
                    grid[at++]=(byte)(height&255);grid[at++]=(byte)(height>>8);
                }
                if(y==side)continue;
                var area=tile.GetHoles(0,y,n-1,1);
                for(int x=0;x<side;x++)if(!area[0,x]){
                    int bit=y*side+x;
                    holes[bit>>3]|=(byte)(1<<(bit&7));
                }
            }
            grid=EncodeHeights(grid,record);
            record["heights"]=Convert.ToBase64String(grid);
            if(holes.Any(b=>b!=0))record["holes"]=Convert.ToBase64String(holes);
            var layers=tile.terrainLayers;
            int channels=layers.Length;
            record["layers"]=new JArray(layers.Select(TerrainLayerId));
            int alpha=tile.alphamapResolution;
            record["alpha"]=alpha;
            if(channels>0){
                int edge=Math.Min(alpha,Mathf.Clamp(assets.Limit,16,1024));
                byte[] maps;
                if(alpha==edge)maps=AlphaBytes(tile,0,0,edge,channels);
                else{
                    maps=new byte[edge*edge*channels];
                    for(int y=0;y<edge;y++){
                        var values=tile.GetAlphamaps(0,(2*y+1)*alpha/(2*edge),alpha,1);
                        for(int x=0;x<edge;x++)for(int i=0;i<channels;i++){
                            float v=values[0,(2*x+1)*alpha/(2*edge),i];
                            maps[(y*edge+x)*channels+i]=(byte)Mathf.Clamp(Mathf.RoundToInt(v*255),0,255);
                        }
                    }
                }
                record["texture"]=assets.TerrainAlbedo(tile,layers,edge,channels,maps);
                if(layers.Any(t=>t&&(t.normalMapTexture||t.maskMapTexture||t.metallic!=0)))
                    report.Warn("PS190",path,"Terrain layers are combined into one lit albedo. Normal, mask and metallic maps need material adaptation.");
            }
            report.assets["terrain/"+tile.name+"/"+id]=grid.Length+(record["holes"]==null?0:holes.Length);
            return id;
        }

        void CaptureTerrainCollider(TerrainCollider surface,JObject shape,string path)
        {
            if(!Standalone){shape["empty"]=true;return;}
            EnableTerrain();
            shape["terrainId"]=TerrainId(surface.terrainData,path);
            if(!surface.terrainData)shape["empty"]=true;
            CheckTerrainPose(surface.transform,path);
        }

        readonly HashSet<Transform> reviewedTiles=new HashSet<Transform>();
        void CheckTerrainPose(Transform target,string path)
        {
            if(!reviewedTiles.Add(target))return;
            if(Quaternion.Angle(target.rotation,Quaternion.identity)>.001f||
                (target.lossyScale-Vector3.one).sqrMagnitude>.000001f)
                report.Warn("PS189",path,"Use an unrotated unit-scale Terrain transform. Set TerrainData.size to change its dimensions.");
        }

        void CaptureTerrain(Terrain surface,JObject node,string path)
        {
            if(node["parts"]!=null){
                report.Error("PS189",path,"Put the Terrain and any Renderer on separate GameObjects.");
                return;
            }
            assets.forward=true;
            CheckTerrainPose(surface.transform,path);
            var tile=surface.terrainData;
            node["visible"]=surface.enabled&&surface.drawHeightmap&&tile;
            if(!Standalone){
                if(tile)node["parts"]=assets.TerrainSnapshot(tile);
                return;
            }
            EnableTerrain();
            var id=TerrainId(tile,path);
            var item=new JObject{{"id",id},{"enabled",surface.enabled},{"drawHeightmap",surface.drawHeightmap},
                {"drawTreesAndFoliage",surface.drawTreesAndFoliage},{"drawInstanced",surface.drawInstanced},
                {"ignoreQualitySettings",surface.ignoreQualitySettings},{"preserveTreePrototypeLayers",surface.preserveTreePrototypeLayers},
                {"treeLODBiasMultiplier",surface.treeLODBiasMultiplier},
                {"heightmapPixelError",surface.heightmapPixelError},{"heightmapMaximumLOD",surface.heightmapMaximumLOD},
                {"heightmapMinimumLODSimplification",surface.heightmapMinimumLODSimplification},
#if UNITY_6000_7_OR_NEWER
                {"enableHeightmapLODFrustumCulling",surface.enableHeightmapLODFrustumCulling},
#endif
                {"patchBoundsMultiplier",V(surface.patchBoundsMultiplier)},
                {"basemapDistance",surface.basemapDistance},{"treeDistance",surface.treeDistance},
                {"treeBillboardDistance",surface.treeBillboardDistance},{"treeCrossFadeLength",surface.treeCrossFadeLength},
                {"treeMaximumFullLODCount",surface.treeMaximumFullLODCount},{"detailObjectDistance",surface.detailObjectDistance},
                {"detailObjectDensity",surface.detailObjectDensity},{"allowAutoConnect",surface.allowAutoConnect},
                {"groupingID",surface.groupingID},{"neighbors",new JArray(new[]{surface.leftNeighbor,surface.topNeighbor,
                    surface.rightNeighbor,surface.bottomNeighbor}.Select(t=>t?Id(t.transform):0))}};
            node["terrain"]=item;
            node["renderFlags"]=new JArray((int)surface.shadowCastingMode,true,true,1,(int)surface.reflectionProbeUsage);
            if(surface.renderingLayerMask!=1)node["renderingLayerMask"]=surface.renderingLayerMask;
            if(surface.lightmapIndex!=-1)node["lightmapIndex"]=surface.lightmapIndex;
            var atlas=surface.lightmapScaleOffset;
            if(atlas!=new Vector4(1,1,0,0))node["lightmapST"]=new JArray(atlas.x,atlas.y,atlas.z,atlas.w);
#pragma warning disable CS0618
            int realtimeIndex=surface.realtimeLightmapIndex;
            var realtime=surface.realtimeLightmapScaleOffset;
#pragma warning restore CS0618
            if(realtimeIndex!=-1)node["realtimeLightmapIndex"]=realtimeIndex;
            if(realtime!=new Vector4(1,1,0,0))node["realLightmapST"]=new JArray(realtime.x,realtime.y,realtime.z,realtime.w);
            var template=surface.materialTemplate;
            if(template)item["material"]=assets.Surface(template,path);
            else item["material"]=JValue.CreateNull();
            var block=new MaterialPropertyBlock();
            surface.GetSplatMaterialPropertyBlock(block);
            if(!block.isEmpty){
                var values=assets.ReadBlock(block,template?new[]{template}:null);
                if(values!=null)node["block"]=values;
            }
            if(tile){
                var part=AssetCompiler.TerrainSurface();
                if(heights[id]["texture"]!=null)part["texture"]=heights[id]["texture"].ToString();
                node["parts"]=new JArray(part);
                if(countedTiles.Add(id)){
                    int density=heights[id]["density"].Value<int>(),step=(tile.heightmapResolution-1)/density,faces=0;
                    for(int y=0;y<density;y++)for(int x=0;x<density;x++)
                        if(!tile.IsHole(x*step+step/2,y*step+step/2))faces+=2;
                    if(faces>0){report.meshes++;report.triangles+=faces;}
                }
            }
            if(surface.materialTemplate&&surface.materialTemplate.shader&&
                !surface.materialTemplate.shader.name.Contains("Terrain/Lit")&&
                !surface.materialTemplate.shader.name.Contains("Terrain/Standard"))
                report.Warn("PS190",path,"Terrain combines its diffuse layers with the exported surface and splat block. Verify custom shader effects in Preview.");
        }
    }
}
