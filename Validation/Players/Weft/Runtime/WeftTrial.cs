using System;
using Unity.Burst.Intrinsics;
using UnityEngine;
// Exercise the same managed calls on each platform. Split every word into
// two exactly representable samples, including sign, masks and NaN bits.
[DefaultExecutionOrder(28000)]
public sealed class WeftTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[31];
    public float[] samples = new float[2304];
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
                Note(WeftOperations.M0116());
                Note(WeftOperations.M0117());
                Note(WeftOperations.M0118());
                Note(WeftOperations.M0119());
                Note(WeftOperations.M0120());
                break;
            case 1:
                Note(WeftOperations.M0121());
                Note(WeftOperations.M0122());
                Note(WeftOperations.M0123());
                Note(WeftOperations.M0124());
                Note(WeftOperations.M0125());
                break;
            case 2:
                Note(WeftOperations.M0126());
                Note(WeftOperations.M0127());
                Note(WeftOperations.M0128());
                Note(WeftOperations.M0129());
                Note(WeftOperations.M0130());
                break;
            case 3:
                Note(WeftOperations.M0131());
                Note(WeftOperations.M0132());
                Note(WeftOperations.M0133());
                Note(WeftOperations.M0134());
                Note(WeftOperations.M0135());
                break;
            case 4:
                Note(WeftOperations.M0140());
                Note(WeftOperations.M0141());
                Note(WeftOperations.M0144());
                Note(WeftOperations.M0145());
                Note(WeftOperations.M0146());
                break;
            case 5:
                Note(WeftOperations.M0147());
                Note(WeftOperations.M0148());
                Note(WeftOperations.M0149());
                Note(WeftOperations.M0150());
                Note(WeftOperations.M0151());
                break;
            case 6:
                Note(WeftOperations.M0152());
                Note(WeftOperations.M0153());
                Note(WeftOperations.M0154());
                Note(WeftOperations.M0155());
                Note(WeftOperations.M0156());
                break;
            case 7:
                Note(WeftOperations.M0157());
                Note(WeftOperations.M0158());
                Note(WeftOperations.M0159());
                Note(WeftOperations.M0160());
                Note(WeftOperations.M0161());
                break;
            case 8:
                Note(WeftOperations.M0162());
                Note(WeftOperations.M0163());
                Note(WeftOperations.M0164());
                Note(WeftOperations.M0165());
                Note(WeftOperations.M0169());
                break;
            case 9:
                Note(WeftOperations.M0170());
                Note(WeftOperations.M0171());
                Note(WeftOperations.M0172());
                Note(WeftOperations.M0173());
                Note(WeftOperations.M0174());
                break;
            case 10:
                Note(WeftOperations.M0175());
                Note(WeftOperations.M0176());
                Note(WeftOperations.M0177());
                Note(WeftOperations.M0322());
                Note(WeftOperations.M0323());
                break;
            case 11:
                Note(WeftOperations.M0324());
                Note(WeftOperations.M0325());
                Note(WeftOperations.M0326());
                Note(WeftOperations.M0330());
                Note(WeftOperations.M0331());
                break;
            case 12:
                Note(WeftOperations.M0332());
                Note(WeftOperations.M0333());
                Note(WeftOperations.M0334());
                Note(WeftOperations.M0335());
                Note(WeftOperations.M0336());
                break;
            case 13:
                Note(WeftOperations.M0337());
                Note(WeftOperations.M0338());
                Note(WeftOperations.M0339());
                Note(WeftOperations.M0340());
                Note(WeftOperations.M0341());
                break;
            case 14:
                Note(WeftOperations.M0342());
                Note(WeftOperations.M0343());
                Note(WeftOperations.M0344());
                Note(WeftOperations.M0346());
                Note(WeftOperations.M0347());
                break;
            case 15:
                Note(WeftOperations.M0348());
                Note(WeftOperations.M0349());
                Note(WeftOperations.M0350());
                Note(WeftOperations.M0351());
                Note(WeftOperations.M0352());
                break;
            case 16:
                Note(WeftOperations.M0353());
                Note(WeftOperations.M0354());
                Note(WeftOperations.M0355());
                Note(WeftOperations.M0356());
                Note(WeftOperations.M0360());
                break;
            case 17:
                Note(WeftOperations.M0361());
                Note(WeftOperations.M0362());
                Note(WeftOperations.M0363());
                Note(WeftOperations.M0598());
                Note(WeftOperations.M0599());
                break;
            case 18:
                Note(WeftOperations.M0600());
                Note(WeftOperations.M0601());
                Note(WeftOperations.M0602());
                Note(WeftOperations.M0603());
                Note(WeftOperations.M0604());
                break;
            case 19:
                Note(WeftOperations.M0605());
                Note(WeftOperations.M0611());
                Note(WeftOperations.M0612());
                Note(WeftOperations.M0613());
                Note(WeftOperations.M0614());
                break;
            case 20:
                Note(WeftOperations.M0615());
                Note(WeftOperations.M0616());
                Note(WeftOperations.M0617());
                Note(WeftOperations.M0618());
                Note(WeftOperations.M0619());
                break;
            case 21:
                Note(WeftOperations.M0620());
                Note(WeftOperations.M0621());
                Note(WeftOperations.M0622());
                Note(WeftOperations.M0623());
                Note(WeftOperations.M0624());
                break;
            case 22:
                Note(WeftOperations.M0625());
                Note(WeftOperations.M0626());
                Note(WeftOperations.M0627());
                Note(WeftOperations.M0628());
                Note(WeftOperations.M0629());
                break;
            case 23:
                Note(WeftOperations.M0630());
                Note(WeftOperations.M0631());
                Note(WeftOperations.M0632());
                Note(WeftOperations.M0633());
                Note(WeftOperations.M0634());
                break;
            case 24:
                Note(WeftOperations.M0635());
                Note(WeftOperations.M0636());
                Note(WeftOperations.M0637());
                Note(WeftOperations.M0638());
                Note(WeftOperations.M0639());
                break;
            case 25:
                Note(WeftOperations.M0640());
                Note(WeftOperations.M0641());
                Note(WeftOperations.M0642());
                Note(WeftOperations.M0643());
                Note(WeftOperations.M0662());
                break;
            case 26:
                Note(WeftOperations.M0663());
                Note(WeftOperations.M0694());
                Note(WeftOperations.M0695());
                Note(WeftOperations.M0696());
                Note(WeftOperations.M0697());
                break;
            case 27:
                Note(WeftOperations.M0698());
                Note(WeftOperations.M0779());
                Note(WeftOperations.M0781());
                Note(WeftOperations.M0782());
                Note(WeftOperations.M0783());
                break;
            case 28:
                Note(WeftOperations.M0784());
                Note(WeftOperations.M0787());
                Note(WeftOperations.M0788());
                Note(WeftOperations.M0789());
                Note(WeftOperations.M0790());
                break;
            case 29:
                Note(WeftOperations.M0972());
                Note(WeftOperations.M0973());
                Note(WeftOperations.M0974());
                Note(WeftOperations.M0975());
                Note(WeftOperations.M0976());
                break;
            case 30:
                Note(WeftOperations.M0977());
                Note(WeftOperations.M0990());
                break;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}

