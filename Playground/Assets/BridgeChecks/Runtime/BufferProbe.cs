using System;
using Unity.Collections;
using Unity.Mathematics;
using UnityEngine;

namespace PolySpecs.Checks
{
    // The identical bytecode runs under Play Mode and in the exported Lens.
    public sealed class BufferProbe : MonoBehaviour
    {
        public struct Sample
        {
            public Vector3 point;
            public int id;
        }

        public float[] facts = new float[320];
        public int used;
        public MeshFilter filter;
        public LineRenderer path;
        NativeList<Vector3> trail;

        void Mark(float value) => facts[used++] = value;
        void Mark(bool value) => Mark(value ? 1 : 0);
        void Mark(Vector3 value) { Mark(value.x); Mark(value.y); Mark(value.z); }

        void Start()
        {
            CheckArrays();
            CheckLists();
            CheckReferences();
            Draw();
        }

        void CheckArrays()
        {
            NativeArray<int> empty = default;
            Mark(empty.IsCreated); Mark(empty.Length);
            var a = new NativeArray<int>(9, Allocator.Temp);
            var peer = a;
            var read = a.AsReadOnly();
            Mark(a.IsCreated); Mark(read.IsCreated); Mark(a.Length); Mark(read.Length);
            for (int i = 0; i < a.Length; ++i)
                a[i] = 11 * i + 7;
            var sub = a.GetSubArray(2, 5);
            NativeSlice<int> all = peer;
            NativeSlice<int> slice = all.Slice(1, 7).Slice(1, 5);
            Mark(slice.Length); Mark(slice.Stride); Mark(slice[0]); Mark(sub[4]);
            sub[1] = 222;
            Mark(peer[3]); Mark(slice[1]); Mark(read[3]);
            slice[4] = -4;
            Mark(sub[4]); Mark(a == peer); Mark(a != sub);
            using (var distinct = new NativeArray<int>(a, Allocator.Temp))
            {
                Mark(distinct.Equals(a));
                sub.CopyFrom(new[] { 1, 2, 3, 4, 5 });
                Mark(distinct[3]); Mark(read[3]);
                var previous = distinct.ToArray();
                var managed = new int[12];
                NativeArray<int>.Copy(read, 2, managed, 4, 5);
                NativeArray<int>.Copy(previous, 3, a, 0, 2);
                NativeArray<int>.Copy(sub, 0, a, 7, 2);
                foreach (var value in managed) Mark(value);
                foreach (var value in a) Mark(value);
                foreach (var value in read) Mark(value);
                foreach (var value in slice) Mark(value);
                var part = new NativeSlice<int>(a, 4, 5);
                part.CopyFrom(new[] { 13, 14, 15, 16, 17 });
                var check = new int[5];
                part.CopyTo(check);
                Mark(check[0]); Mark(check[4]);
                using (var buffer = new NativeArray<int>(5, Allocator.Temp))
                {
                    part.CopyTo(buffer);
                    buffer.CopyTo(sub);
                }
                Mark(a[2]); Mark(a[6]);
                Mark(a.Contains(17)); Mark(a.IndexOf(13));
            }
            bool caught = false;
            try { Mark(a[13]); }
            catch (Exception) { caught = true; }
            Mark(caught);
            sub.Dispose();
            Mark(sub.IsCreated); Mark(a.IsCreated);
            a.Dispose();
            Mark(a.Length); Mark(a.IsCreated); Mark(peer.IsCreated);

            var items = new NativeArray<Sample>(3, Allocator.Temp);
            var blank = items[0];
            Mark(blank.id); Mark(blank.point);
            items[0] = new Sample { point = new Vector3(8, 9, 10), id = 131 };
            var item = items[0];
            item.point.x += 5;
            item.id++;
            Mark(items[0].point); Mark(items[0].id);
            items[1] = item;
            Mark(items[1].point); Mark(items[1].id);
            Mark(items.Slice(1).Stride);
            items.Dispose();
        }

