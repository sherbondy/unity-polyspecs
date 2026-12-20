using UnityEngine;
using UnityEngine.Audio;
using static UnityEngine.Audio.ProcessorInstance;
using Unity.IntegerTime;

public sealed class ToneGenerator : ScriptableObject, IAudioGenerator
{
    public float scale=.125f;
    public bool isFinite=>false;
    public bool isRealtime=>false;
    public DiscreteTime? length=>null;
    public GeneratorInstance CreateInstance(ControlContext context,AudioFormat? format,GeneratorInstance.CreationParameters args){
        return context.AllocateGenerator(new Voice{value=scale},new Control(),format,args);
    }

    public struct Step {public float value;public int cycle;}
    public struct Gate {public int reset;}
    public struct Control : GeneratorInstance.IControl<Voice>
    {
        int sent;
        public void Configure(ControlContext context,ref Voice data,in AudioFormat format,out GeneratorInstance.Setup setup,
            ref GeneratorInstance.Properties properties){
            setup=new GeneratorInstance.Setup(format);
            data.rate=format.sampleRate;
        }
        public void Update(ControlContext context,Pipe pipe){}
        public Response OnMessage(ControlContext context,Pipe pipe,Message message){
            if(message.Is<Step>()){
                var note=message.Get<Step>();
                note.cycle+=sent++;
                pipe.SendData(context,note);
                return Response.Handled;
            }
            if(message.Is<Gate>()){
                pipe.SendData(context,message.Get<Gate>());
                return Response.Handled;
            }
            return Response.Unhandled;
        }
        public void Dispose(ControlContext context,ref Voice data){}
    }
    public struct Voice : GeneratorInstance.IRealtime
    {
        public float value;
        public int rate;
        int tick,cycle;
        public bool isFinite=>false;
        public bool isRealtime=>false;
        public DiscreteTime? length=>null;
        public void Update(UpdatedDataContext context,Pipe pipe){
            foreach(var element in pipe.GetAvailableData(context)){
                if(element.TryGetData(out Step note)){value=note.value;cycle=note.cycle;}
                else if(element.TryGetData(out Gate gate)){tick=gate.reset;value=0;}
            }
        }
        public GeneratorInstance.Result Process(in RealtimeContext context,Pipe pipe,ChannelBuffer buffer,GeneratorInstance.Arguments args){
            for(int i=0;i<buffer.frameCount;i++){
                float output=rate>0&&cycle>0?value*(tick%cycle):0;
                for(int channel=0;channel<buffer.channelCount;channel++)buffer[channel,i]=channel==0?output:-output;
                tick++;
            }
            return buffer.frameCount;
        }
    }
}
