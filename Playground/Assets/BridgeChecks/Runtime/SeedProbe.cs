using System;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;
using UnityEngine;
using Rng = Unity.Mathematics.Random;

namespace PolySpecs.Checks
{
    public sealed class SeedProbe : MonoBehaviour
    {
        public const int Count = 64;
        [NonSerialized] public float[] values = new float[1200];
        [NonSerialized] public int[] words = new int[256];
        [NonSerialized] public string[] labels = new string[6];
        [NonSerialized] public int used, marked;
        public Rng saved = new Rng(0x91ec3472u);
        public AffineTransform frame = new AffineTransform(new float3(.03f, .01f, .02f),
            quaternion.RotateX(.12f), new float3(.47f, .9f, .58f));

        struct Scatter : IJobParallelFor
        {
            public uint seed;
            [WriteOnly] public NativeArray<float3> offsets;
            [WriteOnly] public NativeArray<quaternion> attitudes;
            [WriteOnly] public NativeArray<int2> ids;
            public void Execute(int index)
            {
                var gen = Rng.CreateFromIndex(seed + (uint)index);
                var direction = gen.NextFloat3Direction();
                offsets[index] = direction * gen.NextFloat(.12f, .48f);
                attitudes[index] = gen.NextQuaternionRotation();
                ids[index] = new int2(gen.NextInt(1, 5), (int)gen.state);
            }
        }

        void Mark(uint n) => words[marked++] = (int)n;
        void Say(float n) => values[used++] = n;
        void Point(float3 p) { Say(p.x); Say(p.y); Say(p.z); }
        void Matrix(float3x3 m) { Point(m.c0); Point(m.c1); Point(m.c2); }
        static uint CopyDraw(Rng copy) => copy.NextUInt();
        static uint RefDraw(ref Rng original) => original.NextUInt();

        void Start()
        {
            Mark(saved.state);
            Mark(CopyDraw(saved));
            Mark(saved.state);
            Mark(RefDraw(ref saved));
            Mark(saved.state);
            var gen = new Rng(0x9a001133u);
            Mark((uint)gen.NextInt(int.MinValue, int.MaxValue));
            Mark(gen.NextUInt(3u, uint.MaxValue));
            var ints = gen.NextInt3(new int3(-1034, -19, -2), new int3(104, 7, 512));
            Mark((uint)ints.x); Mark((uint)ints.y); Mark((uint)ints.z);
            Mark((uint)math.bitmask(gen.NextBool4()));
            Mark(gen.NextBool() ? 1u : 0u);
            var d = gen.NextDouble3Direction();
            Point((float3)d);
            var v = gen.NextFloat2Direction();
            Say(v.x); Say(v.y);
            Mark(gen.state);
            gen.InitState();
            Mark(gen.state);
            Mark(gen.NextUInt());
            var point = new float3(-.125f, 2f, 8.25f);
            var h = math.hashwide(point);
            Mark(h.x); Mark(h.y); Mark(h.z);
            Mark(math.hash(point)); Mark((uint)point.GetHashCode());
            Mark(math.hash(new double2(-1e42, .5)));
            Mark(math.hash(new bool2x2(true, false, true, true)));
            Mark(math.hash(new uint3(0x923a014fu, 0xe011u, 583u)));
            var grid = new float3x3(1f, .25f, -1f, .5f, .75f, 2f, .125f, 1f, 3f);
            var xform = new AffineTransform(point,grid);
            Mark(math.hash(xform)); Mark((uint)xform.GetHashCode());
            labels[0] = point.ToString();
            labels[1] = grid.ToString();
            labels[2] = new bool3(false,true,false).ToString();
            labels[3] = new double2(.0000125, -4.5).ToString();
            labels[4] = xform.ToString();
            labels[5] = ints.ToString();

            float4x4 homogeneous = frame;
            var clone = new AffineTransform(homogeneous);
            Point(math.transform(math.inverse(clone),math.transform(frame,point)));
            math.decompose(frame, out var position, out var rotation, out var stretch);
            Point(position); Point(stretch);
            Point(math.rotate(rotation, point));
            Matrix(math.pseudoinverse(float3x3.zero));
            Matrix(math.pseudoinverse(float3x3.Scale(2f,0f,-4f)));
            Matrix(math.pseudoinverse(new float3x3(1,2,3, 2,4,6, 3,0,-1)));
            var inverse = math.inverse(new AffineTransform(point,float3x3.Scale(0f,4f,2f)));
            Matrix(inverse.rs); Point(inverse.t);
            Point(math.transform(math.mul(clone,xform),point));

            using var offsets = new NativeArray<float3>(Count,Allocator.TempJob);
            using var attitudes = new NativeArray<quaternion>(Count,Allocator.TempJob);
            using var ids = new NativeArray<int2>(Count,Allocator.TempJob);
            var scatter = new Scatter { seed = 41000u, offsets = offsets, attitudes = attitudes, ids = ids };
            scatter.Schedule(Count,7).Complete();
            for (int i=0;i<Count;i++)
            {
                var offset = math.transform(frame,offsets[i]);
                var item = GameObject.CreatePrimitive(PrimitiveType.Cube);
                item.transform.SetParent(transform,false);
                item.transform.localPosition = offset;
                item.transform.localRotation = attitudes[i];
                float radius = .012f + .0045f * ids[i].x;
                item.transform.localScale = new Vector3(radius,radius,radius);
                item.GetComponent<MeshRenderer>().material.color =
                    Color.HSVToRGB(.40f + .045f * ids[i].x, .68f, 1f);
                Point(offset);
                Point(attitudes[i].value.xyz);
                Say(attitudes[i].value.w);
                Say(radius);
                Mark((uint)ids[i].x);
                Mark((uint)ids[i].y);
            }
        }
    }
}
