using UnityEngine;

// A shared target driven by fixed-time motion so that followers never depend
// on unspecified same-phase Update order. Only this input is authored by us.
[DefaultExecutionOrder(-20000)]
public sealed class SampleStimulus : MonoBehaviour
{
    public Rigidbody2D dragProbe;
    public Rigidbody2D gravityProbe;
    public Transform triggerVisitor;
    public Rigidbody lift;
    public Transform boundary;
    int step;
    public void Awake()
    {
        dragProbe.linearVelocity=new Vector2(1.25f,-3.5f);
        gravityProbe.linearVelocity=Vector2.up*2f;
    }
    void FixedUpdate()
    {
        // Compare the previous step with the measured Unity baseline before
        // applying input 37, independent of the simulator's render cadence.
        if(++step==37)
        {
            bool pass=Mathf.Abs(lift.linearVelocity.y-1.7f)<.0005f&&
                Mathf.Abs(gravityProbe.linearVelocity.y+9.968194f)<.0005f&&
                Vector3.Distance(boundary.position,new Vector3(.325f,.22f,1.225f))<.0005f;
            PolySpecs.LensBridge.Send("checks.motion",pass?"PASS":"FAIL");
        }
        float t=Time.fixedTime;
        transform.position=new Vector3(.6f+Mathf.Sin(2.3f*t)*.5f,.4f+Mathf.Cos(t)*.3f,1.5f+Mathf.Sin(t)*.4f);
        transform.rotation=Quaternion.Euler(0,t*29f,0);
        triggerVisitor.position = new Vector3(t<.99f?10f:14f,0f,0f);
    }
}
