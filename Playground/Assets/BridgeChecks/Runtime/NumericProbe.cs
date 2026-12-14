using System;
using Unity.Mathematics;
using Unity.Collections;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class NumericProbe : MonoBehaviour
    {
        public float3 anchor = new float3(-.2f,.15f,-.07f);
        public quaternion tilt = quaternion.RotateY(.18f);
        public float3x3 basis = float3x3.RotateZ(.22f);
        public int2 steps = new int2(4,7);
        public bool4 mask = new bool4(true,false,true,false);
        [NonSerialized] public float[] facts = new float[500];
        [NonSerialized] public int used;

        void Record(float v) => facts[used++] = v;
        void Record(bool v) => Record(v ? 1 : 0);
        void Record(float2 v) { Record(v.x); Record(v.y); }
        void Record(float3 v) { Record(v.x); Record(v.y); Record(v.z); }
        void Record(float4 v) { Record(v.x); Record(v.y); Record(v.z); Record(v.w); }

        void Start()
        {
            var p = anchor;
            Record(p);
            Record(p.zxy);
            p.xz = p.zx;
            Record(p);
            Record(p[1]);
            p[1] += .4f;
            Record((float3)math.select(new int3(13), new int3(-5, 9, -12), p > 0));
            Record(math.all(p == p.xyz));
            Record(math.any(p < -1f));
            Record(math.cmax(math.abs(p)));
            Record(math.bitmask(mask));
            Record((float2)steps.yx);
            Record((float2)(steps * 5 + 2) / 3);
            Record((float2)(steps * 5 / 3));
            Record(math.normalize(p));
            Record(math.normalizesafe(float3.zero, new float3(.5f, -.25f, .8f)));
            Record(math.saturate(math.lerp(p, anchor, 2.4f)));
            Record(math.dot(anchor, p));
            Record(math.cross(anchor, p));
            Record(math.distance(anchor, p));
            Record(math.lengthsq(p));
            Record(math.projectsafe(p, float3.zero, anchor));
            Record(math.modf(p * 4, out float3 whole));
            Record(whole);
            math.sincos(math.radians(new float2(60, -30)), out var s, out var c);
            Record(s); Record(c);
            Record(math.asfloat(math.asint(-.234375f)));
            Record(math.countbits(0x77777777u));
            Record(math.round(new float4(-3.5f, -2.5f, 1.5f, 2.5f)));
            Record((float)((new double2(.5, 1.5)*3).y));

            var local = quaternion.EulerZXY(new float3(.2f,.3f,-.5f));
            var world = math.mul(tilt, local);
            Record(quaternion.identity.value);
            Record(world.value);
            Record(math.rotate(world, p));
            Record(math.forward(world));
            Record(math.slerp(tilt, world, .38f).value);
            Record(math.EulerZXY(local));
            Record(math.angle(tilt, world));
            Record(quaternion.LookRotationSafe(float3.zero, math.up()).value);
            Quaternion engine = world;
            Record((float3)(engine * (Vector3)p));
            var rigid = new RigidTransform(world, anchor);
            Record(math.transform(math.inverse(rigid), p));
            Record(math.mul(math.inverse(rigid), rigid).pos);
            Record(math.mul(basis, p));

            var m = float4x4.TRS(anchor, world, new float3(1.5f, .8f, 2));
            Record(math.determinant(m));
            Record(math.transform(m, p));
            Record(math.rotate(m, p));
            var im = math.inverse(m);
            Record(math.mul(im, math.mul(m, new float4(p, 1))));
            Record(math.mul(new float4(p, 1), m));
            var matrixCopy = m;
            m[3].xyz += new float3(2, 4, 6);
            Record(m[3]);
            Record(matrixCopy[3]);
            Matrix4x4 engineMatrix = matrixCopy;
            Record((float3)engineMatrix.MultiplyPoint3x4(p));
            float4x4 converted = engineMatrix;
            Record(converted.c1);

            var rect = new float3x2(1, 2, 3, 4, 5, 6);
            Record(math.mul(rect, new float2(2, 3)));
            Record(math.mul(new float3(1,2,4), rect));
            Record(math.mul(math.transpose(rect), p));
            var table = new NativeArray<float4x4>(3, Allocator.Temp);
            table[0] = float4x4.identity;
            table[1] = im;
            table[2] = matrixCopy;
            for (int i=0; i<table.Length; i++) Record(math.transform(table[i], p));
            table.Dispose();

            var rotation = quaternion.identity;
            for (int i=0;i<12;i++)
            {
                rotation = math.mul(rotation, quaternion.RotateZ(math.radians(30f)));
                var offset = math.mul(rotation, new float3(.28f,0,0));
                Record(offset);
                var point = GameObject.CreatePrimitive(PrimitiveType.Cube);
                point.transform.SetParent(transform, false);
                point.transform.localPosition = offset;
                point.transform.localRotation = rotation;
                point.transform.localScale = new Vector3(.045f + .003f*i, .023f, .023f);
            }
        }
    }
}
