using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class CapsuleProbe : MonoBehaviour
    {
        public CharacterController body;
        public Vector3[] motions;
        public int hits,walls,flags,count,grounded;
        public Vector3 velocity;
        public float peak;
        public string lastSurface;
        void Update()
        {
            if(count>=motions.Length)return;
            flags|=(int)body.Move(motions[count++]);
            velocity=body.velocity;
            peak=Mathf.Max(peak,transform.position.y);
            if(body.isGrounded)grounded++;
            if(count==motions.Length&&walls>0&&(flags&5)==5&&peak>.19f&&peak<.215f&&
               transform.position.x>1.66f&&transform.position.x<1.69f&&Mathf.Abs(transform.position.y-.012f)<.001f&&grounded>=3)
                Debug.Log("PolySpecs swept controller PASS");
        }
        void OnControllerColliderHit(ControllerColliderHit hit)
        {
            if(hit.controller!=body)return;
            hits++;
            lastSurface=hit.gameObject.name;
            if(hit.normal.x<-.99f&&hit.moveLength>1f)walls++;
        }
    }
}
