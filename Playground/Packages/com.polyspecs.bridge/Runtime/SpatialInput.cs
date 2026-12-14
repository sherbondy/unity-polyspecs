using UnityEngine;
using Object = UnityEngine.Object;
using Contact = UnityEngine.InputSystem.EnhancedTouch.Touch;

#if UNITY_EDITOR
[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("PolySpecs.Editor")]
#endif

namespace PolySpecs
{
    /// <summary>Stable independent interaction slots. A touch never consumes a tracked hand's slot.</summary>
    public enum SpatialSource { Touch, Left, Right }

    /// <summary>Where a selection originated. Direct uses a fingertip volume, ray uses a tracked aim pose.</summary>
    public enum SpatialMode { Touch, Ray, Direct, Poke }

    /// <summary>A Unity-world sample for one pointer, valid for this frame. Coordinates use the bottom-left viewport convention.</summary>
    public readonly struct SpatialPointer
    {
        public readonly SpatialSource Source;
        public readonly SpatialMode Mode;
        public readonly bool Tracked, Down, Held, Up, Canceled;
        public readonly float Strength;
        public readonly Vector2 Viewport;
        public readonly Ray Ray;
        public readonly Vector3 Point;
        public readonly Quaternion Rotation;
        /// <summary>Object beneath the pointer now, or null when the ray misses.</summary>
        public readonly GameObject Target;
        /// <summary>Selection on press. Remains available through the release frame.</summary>
        public readonly GameObject Captured;

        internal SpatialPointer(SpatialSource source,SpatialMode mode,bool valid,bool down,bool held,bool up,bool canceled,
            float strength,Vector2 screen,Ray ray,Vector3 point,Quaternion rotation,GameObject target,GameObject captured)
        {
            Source=source;Mode=mode;Tracked=valid;Down=down;Held=held;Up=up;Canceled=canceled;Strength=strength;
            Viewport=screen;Ray=ray;Point=point;Rotation=rotation;Target=target;Captured=captured;
        }

        /// <summary>Project the pointing ray onto a plane. Reject a parallel ray, a lost source or a plane behind the user.</summary>
        public bool TryProject(Vector3 origin,Vector3 normal,out Vector3 point)
        {
            point=Vector3.zero;
            float denominator=Vector3.Dot(Ray.direction,normal);
            if(!Tracked||Mathf.Abs(denominator)<.000001f)return false;
            float distance=Vector3.Dot(origin-Ray.origin,normal)/denominator;
            if(distance<0||!float.IsFinite(distance))return false;
            point=Ray.GetPoint(distance);return true;
        }
    }

    /// <summary>Multi-pointer input in Unity coordinates. Works with a mouse, a replay, Play to Lens and standalone Lenses.</summary>
    public static class SpatialInput
    {
        sealed class Slot
        {
            internal SpatialMode mode;
            internal bool held,valid;
            internal int down=-1,up=-1,canceled=-1,frame=-1;
            internal float strength;
            internal Vector2 viewport;
            internal Ray ray;
            internal Vector3 point;
            internal Quaternion rotation=Quaternion.identity;
            internal GameObject target,captured;
        }
        static readonly Slot[] slots={new Slot(),new Slot(),new Slot()};
        static int primary=-1;
        internal static bool Valid(Vector3 p)=>float.IsFinite(p.x)&&float.IsFinite(p.y)&&float.IsFinite(p.z);
        internal static bool Valid(Quaternion q)=>float.IsFinite(q.x)&&float.IsFinite(q.y)&&float.IsFinite(q.z)&&float.IsFinite(q.w)&&Quaternion.Dot(q,q)>.000001f;

#if UNITY_EDITOR
        internal static System.Func<Contact, SpatialSource?> ContactSource;
#endif
        /// <summary>Resolve a current Enhanced Touch record to its originating PolySpecs pointer.
        /// Returns false for other screens, additional display contacts and expired records.</summary>
        public static bool TryGetSource(Contact touch, out SpatialSource source)
        {
#if UNITY_EDITOR
            if (touch.valid && ContactSource != null && ContactSource(touch) is SpatialSource linked)
            {
                source = linked;
                return true;
            }
#endif
            source = default;
            return false;
        }

