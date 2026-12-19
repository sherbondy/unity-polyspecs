using UnityEngine;

// A mix of translation and spin exercises all three world axes before
// the first fixed step. Leave the forces and the motor response to PhysX.
public sealed class HingeFramesTrial : MonoBehaviour
{
    public int initialized,steps;
    void Awake()=>Launch();
    public void Launch()
    {
        var bodies=GetComponentsInChildren<Rigidbody>();
        for(int i=0;i<bodies.Length;i++){
            if(i<42||i%3!=2){
                bodies[i].linearVelocity=new Vector3(.8f,-.3f,.21f);
                bodies[i].angularVelocity=new Vector3(-2.1f,.65f,1.2f);
            }else bodies[i].linearVelocity=new Vector3(-.94f,0,0);
        }
        initialized=bodies.Length;
    }

    void FixedUpdate()=>steps++;
}
