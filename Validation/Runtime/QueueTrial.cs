using UnityEngine;

// The observer inspects PCM just before queueing. Keep every output muted.
public sealed class QueueTrial : MonoBehaviour
{
    public AudioClip imported;
    public AudioSource original, synthesized, buffered;
    public int step, callbacks, seeks, blocks;
    int phase;

    AudioSource Channel(AudioClip clip,float pan,float pitch)
    {
        var src=gameObject.AddComponent<AudioSource>();
        src.volume=0;
        src.loop=true;
        src.panStereo=pan;
        src.pitch=pitch;
        src.clip=clip;
        src.Play();
        return src;
    }
    void Seek(int index){phase=index;seeks++;}
    void Fill(float[] samples)
    {
        callbacks++;
        for(int i=0;i<samples.Length;i++)samples[i]=((phase++ & 63)-32)/128f;
    }
    void Start()
    {
        original=Channel(imported,-1,1);
        var song=AudioClip.Create("Cycle",96000,1,48000,true,Fill,Seek);
        synthesized=Channel(song,1,1);
        var note=AudioClip.Create("Pulse",1024,2,24000,false);
        Write(note,.25f);
        buffered=Channel(note,0,1);
    }
    void Write(AudioClip clip,float level)
    {
        var words=new float[clip.samples*2];
        for(int i=0;i<words.Length;i+=2){words[i]=level;words[i+1]=-level;}
        if(!clip.SetData(words,0))throw new System.InvalidOperationException("Cannot write tone");
    }
    void Update()
    {
        blocks++;
        if(blocks==29){
            original.Pause();synthesized.pitch=.5f;
            Write(buffered.clip,.375f);
            step=1;
        }else if(blocks==60){
            original.panStereo=1;original.timeSamples=3000;original.pitch=-1;
            original.UnPause();synthesized.timeSamples=30607;
            step=2;
        }else if(blocks==90){
            synthesized.Stop();
            original.Stop();
            for(int i=0;i<6;i++)buffered.PlayOneShot(imported,.2f);
            step=3;
        }else if(blocks==120){
            buffered.Stop();
            buffered.Play();
            step=4;
        }else if(blocks==150){
            buffered.Stop();
            Destroy(buffered);
            Destroy(original);
            Destroy(synthesized);
            step=5;
        }
    }
}
