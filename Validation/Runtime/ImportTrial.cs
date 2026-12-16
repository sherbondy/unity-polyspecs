using System;
using System.Runtime.InteropServices;
using System.Text;
using UnityEngine;

// One client of the same C ABI on both targets. No PolySpecs dependency.
public sealed class ImportTrial : MonoBehaviour
{
    public bool complete;
    public int checks,count;
    public string failure;
    public float[] samples=new float[4096];

    const string MathLib="trailmath";
    [StructLayout(LayoutKind.Sequential)]
    public struct Sample {public Vector3 position,velocity;public double time;}
    [StructLayout(LayoutKind.Sequential,Pack=1)]
    public struct Packed {public byte key;public double value;public ushort step;}
    [StructLayout(LayoutKind.Sequential)]
    public struct Flags {public bool visible;[MarshalAs(UnmanagedType.U1)] public bool active;}
    [StructLayout(LayoutKind.Sequential)]
    public struct Hash128Value {public ulong low,high;}
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    public delegate int Map(int value);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    public delegate int Edit(ref int value,float amount);

    [DllImport(MathLib,CallingConvention=CallingConvention.Cdecl,EntryPoint="scramble")]static extern uint Next(uint value);
    [DllImport(MathLib)]static extern sbyte invert_small(sbyte value);
    [DllImport(MathLib)]static extern ushort blend_short(short left,ushort right);
    [DllImport(MathLib)]static extern ulong mix64(ulong value,long mask);
    [DllImport(MathLib)]static extern double weighted(double value,float scale,int offset);
    [DllImport(MathLib)][return:MarshalAs(UnmanagedType.U1)]static extern bool negate_flag([MarshalAs(UnmanagedType.U1)]bool value);
    [DllImport(MathLib)]static extern bool negate_boolean(bool value);
    [DllImport(MathLib)]static extern Flags cycle_flags(Flags value);
    [DllImport(MathLib)]static extern Vector3 sum(Vector3 a,Vector3 b);
    [DllImport(MathLib)]static extern Sample advance(Sample state,double dt);
    [DllImport(MathLib)]static extern void integrate([In,Out]Sample[] states,UIntPtr size,double dt);
    [DllImport(MathLib)]static extern Packed alter_packed(Packed state);
    [DllImport(MathLib)]static extern int aliased(ref int a,ref int b);
    [DllImport(MathLib)]static extern void swap_values(ref int a,ref int b);
    [DllImport(MathLib)]static extern void decompose(int n,out int whole,out int remainder);
    [DllImport(MathLib)]static extern int shared_bytes([In,Out]byte[] a,[In,Out]byte[] b,int length);
    [DllImport(MathLib)]static extern int count_chars([MarshalAs(UnmanagedType.LPUTF8Str)]string text);
    [DllImport(MathLib,CharSet=CharSet.Unicode,ExactSpelling=true)]static extern int count_wide(string text);
    [DllImport(MathLib)][return:MarshalAs(UnmanagedType.LPStr)]static extern string echo_buffer(string text);
    [DllImport(MathLib)]static extern void upper_ascii([In,Out]StringBuilder text,int capacity);
    [DllImport(MathLib,CharSet=CharSet.Unicode,ExactSpelling=true)]static extern void replace_wide([Out]StringBuilder text,int capacity);
    [DllImport(MathLib,SetLastError=true)]static extern int set_failure(int code);
    [DllImport(MathLib)]static extern int scan(Map callback,int n);
    [DllImport(MathLib)]static extern int edit(Edit fn,int initial);
    [DllImport(MathLib)]static extern int add_memory(IntPtr ptr,int count);

    [DllImport("average")]static extern IntPtr begin_average();
    [DllImport("average")]static extern double push_sample(IntPtr state,int value);
    [DllImport("average")]static extern IntPtr same_average(IntPtr state);
    [DllImport("average")]static extern void end_average(ref IntPtr state);

