#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("PolySpecs.Checks.PlayMode")]
[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("PolySpecs.Checks.Editor")]

namespace PolySpecs
{
    // A live frame carries signed 32-bit handles. A Unity EntityId can be
    // wider than a JS safe integer, and its version changes on slot reuse.
    // Keep the entire key in the Editor. Never put a hash on the wire.
    internal static class LiveObjectIds
    {
#if UNITY_6000_4_OR_NEWER
        internal sealed class Table
        {
            readonly Dictionary<EntityId,int> handles=new Dictionary<EntityId,int>();
            int last;

            internal int Map(EntityId key,bool create)
            {
                if(key==EntityId.None)return 0;
                if(handles.TryGetValue(key,out var handle))return handle;
                if(!create)return 0;
                handle=checked(++last);
                handles.Add(key,handle);
                return handle;
            }

            // Drop objects outside a replacement snapshot without recycling
            // their numbers while older messages may still be in flight.
            internal void Retain(HashSet<int> snapshot)
            {
                List<EntityId> obsolete=null;
                foreach(var pair in handles)
                    if(!snapshot.Contains(pair.Value))(obsolete??=new List<EntityId>()).Add(pair.Key);
                if(obsolete!=null)foreach(var key in obsolete)handles.Remove(key);
            }
        }
        static Table current=new Table();
#endif
        internal static int Get(GameObject value,bool create=false)
        {
            if(!value)return 0;
#if UNITY_6000_4_OR_NEWER
            return current.Map(value.GetEntityId(),create);
#else
            return value.GetInstanceID();
#endif
        }
        internal static void Retain(HashSet<int> snapshot)
        {
#if UNITY_6000_4_OR_NEWER
            current.Retain(snapshot);
#endif
        }

        internal static void Reset()
        {
#if UNITY_6000_4_OR_NEWER
            current=new Table();
#endif
        }
    }
}
#endif
