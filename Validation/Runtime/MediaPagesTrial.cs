using System;
using System.Collections.Generic;
using UnityEngine;

public sealed class MediaPagesTrial : MonoBehaviour
{
    public AudioSource source;
    public MeshFilter panel;
    public int checks;
    public string summary;
    readonly Dictionary<int, AudioClip> notes = new Dictionary<int, AudioClip>();

    void Check(bool condition)
    {
        if (!condition) throw new InvalidOperationException("MediaPages step " + checks);
        ++checks;
    }

    public void Evaluate()
    {
        Check(source.clip != null);
        Check(source.clip.frequency == 44100);
        Check(source.clip.channels == 1 && source.clip.samples == 44100);
        Check(panel.sharedMesh.vertexCount == 1089);
        Check(panel.sharedMesh.triangles.Length == 6144);
        Check(panel.sharedMesh.uv[560].x == 1);
        Check(panel.sharedMesh.vertices[721].x == .375f);
        AudioClip note;
        if (notes.ContainsKey(8)) note = notes[8];
        else
        {
            note = notes[8] = AudioClip.Create("pulse", 1024, 2, 24000, false);
            Check(note.SetData(new float[] { .25f, -.125f, .5f, 0 }, 1023));
            var block = new float[4];
            Check(note.GetData(block, 1023));
            Check(block[0] == .25f && block[1] == -.125f && block[2] == .5f && block[3] == 0);
        }
        Check(note == notes[8]);
        Check(note != source.clip);
        Check(note.length > .04f && note.length < .05f);
        summary = "MediaPages PASS";
    }

    void Start()
    {
        Evaluate();
        source.Play();
    }
}
