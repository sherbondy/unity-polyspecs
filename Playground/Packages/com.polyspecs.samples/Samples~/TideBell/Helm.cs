using UnityEngine;
using UnityEngine.InputSystem;

namespace PolySpecs.Arcade.TideBell
{
    // A held hand owns steering until release. A projected pointer press
    // from that same hand must never start a second action.
    sealed class Helm
    {
        sealed class Hand
        {
            readonly InputAction position,rotation,select;
            public Hand(string path)
            {
                position=Bind(path+"/pointer/position",InputActionType.Value);
                rotation=Bind(path+"/pointer/rotation",InputActionType.Value);
                select=Bind(path+"/pointerActivated",InputActionType.Button);
            }
            public bool Held=>select.IsPressed();
            public bool Read(Transform space,out Ray ray)
            {
                var q=rotation.ReadValue<Quaternion>();
                ray=default;
                if(Quaternion.Dot(q,q)<.5f)return false;
                ray=new Ray(space.TransformPoint(position.ReadValue<Vector3>()),space.TransformDirection(q*Vector3.forward));
                return true;
            }
            public void Release()
            {
                position.Dispose();
                rotation.Dispose();
                select.Dispose();
            }
        }

        static InputAction Bind(string path,InputActionType type)
        {
            var action=new InputAction("Helm",type,path);
            action.Enable();
            return action;
        }
        readonly Hand left=new Hand("<HandInteraction>{LeftHand}");
        readonly Hand right=new Hand("<HandInteraction>{RightHand}");
        readonly InputAction point=Bind("<Pointer>/position",InputActionType.Value);
        readonly InputAction press=Bind("<Pointer>/press",InputActionType.Button);
        Hand owner;

        public bool Read(Camera eye,Transform space,out Ray ray)
        {
            if(owner!=null&&!owner.Held)owner=null;
            if(owner==null&&right.Held)owner=right;
            if(owner==null&&left.Held)owner=left;
            if(owner!=null)return owner.Read(space,out ray);
            if(press.IsPressed()){
                ray=eye.ScreenPointToRay(point.ReadValue<Vector2>());
                return true;
            }
            if(!right.Read(space,out ray)&&!left.Read(space,out ray))
                ray=eye.ScreenPointToRay(point.ReadValue<Vector2>());
            return false;
        }
        public void Release()
        {
            left.Release();
            right.Release();
            point.Dispose();
            press.Dispose();
        }
    }
}