        void CheckLists()
        {
            var list = new NativeList<int>(3, Allocator.Temp);
            var peer = list;
            Mark(list.Length); Mark(list.Capacity); Mark(list.IsCreated); Mark(peer.IsEmpty);
            for (int i = 0; i < 25; ++i) list.Add(i + 1);
            Mark(list.Capacity); Mark(peer.Length);
            list.RemoveAt(3);
            list.RemoveAtSwapBack(0);
            list.RemoveRange(5, 3);
            list.RemoveRangeSwapBack(2, 4);
            list.InsertRange(3, 2);
            list[3] = 55; list[4] = 66;
            ref int edit = ref list.ElementAt(2);
            edit += 500;
            var view = list.AsArray();
            var ro = list.AsReadOnly();
            view[0] = 77;
            Mark(ro[0]); Mark(list[0]); Mark(peer[0]); Mark(view.Length);
            Mark(list.Contains(77)); Mark(list.IndexOf(55));
            foreach (var value in list) Mark(value);
            list.Resize(4, NativeArrayOptions.ClearMemory);
            list.Length = 6;
            Mark(list[4]); Mark(list[5]);
            list.AddReplicate(3, 2);
            list.AddNoResize(9);
            using (var more = new NativeArray<int>(new[] { 44, 66, 99 }, Allocator.Temp))
            {
                list.AddRange(more);
                var second = new NativeList<int>(Allocator.Temp);
                second.CopyFrom(list);
                Mark(list.ArraysEqual(second));
                list.AddRangeNoResize(second);
                Mark(list.Length); Mark(list[11]); Mark(list[23]);
                second.CopyFrom(more);
                Mark(second.Length); Mark(second[0]); Mark(second[2]);
                second.Dispose();
            }
            list.TrimExcess();
            Mark(list.Length); Mark(list.Capacity);
            using (var independent = list.ToArray(Allocator.Temp))
            {
                peer.Clear();
                Mark(list.IsEmpty); Mark(independent.Length); Mark(independent[12]);
            }
            list.Dispose();
            Mark(list.IsCreated);
        }

        void CheckReferences()
        {
            var a = new NativeReference<int>(12, Allocator.Temp);
            var peer = a;
            var read = peer.AsReadOnly();
            peer.Value += 15;
            Mark(a.Value); Mark(read.Value);
            var b = new NativeReference<int>(Allocator.Temp);
            Mark(b.Value); Mark(a == b);
            a.CopyTo(b);
            Mark(b.Value); Mark(a == b);
            a.Value = 81;
            b.CopyFrom(a);
            Mark(b.Value); Mark(a != b);
            a.Dispose(); b.Dispose();
            Mark(a.IsCreated); Mark(b.IsCreated);
        }

        void Draw()
        {
            trail = new NativeList<Vector3>(4, Allocator.Persistent);
            trail.Add(new Vector3(-.24f, -.18f, 0));
            trail.Add(new Vector3(0, .22f, 0));
            trail.Add(new Vector3(.24f, -.18f, 0));
            trail.Add(trail[0]);
            var mesh = filter.mesh = new Mesh();
            mesh.SetVertices(trail.AsArray(), 0, 3);
            using (var uv = new NativeArray<float2>(new[] {
                new float2(0, 0), new float2(.5f, 1), new float2(1, 0)
            }, Allocator.Temp))
                mesh.SetUVs(0, uv);
            using (var indices = new NativeArray<int>(new[] { 0, 1, 2 }, Allocator.Temp))
                mesh.SetIndices(indices, MeshTopology.Triangles, 0);
            mesh.RecalculateNormals();
            Mark(mesh.vertexCount);
            foreach (var p in mesh.vertices) Mark(p);
            foreach (var uv in mesh.uv) { Mark(uv.x); Mark(uv.y); }
            foreach (var index in mesh.triangles) Mark(index);
            foreach (var normal in mesh.normals) Mark(normal);
            path.positionCount = trail.Length;
            path.SetPositions(trail.AsArray());
        }

        void Update()
        {
            if (!trail.IsCreated) return;
            var points = new NativeArray<Vector3>(6, Allocator.Temp);
            Mark(path.GetPositions(points.Slice(1, 4)));
            for (var i = 0; i < points.Length; ++i) Mark(points[i]);
            points.Dispose();
            Mark(trail.IsCreated); Mark(trail.Length);
            trail.Dispose(); Mark(trail.IsCreated);
        }

        void OnDestroy()
        {
            if (trail.IsCreated) trail.Dispose();
            if (filter && filter.sharedMesh) Destroy(filter.sharedMesh);
        }
    }
}
