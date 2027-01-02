using System;
using U=System.Runtime.CompilerServices.Unsafe;
using UnityEngine;
// Exercise the same managed calls on each platform. Split every word into
// two exactly representable samples, including sign, masks and NaN bits.
[DefaultExecutionOrder(28000)]
public sealed class LoomTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[512];
    public string failure;
    public bool complete;
    void Note(int[] lanes)
    {
        if (lanes == null || lanes.Length == 0) { failure = "Missing output"; return; }
        ++checks;
        foreach (var bits in lanes)
        {
            samples[count++] = bits & 65535;
            samples[count++] = (uint)bits >> 16;
        }
    }
    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        switch (stage)
        {
            case 0:
                Note(LoomOperations.Typed());
                break;
            case 1:
                Note(LoomOperations.Unaligned());
                break;
            case 2:
                Note(LoomOperations.Aliases());
                break;
            case 3:
                Note(LoomOperations.Contracts());
                break;
            case 4:
                Note(LoomOperations.Records());
                break;
            case 5:
                Note(LoomOperations.Slots());
                break;
            case 6:
                Note(LoomOperations.Safepoints());
                break;
            case 7:
                Note(LoomOperations.Layout());
                break;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}

internal static unsafe class LoomOperations
{

 public struct Pair { public int x,y; }
 public static int[] Typed()
 {
  int* mem=stackalloc int[4];
  U.InitBlock(mem,0,16);
  U.Write(mem,1234);
  U.WriteUnaligned((byte*)mem+5,0xfeab12d4u);
  var r=U.Read<int>(mem);
  var u=U.ReadUnaligned<int>((byte*)mem+5);
  var b=U.Add<int>(mem,2);
  int c=742;
  U.Copy(b,ref c);
  U.Copy(ref c,U.Subtract<int>(b,2));
  U.AsRef<int>(mem)=267;
  return new int[]{r,u,c,mem[2],mem[0],U.SizeOf<Pair>(),U.SizeOf<string>()};
 }
 public static int[] Unaligned()
 {
  byte[] data=new byte[24];
  U.InitBlock(ref data[0],0xab,24);
  U.InitBlockUnaligned(ref data[3],7,4);
  U.WriteUnaligned(ref data[1],0x40a00000);
  U.CopyBlock(ref data[8],ref data[0],8);
  U.CopyBlockUnaligned(ref data[17],ref data[3],5);
  int* raw=stackalloc int[4];
  U.InitBlockUnaligned((byte*)raw+1,0x82,7);
  var old=U.ReadUnaligned<int>((byte*)raw+1);
  raw[0]=0x1234;
  U.CopyBlock(raw+2,raw,8);
  U.CopyBlockUnaligned((byte*)raw+2,(byte*)raw+9,4);
  return new int[]{(int)U.ReadUnaligned<float>(ref data[9]),U.ReadUnaligned<int>(ref data[17]),old,raw[0],raw[1],raw[2],raw[3]};
 }
 public static int[] Aliases()
 {
  int[] a={71,93,15,37,2,16};
  ref int x=ref U.Add(ref a[0],2);
  U.As<int,float>(ref x)=1.25f;
  U.Add(ref x,(IntPtr)1)=12;
  U.Add(ref x,(UIntPtr)2)=34;
  U.Subtract(ref x,2)=24;
  U.Subtract(ref x,(IntPtr)1)=8;
  U.Subtract(ref a[5],(UIntPtr)5)=9;
  U.AddByteOffset(ref a[0],(IntPtr)4)=U.AddByteOffset(ref x,(UIntPtr)4);
  U.SubtractByteOffset(ref a[5],(UIntPtr)4)+=U.SubtractByteOffset(ref a[2],(IntPtr)4);
  return new int[]{a[0],a[1],a[2],a[3],a[4],a[5],(int)U.ByteOffset(ref x,ref a[1]),U.AreSame(ref x,ref a[2])?1:0,U.IsAddressGreaterThan(ref x,ref a[1])?1:0,U.IsAddressLessThan(ref a[1],ref x)?1:0};
 }
 public static int[] Contracts()
 {
  object box=123;U.Unbox<int>(box)=654;
  string word=U.As<string>("test");
  int i=53;
  U.AsRef(in i)=70;
  U.SkipInit(out i);
  void* ptr=U.AsPointer(ref i);
  int old=U.AsRef<int>(ptr);
  U.AsRef<int>(ptr)=18;
  return new int[]{(int)box,word.Length,old,i,U.IsNullRef(ref U.NullRef<int>())?1:0,U.IsNullRef(ref i)?1:0};
 }
 public static int[] Records()
 {
  var p=new Pair{x=13,y=18};
  ref int first=ref U.As<Pair,int>(ref p);
  U.Add(ref first,1)=82;
  U.AsRef<int>(U.AsPointer(ref first))=17;
  var q=U.Read<Pair>(U.AsPointer(ref p));
  var d=U.ByteOffset(ref p.x,ref p.y);
  return new int[]{first,p.y,q.x,q.y,(int)d};
 }
 public static int[] Slots()
 {
  string[] slots={"blue","ochre","forest"};
  ref string x=ref U.Add(ref slots[0],1);
  int len=x.Length;
  U.As<string,object>(ref x)="ivory";
  U.SubtractByteOffset(ref slots[2],(UIntPtr)8)="clay";
  U.AddByteOffset(ref x,(IntPtr)8)="pinewood";
  return new int[]{len,slots[1].Length,slots[2].Length,
    U.AreSame(ref x,ref slots[1])?1:0,(int)U.ByteOffset(ref x,ref slots[2]),
    U.IsAddressLessThan(ref slots[0],ref slots[1])?1:0,U.IsAddressGreaterThan(ref slots[2],ref slots[1])?1:0,
    U.IsNullRef(ref U.NullRef<string>())?1:0,U.IsNullRef(ref slots[0])?1:0};
 }
 public static int[] Safepoints()
 {
  object box=123;
  int same=U.AreSame(ref U.Unbox<int>(box),ref U.Unbox<int>(box))?1:0;
  ref int item=ref U.Unbox<int>(box);
  ref byte mid=ref U.Add(ref U.As<int,byte>(ref item),2);
  mid=0x75;
  var nulls=U.AreSame(ref U.NullRef<int>(),ref U.NullRef<int>())?1:0;
  var eq=U.AreSame(ref item,ref U.NullRef<int>())?1:0;
  var empty=U.IsNullRef(ref U.AsRef<int>((void*)0))?1:0;
  return new int[]{same,(int)box,nulls,eq,empty};
 }
 public static int[] Layout()
 {
  var a=new Pair[]{new Pair{x=13,y=48},new Pair{x=14,y=80},new Pair{x=33,y=-29}};
  ref int head=ref U.As<Pair,int>(ref a[1]);
  ref int field=ref U.Add(ref head,-1);
  ref int tail=ref U.AddByteOffset(ref head,(IntPtr)8);
  var k=field;
  U.AsPointer(ref head);
  field=72;
  int stride=(int)U.ByteOffset(ref a[0],ref a[1]);
  return new int[]{k,a[0].y,tail,stride,U.AreSame(ref tail,ref a[2].x)?1:0,
   U.IsAddressLessThan(ref field,ref head)?1:0,U.IsAddressGreaterThan(ref tail,ref head)?1:0};
 }
}