        /// <summary>Get a sample. In the editor the Touch slot falls back to the main camera and local pointer.</summary>
        public static SpatialPointer Get(SpatialSource source)
        {
            int index=(int)source;
            if((uint)index>=3)return default;
            int frame=Time.frameCount;
            var slot=slots[index];
            if(source==SpatialSource.Touch&&!SpecsInput.IsRemote&&slot.frame!=frame)
            {
                var camera=Camera.main;
                if(camera)
                {
                    var view=SpecsInput.Pointer;
                    var ray=camera.ViewportPointToRay(view);
                    bool hit=Physics.Raycast(ray,out var result,Mathf.Infinity,Physics.DefaultRaycastLayers,QueryTriggerInteraction.Collide);
                    var target=hit?result.collider.gameObject:null;
                    bool pressed=SpecsInput.Down;
                    var point=hit?result.point:ray.GetPoint(2);
                    var rotation=Quaternion.LookRotation(ray.direction,camera.transform.up);
                    if(pressed)Update(slot,SpatialMode.Touch,view,ray,point,rotation,target,true,1);
                    Update(slot,SpatialMode.Touch,view,ray,point,rotation,target,SpecsInput.Held,SpecsInput.Held?1:0);
                }
                else if(slot.valid)Cancel(source);
            }
            return new SpatialPointer(source,slot.mode,slot.valid,slot.down==frame,slot.held,slot.up==frame,slot.canceled==frame,
                slot.strength,slot.viewport,slot.ray,slot.point,slot.rotation,slot.target,
                slot.held||slot.up==frame?slot.captured:null);
        }

        /// <summary>Feed a full pointer frame on Unity's main thread. Also drives the legacy single-action input.</summary>
        public static void Submit(SpatialSource source,SpatialMode mode,Vector2 viewport,Ray ray,Vector3 point,
            Quaternion rotation,GameObject target,bool held,float strength)
        {
            int index=(int)source;
            if((uint)index>=3||(uint)mode>=4||!Valid(viewport)||!Valid(point)||!Valid(rotation)||!Valid(ray.origin)||
               !Valid(ray.direction)||ray.direction.sqrMagnitude<.000001f||!float.IsFinite(strength))return;
            viewport=new Vector2(Mathf.Clamp01(viewport.x),Mathf.Clamp01(viewport.y));
            Update(slots[index],mode,viewport,ray,point,Quaternion.Normalize(rotation),target,held,Mathf.Clamp01(strength));
            if(primary<0||primary==index)
            {
                primary=held?index:-1;
                SpecsInput.Submit(viewport,held);
            }
        }
        static void Update(Slot slot,SpatialMode mode,Vector2 view,Ray ray,Vector3 position,Quaternion rotation,GameObject target,bool held,float strength)
        {
            int frame=Time.frameCount;
            if(held&&!slot.held){slot.down=frame;slot.captured=target;}
            if(!held&&slot.held)slot.up=frame;
            if(!held&&slot.up!=frame)slot.captured=null;
            slot.valid=true;slot.frame=frame;slot.mode=mode;slot.strength=strength;slot.held=held;
            slot.viewport=view;slot.ray=ray;slot.point=position;slot.rotation=rotation;slot.target=target;
        }
        /// <summary>Cancel a single pointer, for example when tracking is lost during a grab.</summary>
        public static void Cancel(SpatialSource source)
        {
            int index=(int)source;
            if((uint)index>=3)return;
            var slot=slots[index];
            if(slot.held)slot.up=Time.frameCount;
            slot.valid=false;slot.held=false;slot.strength=0;slot.target=null;slot.canceled=Time.frameCount;slot.frame=Time.frameCount;
            if(primary==index){primary=-1;SpecsInput.Submit(slot.viewport,false);}
            SpecsHands.Lost(source);
        }
        /// <summary>Clear tracking, held buttons, gesture samples and touch capture.</summary>
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        public static void Reset()
        {
            for(int i=0;i<3;i++)slots[i]=new Slot();
            primary=-1;SpecsInput.Disconnect();SpecsHands.Lost(SpatialSource.Left);SpecsHands.Lost(SpatialSource.Right);
            SpecsSurface.Clear();
        }
    }
}