    [DllImport("xxhash")]static extern uint XXH_versionNumber();
    [DllImport("xxhash")]static extern uint XXH32(byte[] data,UIntPtr len,uint seed);
    [DllImport("xxhash")]static extern ulong XXH64(byte[] data,UIntPtr len,ulong seed);
    [DllImport("xxhash")]static extern ulong XXH3_64bits(byte[] data,UIntPtr len);
    [DllImport("xxhash")]static extern Hash128Value XXH3_128bits(byte[] data,UIntPtr len);
    [DllImport("xxhash")]static extern IntPtr XXH64_createState();
    [DllImport("xxhash")]static extern int XXH64_reset(IntPtr state,ulong seed);
    [DllImport("xxhash")]static extern int XXH64_update(IntPtr state,byte[] data,UIntPtr len);
    [DllImport("xxhash")]static extern ulong XXH64_digest(IntPtr state);
    [DllImport("xxhash")]static extern int XXH64_freeState(IntPtr state);

    void Require(bool ok,string reason){++checks;if(!ok)throw new Exception(reason);}
    void Number(float value){samples[count++]=value;}
    void Bits(ulong value)
    {
        for(int i=0;i<4;i++){Number(value&65535);value>>=16;}
    }
    void Text(string value){Number(value.Length);foreach(char ch in value)Number(ch);}
    void Data(Sample s){
        Number(s.position.x);Number(s.position.y);Number(s.position.z);
        Number(s.velocity.x);Number(s.velocity.y);Number(s.velocity.z);
        Number((float)s.time);
    }

    static int Transform(int n){return (int)Next((uint)n)&255;}
    static int Add(ref int n,float amount){n+=(int)(amount*2);return n*3;}
    void Arguments()
    {
        Require(IntPtr.Size==8&&UIntPtr.Size==8,"width");
        var fn=new Func<uint,uint>(Next);
        uint seed=0x800007f0;
        for(int i=0;i<16;i++){
            uint x=fn(seed);
            Require(x==unchecked(seed*1664525+1013904223),"method group");
            Bits(x);seed=x;
            Number(invert_small((sbyte)(i-9)));
            Number(blend_short((short)(i-12),0xf0ac));
            Bits(mix64(0x12345678fedcba98UL+(uint)i,-541210229001L));
            Number((float)weighted(-4.5f+i,.125f,i));
            bool value=i%2==0;
            Require(negate_flag(value)!=value&&negate_boolean(value)!=value,"bool");
            var flags=cycle_flags(new Flags{visible=value,active=!value});
            Require(flags.visible!=value&&flags.active==value,"bool struct");
        }
        int first=5,second=-8;
        swap_values(ref first,ref second);
        Require(first==-8&&second==5,"swap");
        Require(aliased(ref second,ref second)==1&&second==32,"ref alias");
        decompose(-95,out int whole,out int remainder);
        Require(whole==-8&&remainder==-7,"out");
        var bytes=new byte[64];
        Require(shared_bytes(bytes,bytes,bytes.Length)==1,"array alias");
        foreach(byte value in bytes)Number(value);
        var states=new Sample[9];
        for(int i=0;i<states.Length;i++){
            var v=sum(new Vector3(i,-i,17),new Vector3(.5f,3.25f,-8));
            states[i]=advance(new Sample{velocity=v,position=-v,time=i},.125);
            Data(states[i]);
        }
        integrate(states,(UIntPtr)(uint)states.Length,.75);
        foreach(var s in states)Data(s);
        var p=alter_packed(new Packed{key=117,value=9.25,step=60100});
        Require(p.key==118&&p.value==-9.25&&p.step==60357,"packed");
        Number(p.key);Number((float)p.value);Number(p.step);
        Require(count_chars(null)==-1&&count_wide(null)==-1,"null text");
        const string text="flight Ω 京 🚀";
        Number(count_chars(text));Number(count_wide(text));
        Require(count_wide(text)==text.Length,"wide");
        Text(echo_buffer(text));Require(echo_buffer(null)==null,"null return");
        var buffer=new StringBuilder("Lake 27",32);
        upper_ascii(buffer,buffer.Capacity);Text(buffer.ToString());
        replace_wide(buffer,buffer.Capacity);Text(buffer.ToString());
        Require(scan(null,5)==-1,"null delegate");
        Number(scan(Transform,7));
        int offset=12;
        Number(scan(n=>n*2+offset,9));
        Require(edit(Add,12)==68,"ref callback");
        int failureCode=set_failure(57);
        int last=Marshal.GetLastWin32Error();
        Require(failureCode==-1&&last==57,"errno");Number(last);
    }