internal static unsafe class WeftOperations
{
    static v64 V64B() => new v64(unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u));
    static v128 V128A() => new v128(unchecked((int)0x3f84d687u),unchecked((int)0xc0ad26d4u),unchecked((int)0x40512afbu),unchecked((int)0xbfa02614u));
    static v128 V128B() => new v128(unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u),unchecked((int)0xbf53a234u),unchecked((int)0x3feb2851u));
    static v128 V128C() => new v128(unchecked((int)0x3d899719u),unchecked((int)0x401f82cbu),unchecked((int)0x3d87c54bu),unchecked((int)0xbfec3810u));
    static v128 V128D() => new v128(unchecked((int)0x3ff603c9u),unchecked((int)0x3fb4fdf0u),unchecked((int)0x40521d85u),unchecked((int)0xc0544937u));
    static v256 V256A() => new v256(unchecked((int)0x3f84d687u),unchecked((int)0xc0ad26d4u),unchecked((int)0x40512afbu),unchecked((int)0xbfa02614u),unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u),unchecked((int)0xbf53a234u),unchecked((int)0x3feb2851u));
    static v256 V256B() => new v256(unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u),unchecked((int)0xbf53a234u),unchecked((int)0x3feb2851u),unchecked((int)0x3d899719u),unchecked((int)0x401f82cbu),unchecked((int)0x3d87c54bu),unchecked((int)0xbfec3810u));
    static v256 V256C() => new v256(unchecked((int)0x3d899719u),unchecked((int)0x401f82cbu),unchecked((int)0x3d87c54bu),unchecked((int)0xbfec3810u),unchecked((int)0x3ff603c9u),unchecked((int)0x3fb4fdf0u),unchecked((int)0x40521d85u),unchecked((int)0xc0544937u));
    static v256 V256D() => new v256(unchecked((int)0x3ff603c9u),unchecked((int)0x3fb4fdf0u),unchecked((int)0x40521d85u),unchecked((int)0xc0544937u),unchecked((int)0x3f84d687u),unchecked((int)0xc0ad26d4u),unchecked((int)0x40512afbu),unchecked((int)0xbfa02614u));
    public static int[] M0116()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_s8((SByte*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0117()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_s8((SByte*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0118()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_s16((Int16*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0119()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_s16((Int16*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0120()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_s32((Int32*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0121()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_s32((Int32*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0122()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_s64((Int64*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0123()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_s64((Int64*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0124()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_u8((Byte*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0125()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_u8((Byte*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0126()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_u16((UInt16*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0127()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_u16((UInt16*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0128()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_u32((UInt32*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0129()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_u32((UInt32*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0130()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_u64((UInt64*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0131()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_u64((UInt64*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0132()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_f32((Single*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0133()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_f32((Single*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0134()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_f64((Double*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0135()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_f64((Double*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0140()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1_f16((f16*)mem); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0141()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=Arm.Neon.vld1q_f16((f16*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0144()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_f16((f16*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0145()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_f16((f16*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0146()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_s8((SByte*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0147()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_s8((SByte*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0148()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_s16((Int16*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0149()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_s16((Int16*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0150()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_s32((Int32*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0151()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_s32((Int32*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0152()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_s64((Int64*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0153()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_s64((Int64*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0154()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_u8((Byte*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0155()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_u8((Byte*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0156()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_u16((UInt16*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0157()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_u16((UInt16*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0158()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_u32((UInt32*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0159()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_u32((UInt32*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0160()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_u64((UInt64*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0161()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_u64((UInt64*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0162()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_f32((Single*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0163()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_f32((Single*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0164()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1_f64((Double*)mem,V64B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0165()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));Arm.Neon.vst1q_f64((Double*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0169()
    {
        unchecked { UInt64 arg2=unchecked((UInt64)0x4001146e40512afbUL);var r=Common.umul128(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL),out arg2); return new int[]{(int)r,(int)(r>>32),(int)arg2,(int)(arg2>>32)}; }
    }
    public static int[] M0170()
    {
        unchecked { Int32 arg0=2;var r=Common.InterlockedAnd(ref arg0,3); return new int[]{(int)r,(int)arg0}; }
    }
    public static int[] M0171()
    {
        unchecked { UInt32 arg0=unchecked((UInt32)0x40512afb3f84d687UL);var r=Common.InterlockedAnd(ref arg0,unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)arg0}; }
    }
    public static int[] M0172()
    {
        unchecked { Int64 arg0=unchecked((Int64)0x40512afb3f84d687UL);var r=Common.InterlockedAnd(ref arg0,unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32),(int)arg0,(int)(arg0>>32)}; }
    }
    public static int[] M0173()
    {
        unchecked { UInt64 arg0=unchecked((UInt64)0x40512afb3f84d687UL);var r=Common.InterlockedAnd(ref arg0,unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32),(int)arg0,(int)(arg0>>32)}; }
    }
    public static int[] M0174()
    {
        unchecked { Int32 arg0=2;var r=Common.InterlockedOr(ref arg0,3); return new int[]{(int)r,(int)arg0}; }
    }
    public static int[] M0175()
    {
        unchecked { UInt32 arg0=unchecked((UInt32)0x40512afb3f84d687UL);var r=Common.InterlockedOr(ref arg0,unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)arg0}; }
    }
    public static int[] M0176()
    {
        unchecked { Int64 arg0=unchecked((Int64)0x40512afb3f84d687UL);var r=Common.InterlockedOr(ref arg0,unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32),(int)arg0,(int)(arg0>>32)}; }
    }
    public static int[] M0177()
    {
        unchecked { UInt64 arg0=unchecked((UInt64)0x40512afb3f84d687UL);var r=Common.InterlockedOr(ref arg0,unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32),(int)arg0,(int)(arg0>>32)}; }
    }
    public static int[] M0322()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_broadcast_ss((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0323()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.broadcast_ss((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0324()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_broadcast_sd((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0325()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_broadcast_ps((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0326()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_broadcast_pd((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0330()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_load_ps((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0331()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_store_ps((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0332()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_load_pd((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0333()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_store_pd((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0334()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_loadu_pd((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0335()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_storeu_pd((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0336()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_loadu_ps((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0337()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_storeu_ps((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0338()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_load_si256((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0339()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_store_si256((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0340()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_loadu_si256((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0341()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_storeu_si256((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0342()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_loadu2_m128((void*)mem,(void*)(mem+16)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0343()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_loadu2_m128d((void*)mem,(void*)(mem+16)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0344()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_loadu2_m128i((void*)mem,(void*)(mem+16)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0346()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_storeu2_m128((void*)mem,(void*)(mem+16),V256C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7],mem[16],mem[17],mem[18],mem[19],mem[20],mem[21],mem[22],mem[23]}; }
    }
    public static int[] M0347()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_storeu2_m128d((void*)mem,(void*)(mem+16),V256C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7],mem[16],mem[17],mem[18],mem[19],mem[20],mem[21],mem[22],mem[23]}; }
    }
    public static int[] M0348()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_storeu2_m128i((void*)mem,(void*)(mem+16),V256C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7],mem[16],mem[17],mem[18],mem[19],mem[20],mem[21],mem[22],mem[23]}; }
    }
    public static int[] M0349()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.maskload_pd((void*)mem,V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0350()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_maskload_pd((void*)mem,V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0351()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.maskstore_pd((void*)mem,V128B(),V128C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0352()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_maskstore_pd((void*)mem,V256B(),V256C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0353()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.maskload_ps((void*)mem,V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0354()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_maskload_ps((void*)mem,V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0355()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.maskstore_ps((void*)mem,V128B(),V128C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0356()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_maskstore_ps((void*)mem,V256B(),V256C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0360()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx.mm256_lddqu_si256((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0361()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_stream_si256((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0362()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_stream_pd((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0363()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx.mm256_stream_ps((void*)mem,V256B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0598()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.maskload_epi32((void*)mem,V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0599()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.maskload_epi64((void*)mem,V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0600()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx2.maskstore_epi32((void*)mem,V128B(),V128C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0601()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx2.maskstore_epi64((void*)mem,V128B(),V128C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0602()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_maskload_epi32((void*)mem,V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0603()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_maskload_epi64((void*)mem,V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0604()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx2.mm256_maskstore_epi32((void*)mem,V256B(),V256C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0605()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Avx2.mm256_maskstore_epi64((void*)mem,V256B(),V256C()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0611()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_stream_load_si256((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0612()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i32gather_epi32((void*)mem,new v256(3,0,2,0,5,0,1,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0613()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i32gather_pd((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0614()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i32gather_ps((void*)mem,new v256(3,0,2,0,5,0,1,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0615()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i64gather_pd((void*)mem,new v256(3,0,2,0,5,0,1,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0616()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i64gather_ps((void*)mem,new v256(3,0,2,0,5,0,1,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0617()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i32gather_pd((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0618()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i32gather_ps((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0619()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i64gather_pd((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0620()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i64gather_ps((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0621()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i32gather_epi64((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0622()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i64gather_epi32((void*)mem,new v256(3,0,2,0,5,0,1,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0623()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_i64gather_epi64((void*)mem,new v256(3,0,2,0,5,0,1,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0624()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i32gather_epi32((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0625()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i32gather_epi64((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0626()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i64gather_epi32((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0627()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.i64gather_epi64((void*)mem,new v128(3,0,2,0),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0628()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i32gather_pd(V256A(),(void*)mem,new v128(3,0,2,0),V256D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0629()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i32gather_ps(V256A(),(void*)mem,new v256(3,0,2,0,5,0,1,0),V256D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0630()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i64gather_pd(V256A(),(void*)mem,new v256(3,0,2,0,5,0,1,0),V256D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0631()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i64gather_ps(V128A(),(void*)mem,new v256(3,0,2,0,5,0,1,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0632()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i32gather_epi32(V256A(),(void*)mem,new v256(3,0,2,0,5,0,1,0),V256D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0633()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i32gather_epi64(V256A(),(void*)mem,new v128(3,0,2,0),V256D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0634()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i64gather_epi64(V256A(),(void*)mem,new v256(3,0,2,0,5,0,1,0),V256D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0635()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mm256_mask_i64gather_epi32(V128A(),(void*)mem,new v256(3,0,2,0,5,0,1,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0636()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i32gather_pd(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0637()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i32gather_ps(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0638()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i64gather_pd(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0639()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i64gather_ps(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0640()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i32gather_epi32(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0641()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i32gather_epi64(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0642()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i64gather_epi32(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0643()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Avx2.mask_i64gather_epi64(V128A(),(void*)mem,new v128(3,0,2,0),V128D(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0662()
    {
        unchecked { UInt32 arg2=unchecked((UInt32)0x4001146e40512afbUL);var r=X86.Bmi2.mulx_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL),out arg2); return new int[]{(int)r,(int)arg2}; }
    }
    public static int[] M0663()
    {
        unchecked { UInt64 arg2=unchecked((UInt64)0x4001146e40512afbUL);var r=X86.Bmi2.mulx_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL),out arg2); return new int[]{(int)r,(int)(r>>32),(int)arg2,(int)(arg2>>32)}; }
    }
    public static int[] M0694()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse.load_ps((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0695()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse.loadu_ps((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0696()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse.store_ps((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0697()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse.storeu_ps((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0698()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse.stream_ps((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0779()
    {
        unchecked { v128 arg0=V128A();v128 arg1=V128B();v128 arg2=V128C();v128 arg3=V128D();X86.Sse.TRANSPOSE4_PS(ref arg0,ref arg1,ref arg2,ref arg3); return new int[]{arg0.SInt0,arg0.SInt1,arg0.SInt2,arg0.SInt3,arg1.SInt0,arg1.SInt1,arg1.SInt2,arg1.SInt3,arg2.SInt0,arg2.SInt1,arg2.SInt2,arg2.SInt3,arg3.SInt0,arg3.SInt1,arg3.SInt2,arg3.SInt3}; }
    }
    public static int[] M0781()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse.loadu_si16((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0782()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse.storeu_si16((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0783()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse.loadu_si64((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0784()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse.storeu_si64((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0787()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse2.stream_si32((Int32*)mem,3); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0788()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse2.stream_si64((Int64*)mem,unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0789()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse2.stream_pd((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0790()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse2.stream_si128((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0972()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse2.loadu_si32((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0973()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse2.storeu_si32((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0974()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse2.load_si128((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0975()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse2.loadu_si128((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0976()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse2.store_si128((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0977()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));X86.Sse2.storeu_si128((void*)mem,V128B()); return new int[]{mem[0],mem[1],mem[2],mem[3],mem[4],mem[5],mem[6],mem[7]}; }
    }
    public static int[] M0990()
    {
        unchecked { int* mem=stackalloc int[32];for(int i=0;i<32;++i)mem[i]=unchecked((int)(0xbfae1022u+(uint)i*0x02c187du));var r=X86.Sse4_1.stream_load_si128((void*)mem); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
}
