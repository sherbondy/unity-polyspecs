using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class WicketTrial : MonoBehaviour
{
    public CapsuleCollider2D arch;
    public CircleCollider2D eye;
    public SphereCollider ball;
    public BoxCollider bar;
    public Animator clock;
    public AnimationClip source;
    public SpriteRenderer photo;
    public int count, stage, checks;
    public int[] sections = new int[19];
    public float[] samples = new float[8192];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Snapshot()
    {
        Check(photo.sprite!=null && arch.size.y>0 && eye.radius>0 && ball.radius>0,"Live channels");
        Note(photo.sprite.rect.x);
        Note(arch.offset.x);
        Note(arch.offset.y);
        Note(arch.size.y);
        Note(eye.radius);
        Note(bar.center.x);
        Note(bar.size.y);
        Note(ball.radius);
    }

    void Record()
    {
        var info=clock.GetCurrentAnimatorStateInfo(0);
        Note(info.IsName("Base Layer.Opening"));
        Note(info.normalizedTime);
        Note(info.length);
        Snapshot();
    }

    void Sample(int key)
    {
        float t=key/12f;
        foreach(float advance in new[]{-.002f,-.0002f,-.00002f,-.000002f,-.000001f,-.0000005f,-.00000025f,-.00000012f,-.00000006f,0f,.000002f}){
            source.SampleAnimation(photo.gameObject,t+advance);
            Snapshot();
        }
    }

    // More clocks change the sample rate, clip length or both.
    void Probe(string name,int frames,int fps)
    {
        for(int i=1;i<frames;i++){
            int exact=BitConverter.SingleToInt32Bits((float)i/frames);
            for(int j=-4;j<=2;j++){
                float phase=BitConverter.Int32BitsToSingle(exact+j);
                clock.Play(name,0,phase);
                clock.Update(0);
                var state=clock.GetCurrentAnimatorStateInfo(0);
                Check(state.IsName(name)&&Mathf.Abs(state.length-(float)frames/fps)<.00001f,"Wrong clock");
                if(i==1&&j==-4)Note(state.length);
                Note(bar.center.y);
                Note(state.normalizedTime);
                Note(photo.sprite.rect.x);
            }
        }
        End();
    }

    void Update()
    {
        if(complete)return;
        // Keep all clock advances inside this one Update so rendering rate
        // does not change the sample interval and the cut time.
        for(int i=0;i<3;i++){
            Sample(i==0?2:i==1?12:15);
            End();
        }
        foreach(float delta in new[]{1/30f,1/48f,.119f}){
            clock.Play("Base Layer.Opening",0,0);
            clock.Update(0);
            Record();
            for(int i=0;i<68;i++){
                clock.Update(delta);
                Record();
            }
            End();
        }
        // Compare direct state seeks with normal progression to a key.
        foreach (float phase in new[]{.125f,.75f,.9375f}){
            foreach(float distance in new[]{.002f,.0002f,.00002f,.000002f,.000001f,.0000005f,.00000025f,.00000012f,.00000006f,0f,-.000002f}){
                clock.Play("Base Layer.Opening",0,phase-distance);
                clock.Update(0);
                Record();
            }
            End();
        }
        clock.Play("Base Layer.Opening",0,0);
        clock.Update(0);
        clock.Update(1f/60);
        for(int i=0;i<42;i++){
            Record();
            clock.Update(1f/30);
        }
        End();
        // Float seeks around each turn of the flipbook compare direct
        // sampling in seconds with Mecanim's normalized state clock.
        for(int i=1;i<16;i++){
            int exact=BitConverter.SingleToInt32Bits(i/16f);
            for(int j=-4;j<=2;j++){
                float phase=BitConverter.Int32BitsToSingle(exact+j);
                float elapsed=phase*source.length;
                source.SampleAnimation(photo.gameObject,elapsed);
                Note(elapsed);
                Note(photo.sprite.rect.x);
                clock.Play("Base Layer.Opening",0,phase);
                clock.Update(0);
                Note(clock.GetCurrentAnimatorStateInfo(0).normalizedTime);
                Note(photo.sprite.rect.x);
                Check(photo.sprite!=null,"Missing sprite at seek");
            }
        }
        End();
        Probe("Base Layer.Clock16_24",16,24);
        Probe("Base Layer.Clock16_8",16,8);
        Probe("Base Layer.Clock32_24",32,24);
        Probe("Base Layer.Clock12_24",12,24);
        Probe("Base Layer.Clock15_15",15,15);
        Probe("Base Layer.Clock24_30",24,30);
        Probe("Base Layer.Clock20_12",20,12);
        Probe("Base Layer.Clock23_29",23,29);
        complete=true;
    }
}
