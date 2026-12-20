using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Editor
{
    // A default export has no desktop player. Recover component order from
    // saved scene identities while the prefab links are still intact. Cache
    // the text index for this compiler only. Never serialize project IDs.
    internal sealed class SavedOrder
    {
        sealed class Index
        {
            internal readonly Dictionary<ulong,int> records=new Dictionary<ulong,int>();
            internal Dictionary<(ulong,ulong),ulong> aliases;
        }
        readonly Dictionary<Scene,Index> indexes=new Dictionary<Scene,Index>();

        Index Read(Scene scene,BuildReport report)
        {
            if(indexes.TryGetValue(scene,out var index))return index;
            try{
                string path=FileUtil.GetPhysicalPath(scene.path);
                if(File.Exists(path)){
                    using var file=File.OpenText(path);
                    if(file.Peek()=='%'){
                        index=new Index();
                        index.aliases=SceneCompiler.SceneComponentIds(file,false,index.records);
                    }
                }
            }catch(Exception error)when(error is IOException||error is UnauthorizedAccessException){
                report.Warn("PS350",scene.path,"Cannot read the saved component order. Using traversal for unresolved instances.");
                index=new Index();
            }
            return indexes[scene]=index;
        }

        // A stripped reference in a text scene has a local lookup ID. That
        // number need not be the component's ID in the flattened player.
        // The latter combines the source object with the outer instance.
        internal static ulong Flatten(ulong instance,ulong source)=>
            instance==0?source:(instance^source)&0x7fffffffffffffffUL;

        internal ulong Local(Component c,GlobalObjectId id,BuildReport report)
        {
            if(!c||id.identifierType!=2||id.targetObjectId==0)return 0;
            var scene=c.gameObject.scene;
            if(!scene.IsValid()||string.IsNullOrEmpty(scene.path))return 0;
            var index=Read(scene,report);
            ulong source=id.targetObjectId,instance=id.targetPrefabId;
            // Binary scenes have no text index. A new object in a dirty
            // scene can have a provisional ID before it has been saved.
            if(index==null)return !scene.isDirty&&instance==0?source:0;
            int kind=PlayerOrder.ComponentClass(c);
            if(kind==0)return 0;
            if(instance==0)return index.records.TryGetValue(source,out var type)&&type==kind?source:0;
            if(!index.records.TryGetValue(instance,out var parent)||parent!=1001)return 0;
            if(index.aliases!=null&&index.aliases.TryGetValue((instance,source),out var alias)&&alias==0)return 0;
            return Flatten(instance,source);
        }


        // The scene API enumerates root transforms in the player file's
        // order. This is distinct from both the Editor hierarchy and the
        // order of enabled cameras. Keep object IDs and child order intact.
        internal Transform[] Roots(Scene scene,Transform[] nodes,PlayerOrder player,BuildReport report)
        {
            if(nodes.Length<2)return null;
            if(player!=null){
                var roots=new Dictionary<Transform,long>();
                if(player.Resolve(scene,roots)!=null&&nodes.All(t=>roots.ContainsKey(t))&&
                    nodes.Select(t=>roots[t]).Distinct().Count()==nodes.Length)
                    return nodes.OrderBy(t=>roots[t]).ToArray();
            }
#if UNITY_6000_7_OR_NEWER
            var ids=new GlobalObjectId[nodes.Length];
            GlobalObjectId.GetGlobalObjectIdsSlow(nodes,ids);
            var keys=nodes.Select((t,i)=>(node:t,type:PlayerOrder.ComponentClass(t),key:Local(t,ids[i],report))).ToArray();
            if(keys.Any(k=>k.key==0||k.type==0)||keys.Select(k=>(k.type,k.key)).Distinct().Count()!=nodes.Length)
                return null;
            return keys.OrderBy(k=>k.type).ThenBy(k=>k.key).Select(k=>k.node).ToArray();
#else
            return null;
#endif
        }

        // Bodies, constraints and contacts must agree on one complete
        // ordering. Mixing saved and unsaved proxies can change the shape
        // chosen in a simultaneous contact. Retain the fallback as a unit.
        internal Dictionary<Component,long> Planar(Component[] items,
            Dictionary<Transform,long> roots,BuildReport report)
        {
            var parents=items.Select(c=>c.transform.root).Distinct().ToArray();
            var all=items.Concat(parents).ToArray();
            var ids=new GlobalObjectId[all.Length];
            GlobalObjectId.GetGlobalObjectIdsSlow(all,ids);
            var keys=new (int type,ulong local)[all.Length];
            var unique=new HashSet<(int,ulong)>();
            for(int i=0;i<all.Length;i++){
                var key=(PlayerOrder.ComponentClass(all[i]),Local(all[i],ids[i],report));
                if(key.Item1==0||key.Item2==0||!unique.Add(key))return null;
                keys[i]=key;
            }
            // In a serialized level, each native class is contiguous and
            // its objects are ordered by flattened file ID within the class.
            var ranks=new Dictionary<Component,long>();
            long rank=0;
            foreach(int i in Enumerable.Range(0,items.Length).OrderBy(i=>keys[i]))
                ranks.Add(items[i],++rank);
            rank=0;
            foreach(int i in Enumerable.Range(items.Length,parents.Length).OrderBy(i=>keys[i]))
                roots.Add((Transform)all[i],++rank);
            return ranks;
        }
    }
}