    void Memory()
    {
        Require(Marshal.SizeOf<Sample>()==32&&Marshal.SizeOf<Packed>()==11,"native size");
        Require((int)Marshal.OffsetOf<Packed>("value")==1,"field offset");
        IntPtr block=Marshal.AllocHGlobal(40);
        try{
            Marshal.WriteByte(block,3,214);Number(Marshal.ReadByte(block,3));
            Marshal.WriteInt16(block+4,-8172);Number(Marshal.ReadInt16(block,4));
            Marshal.WriteInt32(block,8,17320);Number(Marshal.ReadInt32(block+8));
            Marshal.WriteInt64(block,16,0x7a67ac2987451L);Bits((ulong)Marshal.ReadInt64(block,16));
            block=Marshal.ReAllocHGlobal(block,(IntPtr)64);
            Bits((ulong)Marshal.ReadInt64(block+16));
            var values=new int[]{13,5,7,11,19,23,27};
            Marshal.Copy(values,1,block+4,5);
            Number(add_memory(block+4,5));
            Marshal.Copy(block+4,values,0,5);
            foreach(var x in values)Number(x);
            var s=new Sample{velocity=new Vector3(3,2,1),position=Vector3.up,time=7};
            Marshal.StructureToPtr(s,block,false);
            Data(Marshal.PtrToStructure<Sample>(block));
        }finally{Marshal.FreeHGlobal(block);}
        var ptr=Marshal.StringToHGlobalUni("Orbit 📐");
        try{Text(Marshal.PtrToStringUni(ptr));}finally{Marshal.FreeHGlobal(ptr);}
        ptr=Marshal.StringToCoTaskMemAnsi("Trail Δ");
        try{Text(Marshal.PtrToStringAnsi(ptr));}finally{Marshal.FreeCoTaskMem(ptr);}
        ptr=begin_average();
        Require(ptr!=IntPtr.Zero&&same_average(ptr)==ptr,"identity");
        try{
            for(int i=0;i<8;i++)Number((float)push_sample(ptr,i*4-7));
        }finally{end_average(ref ptr);}
        Require(ptr==IntPtr.Zero,"release");
    }

    void Streaming()
    {
        uint version=XXH_versionNumber();
        Require(version==803,"upstream version");
        Number(version);
        IntPtr state=XXH64_createState();
        Require(state!=IntPtr.Zero,"stream");
        try{
            foreach(int n in new[]{0,1,2,3,4,7,8,9,15,16,17,31,32,33,63,64,65,128,129,240,241,256,1024,1031,4096}){
                var data=new byte[n];
                for(int i=0;i<n;i++)data[i]=(byte)(i*23+i/7);
                var len=(UIntPtr)(uint)n;
                ulong seed=0xfedcba9876543210UL;
                Bits(XXH32(data,len,17));
                ulong single=XXH64(data,len,seed);
                Bits(single);
                Bits(XXH3_64bits(data,len));
                var wide=XXH3_128bits(data,len);Bits(wide.low);Bits(wide.high);
                Require(XXH64_reset(state,seed)==0,"reset");
                int half=n/2;
                Require(XXH64_update(state,data,(UIntPtr)(uint)half)==0,"first chunk");
                var tail=new byte[n-half];
                Array.Copy(data,half,tail,0,tail.Length);
                Require(XXH64_update(state,tail,(UIntPtr)(uint)tail.Length)==0,"last chunk");
                Require(XXH64_digest(state)==single,"stream mismatch");
            }
        }finally{Require(XXH64_freeState(state)==0,"free");}
    }

    void Start(){
        try{Arguments();Memory();Streaming();complete=true;}
        catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
    }
}
