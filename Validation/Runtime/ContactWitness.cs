using UnityEngine;

// Attach at run time so the probe observes the same callback routing as
// spawned gameplay scripts, including changes made inside a callback.
public sealed class ContactWitness : MonoBehaviour
{
    public int entries,stays,exits,begins,continues,ends;
    public Vector2 position,normal,velocity;
    public bool active,enabledPoint,reused,disableOnEnter,readDuringExit;
    public float separation,impulse;
    public Collider2D source;
    Collision2D last;
    void Observe(Collision2D hit){
        reused=ReferenceEquals(last,hit);last=hit;
        active=hit.enabled;
        var point=hit.GetContact(0);
        position=point.point;normal=point.normal;velocity=point.relativeVelocity;
        enabledPoint=point.enabled;separation=point.separation;impulse=point.normalImpulse;
    }
    void OnTriggerEnter2D(Collider2D other){begins++;}
    void OnTriggerStay2D(Collider2D other){continues++;}
    void OnTriggerExit2D(Collider2D other){ends++;}
    void OnCollisionEnter2D(Collision2D hit){
        entries++;
        Observe(hit);
        if(disableOnEnter)source.enabled=false;
    }
    void OnCollisionStay2D(Collision2D hit){
        stays++;
        Observe(hit);
    }
    void OnCollisionExit2D(Collision2D hit){
        exits++;
        readDuringExit=source.IsTouching(hit.collider);
    }
}
