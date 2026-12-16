using System;
using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;

// Use game-local bytes so that this exercises File, UnityWebRequest,
// the download handler and playback without depending on a server.
public sealed class AudioDownloadTrial : MonoBehaviour
{
    public int checks, phase, frames;
    public AudioSource speaker;
    void Check(bool ok, string label)
    {
        if(!ok)throw new InvalidOperationException("Wave " + checks + " " + label);
        checks++;
    }
    static void Word(byte[] b,int i,int value)
    {
        b[i]=(byte)value;
        b[i+1]=(byte)(value>>8);
    }
    static void Number(byte[] b,int i,int value)
    {
        Word(b,i,value);Word(b,i+2,value>>16);
    }
    static byte[] Wave(int rate,int channels)
    {
        int length=(rate+211)*channels*2;
        var b=new byte[44+length];
        Number(b,0,0x46464952);Number(b,4,length+36);
        Number(b,8,0x45564157);Number(b,12,0x20746d66);
        Number(b,16,16);Word(b,20,1);Word(b,22,channels);
        Number(b,24,rate);Number(b,28,rate*channels*2);
        Word(b,32,channels*2);Word(b,34,16);
        Number(b,36,0x61746164);Number(b,40,length);
        for(int i=0;i<length/2;i++)Word(b,44+2*i,(i%1024-530)*20);
        return b;
    }
    IEnumerator Start()
    {
        speaker=gameObject.AddComponent<AudioSource>();
        speaker.volume=0;
        speaker.loop=true;
        speaker.pitch=.75f;
        speaker.panStereo=-1;
        int[] rates={8000,24000,44100,48000};
        string path=Path.Combine(Application.temporaryCachePath,"PolySpecsSilentSound.wav");
        for(int trial=0;trial<16;trial++)
        {
            int hz=rates[trial/4],channels=trial<4?1:2;
            bool stream=(trial&1)!=0;
            var bytes=Wave(hz,channels);
            File.WriteAllBytes(path,bytes);
            AudioClip c;
            using(var r=UnityWebRequestMultimedia.GetAudioClip(new Uri(path),AudioType.WAV))
            {
                var h=(DownloadHandlerAudioClip)r.downloadHandler;
                h.streamAudio=stream;
                h.compressed=(trial&2)!=0;
                yield return r.SendWebRequest();
                Check(r.result==UnityWebRequest.Result.Success,"request " + r.error);
                c=DownloadHandlerAudioClip.GetContent(r);
                Check(c!=null&&h.audioClip==c,"handler");
            }
            File.Delete(path);
            Check(c.name==""&&c.samples==hz+211&&c.frequency==hz&&c.channels==channels,"source");
            Check(c.loadState==AudioDataLoadState.Loaded&&c.preloadAudioData&&
                !c.loadInBackground&&c.loadType==AudioClipLoadType.DecompressOnLoad,"flags");
            Check(Mathf.Abs(c.length-(int)(c.samples*1000f/hz)/1000f)<.00001f,"duration");
            float[] d=new float[10];
            Check(c.GetData(d,c.samples-2)==!stream,"read");
            if(!stream)
            {
                for(int i=0;i<d.Length;i++)
                {
                    int offset=((c.samples-2)*channels+i)%(c.samples*channels);
                    Check(d[i]==(offset%1024-530)*20/32768f,"wrap");
                }
                d[0]=.84375f;
                Check(c.SetData(d,0)&&c.GetData(d,0)&&d[0]==.84375f,"write");
            }
            speaker.clip=c;
            speaker.Play();
            phase=trial+1;
            frames=0;
            while(frames<10){frames++;yield return null;}
            Check(speaker.isPlaying,"play");
            speaker.Stop();
            speaker.clip=null;
            Destroy(c);
        }
        phase=17;
    }
}
