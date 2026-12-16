using System;
using UnityEngine;

// Each ear receives a different bin-centered tone at less than one 16-bit
// step. Read from both the per-source and combined output paths.
public sealed class SpectrumTrial : MonoBehaviour
{
    AudioSource first,second;
    readonly float[] left=new float[1024],right=new float[1024];
    public int checks,steps,frame;
    public bool complete;

    AudioSource Tone(int bin,float pan)
    {
        var pcm=new float[2048];
        for(int i=0;i<pcm.Length;i++)pcm[i]=.5f*Mathf.Sin(2*Mathf.PI*bin*i/pcm.Length);
        var clip=AudioClip.Create("Tone",pcm.Length,1,48000,false);
        Check(clip.SetData(pcm,0),"PCM");
        var player=gameObject.AddComponent<AudioSource>();
        player.clip=clip;
        player.volume=.000001f;
        player.panStereo=pan;
        player.loop=true;
        player.Play();
        return player;
    }
    void Check(bool ok,string message)
    {
        if(!ok)throw new InvalidOperationException("Spectrum " + checks + " " + message);
        checks++;
    }
    static int Peak(float[] v)
    {
        int peak=0;
        for(int i=1;i<v.Length;i++)if(v[i]>v[peak])peak=i;
        return peak;
    }
    static float Energy(float[] v)
    {
        float norm=0;
        foreach(float x in v)norm+=x*x;
        return norm;
    }
    void Start()
    {
        Check(AudioSettings.outputSampleRate==48000,"clock");
        first=Tone(16,-1);
        second=Tone(64,1);
    }
    void Update()
    {
        if(complete||++frame<3)return;
        if(frame>300)throw new InvalidOperationException("Spectrum timeout");
        first.GetOutputData(left,0);
        second.GetOutputData(right,1);
        float a=Energy(left),b=Energy(right);
        AudioListener.GetOutputData(left,0);
        AudioListener.GetOutputData(right,1);
        if(a<1e-12f||b<1e-12f||Energy(left)<1e-12f||Energy(right)<1e-12f)return;
        if(frame<18)return;
        Check(Mathf.Abs(Energy(left)/a-1f)<.004f,"left mix");
        Check(Mathf.Abs(Energy(right)/b-1f)<.004f,"right mix");
        first.GetOutputData(left,1);
        second.GetOutputData(right,0);
        Check(Energy(left)==0&&Energy(right)==0,"hard pan");
        var mode=(FFTWindow)steps;
        first.GetSpectrumData(left,0,mode);
        second.GetSpectrumData(right,1,mode);
        Check(Peak(left)==16&&Peak(right)==64,"source peaks");
        AudioListener.GetSpectrumData(left,0,mode);
        AudioListener.GetSpectrumData(right,1,mode);
        Check(Peak(left)==16&&Peak(right)==64,"mix peaks");
        Check(left[16]>7e-8f&&left[16]<3e-7f&&right[64]>7e-8f&&right[64]<3e-7f,"amplitude");
        if(++steps<6)return;
#pragma warning disable 618
        Check(first.GetOutputData(256,0).Length==256,"source allocation");
        Check(AudioListener.GetOutputData(256,1).Length==256,"mix allocation");
        Check(Peak(first.GetSpectrumData(512,0,FFTWindow.Hanning))==8,"half length");
        Check(Peak(AudioListener.GetSpectrumData(2048,1,FFTWindow.Rectangular))==128,"double length");
#pragma warning restore 618
        first.Stop();
        second.Stop();
        complete=true;
    }
}
