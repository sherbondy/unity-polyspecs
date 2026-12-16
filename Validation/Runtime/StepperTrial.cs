using System;
using UnityEngine;
using UnityEngine.SceneManagement;

// Observe the effect of later teleports on a motion target in the same
// simulation step. A local scene keeps game and project physics separate.
public sealed class StepperTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[2048];
    void Check(bool ok){if(!ok)throw new Exception("physics step");checks++;}
    void Read(Rigidbody2D b){
        samples[count++]=b.position.x;samples[count++]=b.position.y;samples[count++]=b.rotation;
        samples[count++]=b.transform.position.x;samples[count++]=b.transform.position.y;
        samples[count++]=b.linearVelocity.x;samples[count++]=b.linearVelocity.y;
        samples[count++]=b.angularVelocity;
    }
    void Start(){
        var scene=SceneManager.CreateScene("Local stepper",new CreateSceneParameters(LocalPhysicsMode.Physics2D));
        try{
            var plane=scene.GetPhysicsScene2D();
            Check(plane.IsValid()&&plane!=Physics2D.defaultPhysicsScene);
            var pos=new Vector2(.5f,.25f);
            var next=new Vector2(.25f,-.25f);
            for(int k=0;k<2;k++)for(int i=0;i<20;i++){
                var go=new GameObject("Probe");
                SceneManager.MoveGameObjectToScene(go,scene);
                go.transform.position=Vector3.right*(3*i+64*k);
                var b=go.AddComponent<Rigidbody2D>();
                b.bodyType=k==0?RigidbodyType2D.Kinematic:RigidbodyType2D.Dynamic;
                b.gravityScale=0;
                Physics2D.SyncTransforms();
                var start=b.position;
                var a=start+pos;
                var c=start+next;
                Check(plane.Simulate(1f/32));
                if(i==11||i==12||i==13){
                    b.linearVelocity=new Vector2(.25f,.125f);b.angularVelocity=32;
                }
                if(i!=13)b.MovePosition(a);
                if(i!=12)b.MoveRotation(15);
                if(i==1)b.position=c;
                if(i==2)b.rotation=25;
                if(i==3){b.position=c;b.rotation=25;}
                if(i==4)b.MovePosition(c);
                if(i==5)b.MoveRotation(25);
                if(i==6){b.position=c;b.MoveRotation(25);}
                if(i==7){b.rotation=25;b.MovePosition(c);}
                if(i==8)b.linearVelocity=new Vector2(.25f,.125f);
                if(i==9)b.angularVelocity=32;
                if(i==10)b.SetRotation(Quaternion.Euler(0,0,25));
                if(i==14)b.position=start;
                if(i==15)b.rotation=0;
                if(i==16)go.transform.position=c;
                if(i==17)go.transform.rotation=Quaternion.Euler(0,0,25);
                if(i==18){b.MovePositionAndRotation(c,25);b.linearVelocityX=.5f;}
                if(i==19){b.MovePositionAndRotation(c,Quaternion.Euler(0,0,25));b.linearVelocityY=-.5f;}
                Read(b);
                Check(plane.Simulate(1f/32));Read(b);
                Check(plane.Simulate(1f/32));Read(b);
            }
            complete=true;
        }catch(Exception e){failure=e.Message;}
        finally{SceneManager.UnloadSceneAsync(scene);}
    }
}
