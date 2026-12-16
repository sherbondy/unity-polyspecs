using System;
using UnityEngine;

public sealed class SampleBufferTrial : MonoBehaviour
{
    public AudioClip seed;
    public float[] samples=new float[4096];
    public int checks,count;
    public bool complete;
    int cursor;

    void Save(float v)=>samples[count++]=v;
    void Need(bool pass)
    {
        checks++;
        if(!pass)throw new InvalidOperationException("Sample data check "+checks);
    }
    void Jump(int p){cursor=p;Save(-100-p);}
    void Read(float[] part)
    {
        Save(part.Length);
        for(int i=0;i<part.Length;i++)part[i]=((cursor++ & 63)-32)/64f;
    }
    void Inspect(AudioClip sound)
    {
        Save(sound.samples);Save(sound.channels);Save(sound.frequency);
        Save((int)(sound.length*1000+.5f));
        Save((int)sound.loadType);Save((int)sound.loadState);
        Save(sound.loadInBackground?1:0);Save(sound.preloadAudioData?1:0);Save(sound.ambisonic?1:0);
        var words=new float[24];
        int last=sound.samples-1;
        Need(sound.GetData(words,last));
        foreach(var sample in words)Save(sample);
        var span=new float[22];
        for(int i=0;i<span.Length;i++)span[i]=(i-11)/32f;
        Need(sound.SetData(new ReadOnlySpan<float>(span,5,12),last));
        var dest=new float[32];
        dest[9]=-1;dest[22]=1;
        Need(sound.GetData(new Span<float>(dest,10,12),last));
        for(int n=0;n<12;n++)Need(dest[10+n]==span[5+n]);
        foreach(var sample in dest)Save(sample);
        Need(sound.SetData(words,last));
        Need(sound.GetData(dest,last));
        for(int i=0;i<words.Length;i++)Need(words[i]==dest[i]);
        bool caught=false;
        try{sound.SetData(words,sound.samples);}catch(ArgumentException){caught=true;}
        Need(caught);
    }
    public void Run()
    {
        checks=count=0;complete=false;
        Inspect(seed);
        var left=AudioClip.Create("One",4293,1,24000,false,Read,Jump);
        var stereo=AudioClip.Create("Two",5678,2,44100,false,Read,Jump);
        var silent=AudioClip.Create("Zero",120,4,48000,false);
        // Unity leaves a newly allocated clip without a reader uninitialized.
        // Fill every frame before checking the contents.
        Need(silent.SetData(new float[480],0));
        Inspect(left);Inspect(stereo);Inspect(silent);
        Need(left.UnloadAudioData());Save((int)left.loadState);
        Need(left.LoadAudioData());Save((int)left.loadState);
        Release(left);Release(stereo);Release(silent);
        complete=true;
    }
    static void Release(AudioClip clip)
    {
        if(Application.isPlaying)Destroy(clip);else DestroyImmediate(clip);
    }
    void Start()=>Run();
}
