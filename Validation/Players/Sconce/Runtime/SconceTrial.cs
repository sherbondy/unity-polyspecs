using System;
using UnityEngine;
using System.Collections.Generic;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SconceTrial : MonoBehaviour
{
    [Serializable]
    public sealed class Gain
    {
        public float scale=1.5f;
    }

    [Serializable]
    public sealed class Settings
    {
        public Gain motor=new Gain();
        public Gain[] stops={new Gain(),new Gain()};
        public List<Gain> levels=new List<Gain>{new Gain(),new Gain()};
        public Gain[] bays={new Gain()};
        public List<Gain> shelves=new List<Gain>{new Gain()};
        public int[] counts={1,2};
        public List<int> points=new List<int>{1,2};
        public List<Gain> drops=new List<Gain>{new Gain(),new Gain()};
        [NonSerialized] public int visits;
    }

    static class Registry
    {
        public static readonly Settings active=new Settings();
        public static readonly Gain first=active.motor;
        public static readonly Gain[] stops=active.stops;
        public static readonly Gain stop=active.stops[0];
        public static readonly List<Gain> levels=active.levels;
        public static readonly Gain level=active.levels[0];
        public static readonly Gain[] bays=active.bays;
        public static readonly Gain bay=active.bays[0];
        public static readonly List<Gain> shelves=active.shelves;
        public static readonly Gain shelf=active.shelves[0];
        public static readonly int[] counts=active.counts;
        public static readonly List<int> points=active.points;
        public static readonly List<Gain> drops=active.drops;
        public static readonly Gain drop=active.drops[0];
    }

    public Settings settings=Registry.active;
    [SerializeReference] public Gain linked=new Gain();
    [SerializeReference] public Gain alias;
    readonly Settings reader=Registry.active;

    public Rigidbody2D motor,carriage;
    int fixedCount;
    public int count, stage, checks;
    public int[] sections = new int[29];
    public float[] samples = new float[2048];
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

    void Identity(SconceTrial x)
    {
        Note(x.reader==x.settings);
        Note(x.settings==Registry.active);
        Note(x.settings.motor==Registry.first);
        Note(x.settings.stops==Registry.stops);
        Note(x.settings.stops[0]==Registry.stop);
        Note(x.settings.levels==Registry.levels);
        Note(x.settings.levels[0]==Registry.level);
        Note(x.linked==x.alias);
        Note(x.settings.motor.scale);
        Note(x.reader.motor.scale);
        Note(x.settings.stops[0].scale);
        Note(x.settings.levels[0].scale);
        Note(x.linked.scale);
        Note(x.reader.visits);
        Note(x.settings.bays==Registry.bays);
        Note(x.settings.bays[0]==Registry.bay);
        Note(x.settings.shelves==Registry.shelves);
        Note(x.settings.shelves[0]==Registry.shelf);
        Note(x.settings.counts==Registry.counts);
        Note(x.settings.points==Registry.points);
        Note(x.settings.drops==Registry.drops);
        Note(x.settings.drops[0]==Registry.drop);
        Note(Registry.bay.scale);
        Note(Registry.shelf.scale);
        Note(Registry.counts[0]);
        Note(Registry.points[1]);
        Note(Registry.drop.scale);
        Note(x.settings.bays[1].scale);
        Note(x.settings.shelves[1].scale);
        Note(x.settings.drops.Count);
        Check(x.linked==x.alias,"Managed identity");
    }

    void Start()
    {
        Identity(this);
        reader.visits++;
        var duplicate=Instantiate(this);
        duplicate.enabled=false;
        Identity(duplicate);
        Note(duplicate.linked==linked);
        Note(duplicate.settings.motor==settings.motor);
        Note(duplicate.settings.stops==settings.stops);
        Note(duplicate.settings.levels==settings.levels);
        Check(duplicate.linked!=linked,"Host isolation");
        Destroy(duplicate.gameObject);
        End();
    }

    void FixedUpdate()
    {
        fixedCount++;
        foreach(var body in new[]{motor,carriage}){
            float sign=body==motor?1:-1;
            var target=new Vector2(sign*(1+fixedCount*.08f),reader.motor.scale*.15f*fixedCount);
            var angle=sign*fixedCount*3;
            if(fixedCount<=9 || fixedCount>19 && fixedCount<=28){
                body.position=target;
                body.rotation=angle;
            }
            if(fixedCount>9 && fixedCount<=28){
                body.MovePosition(target+new Vector2(0,sign*.08f));
                body.MoveRotation(angle+sign*2);
            }
            if(fixedCount==29){
                body.linearVelocity=Vector2.right*(sign*.7f);
                body.angularVelocity=-sign*40;
            }
            if(fixedCount==34){
                body.position=sign*Vector2.up;
                body.rotation=sign*17;
            }
        }
    }

    void Record(Rigidbody2D body)
    {
        Note(body.position);
        Note(body.rotation);
        Note(body.linearVelocity);
        Note(body.angularVelocity);
        Note(body.transform.position);
        Note(body.transform.right);
        Check((int)body.interpolation==1,"Interpolation mode");
    }

    void LateUpdate()
    {
        if(complete)return;
        Note(fixedCount);
        Record(motor);
        Record(carriage);
        End();
        complete=stage==sections.Length;
    }
}
