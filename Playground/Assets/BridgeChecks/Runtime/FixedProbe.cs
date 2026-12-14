using System;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class FixedProbe : MonoBehaviour
    {
        public FixedString64Bytes greeting = "trail / 雪";
        [NonSerialized] public int[] facts=new int[512];
        [NonSerialized] public int used;
        [NonSerialized] public string[] labels=new string[64];
        [NonSerialized] public int strings;
        void Mark(int n)=>facts[used++]=n;
        void Flag(bool value)=>Mark(value?1:0);
        void Label(string value)=>labels[strings++]=value;

        void Start()
        {
            InlineText();
            InlineList();
            Order();
        }
        void InlineText()
        {
            Label(greeting.ToString());
            Mark(greeting.GetHashCode()); Mark(greeting.Length); Mark(greeting.Capacity);
            FixedString32Bytes shortName="蜂";
            FixedString64Bytes copy=shortName;
            Mark(copy.Length);
            Mark((int)copy.Append(' '));
            Mark((int)copy.Append("café"));
            Mark((int)copy.Append(new Unicode.Rune(0x1f680)));
            Mark(copy.Length); Mark(copy.EffectiveSizeOf()); Mark(copy.GetHashCode());
            Label(shortName.ToString()); Label(copy.Value);
            foreach(var ch in copy){Mark(ch.value); Mark(ch.LengthInUtf8Bytes());}
            int i=0;
            while(i<copy.Length){Mark(copy.Read(ref i).value);Mark(i);}
            Mark(copy.Peek(4).value);
            for(int n=0;n<copy.Length;n++)Mark(copy[n]);
            var other=copy;
            other[4]=(byte)'C';
            Label(copy.ToString());Label(other.ConvertToString());
            Flag(copy==other); Flag(copy!=other);
            Flag(copy.Equals(copy)); Flag(copy.Equals("蜂 café🚀"));
            Mark(other.CompareTo(copy));
            FixedString32Bytes key="caf";
            Mark(copy.IndexOf(key)); Mark(copy.LastIndexOf(key));
            Flag(copy.StartsWith(shortName)); Flag(copy.Contains(key));
            Flag(copy.EndsWith(new Unicode.Rune(0x1f680)));
            var piece=copy.Substring(4,5);
            Label(piece.ToString()); Label(piece.ToUpperAscii().Value);
            FixedString32Bytes padded="  AcTion  ";
            var trimmed=padded.Trim();
            Label(trimmed.ToLowerAscii().ToString());
            FixedString32Bytes limit=default;
            Flag(limit.IsEmpty); Mark(FixedString32Bytes.UTF8MaxLengthInBytes);
            Mark((int)limit.CopyFromTruncated("1234567890123456789012345678雪"));
            Mark(limit.Length); Mark((int)limit.Append("ab"));
            Label(limit.ToString());
            Mark((int)limit.Append('x')); Mark((int)limit.Append('z'));
            Label(limit.Value);
            Mark((int)limit.CopyFrom("123456789012345678901234567890"));
            Flag(limit.IsEmpty);
            Mark((int)limit.Append(-123)); Mark((int)limit.Append('/'));
            Mark((int)limit.Append(uint.MaxValue)); Label(limit.Value);
            limit.Clear(); Mark((int)limit.Append(12.75f)); Mark((int)limit.Append(' '));
            Mark((int)limit.Append(-.0000125f)); Label(limit.ToString());
            FixedString64Bytes format="{0} = {1}";
            FixedString64Bytes text=default;
            Mark((int)text.AppendFormat(format,key,shortName)); Label(text.Value);
            FixedString128Bytes medium=new FixedString128Bytes(text);
            FixedString512Bytes longText=medium;
            FixedString4096Bytes longest=longText;
            Mark(medium.Capacity); Mark(longText.Capacity); Mark(longest.Capacity);
            Label(longest.ToString());
            using var names=new NativeHashMap<FixedString32Bytes,int>(2,Allocator.Temp);
            names.Add(key,27);names.Add(shortName,94);
            FixedString32Bytes another="caf";
            Mark(names[another]);Flag(names.ContainsKey("蜂"));
        }
        void InlineList()
        {
            FixedList32Bytes<int> list=default;
            Mark(list.Capacity);
            list.Add(3);list.Add(7);list.Insert(0,11);list.AddReplicate(9,2);
            list.ElementAt(1)+=5;
            Mark(list.Length); Mark(list[1]);
            FixedList64Bytes<int> larger=list;
            larger[0]=23;
            larger.InsertRange(1,2);larger[1]=13;larger[2]=17;
            list.RemoveAtSwapBack(0);
            Mark(list[0]); Mark(larger[0]);Mark(larger.Length);
            int sum=0;foreach(var n in larger)sum+=n;
            Mark(sum);
            using var snapshot=larger.ToNativeArray(Allocator.Temp);
            larger.RemoveRange(0,3);
            Mark(larger.Length); Mark(snapshot.Length); Mark(snapshot[2]);
            var clone=larger;
            clone.Clear();
            Flag(clone.IsEmpty);Flag(larger.IsEmpty);
            FixedList128Bytes<int3> coords=default;
            coords.Add(new int3(4,8,9));
            var saved=coords;
            coords.ElementAt(0).y=-12;
            Mark(coords.Capacity);Mark(coords[0].y);Mark(saved[0].y);
            FixedList512Bytes<int> high=new FixedList512Bytes<int>(list);
            FixedList4096Bytes<int> room=high;
            Mark(high.Capacity); Mark(room.Capacity); Mark(room.Length); Mark(room.ElementAt(0));
            var storage=new NativeArray<FixedList32Bytes<int>>(2,Allocator.Temp);
            try{
                storage[0]=list;
                list.Clear();
                Mark(storage[0].Length);Mark(storage[0][1]);
            }finally{storage.Dispose();}
        }
        void Order()
        {
            using var numbers=new NativeArray<int>(new[]{77,9,-3,6,6,4,-18,2,88},Allocator.TempJob);
            var slice=numbers.Slice(1,7);
            slice.Sort();
            foreach(int n in numbers)Mark(n);
            Mark(slice.BinarySearch(-19));Mark(slice.BinarySearch(6));Mark(slice.BinarySearch(99));
            numbers.SortJob().Schedule().Complete();
            // Sprite layer lookup and data ordering must coexist in one export.
            int layer=SortingLayer.NameToID("Default");
            Flag(SortingLayer.IsValid(layer));Mark(SortingLayer.GetLayerValueFromID(layer));
            foreach(int n in numbers)Mark(n);
            Mark(numbers.AsReadOnly().BinarySearch(77));
            using var list=new NativeList<int>(4,Allocator.Temp);
            list.Add(93);list.Add(-17);list.Add(2);
            list.Sort();Mark(list[0]);Mark(list[2]);Mark(list.BinarySearch(3));
            using var labels=new NativeArray<FixedString32Bytes>(new FixedString32Bytes[]{"雪","Moss","Blue","Moss"},Allocator.Temp);
            labels.Sort();
            foreach(var s in labels)Label(s.Value);
            Mark(labels.BinarySearch(new FixedString32Bytes("Moss")));
        }
    }
}
