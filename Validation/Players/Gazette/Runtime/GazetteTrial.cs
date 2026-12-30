using System;
using UnityEngine;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GazetteTrial : MonoBehaviour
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

    public class Ticket
    {
        public int serial;
        public Ticket() { serial=9; }
        public string Read(int n) => "ok";
        public static string Read(string label) => label;
    }
    public class Box<T>
    {
        public T element;
        public V Echo<V>(V value) => value;
    }
    void Describe(MemberInfo member)
    {
        Note((int)member.MemberType);
        Note(member.DeclaringType==typeof(Ticket));
        Note(member.DeclaringType==typeof(Box<>));
        Note(member.DeclaringType==typeof(Box<long>));
        Note(member.DeclaringType==null);
        Note(member.Module==typeof(Ticket).Module);
    }
    void Attempt(Action lookup)
    {
        try { lookup(); Note(0); }
        catch(ArgumentOutOfRangeException){Note(1);}
        catch(ArgumentException){Note(2);}
        catch(TypeLoadException){Note(3);}
        catch(MissingFieldException){Note(4);}
        catch(MissingMethodException){Note(5);}
        catch(InvalidOperationException){Note(6);}
        catch(NotSupportedException){Note(7);}
        catch(NotImplementedException){Note(8);}
        catch(Exception ex){Note(ex.GetType()==typeof(Exception)?9:10);}
    }
    void Start()
    {
        var subject=typeof(Ticket);
        var module=subject.Module;
        var id=module.ModuleHandle;
        var cursor=typeof(GazetteTrial).TypeHandle.GetModuleHandle();
        Note(id==cursor); Note(id!=typeof(int).Module.ModuleHandle);
        Note(id.Equals((object)cursor)); Note(id.GetHashCode()==cursor.GetHashCode());
        Note(id!=default(ModuleHandle)); Note(default(ModuleHandle).GetHashCode());
        Check(id==cursor,"module identity");
        End();
        int md=0,version=0,token=0;
        Attempt(()=>md=id.MDStreamVersion);
        Attempt(()=>version=module.MDStreamVersion);
        Attempt(()=>token=module.MetadataToken);
        Note(md); Note(version); Note(token);
        Note(module.Name==module.ScopeName);
        Note(module.ModuleVersionId!=Guid.Empty);
        Note(module.ModuleVersionId==subject.Module.ModuleVersionId);
        End();
        int typeToken=subject.MetadataToken;
        var linked=Type.GetTypeFromHandle(id.ResolveTypeHandle(typeToken));
        Note(linked==subject); Note(linked==module.ResolveType(typeToken));
        Describe(module.ResolveMember(typeToken));
        Check(linked==subject,"type identity");
        End();
        var field=subject.GetField("serial"); int fieldToken=field.MetadataToken;
        Note(field.FieldHandle==id.ResolveFieldHandle(fieldToken));
        var open=module.ResolveField(fieldToken);
        Note(open.FieldHandle==field.FieldHandle); Describe(module.ResolveMember(fieldToken));
        var obj=new Ticket();
        Note((int)open.GetValue(obj));
        open.SetValue(obj,13);
        Check(obj.serial==13,"field token");
        End();
        var method=subject.GetMethod("Read",new[]{typeof(int)});
        var ctor=subject.GetConstructor(Type.EmptyTypes);
        int methodToken=method.MetadataToken;
        var get=id.ResolveMethodHandle(methodToken);
        Note(get==method.MethodHandle); Note(module.ResolveMethod(methodToken).MethodHandle==get);
        Describe(module.ResolveMember(methodToken));
        Describe(module.ResolveMember(ctor.MetadataToken));
        Note(((MethodInfo)module.ResolveMethod(methodToken)).ReturnType==typeof(string));
        Check(get==method.MethodHandle,"overload identity");
        End();
        Type closed=typeof(Box<long>);
        var owner=closed.GetGenericTypeDefinition();
        int tk=closed.MetadataToken;
        var prefix=new[]{typeof(long).TypeHandle};
        var typeArgs=new[]{typeof(long)};
        var resolved=Type.GetTypeFromHandle(id.ResolveTypeHandle(tk,prefix,null));
        Note(resolved==closed); Note(resolved==owner);
        Note(module.ResolveType(tk)==owner); Note(module.ResolveType(tk,typeArgs,null)==owner);
        int ft=closed.GetField("element").MetadataToken;
        Describe(module.ResolveField(ft,typeArgs,null));
        Note(id.ResolveFieldHandle(ft,prefix,null)==closed.GetField("element").FieldHandle);
        var gen=closed.GetMethod("Echo").MakeGenericMethod(typeof(int));
        int mt=gen.MetadataToken;
        var types=new[]{typeof(int)};
        var typesH=new[]{typeof(int).TypeHandle};
        var fn=module.ResolveMethod(mt,typeArgs,types);
        Describe(fn);Note(fn.IsGenericMethodDefinition);
        Note(id.ResolveMethodHandle(mt,prefix,typesH)==gen.MethodHandle);
        End();
        Attempt(()=>module.ResolveField(0)); Attempt(()=>module.ResolveMethod(-1));
        Attempt(()=>module.ResolveType(methodToken)); Attempt(()=>module.ResolveMethod(fieldToken));
        Attempt(()=>module.ResolveMember(0));
        Attempt(()=>id.ResolveFieldHandle(0)); Attempt(()=>id.ResolveMethodHandle(-1));
        Attempt(()=>id.ResolveTypeHandle(methodToken)); Attempt(()=>id.ResolveMethodHandle(fieldToken));
        Attempt(()=>default(ModuleHandle).ResolveTypeHandle(typeToken));
        End(); complete=true;
    }
}
