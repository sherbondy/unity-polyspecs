// Validation only. Compile in the isolated Spatial UI lab in place of the
// platform input assembly. It provides just the fields used by InputManager.
using System.Collections.Generic;
using PolySpecs;
using UnityEngine;
using Contact = UnityEngine.InputSystem.EnhancedTouch.Touch;
using Phase = UnityEngine.InputSystem.TouchPhase;

namespace ByteDance.PICO.SpatialAdapter
{
    public enum InteractionType { Touch, Pinch, IndirectPinch }

    public struct SpatialInputState
    {
        public int interactionId;
        public InteractionType type;
        public Phase phase;
        public GameObject targetObject;
        public Vector3 currentPosition;
        public Quaternion deviceRotation;
    }

    public static class SpatialInputSupport
    {
        static readonly Dictionary<int,SpatialInputState> held = new Dictionary<int,SpatialInputState>();

        static GameObject Pick(Ray ray,out Vector3 hit)
        {
            GameObject first = null;
            float distance = Camera.main.farClipPlane;
            hit = Vector3.zero;
            foreach (var result in Physics.RaycastAll(ray,distance,-1,QueryTriggerInteraction.Collide))
            {
                if (result.distance>distance) continue;
                var pointer = result.collider.GetComponentInParent<global::PICO.SpatialDemo.ISpatialPointer>() as MonoBehaviour;
                if (!pointer) continue;
                distance = result.distance;
                first = pointer.gameObject;
                hit = result.point;
            }
            return first;
        }

        public static SpatialInputState GetInputState(Contact contact)
        {
            var phase = contact.phase;
            bool spatial = SpatialInput.TryGetSource(contact,out var source) && source!=SpatialSource.Touch;
            var point = spatial ? SpatialInput.Get(source) : default;
            int id = spatial ? (int)source-1 : contact.finger.index+2;
            var ray = spatial ? point.Ray : Camera.main.ScreenPointToRay(contact.screenPosition);
            if (phase==Phase.Began)
            {
                var obj = Pick(ray,out var hit);
                held[id] = new SpatialInputState {
                    interactionId=id,
                    type=!spatial ? InteractionType.Touch :
                        point.Mode==SpatialMode.Ray ? InteractionType.IndirectPinch : InteractionType.Pinch,
                    currentPosition=hit,
                    targetObject=obj
                };
            }
            if (!held.TryGetValue(id,out var state)) return default;
            state.phase=phase;
            state.deviceRotation=spatial ? point.Rotation : Quaternion.identity;
            if (state.targetObject && phase!=Phase.Canceled)
            {
                // Retain the selected collider while dragging across its siblings.
                var normal=state.targetObject.transform.forward;
                float denominator=Vector3.Dot(ray.direction,normal);
                if(Mathf.Abs(denominator)>.0001f)
                {
                    float t=Vector3.Dot(state.currentPosition-ray.origin,normal)/denominator;
                    if(t>=0)state.currentPosition=ray.GetPoint(t);
                }
            }
            if (phase==Phase.Ended || phase==Phase.Canceled) held.Remove(id);
            return state;
        }
    }
}
