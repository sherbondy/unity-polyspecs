using System;
using UnityEngine;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RepositoryTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[4096];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    class Ancestor{ public class Legacy{} }
    class Board:Ancestor{
        public struct Rank{ public int stars; }
        public class Menu{ public class Action{} }
        internal class Drawer{ public static int Total(){return 7;} }
        protected class Rule{}
        private class Pin{ public int Count; }
        protected internal enum Page{ Start, End }
        private protected struct Gate{}
        public sealed class Item<T>{ }
        public class card{}
        class Card{}
    }
    class Rack<K>{
        public struct Cell{ public K key; }
        internal class Link<V>{ public K key; public V value; }
    }
    static BindingFlags All => BindingFlags.Public|BindingFlags.NonPublic;
    void Inspect(Type t){
        Note(t!=null);if(t==null)return;
        Note(t.IsNested);Note(t.IsNestedPublic);Note(t.IsNestedFamily);Note(t.IsNestedAssembly);
        Note(t.IsNestedPrivate);Note(t.IsNestedFamANDAssem);Note(t.IsNestedFamORAssem);Note(t.IsVisible);
        Note(t.IsGenericTypeDefinition); Note(t.ContainsGenericParameters);
        Note(t.Name.Length); Note((int)t.MemberType);Note(t.ReflectedType==t.DeclaringType);
    }
    void Start() {
        var t=typeof(Board);
        Check(t.GetNestedTypes().Length==4,"public set");
        var all=t.GetNestedTypes(All);
        Note(all.Length);
        foreach(var k in all) Inspect(k); End();
        for(int i=0;i<64;i++){
            BindingFlags f=(BindingFlags)i;
            Note(t.GetNestedTypes(f).Length);Note(t.GetNestedType("Pin",f)!=null);
            Note(t.GetNestedType("Menu",f)!=null);
        }
        End();
        foreach(var name in new[]{"Rank","rank","Drawer","Item","Item`1","Legacy","Menu+Action","","RepositoryTrial+Board+Menu","*.Menu"}){
            Note(t.GetNestedType(name)!=null);Note(t.GetNestedType(name,All|BindingFlags.IgnoreCase)!=null);
        }
        Note(t.GetNestedType("Menu").GetNestedType("Action")==typeof(Board.Menu.Action));
        all[0]=null;Note(t.GetNestedTypes(All)[0]!=null); End();
        Type cell=typeof(Rack<int>).GetNestedType("Cell");
        Type link=typeof(Rack<int>).GetNestedType("Link`1",All);
        Inspect(cell);Inspect(link);
        Note(cell==typeof(Rack<>).GetNestedType("Cell"));
        Note(cell.GetGenericArguments().Length);Note(link.GetGenericArguments().Length);
        Note(cell.DeclaringType==typeof(Rack<>));
        Note(cell.MakeGenericType(typeof(int))==typeof(Rack<int>.Cell));
        Note(link.MakeGenericType(typeof(int),typeof(bool))==typeof(Rack<int>.Link<bool>));
        End();
        foreach(var name in new[]{"Rank","Item`1","Menu","Pin","Legacy","M*","*"}){
            var found=t.GetMember(name,MemberTypes.NestedType,All);
            Note(found.Length);
            foreach(var m in found){Note(m.Name.Length);Note(m.DeclaringType==t);Note((int)m.MemberType);}
        }
        End();
        var box=Activator.CreateInstance(t.GetNestedType("Pin",All),true);
        var field=box.GetType().GetField("Count");field.SetValue(box,13);Note((int)field.GetValue(box));
        Note((int)t.GetNestedType("Drawer",All).GetMethod("Total").Invoke(null,null));
        End();
        try{t.GetNestedType(null);Note(false);}catch(ArgumentNullException){Note(true);}
        try{t.GetNestedType("card",All|BindingFlags.IgnoreCase);Note(false);}catch(AmbiguousMatchException){Note(true);}
        End(); complete=true;
    }
}
