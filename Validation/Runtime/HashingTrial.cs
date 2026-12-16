using System;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;

public sealed unsafe class HashingTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[12288];
    public bool complete;
    public string failure;
    void Need(bool value,string label){if(!value)throw new Exception(label);checks++;}
    void Take(float value){samples[count++]=value;}
    void Show(Hash128 h){
        var s=h.ToString();
        Need(s.Length==32&&Hash128.Parse(s)==h,"round trip");
        for(int i=0;i<s.Length;i++)Take(s[i]);
        int code=h.GetHashCode();
        Take(code>>16);Take(code&65535);
    }
    struct Cell
    {
        public Vector3 position;
        public int index;
        public float score;
    }
    void Run(){
        var a=new Hash128(0x01020304u,0x11223344u,0x55667788u,0xfedcba98u);
        var b=new Hash128(0x0102030405060708ul,0x1122334455667788ul);
        object box=a;
        Show(a);Show(b);Show(default);
        Need(a.isValid&&!new Hash128().isValid&&a!=b&&a>b&&b<a,"ordering");
        Need(a.Equals(box)&&!a.Equals(b)&&a.CompareTo(b)>0&&b.CompareTo(box)<0,"comparison");
        Need(box.Equals(a)&&box.GetHashCode()==a.GetHashCode()&&box.ToString()==a.ToString(),"boxed");
        var index=new Dictionary<Hash128,int>{{a,12},{b,9},{default,13}};
        Need(index[Hash128.Parse(a.ToString())]==12&&index[default]==13,"keys");
        var list=new List<Hash128>{a,b,default};
        list.Sort();
        Need(!list[0].isValid&&list[1]==b&&list[2]==a,"sort");
        foreach(var s in new[]{"","abc","7","","a😁","g3ggff","00112233445566778899AABBCCDDEEFF01","Route 👋 café"}){
            Show(Hash128.Parse(s));Show(Hash128.Compute(s));
        }
        Show(Hash128.Compute(42));Show(Hash128.Compute(3.5f));
        Hash128 state=default;
        state.Append(42);state.Append(13f);state.Append("Hello");state.Append(new[]{1,2,3,4,5});
        Need(state.ToString()=="2d6e582c3fcfb4b8f3c16650a75dc37b","Unity example");
        Show(state);
        var bytes=new byte[513];
        for(int j=0;j<bytes.Length;j++)bytes[j]=(byte)(j*47^(j>>2));
        fixed(byte* p=bytes){
            foreach(int n in new[]{0,1,2,3,4,5,7,8,9,15,16,17,23,31,32,33,63,64,91,95,96,97,126,127,128,191,192,193,240,383,384,385,511,512}){
                var h=Hash128.Compute(bytes,1,n);
                Need(Hash128.Compute(p+1,(ulong)n)==h,"unaligned "+n);
                Show(h);
                var q=state;
                state.Append(bytes,1,n);
                q.Append(p+1,(ulong)n);
                Need(q==state,"running "+n);Show(q);
            }
        }
        var cells=new Cell[7];
        for(int k=0;k<cells.Length;k++)
            cells[k]=new Cell{position=new Vector3(.25f,k,-k),index=97*k,score=k*1.125f};
        using(var native=new NativeArray<Cell>(cells,Allocator.Persistent)){
            var items=new List<Cell>(cells);
            var h=Hash128.Compute(cells);
            Need(h==Hash128.Compute(native)&&h==Hash128.Compute(items),"containers");
            Show(h);
            var part=Hash128.Compute(cells,2,3);
            Need(part==Hash128.Compute(native,2,3)&&part==Hash128.Compute(items,2,3),"range");
            Show(part);
            var t=cells[1];
            var single=Hash128.Compute(ref t);
            Need(single==Hash128.Compute(cells,1,1),"ref");Show(single);
            var l=h;var m=h;var r=h;
            l.Append(items);m.Append(cells);r.Append(native);
            Need(l==m&&m==r,"container append");Show(l);
            m.Append(cells,3,2);l.Append(items,3,2);r.Append(native,3,2);
            Need(l==m&&m==r,"range append");Show(m);
            l.Append(ref t);r.Append(items,1,1);
            Need(l==r,"ref append");Show(l);
            bool caught=false;
            try{Hash128.Compute(native,3,6);}catch(ArgumentException){caught=true;}
            Need(caught,"bounds");
        }
    }
    void Start(){try{Run();complete=true;}catch(Exception e){failure=e.Message;}}
}
