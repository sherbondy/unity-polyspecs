using System;
using Unity.Burst.Intrinsics;
using UnityEngine;
// Exercise the same managed calls on each platform. Split every word into
// two exactly representable samples, including sign, masks and NaN bits.
[DefaultExecutionOrder(28000)]
public sealed class WarpTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[94];
    public float[] samples = new float[8960];
    public string failure;
    public bool complete;
    void Note(int[] lanes)
    {
        if (lanes == null || lanes.Length == 0) { failure = "Missing output"; return; }
        ++checks;
        foreach (var bits in lanes)
        {
            samples[count++] = bits & 65535;
            samples[count++] = (uint)bits >> 16;
        }
    }
    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        switch (stage)
        {
            case 0:
                Note(WarpOperations.M0000());
                Note(WarpOperations.M0001());
                Note(WarpOperations.M0002());
                Note(WarpOperations.M0003());
                Note(WarpOperations.M0004());
                Note(WarpOperations.M0005());
                Note(WarpOperations.M0006());
                Note(WarpOperations.M0007());
                Note(WarpOperations.M0008());
                Note(WarpOperations.M0009());
                break;
            case 1:
                Note(WarpOperations.M0010());
                Note(WarpOperations.M0011());
                Note(WarpOperations.M0012());
                Note(WarpOperations.M0013());
                Note(WarpOperations.M0014());
                Note(WarpOperations.M0015());
                Note(WarpOperations.M0016());
                Note(WarpOperations.M0017());
                Note(WarpOperations.M0018());
                Note(WarpOperations.M0019());
                break;
            case 2:
                Note(WarpOperations.M0020());
                Note(WarpOperations.M0021());
                Note(WarpOperations.M0022());
                Note(WarpOperations.M0023());
                Note(WarpOperations.M0024());
                Note(WarpOperations.M0025());
                Note(WarpOperations.M0026());
                Note(WarpOperations.M0027());
                Note(WarpOperations.M0028());
                Note(WarpOperations.M0029());
                break;
            case 3:
                Note(WarpOperations.M0030());
                Note(WarpOperations.M0031());
                Note(WarpOperations.M0032());
                Note(WarpOperations.M0033());
                Note(WarpOperations.M0034());
                Note(WarpOperations.M0035());
                Note(WarpOperations.M0036());
                Note(WarpOperations.M0037());
                Note(WarpOperations.M0038());
                Note(WarpOperations.M0039());
                break;
            case 4:
                Note(WarpOperations.M0040());
                Note(WarpOperations.M0041());
                Note(WarpOperations.M0042());
                Note(WarpOperations.M0043());
                Note(WarpOperations.M0044());
                Note(WarpOperations.M0045());
                Note(WarpOperations.M0046());
                Note(WarpOperations.M0047());
                Note(WarpOperations.M0048());
                Note(WarpOperations.M0049());
                break;
            case 5:
                Note(WarpOperations.M0050());
                Note(WarpOperations.M0051());
                Note(WarpOperations.M0052());
                Note(WarpOperations.M0053());
                Note(WarpOperations.M0054());
                Note(WarpOperations.M0055());
                Note(WarpOperations.M0056());
                Note(WarpOperations.M0057());
                Note(WarpOperations.M0058());
                Note(WarpOperations.M0059());
                break;
            case 6:
                Note(WarpOperations.M0060());
                Note(WarpOperations.M0061());
                Note(WarpOperations.M0062());
                Note(WarpOperations.M0063());
                Note(WarpOperations.M0064());
                Note(WarpOperations.M0065());
                Note(WarpOperations.M0066());
                Note(WarpOperations.M0067());
                Note(WarpOperations.M0068());
                Note(WarpOperations.M0069());
                break;
            case 7:
                Note(WarpOperations.M0070());
                Note(WarpOperations.M0071());
                Note(WarpOperations.M0072());
                Note(WarpOperations.M0073());
                Note(WarpOperations.M0074());
                Note(WarpOperations.M0075());
                Note(WarpOperations.M0076());
                Note(WarpOperations.M0077());
                Note(WarpOperations.M0078());
                Note(WarpOperations.M0079());
                break;
            case 8:
                Note(WarpOperations.M0080());
                Note(WarpOperations.M0081());
                Note(WarpOperations.M0082());
                Note(WarpOperations.M0083());
                Note(WarpOperations.M0084());
                Note(WarpOperations.M0085());
                Note(WarpOperations.M0086());
                Note(WarpOperations.M0087());
                Note(WarpOperations.M0088());
                Note(WarpOperations.M0089());
                break;
            case 9:
                Note(WarpOperations.M0090());
                Note(WarpOperations.M0091());
                Note(WarpOperations.M0092());
                Note(WarpOperations.M0093());
                Note(WarpOperations.M0094());
                Note(WarpOperations.M0095());
                Note(WarpOperations.M0096());
                Note(WarpOperations.M0097());
                Note(WarpOperations.M0098());
                Note(WarpOperations.M0099());
                break;
            case 10:
                Note(WarpOperations.M0100());
                Note(WarpOperations.M0101());
                Note(WarpOperations.M0102());
                Note(WarpOperations.M0103());
                Note(WarpOperations.M0104());
                Note(WarpOperations.M0105());
                Note(WarpOperations.M0106());
                Note(WarpOperations.M0107());
                Note(WarpOperations.M0108());
                Note(WarpOperations.M0109());
                break;
            case 11:
                Note(WarpOperations.M0110());
                Note(WarpOperations.M0111());
                Note(WarpOperations.M0112());
                Note(WarpOperations.M0113());
                Note(WarpOperations.M0114());
                Note(WarpOperations.M0115());
                Note(WarpOperations.M0136());
                Note(WarpOperations.M0137());
                Note(WarpOperations.M0138());
                Note(WarpOperations.M0139());
                break;
            case 12:
                Note(WarpOperations.M0142());
                Note(WarpOperations.M0143());
                Note(WarpOperations.M0178());
                Note(WarpOperations.M0179());
                Note(WarpOperations.M0180());
                Note(WarpOperations.M0181());
                Note(WarpOperations.M0182());
                Note(WarpOperations.M0183());
                Note(WarpOperations.M0184());
                Note(WarpOperations.M0185());
                break;
            case 13:
                Note(WarpOperations.M0186());
                Note(WarpOperations.M0187());
                Note(WarpOperations.M0188());
                Note(WarpOperations.M0189());
                Note(WarpOperations.M0190());
                Note(WarpOperations.M0191());
                Note(WarpOperations.M0192());
                Note(WarpOperations.M0193());
                Note(WarpOperations.M0194());
                Note(WarpOperations.M0195());
                break;
            case 14:
                Note(WarpOperations.M0196());
                Note(WarpOperations.M0197());
                Note(WarpOperations.M0198());
                Note(WarpOperations.M0199());
                Note(WarpOperations.M0200());
                Note(WarpOperations.M0201());
                Note(WarpOperations.M0202());
                Note(WarpOperations.M0203());
                Note(WarpOperations.M0204());
                Note(WarpOperations.M0205());
                break;
            case 15:
                Note(WarpOperations.M0206());
                Note(WarpOperations.M0207());
                Note(WarpOperations.M0208());
                Note(WarpOperations.M0209());
                Note(WarpOperations.M0210());
                Note(WarpOperations.M0211());
                Note(WarpOperations.M0212());
                Note(WarpOperations.M0213());
                Note(WarpOperations.M0214());
                Note(WarpOperations.M0215());
                break;
            case 16:
                Note(WarpOperations.M0216());
                Note(WarpOperations.M0217());
                Note(WarpOperations.M0218());
                Note(WarpOperations.M0219());
                Note(WarpOperations.M0220());
                Note(WarpOperations.M0221());
                Note(WarpOperations.M0222());
                Note(WarpOperations.M0223());
                Note(WarpOperations.M0224());
                Note(WarpOperations.M0225());
                break;
            case 17:
                Note(WarpOperations.M0226());
                Note(WarpOperations.M0227());
                Note(WarpOperations.M0228());
                Note(WarpOperations.M0229());
                Note(WarpOperations.M0230());
                Note(WarpOperations.M0231());
                Note(WarpOperations.M0232());
                Note(WarpOperations.M0233());
                Note(WarpOperations.M0234());
                Note(WarpOperations.M0235());
                break;
            case 18:
                Note(WarpOperations.M0236());
                Note(WarpOperations.M0237());
                Note(WarpOperations.M0238());
                Note(WarpOperations.M0239());
                Note(WarpOperations.M0240());
                Note(WarpOperations.M0241());
                Note(WarpOperations.M0242());
                Note(WarpOperations.M0243());
                Note(WarpOperations.M0244());
                Note(WarpOperations.M0245());
                break;
            case 19:
                Note(WarpOperations.M0246());
                Note(WarpOperations.M0247());
                Note(WarpOperations.M0248());
                Note(WarpOperations.M0249());
                Note(WarpOperations.M0250());
                Note(WarpOperations.M0251());
                Note(WarpOperations.M0252());
                Note(WarpOperations.M0253());
                Note(WarpOperations.M0254());
                Note(WarpOperations.M0255());
                break;
            case 20:
                Note(WarpOperations.M0257());
                Note(WarpOperations.M0258());
                Note(WarpOperations.M0259());
                Note(WarpOperations.M0260());
                Note(WarpOperations.M0261());
                Note(WarpOperations.M0262());
                Note(WarpOperations.M0263());
                Note(WarpOperations.M0264());
                Note(WarpOperations.M0265());
                Note(WarpOperations.M0266());
                break;
            case 21:
                Note(WarpOperations.M0267());
                Note(WarpOperations.M0268());
                Note(WarpOperations.M0269());
                Note(WarpOperations.M0270());
                Note(WarpOperations.M0271());
                Note(WarpOperations.M0272());
                Note(WarpOperations.M0273());
                Note(WarpOperations.M0274());
                Note(WarpOperations.M0275());
                Note(WarpOperations.M0276());
                break;
            case 22:
                Note(WarpOperations.M0277());
                Note(WarpOperations.M0278());
                Note(WarpOperations.M0279());
                Note(WarpOperations.M0280());
                Note(WarpOperations.M0281());
                Note(WarpOperations.M0282());
                Note(WarpOperations.M0283());
                Note(WarpOperations.M0284());
                Note(WarpOperations.M0285());
                Note(WarpOperations.M0286());
                break;
            case 23:
                Note(WarpOperations.M0287());
                Note(WarpOperations.M0288());
                Note(WarpOperations.M0289());
                Note(WarpOperations.M0290());
                Note(WarpOperations.M0291());
                Note(WarpOperations.M0292());
                Note(WarpOperations.M0293());
                Note(WarpOperations.M0294());
                Note(WarpOperations.M0295());
                Note(WarpOperations.M0296());
                break;
            case 24:
                Note(WarpOperations.M0297());
                Note(WarpOperations.M0298());
                Note(WarpOperations.M0299());
                Note(WarpOperations.M0300());
                Note(WarpOperations.M0301());
                Note(WarpOperations.M0302());
                Note(WarpOperations.M0303());
                Note(WarpOperations.M0304());
                Note(WarpOperations.M0305());
                Note(WarpOperations.M0306());
                break;
            case 25:
                Note(WarpOperations.M0307());
                Note(WarpOperations.M0308());
                Note(WarpOperations.M0311());
                Note(WarpOperations.M0312());
                Note(WarpOperations.M0313());
                Note(WarpOperations.M0314());
                Note(WarpOperations.M0315());
                Note(WarpOperations.M0316());
                Note(WarpOperations.M0317());
                Note(WarpOperations.M0318());
                break;
            case 26:
                Note(WarpOperations.M0319());
                Note(WarpOperations.M0320());
                Note(WarpOperations.M0321());
                Note(WarpOperations.M0327());
                Note(WarpOperations.M0328());
                Note(WarpOperations.M0329());
                Note(WarpOperations.M0345());
                Note(WarpOperations.M0357());
                Note(WarpOperations.M0358());
                Note(WarpOperations.M0359());
                break;
            case 27:
                Note(WarpOperations.M0364());
                Note(WarpOperations.M0365());
                Note(WarpOperations.M0366());
                Note(WarpOperations.M0367());
                Note(WarpOperations.M0368());
                Note(WarpOperations.M0369());
                Note(WarpOperations.M0370());
                Note(WarpOperations.M0371());
                Note(WarpOperations.M0372());
                Note(WarpOperations.M0373());
                break;
            case 28:
                Note(WarpOperations.M0374());
                Note(WarpOperations.M0375());
                Note(WarpOperations.M0376());
                Note(WarpOperations.M0377());
                Note(WarpOperations.M0378());
                Note(WarpOperations.M0379());
                Note(WarpOperations.M0380());
                Note(WarpOperations.M0381());
                Note(WarpOperations.M0382());
                Note(WarpOperations.M0383());
                break;
            case 29:
                Note(WarpOperations.M0384());
                Note(WarpOperations.M0385());
                Note(WarpOperations.M0386());
                Note(WarpOperations.M0387());
                Note(WarpOperations.M0388());
                Note(WarpOperations.M0389());
                Note(WarpOperations.M0390());
                Note(WarpOperations.M0391());
                Note(WarpOperations.M0392());
                Note(WarpOperations.M0393());
                break;
            case 30:
                Note(WarpOperations.M0394());
                Note(WarpOperations.M0395());
                Note(WarpOperations.M0396());
                Note(WarpOperations.M0397());
                Note(WarpOperations.M0398());
                Note(WarpOperations.M0399());
                Note(WarpOperations.M0400());
                Note(WarpOperations.M0401());
                Note(WarpOperations.M0402());
                Note(WarpOperations.M0403());
                break;
            case 31:
                Note(WarpOperations.M0404());
                Note(WarpOperations.M0405());
                Note(WarpOperations.M0406());
                Note(WarpOperations.M0407());
                Note(WarpOperations.M0408());
                Note(WarpOperations.M0409());
                Note(WarpOperations.M0410());
                Note(WarpOperations.M0411());
                Note(WarpOperations.M0412());
                Note(WarpOperations.M0413());
                break;
            case 32:
                Note(WarpOperations.M0414());
                Note(WarpOperations.M0415());
                Note(WarpOperations.M0416());
                Note(WarpOperations.M0417());
                Note(WarpOperations.M0418());
                Note(WarpOperations.M0419());
                Note(WarpOperations.M0420());
                Note(WarpOperations.M0421());
                Note(WarpOperations.M0422());
                Note(WarpOperations.M0423());
                break;
            case 33:
                Note(WarpOperations.M0424());
                Note(WarpOperations.M0425());
                Note(WarpOperations.M0426());
                Note(WarpOperations.M0427());
                Note(WarpOperations.M0428());
                Note(WarpOperations.M0429());
                Note(WarpOperations.M0430());
                Note(WarpOperations.M0431());
                Note(WarpOperations.M0432());
                Note(WarpOperations.M0433());
                break;
            case 34:
                Note(WarpOperations.M0434());
                Note(WarpOperations.M0435());
                Note(WarpOperations.M0436());
                Note(WarpOperations.M0437());
                Note(WarpOperations.M0438());
                Note(WarpOperations.M0439());
                Note(WarpOperations.M0440());
                Note(WarpOperations.M0441());
                Note(WarpOperations.M0442());
                Note(WarpOperations.M0443());
                break;
            case 35:
                Note(WarpOperations.M0444());
                Note(WarpOperations.M0445());
                Note(WarpOperations.M0446());
                Note(WarpOperations.M0447());
                Note(WarpOperations.M0448());
                Note(WarpOperations.M0449());
                Note(WarpOperations.M0450());
                Note(WarpOperations.M0451());
                Note(WarpOperations.M0452());
                Note(WarpOperations.M0453());
                break;
            case 36:
                Note(WarpOperations.M0454());
                Note(WarpOperations.M0455());
                Note(WarpOperations.M0456());
                Note(WarpOperations.M0457());
                Note(WarpOperations.M0458());
                Note(WarpOperations.M0459());
                Note(WarpOperations.M0460());
                Note(WarpOperations.M0461());
                Note(WarpOperations.M0462());
                Note(WarpOperations.M0463());
                break;
            case 37:
                Note(WarpOperations.M0464());
                Note(WarpOperations.M0465());
                Note(WarpOperations.M0466());
                Note(WarpOperations.M0467());
                Note(WarpOperations.M0468());
                Note(WarpOperations.M0469());
                Note(WarpOperations.M0470());
                Note(WarpOperations.M0471());
                Note(WarpOperations.M0472());
                Note(WarpOperations.M0473());
                break;
            case 38:
                Note(WarpOperations.M0474());
                Note(WarpOperations.M0475());
                Note(WarpOperations.M0476());
                Note(WarpOperations.M0477());
                Note(WarpOperations.M0478());
                Note(WarpOperations.M0479());
                Note(WarpOperations.M0480());
                Note(WarpOperations.M0481());
                Note(WarpOperations.M0482());
                Note(WarpOperations.M0483());
                break;
            case 39:
                Note(WarpOperations.M0484());
                Note(WarpOperations.M0485());
                Note(WarpOperations.M0486());
                Note(WarpOperations.M0487());
                Note(WarpOperations.M0488());
                Note(WarpOperations.M0489());
                Note(WarpOperations.M0490());
                Note(WarpOperations.M0491());
                Note(WarpOperations.M0492());
                Note(WarpOperations.M0493());
                break;
            case 40:
                Note(WarpOperations.M0494());
                Note(WarpOperations.M0495());
                Note(WarpOperations.M0496());
                Note(WarpOperations.M0497());
                Note(WarpOperations.M0498());
                Note(WarpOperations.M0499());
                Note(WarpOperations.M0500());
                Note(WarpOperations.M0501());
                Note(WarpOperations.M0502());
                Note(WarpOperations.M0503());
                break;
            case 41:
                Note(WarpOperations.M0504());
                Note(WarpOperations.M0505());
                Note(WarpOperations.M0506());
                Note(WarpOperations.M0507());
                Note(WarpOperations.M0508());
                Note(WarpOperations.M0509());
                Note(WarpOperations.M0510());
                Note(WarpOperations.M0511());
                Note(WarpOperations.M0512());
                Note(WarpOperations.M0513());
                break;
            case 42:
                Note(WarpOperations.M0514());
                Note(WarpOperations.M0515());
                Note(WarpOperations.M0516());
                Note(WarpOperations.M0517());
                Note(WarpOperations.M0518());
                Note(WarpOperations.M0519());
                Note(WarpOperations.M0520());
                Note(WarpOperations.M0521());
                Note(WarpOperations.M0522());
                Note(WarpOperations.M0523());
                break;
            case 43:
                Note(WarpOperations.M0524());
                Note(WarpOperations.M0525());
                Note(WarpOperations.M0526());
                Note(WarpOperations.M0527());
                Note(WarpOperations.M0528());
                Note(WarpOperations.M0529());
                Note(WarpOperations.M0530());
                Note(WarpOperations.M0531());
                Note(WarpOperations.M0532());
                Note(WarpOperations.M0533());
                break;
            case 44:
                Note(WarpOperations.M0534());
                Note(WarpOperations.M0535());
                Note(WarpOperations.M0536());
                Note(WarpOperations.M0537());
                Note(WarpOperations.M0538());
                Note(WarpOperations.M0539());
                Note(WarpOperations.M0540());
                Note(WarpOperations.M0541());
                Note(WarpOperations.M0542());
                Note(WarpOperations.M0543());
                break;
            case 45:
                Note(WarpOperations.M0544());
                Note(WarpOperations.M0545());
                Note(WarpOperations.M0546());
                Note(WarpOperations.M0547());
                Note(WarpOperations.M0548());
                Note(WarpOperations.M0549());
                Note(WarpOperations.M0550());
                Note(WarpOperations.M0551());
                Note(WarpOperations.M0552());
                Note(WarpOperations.M0553());
                break;
            case 46:
                Note(WarpOperations.M0554());
                Note(WarpOperations.M0555());
                Note(WarpOperations.M0556());
                Note(WarpOperations.M0557());
                Note(WarpOperations.M0558());
                Note(WarpOperations.M0559());
                Note(WarpOperations.M0560());
                Note(WarpOperations.M0561());
                Note(WarpOperations.M0562());
                Note(WarpOperations.M0563());
                break;
            case 47:
                Note(WarpOperations.M0564());
                Note(WarpOperations.M0565());
                Note(WarpOperations.M0566());
                Note(WarpOperations.M0567());
                Note(WarpOperations.M0568());
                Note(WarpOperations.M0569());
                Note(WarpOperations.M0570());
                Note(WarpOperations.M0571());
                Note(WarpOperations.M0572());
                Note(WarpOperations.M0573());
                break;
            case 48:
                Note(WarpOperations.M0574());
                Note(WarpOperations.M0575());
                Note(WarpOperations.M0576());
                Note(WarpOperations.M0577());
                Note(WarpOperations.M0578());
                Note(WarpOperations.M0579());
                Note(WarpOperations.M0580());
                Note(WarpOperations.M0581());
                Note(WarpOperations.M0582());
                Note(WarpOperations.M0583());
                break;
            case 49:
                Note(WarpOperations.M0584());
                Note(WarpOperations.M0585());
                Note(WarpOperations.M0586());
                Note(WarpOperations.M0587());
                Note(WarpOperations.M0588());
                Note(WarpOperations.M0589());
                Note(WarpOperations.M0590());
                Note(WarpOperations.M0591());
                Note(WarpOperations.M0592());
                Note(WarpOperations.M0593());
                break;
            case 50:
                Note(WarpOperations.M0594());
                Note(WarpOperations.M0595());
                Note(WarpOperations.M0596());
                Note(WarpOperations.M0597());
                Note(WarpOperations.M0606());
                Note(WarpOperations.M0607());
                Note(WarpOperations.M0608());
                Note(WarpOperations.M0609());
                Note(WarpOperations.M0610());
                Note(WarpOperations.M0644());
                break;
            case 51:
                Note(WarpOperations.M0645());
                Note(WarpOperations.M0646());
                Note(WarpOperations.M0647());
                Note(WarpOperations.M0648());
                Note(WarpOperations.M0649());
                Note(WarpOperations.M0650());
                Note(WarpOperations.M0651());
                Note(WarpOperations.M0652());
                Note(WarpOperations.M0653());
                Note(WarpOperations.M0654());
                break;
            case 52:
                Note(WarpOperations.M0655());
                Note(WarpOperations.M0656());
                Note(WarpOperations.M0657());
                Note(WarpOperations.M0658());
                Note(WarpOperations.M0659());
                Note(WarpOperations.M0660());
                Note(WarpOperations.M0661());
                Note(WarpOperations.M0664());
                Note(WarpOperations.M0665());
                Note(WarpOperations.M0666());
                break;
            case 53:
                Note(WarpOperations.M0667());
                Note(WarpOperations.M0668());
                Note(WarpOperations.M0669());
                Note(WarpOperations.M0670());
                Note(WarpOperations.M0671());
                Note(WarpOperations.M0672());
                Note(WarpOperations.M0673());
                Note(WarpOperations.M0674());
                Note(WarpOperations.M0675());
                Note(WarpOperations.M0676());
                break;
            case 54:
                Note(WarpOperations.M0677());
                Note(WarpOperations.M0678());
                Note(WarpOperations.M0679());
                Note(WarpOperations.M0680());
                Note(WarpOperations.M0681());
                Note(WarpOperations.M0682());
                Note(WarpOperations.M0683());
                Note(WarpOperations.M0684());
                Note(WarpOperations.M0685());
                Note(WarpOperations.M0686());
                break;
            case 55:
                Note(WarpOperations.M0687());
                Note(WarpOperations.M0688());
                Note(WarpOperations.M0689());
                Note(WarpOperations.M0690());
                Note(WarpOperations.M0691());
                Note(WarpOperations.M0692());
                Note(WarpOperations.M0693());
                Note(WarpOperations.M0699());
                Note(WarpOperations.M0700());
                Note(WarpOperations.M0701());
                break;
            case 56:
                Note(WarpOperations.M0702());
                Note(WarpOperations.M0703());
                Note(WarpOperations.M0704());
                Note(WarpOperations.M0705());
                Note(WarpOperations.M0706());
                Note(WarpOperations.M0707());
                Note(WarpOperations.M0708());
                Note(WarpOperations.M0709());
                Note(WarpOperations.M0710());
                Note(WarpOperations.M0711());
                break;
            case 57:
                Note(WarpOperations.M0712());
                Note(WarpOperations.M0713());
                Note(WarpOperations.M0714());
                Note(WarpOperations.M0715());
                Note(WarpOperations.M0716());
                Note(WarpOperations.M0717());
                Note(WarpOperations.M0718());
                Note(WarpOperations.M0719());
                Note(WarpOperations.M0720());
                Note(WarpOperations.M0721());
                break;
            case 58:
                Note(WarpOperations.M0722());
                Note(WarpOperations.M0723());
                Note(WarpOperations.M0724());
                Note(WarpOperations.M0725());
                Note(WarpOperations.M0726());
                Note(WarpOperations.M0727());
                Note(WarpOperations.M0728());
                Note(WarpOperations.M0729());
                Note(WarpOperations.M0730());
                Note(WarpOperations.M0731());
                break;
            case 59:
                Note(WarpOperations.M0732());
                Note(WarpOperations.M0733());
                Note(WarpOperations.M0734());
                Note(WarpOperations.M0735());
                Note(WarpOperations.M0736());
                Note(WarpOperations.M0737());
                Note(WarpOperations.M0738());
                Note(WarpOperations.M0739());
                Note(WarpOperations.M0740());
                Note(WarpOperations.M0741());
                break;
            case 60:
                Note(WarpOperations.M0742());
                Note(WarpOperations.M0743());
                Note(WarpOperations.M0744());
                Note(WarpOperations.M0745());
                Note(WarpOperations.M0746());
                Note(WarpOperations.M0747());
                Note(WarpOperations.M0748());
                Note(WarpOperations.M0749());
                Note(WarpOperations.M0750());
                Note(WarpOperations.M0751());
                break;
            case 61:
                Note(WarpOperations.M0752());
                Note(WarpOperations.M0753());
                Note(WarpOperations.M0754());
                Note(WarpOperations.M0755());
                Note(WarpOperations.M0756());
                Note(WarpOperations.M0757());
                Note(WarpOperations.M0758());
                Note(WarpOperations.M0759());
                Note(WarpOperations.M0760());
                Note(WarpOperations.M0761());
                break;
            case 62:
                Note(WarpOperations.M0762());
                Note(WarpOperations.M0763());
                Note(WarpOperations.M0764());
                Note(WarpOperations.M0765());
                Note(WarpOperations.M0766());
                Note(WarpOperations.M0767());
                Note(WarpOperations.M0768());
                Note(WarpOperations.M0769());
                Note(WarpOperations.M0770());
                Note(WarpOperations.M0771());
                break;
            case 63:
                Note(WarpOperations.M0772());
                Note(WarpOperations.M0773());
                Note(WarpOperations.M0774());
                Note(WarpOperations.M0775());
                Note(WarpOperations.M0776());
                Note(WarpOperations.M0777());
                Note(WarpOperations.M0778());
                Note(WarpOperations.M0780());
                Note(WarpOperations.M0785());
                Note(WarpOperations.M0786());
                break;
            case 64:
                Note(WarpOperations.M0791());
                Note(WarpOperations.M0792());
                Note(WarpOperations.M0793());
                Note(WarpOperations.M0794());
                Note(WarpOperations.M0795());
                Note(WarpOperations.M0796());
                Note(WarpOperations.M0797());
                Note(WarpOperations.M0798());
                Note(WarpOperations.M0799());
                Note(WarpOperations.M0800());
                break;
            case 65:
                Note(WarpOperations.M0801());
                Note(WarpOperations.M0802());
                Note(WarpOperations.M0803());
                Note(WarpOperations.M0804());
                Note(WarpOperations.M0805());
                Note(WarpOperations.M0806());
                Note(WarpOperations.M0807());
                Note(WarpOperations.M0808());
                Note(WarpOperations.M0809());
                Note(WarpOperations.M0810());
                break;
            case 66:
                Note(WarpOperations.M0811());
                Note(WarpOperations.M0812());
                Note(WarpOperations.M0813());
                Note(WarpOperations.M0814());
                Note(WarpOperations.M0815());
                Note(WarpOperations.M0816());
                Note(WarpOperations.M0817());
                Note(WarpOperations.M0818());
                Note(WarpOperations.M0819());
                Note(WarpOperations.M0820());
                break;
            case 67:
                Note(WarpOperations.M0821());
                Note(WarpOperations.M0822());
                Note(WarpOperations.M0823());
                Note(WarpOperations.M0824());
                Note(WarpOperations.M0825());
                Note(WarpOperations.M0826());
                Note(WarpOperations.M0827());
                Note(WarpOperations.M0828());
                Note(WarpOperations.M0829());
                Note(WarpOperations.M0830());
                break;
            case 68:
                Note(WarpOperations.M0831());
                Note(WarpOperations.M0832());
                Note(WarpOperations.M0833());
                Note(WarpOperations.M0834());
                Note(WarpOperations.M0835());
                Note(WarpOperations.M0836());
                Note(WarpOperations.M0837());
                Note(WarpOperations.M0838());
                Note(WarpOperations.M0839());
                Note(WarpOperations.M0840());
                break;
            case 69:
                Note(WarpOperations.M0841());
                Note(WarpOperations.M0842());
                Note(WarpOperations.M0843());
                Note(WarpOperations.M0844());
                Note(WarpOperations.M0845());
                Note(WarpOperations.M0846());
                Note(WarpOperations.M0847());
                Note(WarpOperations.M0848());
                Note(WarpOperations.M0849());
                Note(WarpOperations.M0850());
                break;
            case 70:
                Note(WarpOperations.M0851());
                Note(WarpOperations.M0852());
                Note(WarpOperations.M0853());
                Note(WarpOperations.M0854());
                Note(WarpOperations.M0855());
                Note(WarpOperations.M0856());
                Note(WarpOperations.M0857());
                Note(WarpOperations.M0858());
                Note(WarpOperations.M0859());
                Note(WarpOperations.M0860());
                break;
            case 71:
                Note(WarpOperations.M0861());
                Note(WarpOperations.M0862());
                Note(WarpOperations.M0863());
                Note(WarpOperations.M0864());
                Note(WarpOperations.M0865());
                Note(WarpOperations.M0866());
                Note(WarpOperations.M0867());
                Note(WarpOperations.M0868());
                Note(WarpOperations.M0869());
                Note(WarpOperations.M0870());
                break;
            case 72:
                Note(WarpOperations.M0871());
                Note(WarpOperations.M0872());
                Note(WarpOperations.M0873());
                Note(WarpOperations.M0874());
                Note(WarpOperations.M0875());
                Note(WarpOperations.M0876());
                Note(WarpOperations.M0877());
                Note(WarpOperations.M0878());
                Note(WarpOperations.M0879());
                Note(WarpOperations.M0880());
                break;
            case 73:
                Note(WarpOperations.M0881());
                Note(WarpOperations.M0882());
                Note(WarpOperations.M0883());
                Note(WarpOperations.M0884());
                Note(WarpOperations.M0885());
                Note(WarpOperations.M0886());
                Note(WarpOperations.M0887());
                Note(WarpOperations.M0888());
                Note(WarpOperations.M0889());
                Note(WarpOperations.M0890());
                break;
            case 74:
                Note(WarpOperations.M0891());
                Note(WarpOperations.M0892());
                Note(WarpOperations.M0893());
                Note(WarpOperations.M0894());
                Note(WarpOperations.M0895());
                Note(WarpOperations.M0896());
                Note(WarpOperations.M0897());
                Note(WarpOperations.M0898());
                Note(WarpOperations.M0899());
                Note(WarpOperations.M0900());
                break;
            case 75:
                Note(WarpOperations.M0901());
                Note(WarpOperations.M0902());
                Note(WarpOperations.M0903());
                Note(WarpOperations.M0904());
                Note(WarpOperations.M0905());
                Note(WarpOperations.M0906());
                Note(WarpOperations.M0907());
                Note(WarpOperations.M0908());
                Note(WarpOperations.M0909());
                Note(WarpOperations.M0910());
                break;
            case 76:
                Note(WarpOperations.M0911());
                Note(WarpOperations.M0912());
                Note(WarpOperations.M0913());
                Note(WarpOperations.M0914());
                Note(WarpOperations.M0915());
                Note(WarpOperations.M0916());
                Note(WarpOperations.M0917());
                Note(WarpOperations.M0918());
                Note(WarpOperations.M0919());
                Note(WarpOperations.M0920());
                break;
            case 77:
                Note(WarpOperations.M0921());
                Note(WarpOperations.M0922());
                Note(WarpOperations.M0923());
                Note(WarpOperations.M0924());
                Note(WarpOperations.M0925());
                Note(WarpOperations.M0926());
                Note(WarpOperations.M0927());
                Note(WarpOperations.M0928());
                Note(WarpOperations.M0929());
                Note(WarpOperations.M0930());
                break;
            case 78:
                Note(WarpOperations.M0931());
                Note(WarpOperations.M0932());
                Note(WarpOperations.M0933());
                Note(WarpOperations.M0934());
                Note(WarpOperations.M0935());
                Note(WarpOperations.M0936());
                Note(WarpOperations.M0937());
                Note(WarpOperations.M0938());
                Note(WarpOperations.M0939());
                Note(WarpOperations.M0940());
                break;
            case 79:
                Note(WarpOperations.M0941());
                Note(WarpOperations.M0942());
                Note(WarpOperations.M0943());
                Note(WarpOperations.M0944());
                Note(WarpOperations.M0945());
                Note(WarpOperations.M0946());
                Note(WarpOperations.M0947());
                Note(WarpOperations.M0948());
                Note(WarpOperations.M0949());
                Note(WarpOperations.M0950());
                break;
            case 80:
                Note(WarpOperations.M0951());
                Note(WarpOperations.M0952());
                Note(WarpOperations.M0953());
                Note(WarpOperations.M0954());
                Note(WarpOperations.M0955());
                Note(WarpOperations.M0956());
                Note(WarpOperations.M0957());
                Note(WarpOperations.M0958());
                Note(WarpOperations.M0959());
                Note(WarpOperations.M0960());
                break;
            case 81:
                Note(WarpOperations.M0961());
                Note(WarpOperations.M0962());
                Note(WarpOperations.M0963());
                Note(WarpOperations.M0964());
                Note(WarpOperations.M0965());
                Note(WarpOperations.M0966());
                Note(WarpOperations.M0967());
                Note(WarpOperations.M0968());
                Note(WarpOperations.M0969());
                Note(WarpOperations.M0970());
                break;
            case 82:
                Note(WarpOperations.M0971());
                Note(WarpOperations.M0979());
                Note(WarpOperations.M0980());
                Note(WarpOperations.M0981());
                Note(WarpOperations.M0982());
                Note(WarpOperations.M0983());
                Note(WarpOperations.M0984());
                Note(WarpOperations.M0985());
                Note(WarpOperations.M0986());
                Note(WarpOperations.M0987());
                break;
            case 83:
                Note(WarpOperations.M0988());
                Note(WarpOperations.M0989());
                Note(WarpOperations.M0991());
                Note(WarpOperations.M0992());
                Note(WarpOperations.M0993());
                Note(WarpOperations.M0994());
                Note(WarpOperations.M0995());
                Note(WarpOperations.M0996());
                Note(WarpOperations.M0997());
                Note(WarpOperations.M0998());
                break;
            case 84:
                Note(WarpOperations.M0999());
                Note(WarpOperations.M1000());
                Note(WarpOperations.M1001());
                Note(WarpOperations.M1002());
                Note(WarpOperations.M1003());
                Note(WarpOperations.M1004());
                Note(WarpOperations.M1005());
                Note(WarpOperations.M1006());
                Note(WarpOperations.M1007());
                Note(WarpOperations.M1008());
                break;
            case 85:
                Note(WarpOperations.M1009());
                Note(WarpOperations.M1010());
                Note(WarpOperations.M1011());
                Note(WarpOperations.M1012());
                Note(WarpOperations.M1013());
                Note(WarpOperations.M1014());
                Note(WarpOperations.M1015());
                Note(WarpOperations.M1016());
                Note(WarpOperations.M1017());
                Note(WarpOperations.M1018());
                break;
            case 86:
                Note(WarpOperations.M1019());
                Note(WarpOperations.M1020());
                Note(WarpOperations.M1021());
                Note(WarpOperations.M1022());
                Note(WarpOperations.M1023());
                Note(WarpOperations.M1024());
                Note(WarpOperations.M1025());
                Note(WarpOperations.M1026());
                Note(WarpOperations.M1027());
                Note(WarpOperations.M1028());
                break;
            case 87:
                Note(WarpOperations.M1029());
                Note(WarpOperations.M1030());
                Note(WarpOperations.M1031());
                Note(WarpOperations.M1032());
                Note(WarpOperations.M1033());
                Note(WarpOperations.M1034());
                Note(WarpOperations.M1035());
                Note(WarpOperations.M1036());
                Note(WarpOperations.M1037());
                Note(WarpOperations.M1038());
                break;
            case 88:
                Note(WarpOperations.M1039());
                Note(WarpOperations.M1040());
                Note(WarpOperations.M1041());
                Note(WarpOperations.M1042());
                Note(WarpOperations.M1043());
                Note(WarpOperations.M1044());
                Note(WarpOperations.M1045());
                Note(WarpOperations.M1046());
                Note(WarpOperations.M1047());
                Note(WarpOperations.M1048());
                break;
            case 89:
                Note(WarpOperations.M1049());
                Note(WarpOperations.M1050());
                Note(WarpOperations.M1051());
                Note(WarpOperations.M1052());
                Note(WarpOperations.M1053());
                Note(WarpOperations.M1054());
                Note(WarpOperations.M1055());
                Note(WarpOperations.M1056());
                Note(WarpOperations.M1057());
                Note(WarpOperations.M1058());
                break;
            case 90:
                Note(WarpOperations.M1059());
                Note(WarpOperations.M1060());
                Note(WarpOperations.M1061());
                Note(WarpOperations.M1062());
                Note(WarpOperations.M1063());
                Note(WarpOperations.M1064());
                Note(WarpOperations.M1065());
                Note(WarpOperations.M1066());
                Note(WarpOperations.M1067());
                Note(WarpOperations.M1068());
                break;
            case 91:
                Note(WarpOperations.M1069());
                Note(WarpOperations.M1070());
                Note(WarpOperations.M1071());
                Note(WarpOperations.M1073());
                Note(WarpOperations.M1074());
                Note(WarpOperations.M1075());
                Note(WarpOperations.M1076());
                Note(WarpOperations.M1077());
                Note(WarpOperations.M1078());
                Note(WarpOperations.M1079());
                break;
            case 92:
                Note(WarpOperations.M1080());
                Note(WarpOperations.M1081());
                Note(WarpOperations.M1082());
                Note(WarpOperations.M1083());
                Note(WarpOperations.M1084());
                Note(WarpOperations.M1085());
                Note(WarpOperations.M1086());
                Note(WarpOperations.M1087());
                Note(WarpOperations.M1088());
                Note(WarpOperations.M1089());
                break;
            case 93:
                Note(WarpOperations.M1090());
                break;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}

internal static unsafe class WarpOperations
{
    static v64 V64A() => new v64(unchecked((int)0x3f84d687u),unchecked((int)0xc0ad26d4u));
    static v64 V64B() => new v64(unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u));
    static v64 V64C() => new v64(unchecked((int)0x3d899719u),unchecked((int)0x401f82cbu));
    static v64 V64D() => new v64(unchecked((int)0x3ff603c9u),unchecked((int)0x3fb4fdf0u));
    static v128 V128A() => new v128(unchecked((int)0x3f84d687u),unchecked((int)0xc0ad26d4u),unchecked((int)0x40512afbu),unchecked((int)0xbfa02614u));
    static v128 V128B() => new v128(unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u),unchecked((int)0xbf53a234u),unchecked((int)0x3feb2851u));
    static v128 V128C() => new v128(unchecked((int)0x3d899719u),unchecked((int)0x401f82cbu),unchecked((int)0x3d87c54bu),unchecked((int)0xbfec3810u));
    static v128 V128D() => new v128(unchecked((int)0x3ff603c9u),unchecked((int)0x3fb4fdf0u),unchecked((int)0x40521d85u),unchecked((int)0xc0544937u));
    static v256 V256A() => new v256(unchecked((int)0x3f84d687u),unchecked((int)0xc0ad26d4u),unchecked((int)0x40512afbu),unchecked((int)0xbfa02614u),unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u),unchecked((int)0xbf53a234u),unchecked((int)0x3feb2851u));
    static v256 V256B() => new v256(unchecked((int)0x4001146eu),unchecked((int)0x4056abc3u),unchecked((int)0xbf53a234u),unchecked((int)0x3feb2851u),unchecked((int)0x3d899719u),unchecked((int)0x401f82cbu),unchecked((int)0x3d87c54bu),unchecked((int)0xbfec3810u));
    static v256 V256C() => new v256(unchecked((int)0x3d899719u),unchecked((int)0x401f82cbu),unchecked((int)0x3d87c54bu),unchecked((int)0xbfec3810u),unchecked((int)0x3ff603c9u),unchecked((int)0x3fb4fdf0u),unchecked((int)0x40521d85u),unchecked((int)0xc0544937u));
    public static int[] M0000()
    {
        unchecked { var r=Arm.Neon.IsNeonSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0001()
    {
        unchecked { var r=Arm.Neon.vdup_lane_s64(V64A(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0002()
    {
        unchecked { var r=Arm.Neon.vdupq_lane_s64(V64A(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0003()
    {
        unchecked { var r=Arm.Neon.vdup_lane_u64(V64A(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0004()
    {
        unchecked { var r=Arm.Neon.vdupq_lane_u64(V64A(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0005()
    {
        unchecked { var r=Arm.Neon.vext_s64(V64A(),V64B(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0006()
    {
        unchecked { var r=Arm.Neon.vext_u64(V64A(),V64B(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0007()
    {
        unchecked { var r=Arm.Neon.vget_lane_u64(V64A(),0); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0008()
    {
        unchecked { var r=Arm.Neon.vget_lane_s64(V64A(),0); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0009()
    {
        unchecked { var r=Arm.Neon.vset_lane_u64(unchecked((UInt64)0x40512afb3f84d687UL),V64B(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0010()
    {
        unchecked { var r=Arm.Neon.vset_lane_s64(unchecked((Int64)0x40512afb3f84d687UL),V64B(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0011()
    {
        unchecked { var r=Arm.Neon.IsNeonArmv82FeaturesSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0012()
    {
        unchecked { var r=Arm.Neon.vshrd_n_s64(unchecked((Int64)0x40512afb3f84d687UL),3); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0013()
    {
        unchecked { var r=Arm.Neon.vshrd_n_u64(unchecked((UInt64)0x40512afb3f84d687UL),3); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0014()
    {
        unchecked { var r=Arm.Neon.vshld_n_s64(unchecked((Int64)0x40512afb3f84d687UL),3); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0015()
    {
        unchecked { var r=Arm.Neon.vshld_n_u64(unchecked((UInt64)0x40512afb3f84d687UL),3); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0016()
    {
        unchecked { var r=Arm.Neon.vsrad_n_s64(unchecked((Int64)0x40512afb3f84d687UL),unchecked((Int64)0xbfa02614c0ad26d4UL),4); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0017()
    {
        unchecked { var r=Arm.Neon.vsrad_n_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL),4); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0018()
    {
        unchecked { var r=Arm.Neon.vmuld_lane_f64(1.8125d,V64B(),0); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M0019()
    {
        unchecked { var r=Arm.Neon.vcopy_lane_s64(V64A(),0,V64C(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0020()
    {
        unchecked { var r=Arm.Neon.vcopy_lane_u64(V64A(),0,V64C(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0021()
    {
        unchecked { var r=Arm.Neon.vcopy_lane_f64(V64A(),0,V64C(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0022()
    {
        unchecked { var r=Arm.Neon.vdup_lane_f64(V64A(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0023()
    {
        unchecked { var r=Arm.Neon.vdupq_lane_f64(V64A(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0024()
    {
        unchecked { var r=Arm.Neon.vdupd_lane_s64(V64A(),0); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0025()
    {
        unchecked { var r=Arm.Neon.vdupd_lane_u64(V64A(),0); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0026()
    {
        unchecked { var r=Arm.Neon.vdupd_lane_f64(V64A(),0); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M0027()
    {
        unchecked { var r=Arm.Neon.vext_f64(V64A(),V64B(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0028()
    {
        unchecked { var r=Arm.Neon.vget_lane_f64(V64A(),0); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M0029()
    {
        unchecked { var r=Arm.Neon.vset_lane_f64(1.8125d,V64B(),0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0030()
    {
        unchecked { var r=Arm.Neon.IsNeonCryptoSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0031()
    {
        unchecked { var r=Arm.Neon.IsNeonDotProdSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0032()
    {
        unchecked { var r=Arm.Neon.IsNeonHalfFPSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0033()
    {
        unchecked { var r=Arm.Neon.IsNeonRDMASupported; return new int[]{r?1:0}; }
    }
    public static int[] M0034()
    {
        unchecked { var r=Arm.Neon.vcreate_s8(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0035()
    {
        unchecked { var r=Arm.Neon.vcreate_s16(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0036()
    {
        unchecked { var r=Arm.Neon.vcreate_s32(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0037()
    {
        unchecked { var r=Arm.Neon.vcreate_s64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0038()
    {
        unchecked { var r=Arm.Neon.vcreate_u8(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0039()
    {
        unchecked { var r=Arm.Neon.vcreate_u16(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0040()
    {
        unchecked { var r=Arm.Neon.vcreate_u32(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0041()
    {
        unchecked { var r=Arm.Neon.vcreate_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0042()
    {
        unchecked { var r=Arm.Neon.vcreate_f16(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0043()
    {
        unchecked { var r=Arm.Neon.vcreate_f32(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0044()
    {
        unchecked { var r=Arm.Neon.vcreate_f64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0045()
    {
        unchecked { var r=Arm.Neon.vdup_n_s8(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0046()
    {
        unchecked { var r=Arm.Neon.vdupq_n_s8(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0047()
    {
        unchecked { var r=Arm.Neon.vdup_n_s16(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0048()
    {
        unchecked { var r=Arm.Neon.vdupq_n_s16(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0049()
    {
        unchecked { var r=Arm.Neon.vdup_n_s32(2); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0050()
    {
        unchecked { var r=Arm.Neon.vdupq_n_s32(2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0051()
    {
        unchecked { var r=Arm.Neon.vdup_n_s64(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0052()
    {
        unchecked { var r=Arm.Neon.vdupq_n_s64(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0053()
    {
        unchecked { var r=Arm.Neon.vdup_n_u8(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0054()
    {
        unchecked { var r=Arm.Neon.vdupq_n_u8(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0055()
    {
        unchecked { var r=Arm.Neon.vdup_n_u16(unchecked((UInt16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0056()
    {
        unchecked { var r=Arm.Neon.vdupq_n_u16(unchecked((UInt16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0057()
    {
        unchecked { var r=Arm.Neon.vdup_n_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0058()
    {
        unchecked { var r=Arm.Neon.vdupq_n_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0059()
    {
        unchecked { var r=Arm.Neon.vdup_n_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0060()
    {
        unchecked { var r=Arm.Neon.vdupq_n_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0061()
    {
        unchecked { var r=Arm.Neon.vdup_n_f32(1.375f); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0062()
    {
        unchecked { var r=Arm.Neon.vdupq_n_f32(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0063()
    {
        unchecked { var r=Arm.Neon.vdup_n_f64(1.8125d); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0064()
    {
        unchecked { var r=Arm.Neon.vdupq_n_f64(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0065()
    {
        unchecked { var r=Arm.Neon.vmov_n_s8(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0066()
    {
        unchecked { var r=Arm.Neon.vmovq_n_s8(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0067()
    {
        unchecked { var r=Arm.Neon.vmov_n_s16(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0068()
    {
        unchecked { var r=Arm.Neon.vmovq_n_s16(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0069()
    {
        unchecked { var r=Arm.Neon.vmov_n_s32(2); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0070()
    {
        unchecked { var r=Arm.Neon.vmovq_n_s32(2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0071()
    {
        unchecked { var r=Arm.Neon.vmov_n_s64(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0072()
    {
        unchecked { var r=Arm.Neon.vmovq_n_s64(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0073()
    {
        unchecked { var r=Arm.Neon.vmov_n_u8(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0074()
    {
        unchecked { var r=Arm.Neon.vmovq_n_u8(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0075()
    {
        unchecked { var r=Arm.Neon.vmov_n_u16(unchecked((UInt16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0076()
    {
        unchecked { var r=Arm.Neon.vmovq_n_u16(unchecked((UInt16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0077()
    {
        unchecked { var r=Arm.Neon.vmov_n_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0078()
    {
        unchecked { var r=Arm.Neon.vmovq_n_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0079()
    {
        unchecked { var r=Arm.Neon.vmov_n_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0080()
    {
        unchecked { var r=Arm.Neon.vmovq_n_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0081()
    {
        unchecked { var r=Arm.Neon.vmov_n_f32(1.375f); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0082()
    {
        unchecked { var r=Arm.Neon.vmovq_n_f32(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0083()
    {
        unchecked { var r=Arm.Neon.vmov_n_f64(1.8125d); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0084()
    {
        unchecked { var r=Arm.Neon.vmovq_n_f64(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0085()
    {
        unchecked { var r=Arm.Neon.vcombine_s8(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0086()
    {
        unchecked { var r=Arm.Neon.vcombine_s16(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0087()
    {
        unchecked { var r=Arm.Neon.vcombine_s32(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0088()
    {
        unchecked { var r=Arm.Neon.vcombine_s64(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0089()
    {
        unchecked { var r=Arm.Neon.vcombine_u8(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0090()
    {
        unchecked { var r=Arm.Neon.vcombine_u16(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0091()
    {
        unchecked { var r=Arm.Neon.vcombine_u32(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0092()
    {
        unchecked { var r=Arm.Neon.vcombine_u64(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0093()
    {
        unchecked { var r=Arm.Neon.vcombine_f16(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0094()
    {
        unchecked { var r=Arm.Neon.vcombine_f32(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0095()
    {
        unchecked { var r=Arm.Neon.vcombine_f64(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0096()
    {
        unchecked { var r=Arm.Neon.vget_high_s8(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0097()
    {
        unchecked { var r=Arm.Neon.vget_high_s16(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0098()
    {
        unchecked { var r=Arm.Neon.vget_high_s32(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0099()
    {
        unchecked { var r=Arm.Neon.vget_high_s64(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0100()
    {
        unchecked { var r=Arm.Neon.vget_high_u8(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0101()
    {
        unchecked { var r=Arm.Neon.vget_high_u16(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0102()
    {
        unchecked { var r=Arm.Neon.vget_high_u32(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0103()
    {
        unchecked { var r=Arm.Neon.vget_high_u64(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0104()
    {
        unchecked { var r=Arm.Neon.vget_high_f32(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0105()
    {
        unchecked { var r=Arm.Neon.vget_high_f64(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0106()
    {
        unchecked { var r=Arm.Neon.vget_low_s8(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0107()
    {
        unchecked { var r=Arm.Neon.vget_low_s16(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0108()
    {
        unchecked { var r=Arm.Neon.vget_low_s32(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0109()
    {
        unchecked { var r=Arm.Neon.vget_low_s64(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0110()
    {
        unchecked { var r=Arm.Neon.vget_low_u8(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0111()
    {
        unchecked { var r=Arm.Neon.vget_low_u16(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0112()
    {
        unchecked { var r=Arm.Neon.vget_low_u32(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0113()
    {
        unchecked { var r=Arm.Neon.vget_low_u64(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0114()
    {
        unchecked { var r=Arm.Neon.vget_low_f32(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0115()
    {
        unchecked { var r=Arm.Neon.vget_low_f64(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0136()
    {
        unchecked { var r=Arm.Neon.vmov_n_f16(V64A().Half0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0137()
    {
        unchecked { var r=Arm.Neon.vmovq_n_f16(V64A().Half0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0138()
    {
        unchecked { var r=Arm.Neon.vdup_n_f16(V64A().Half0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0139()
    {
        unchecked { var r=Arm.Neon.vdupq_n_f16(V64A().Half0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0142()
    {
        unchecked { var r=Arm.Neon.vget_low_f16(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0143()
    {
        unchecked { var r=Arm.Neon.vget_high_f16(V128A()); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0178()
    {
        unchecked { var r=new f16(V64A().Half0); return new int[]{new v64(r).UShort0}; }
    }
    public static int[] M0179()
    {
        unchecked { var r=V64A().Half0==V64B().Half0; return new int[]{r?1:0}; }
    }
    public static int[] M0180()
    {
        unchecked { var r=V64A().Half0!=V64B().Half0; return new int[]{r?1:0}; }
    }
    public static int[] M0181()
    {
        unchecked { var r=V64B().Half0.Equals(V64A().Half0); return new int[]{r?1:0}; }
    }
    public static int[] M0182()
    {
        unchecked { var r=V64B().Half0.Equals((object)V64A().Half0); return new int[]{r?1:0}; }
    }
    public static int[] M0183()
    {
        unchecked { var r=V64B().Half0.GetHashCode(); return new int[]{(int)r}; }
    }
    public static int[] M0184()
    {
        unchecked { var r=new v128(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0185()
    {
        unchecked { var r=new v128(unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL),unchecked((Byte)0x3d87c54b3d899719UL),unchecked((Byte)0xbfec3810401f82cbUL),unchecked((Byte)0x3ff603c93d87c54bUL),unchecked((Byte)0x3fb4fdf0bfec3810UL),unchecked((Byte)0x40521d853ff603c9UL),unchecked((Byte)0xc05449373fb4fdf0UL),unchecked((Byte)0x3f84d68740521d85UL),unchecked((Byte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0186()
    {
        unchecked { var r=new v128(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0187()
    {
        unchecked { var r=new v128(unchecked((SByte)0x40512afb3f84d687UL),unchecked((SByte)0xbfa02614c0ad26d4UL),unchecked((SByte)0x4001146e40512afbUL),unchecked((SByte)0x4056abc3bfa02614UL),unchecked((SByte)0xbf53a2344001146eUL),unchecked((SByte)0x3feb28514056abc3UL),unchecked((SByte)0x3d899719bf53a234UL),unchecked((SByte)0x401f82cb3feb2851UL),unchecked((SByte)0x3d87c54b3d899719UL),unchecked((SByte)0xbfec3810401f82cbUL),unchecked((SByte)0x3ff603c93d87c54bUL),unchecked((SByte)0x3fb4fdf0bfec3810UL),unchecked((SByte)0x40521d853ff603c9UL),unchecked((SByte)0xc05449373fb4fdf0UL),unchecked((SByte)0x3f84d68740521d85UL),unchecked((SByte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0188()
    {
        unchecked { var r=new v128(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0189()
    {
        unchecked { var r=new v128(unchecked((Int16)0x40512afb3f84d687UL),unchecked((Int16)0xbfa02614c0ad26d4UL),unchecked((Int16)0x4001146e40512afbUL),unchecked((Int16)0x4056abc3bfa02614UL),unchecked((Int16)0xbf53a2344001146eUL),unchecked((Int16)0x3feb28514056abc3UL),unchecked((Int16)0x3d899719bf53a234UL),unchecked((Int16)0x401f82cb3feb2851UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0190()
    {
        unchecked { var r=new v128(unchecked((UInt16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0191()
    {
        unchecked { var r=new v128(unchecked((UInt16)0x40512afb3f84d687UL),unchecked((UInt16)0xbfa02614c0ad26d4UL),unchecked((UInt16)0x4001146e40512afbUL),unchecked((UInt16)0x4056abc3bfa02614UL),unchecked((UInt16)0xbf53a2344001146eUL),unchecked((UInt16)0x3feb28514056abc3UL),unchecked((UInt16)0x3d899719bf53a234UL),unchecked((UInt16)0x401f82cb3feb2851UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0192()
    {
        unchecked { var r=new v128(V64A().Half0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0193()
    {
        unchecked { var r=new v128(V64A().Half0,V64B().Half0,V64C().Half0,V64D().Half0,V64A().Half0,V64B().Half0,V64C().Half0,V64D().Half0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0194()
    {
        unchecked { var r=new v128(2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0195()
    {
        unchecked { var r=new v128(2,3,4,5); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0196()
    {
        unchecked { var r=new v128(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0197()
    {
        unchecked { var r=new v128(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL),unchecked((UInt32)0x4001146e40512afbUL),unchecked((UInt32)0x4056abc3bfa02614UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0198()
    {
        unchecked { var r=new v128(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0199()
    {
        unchecked { var r=new v128(1.375f,-3.5f,1.375f,-3.5f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0200()
    {
        unchecked { var r=new v128(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0201()
    {
        unchecked { var r=new v128(1.8125d,-0.625d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0202()
    {
        unchecked { var r=new v128(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0203()
    {
        unchecked { var r=new v128(unchecked((Int64)0x40512afb3f84d687UL),unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0204()
    {
        unchecked { var r=new v128(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0205()
    {
        unchecked { var r=new v128(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0206()
    {
        unchecked { var r=new v128(V64A(),V64B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0207()
    {
        unchecked { var r=new v128x2(V128A(),V128B()); return new int[]{r.v128_0.SInt0,r.v128_0.SInt1,r.v128_0.SInt2,r.v128_0.SInt3,r.v128_1.SInt0,r.v128_1.SInt1,r.v128_1.SInt2,r.v128_1.SInt3}; }
    }
    public static int[] M0208()
    {
        unchecked { var r=new v128x3(V128A(),V128B(),V128C()); return new int[]{r.v128_0.SInt0,r.v128_0.SInt1,r.v128_0.SInt2,r.v128_0.SInt3,r.v128_1.SInt0,r.v128_1.SInt1,r.v128_1.SInt2,r.v128_1.SInt3,r.v128_2.SInt0,r.v128_2.SInt1,r.v128_2.SInt2,r.v128_2.SInt3}; }
    }
    public static int[] M0209()
    {
        unchecked { var r=new v128x4(V128A(),V128B(),V128C(),V128D()); return new int[]{r.v128_0.SInt0,r.v128_0.SInt1,r.v128_0.SInt2,r.v128_0.SInt3,r.v128_1.SInt0,r.v128_1.SInt1,r.v128_1.SInt2,r.v128_1.SInt3,r.v128_2.SInt0,r.v128_2.SInt1,r.v128_2.SInt2,r.v128_2.SInt3,r.v128_3.SInt0,r.v128_3.SInt1,r.v128_3.SInt2,r.v128_3.SInt3}; }
    }
    public static int[] M0210()
    {
        unchecked { var r=new v256(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0211()
    {
        unchecked { var r=new v256(unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL),unchecked((Byte)0x3d87c54b3d899719UL),unchecked((Byte)0xbfec3810401f82cbUL),unchecked((Byte)0x3ff603c93d87c54bUL),unchecked((Byte)0x3fb4fdf0bfec3810UL),unchecked((Byte)0x40521d853ff603c9UL),unchecked((Byte)0xc05449373fb4fdf0UL),unchecked((Byte)0x3f84d68740521d85UL),unchecked((Byte)0xc0ad26d4c0544937UL),unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL),unchecked((Byte)0x3d87c54b3d899719UL),unchecked((Byte)0xbfec3810401f82cbUL),unchecked((Byte)0x3ff603c93d87c54bUL),unchecked((Byte)0x3fb4fdf0bfec3810UL),unchecked((Byte)0x40521d853ff603c9UL),unchecked((Byte)0xc05449373fb4fdf0UL),unchecked((Byte)0x3f84d68740521d85UL),unchecked((Byte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0212()
    {
        unchecked { var r=new v256(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0213()
    {
        unchecked { var r=new v256(unchecked((SByte)0x40512afb3f84d687UL),unchecked((SByte)0xbfa02614c0ad26d4UL),unchecked((SByte)0x4001146e40512afbUL),unchecked((SByte)0x4056abc3bfa02614UL),unchecked((SByte)0xbf53a2344001146eUL),unchecked((SByte)0x3feb28514056abc3UL),unchecked((SByte)0x3d899719bf53a234UL),unchecked((SByte)0x401f82cb3feb2851UL),unchecked((SByte)0x3d87c54b3d899719UL),unchecked((SByte)0xbfec3810401f82cbUL),unchecked((SByte)0x3ff603c93d87c54bUL),unchecked((SByte)0x3fb4fdf0bfec3810UL),unchecked((SByte)0x40521d853ff603c9UL),unchecked((SByte)0xc05449373fb4fdf0UL),unchecked((SByte)0x3f84d68740521d85UL),unchecked((SByte)0xc0ad26d4c0544937UL),unchecked((SByte)0x40512afb3f84d687UL),unchecked((SByte)0xbfa02614c0ad26d4UL),unchecked((SByte)0x4001146e40512afbUL),unchecked((SByte)0x4056abc3bfa02614UL),unchecked((SByte)0xbf53a2344001146eUL),unchecked((SByte)0x3feb28514056abc3UL),unchecked((SByte)0x3d899719bf53a234UL),unchecked((SByte)0x401f82cb3feb2851UL),unchecked((SByte)0x3d87c54b3d899719UL),unchecked((SByte)0xbfec3810401f82cbUL),unchecked((SByte)0x3ff603c93d87c54bUL),unchecked((SByte)0x3fb4fdf0bfec3810UL),unchecked((SByte)0x40521d853ff603c9UL),unchecked((SByte)0xc05449373fb4fdf0UL),unchecked((SByte)0x3f84d68740521d85UL),unchecked((SByte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0214()
    {
        unchecked { var r=new v256(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0215()
    {
        unchecked { var r=new v256(unchecked((Int16)0x40512afb3f84d687UL),unchecked((Int16)0xbfa02614c0ad26d4UL),unchecked((Int16)0x4001146e40512afbUL),unchecked((Int16)0x4056abc3bfa02614UL),unchecked((Int16)0xbf53a2344001146eUL),unchecked((Int16)0x3feb28514056abc3UL),unchecked((Int16)0x3d899719bf53a234UL),unchecked((Int16)0x401f82cb3feb2851UL),unchecked((Int16)0x3d87c54b3d899719UL),unchecked((Int16)0xbfec3810401f82cbUL),unchecked((Int16)0x3ff603c93d87c54bUL),unchecked((Int16)0x3fb4fdf0bfec3810UL),unchecked((Int16)0x40521d853ff603c9UL),unchecked((Int16)0xc05449373fb4fdf0UL),unchecked((Int16)0x3f84d68740521d85UL),unchecked((Int16)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0216()
    {
        unchecked { var r=new v256(unchecked((UInt16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0217()
    {
        unchecked { var r=new v256(unchecked((UInt16)0x40512afb3f84d687UL),unchecked((UInt16)0xbfa02614c0ad26d4UL),unchecked((UInt16)0x4001146e40512afbUL),unchecked((UInt16)0x4056abc3bfa02614UL),unchecked((UInt16)0xbf53a2344001146eUL),unchecked((UInt16)0x3feb28514056abc3UL),unchecked((UInt16)0x3d899719bf53a234UL),unchecked((UInt16)0x401f82cb3feb2851UL),unchecked((UInt16)0x3d87c54b3d899719UL),unchecked((UInt16)0xbfec3810401f82cbUL),unchecked((UInt16)0x3ff603c93d87c54bUL),unchecked((UInt16)0x3fb4fdf0bfec3810UL),unchecked((UInt16)0x40521d853ff603c9UL),unchecked((UInt16)0xc05449373fb4fdf0UL),unchecked((UInt16)0x3f84d68740521d85UL),unchecked((UInt16)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0218()
    {
        unchecked { var r=new v256(V64A().Half0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0219()
    {
        unchecked { var r=new v256(V64A().Half0,V64B().Half0,V64C().Half0,V64D().Half0,V64A().Half0,V64B().Half0,V64C().Half0,V64D().Half0,V64A().Half0,V64B().Half0,V64C().Half0,V64D().Half0,V64A().Half0,V64B().Half0,V64C().Half0,V64D().Half0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0220()
    {
        unchecked { var r=new v256(2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0221()
    {
        unchecked { var r=new v256(2,3,4,5,6,7,8,9); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0222()
    {
        unchecked { var r=new v256(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0223()
    {
        unchecked { var r=new v256(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL),unchecked((UInt32)0x4001146e40512afbUL),unchecked((UInt32)0x4056abc3bfa02614UL),unchecked((UInt32)0xbf53a2344001146eUL),unchecked((UInt32)0x3feb28514056abc3UL),unchecked((UInt32)0x3d899719bf53a234UL),unchecked((UInt32)0x401f82cb3feb2851UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0224()
    {
        unchecked { var r=new v256(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0225()
    {
        unchecked { var r=new v256(1.375f,-3.5f,1.375f,-3.5f,1.375f,-3.5f,1.375f,-3.5f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0226()
    {
        unchecked { var r=new v256(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0227()
    {
        unchecked { var r=new v256(1.8125d,-0.625d,1.8125d,-0.625d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0228()
    {
        unchecked { var r=new v256(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0229()
    {
        unchecked { var r=new v256(unchecked((Int64)0x40512afb3f84d687UL),unchecked((Int64)0xbfa02614c0ad26d4UL),unchecked((Int64)0x4001146e40512afbUL),unchecked((Int64)0x4056abc3bfa02614UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0230()
    {
        unchecked { var r=new v256(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0231()
    {
        unchecked { var r=new v256(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL),unchecked((UInt64)0x4001146e40512afbUL),unchecked((UInt64)0x4056abc3bfa02614UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0232()
    {
        unchecked { var r=new v256(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0233()
    {
        unchecked { var r=new v64(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0234()
    {
        unchecked { var r=new v64(unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0235()
    {
        unchecked { var r=new v64(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0236()
    {
        unchecked { var r=new v64(unchecked((SByte)0x40512afb3f84d687UL),unchecked((SByte)0xbfa02614c0ad26d4UL),unchecked((SByte)0x4001146e40512afbUL),unchecked((SByte)0x4056abc3bfa02614UL),unchecked((SByte)0xbf53a2344001146eUL),unchecked((SByte)0x3feb28514056abc3UL),unchecked((SByte)0x3d899719bf53a234UL),unchecked((SByte)0x401f82cb3feb2851UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0237()
    {
        unchecked { var r=new v64(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0238()
    {
        unchecked { var r=new v64(unchecked((Int16)0x40512afb3f84d687UL),unchecked((Int16)0xbfa02614c0ad26d4UL),unchecked((Int16)0x4001146e40512afbUL),unchecked((Int16)0x4056abc3bfa02614UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0239()
    {
        unchecked { var r=new v64(unchecked((UInt16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0240()
    {
        unchecked { var r=new v64(unchecked((UInt16)0x40512afb3f84d687UL),unchecked((UInt16)0xbfa02614c0ad26d4UL),unchecked((UInt16)0x4001146e40512afbUL),unchecked((UInt16)0x4056abc3bfa02614UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0241()
    {
        unchecked { var r=new v64(V64A().Half0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0242()
    {
        unchecked { var r=new v64(V64A().Half0,V64B().Half0,V64C().Half0,V64D().Half0); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0243()
    {
        unchecked { var r=new v64(2); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0244()
    {
        unchecked { var r=new v64(2,3); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0245()
    {
        unchecked { var r=new v64(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0246()
    {
        unchecked { var r=new v64(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0247()
    {
        unchecked { var r=new v64(1.375f); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0248()
    {
        unchecked { var r=new v64(1.375f,-3.5f); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0249()
    {
        unchecked { var r=new v64(1.8125d); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0250()
    {
        unchecked { var r=new v64(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0251()
    {
        unchecked { var r=new v64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1}; }
    }
    public static int[] M0252()
    {
        unchecked { var r=new v64x2(V64A(),V64B()); return new int[]{r.v64_0.SInt0,r.v64_0.SInt1,r.v64_1.SInt0,r.v64_1.SInt1}; }
    }
    public static int[] M0253()
    {
        unchecked { var r=new v64x3(V64A(),V64B(),V64C()); return new int[]{r.v64_0.SInt0,r.v64_0.SInt1,r.v64_1.SInt0,r.v64_1.SInt1,r.v64_2.SInt0,r.v64_2.SInt1}; }
    }
    public static int[] M0254()
    {
        unchecked { var r=new v64x4(V64A(),V64B(),V64C(),V64D()); return new int[]{r.v64_0.SInt0,r.v64_0.SInt1,r.v64_1.SInt0,r.v64_1.SInt1,r.v64_2.SInt0,r.v64_2.SInt1,r.v64_3.SInt0,r.v64_3.SInt1}; }
    }
    public static int[] M0255()
    {
        unchecked { var r=X86.MXCSR; return new int[]{(int)r}; }
    }
    public static int[] M0257()
    {
        unchecked { var r=X86.Avx.IsAvxSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0258()
    {
        unchecked { var r=X86.Avx.mm256_add_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0259()
    {
        unchecked { var r=X86.Avx.mm256_add_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0260()
    {
        unchecked { var r=X86.Avx.mm256_addsub_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0261()
    {
        unchecked { var r=X86.Avx.mm256_addsub_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0262()
    {
        unchecked { var r=X86.Avx.mm256_and_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0263()
    {
        unchecked { var r=X86.Avx.mm256_and_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0264()
    {
        unchecked { var r=X86.Avx.mm256_andnot_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0265()
    {
        unchecked { var r=X86.Avx.mm256_andnot_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0266()
    {
        unchecked { var r=X86.Avx.mm256_blend_pd(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0267()
    {
        unchecked { var r=X86.Avx.mm256_blend_ps(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0268()
    {
        unchecked { var r=X86.Avx.mm256_blendv_pd(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0269()
    {
        unchecked { var r=X86.Avx.mm256_blendv_ps(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0270()
    {
        unchecked { var r=X86.Avx.mm256_div_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0271()
    {
        unchecked { var r=X86.Avx.mm256_div_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0272()
    {
        unchecked { var r=X86.Avx.mm256_dp_ps(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0273()
    {
        unchecked { var r=X86.Avx.mm256_hadd_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0274()
    {
        unchecked { var r=X86.Avx.mm256_hadd_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0275()
    {
        unchecked { var r=X86.Avx.mm256_hsub_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0276()
    {
        unchecked { var r=X86.Avx.mm256_hsub_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0277()
    {
        unchecked { var r=X86.Avx.mm256_max_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0278()
    {
        unchecked { var r=X86.Avx.mm256_max_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0279()
    {
        unchecked { var r=X86.Avx.mm256_min_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0280()
    {
        unchecked { var r=X86.Avx.mm256_min_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0281()
    {
        unchecked { var r=X86.Avx.mm256_mul_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0282()
    {
        unchecked { var r=X86.Avx.mm256_mul_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0283()
    {
        unchecked { var r=X86.Avx.mm256_or_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0284()
    {
        unchecked { var r=X86.Avx.mm256_or_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0285()
    {
        unchecked { var r=X86.Avx.mm256_shuffle_pd(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0286()
    {
        unchecked { var r=X86.Avx.mm256_shuffle_ps(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0287()
    {
        unchecked { var r=X86.Avx.mm256_sub_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0288()
    {
        unchecked { var r=X86.Avx.mm256_sub_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0289()
    {
        unchecked { var r=X86.Avx.mm256_xor_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0290()
    {
        unchecked { var r=X86.Avx.mm256_xor_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0291()
    {
        unchecked { var r=X86.Avx.cmp_pd(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0292()
    {
        unchecked { var r=X86.Avx.mm256_cmp_pd(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0293()
    {
        unchecked { var r=X86.Avx.cmp_ps(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0294()
    {
        unchecked { var r=X86.Avx.mm256_cmp_ps(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0295()
    {
        unchecked { var r=X86.Avx.cmp_sd(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0296()
    {
        unchecked { var r=X86.Avx.cmp_ss(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0297()
    {
        unchecked { var r=X86.Avx.mm256_cvtepi32_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0298()
    {
        unchecked { var r=X86.Avx.mm256_cvtepi32_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0299()
    {
        unchecked { var r=X86.Avx.mm256_cvtpd_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0300()
    {
        unchecked { var r=X86.Avx.mm256_cvtps_epi32(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0301()
    {
        unchecked { var r=X86.Avx.mm256_cvtps_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0302()
    {
        unchecked { var r=X86.Avx.mm256_cvttpd_epi32(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0303()
    {
        unchecked { var r=X86.Avx.mm256_cvtpd_epi32(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0304()
    {
        unchecked { var r=X86.Avx.mm256_cvttps_epi32(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0305()
    {
        unchecked { var r=X86.Avx.mm256_cvtss_f32(V256A()); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M0306()
    {
        unchecked { var r=X86.Avx.mm256_extractf128_ps(V256A(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0307()
    {
        unchecked { var r=X86.Avx.mm256_extractf128_pd(V256A(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0308()
    {
        unchecked { var r=X86.Avx.mm256_extractf128_si256(V256A(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0311()
    {
        unchecked { var r=X86.Avx.permutevar_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0312()
    {
        unchecked { var r=X86.Avx.mm256_permutevar_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0313()
    {
        unchecked { var r=X86.Avx.permute_ps(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0314()
    {
        unchecked { var r=X86.Avx.mm256_permute_ps(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0315()
    {
        unchecked { var r=X86.Avx.permutevar_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0316()
    {
        unchecked { var r=X86.Avx.mm256_permutevar_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0317()
    {
        unchecked { var r=X86.Avx.mm256_permute_pd(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0318()
    {
        unchecked { var r=X86.Avx.permute_pd(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0319()
    {
        unchecked { var r=X86.Avx.mm256_permute2f128_ps(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0320()
    {
        unchecked { var r=X86.Avx.mm256_permute2f128_pd(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0321()
    {
        unchecked { var r=X86.Avx.mm256_permute2f128_si256(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0327()
    {
        unchecked { var r=X86.Avx.mm256_insertf128_ps(V256A(),V128B(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0328()
    {
        unchecked { var r=X86.Avx.mm256_insertf128_pd(V256A(),V128B(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0329()
    {
        unchecked { var r=X86.Avx.mm256_insertf128_si256(V256A(),V128B(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0345()
    {
        unchecked { var r=X86.Avx.mm256_set_m128(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0357()
    {
        unchecked { var r=X86.Avx.mm256_movehdup_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0358()
    {
        unchecked { var r=X86.Avx.mm256_moveldup_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0359()
    {
        unchecked { var r=X86.Avx.mm256_movedup_pd(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0364()
    {
        unchecked { var r=X86.Avx.mm256_rcp_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0365()
    {
        unchecked { var r=X86.Avx.mm256_rsqrt_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0366()
    {
        unchecked { var r=X86.Avx.mm256_sqrt_pd(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0367()
    {
        unchecked { var r=X86.Avx.mm256_sqrt_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0368()
    {
        unchecked { var r=X86.Avx.mm256_round_pd(V256A(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0369()
    {
        unchecked { var r=X86.Avx.mm256_ceil_pd(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0370()
    {
        unchecked { var r=X86.Avx.mm256_floor_pd(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0371()
    {
        unchecked { var r=X86.Avx.mm256_round_ps(V256A(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0372()
    {
        unchecked { var r=X86.Avx.mm256_ceil_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0373()
    {
        unchecked { var r=X86.Avx.mm256_floor_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0374()
    {
        unchecked { var r=X86.Avx.mm256_unpackhi_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0375()
    {
        unchecked { var r=X86.Avx.mm256_unpacklo_pd(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0376()
    {
        unchecked { var r=X86.Avx.mm256_unpackhi_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0377()
    {
        unchecked { var r=X86.Avx.mm256_unpacklo_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0378()
    {
        unchecked { var r=X86.Avx.mm256_testz_si256(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0379()
    {
        unchecked { var r=X86.Avx.mm256_testc_si256(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0380()
    {
        unchecked { var r=X86.Avx.mm256_testnzc_si256(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0381()
    {
        unchecked { var r=X86.Avx.mm256_testz_pd(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0382()
    {
        unchecked { var r=X86.Avx.mm256_testc_pd(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0383()
    {
        unchecked { var r=X86.Avx.mm256_testnzc_pd(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0384()
    {
        unchecked { var r=X86.Avx.testz_pd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0385()
    {
        unchecked { var r=X86.Avx.testc_pd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0386()
    {
        unchecked { var r=X86.Avx.testnzc_pd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0387()
    {
        unchecked { var r=X86.Avx.mm256_testz_ps(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0388()
    {
        unchecked { var r=X86.Avx.mm256_testc_ps(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0389()
    {
        unchecked { var r=X86.Avx.mm256_testnzc_ps(V256A(),V256B()); return new int[]{(int)r}; }
    }
    public static int[] M0390()
    {
        unchecked { var r=X86.Avx.testz_ps(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0391()
    {
        unchecked { var r=X86.Avx.testc_ps(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0392()
    {
        unchecked { var r=X86.Avx.testnzc_ps(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0393()
    {
        unchecked { var r=X86.Avx.mm256_movemask_pd(V256A()); return new int[]{(int)r}; }
    }
    public static int[] M0394()
    {
        unchecked { var r=X86.Avx.mm256_movemask_ps(V256A()); return new int[]{(int)r}; }
    }
    public static int[] M0395()
    {
        unchecked { var r=X86.Avx.mm256_setzero_pd(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0396()
    {
        unchecked { var r=X86.Avx.mm256_setzero_ps(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0397()
    {
        unchecked { var r=X86.Avx.mm256_setzero_si256(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0398()
    {
        unchecked { var r=X86.Avx.mm256_set_pd(1.8125d,-0.625d,1.8125d,-0.625d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0399()
    {
        unchecked { var r=X86.Avx.mm256_set_ps(1.375f,-3.5f,1.375f,-3.5f,1.375f,-3.5f,1.375f,-3.5f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0400()
    {
        unchecked { var r=X86.Avx.mm256_set_epi8(unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL),unchecked((Byte)0x3d87c54b3d899719UL),unchecked((Byte)0xbfec3810401f82cbUL),unchecked((Byte)0x3ff603c93d87c54bUL),unchecked((Byte)0x3fb4fdf0bfec3810UL),unchecked((Byte)0x40521d853ff603c9UL),unchecked((Byte)0xc05449373fb4fdf0UL),unchecked((Byte)0x3f84d68740521d85UL),unchecked((Byte)0xc0ad26d4c0544937UL),unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL),unchecked((Byte)0x3d87c54b3d899719UL),unchecked((Byte)0xbfec3810401f82cbUL),unchecked((Byte)0x3ff603c93d87c54bUL),unchecked((Byte)0x3fb4fdf0bfec3810UL),unchecked((Byte)0x40521d853ff603c9UL),unchecked((Byte)0xc05449373fb4fdf0UL),unchecked((Byte)0x3f84d68740521d85UL),unchecked((Byte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0401()
    {
        unchecked { var r=X86.Avx.mm256_set_epi16(unchecked((Int16)0x40512afb3f84d687UL),unchecked((Int16)0xbfa02614c0ad26d4UL),unchecked((Int16)0x4001146e40512afbUL),unchecked((Int16)0x4056abc3bfa02614UL),unchecked((Int16)0xbf53a2344001146eUL),unchecked((Int16)0x3feb28514056abc3UL),unchecked((Int16)0x3d899719bf53a234UL),unchecked((Int16)0x401f82cb3feb2851UL),unchecked((Int16)0x3d87c54b3d899719UL),unchecked((Int16)0xbfec3810401f82cbUL),unchecked((Int16)0x3ff603c93d87c54bUL),unchecked((Int16)0x3fb4fdf0bfec3810UL),unchecked((Int16)0x40521d853ff603c9UL),unchecked((Int16)0xc05449373fb4fdf0UL),unchecked((Int16)0x3f84d68740521d85UL),unchecked((Int16)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0402()
    {
        unchecked { var r=X86.Avx.mm256_set_epi32(2,3,4,5,6,7,8,9); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0403()
    {
        unchecked { var r=X86.Avx.mm256_set_epi64x(unchecked((Int64)0x40512afb3f84d687UL),unchecked((Int64)0xbfa02614c0ad26d4UL),unchecked((Int64)0x4001146e40512afbUL),unchecked((Int64)0x4056abc3bfa02614UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0404()
    {
        unchecked { var r=X86.Avx.mm256_set_m128d(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0405()
    {
        unchecked { var r=X86.Avx.mm256_set_m128i(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0406()
    {
        unchecked { var r=X86.Avx.mm256_setr_pd(1.8125d,-0.625d,1.8125d,-0.625d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0407()
    {
        unchecked { var r=X86.Avx.mm256_setr_ps(1.375f,-3.5f,1.375f,-3.5f,1.375f,-3.5f,1.375f,-3.5f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0408()
    {
        unchecked { var r=X86.Avx.mm256_setr_epi8(unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL),unchecked((Byte)0x3d87c54b3d899719UL),unchecked((Byte)0xbfec3810401f82cbUL),unchecked((Byte)0x3ff603c93d87c54bUL),unchecked((Byte)0x3fb4fdf0bfec3810UL),unchecked((Byte)0x40521d853ff603c9UL),unchecked((Byte)0xc05449373fb4fdf0UL),unchecked((Byte)0x3f84d68740521d85UL),unchecked((Byte)0xc0ad26d4c0544937UL),unchecked((Byte)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL),unchecked((Byte)0x4001146e40512afbUL),unchecked((Byte)0x4056abc3bfa02614UL),unchecked((Byte)0xbf53a2344001146eUL),unchecked((Byte)0x3feb28514056abc3UL),unchecked((Byte)0x3d899719bf53a234UL),unchecked((Byte)0x401f82cb3feb2851UL),unchecked((Byte)0x3d87c54b3d899719UL),unchecked((Byte)0xbfec3810401f82cbUL),unchecked((Byte)0x3ff603c93d87c54bUL),unchecked((Byte)0x3fb4fdf0bfec3810UL),unchecked((Byte)0x40521d853ff603c9UL),unchecked((Byte)0xc05449373fb4fdf0UL),unchecked((Byte)0x3f84d68740521d85UL),unchecked((Byte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0409()
    {
        unchecked { var r=X86.Avx.mm256_setr_epi16(unchecked((Int16)0x40512afb3f84d687UL),unchecked((Int16)0xbfa02614c0ad26d4UL),unchecked((Int16)0x4001146e40512afbUL),unchecked((Int16)0x4056abc3bfa02614UL),unchecked((Int16)0xbf53a2344001146eUL),unchecked((Int16)0x3feb28514056abc3UL),unchecked((Int16)0x3d899719bf53a234UL),unchecked((Int16)0x401f82cb3feb2851UL),unchecked((Int16)0x3d87c54b3d899719UL),unchecked((Int16)0xbfec3810401f82cbUL),unchecked((Int16)0x3ff603c93d87c54bUL),unchecked((Int16)0x3fb4fdf0bfec3810UL),unchecked((Int16)0x40521d853ff603c9UL),unchecked((Int16)0xc05449373fb4fdf0UL),unchecked((Int16)0x3f84d68740521d85UL),unchecked((Int16)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0410()
    {
        unchecked { var r=X86.Avx.mm256_setr_epi32(2,3,4,5,6,7,8,9); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0411()
    {
        unchecked { var r=X86.Avx.mm256_setr_epi64x(unchecked((Int64)0x40512afb3f84d687UL),unchecked((Int64)0xbfa02614c0ad26d4UL),unchecked((Int64)0x4001146e40512afbUL),unchecked((Int64)0x4056abc3bfa02614UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0412()
    {
        unchecked { var r=X86.Avx.mm256_setr_m128(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0413()
    {
        unchecked { var r=X86.Avx.mm256_setr_m128d(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0414()
    {
        unchecked { var r=X86.Avx.mm256_setr_m128i(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0415()
    {
        unchecked { var r=X86.Avx.mm256_set1_pd(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0416()
    {
        unchecked { var r=X86.Avx.mm256_set1_ps(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0417()
    {
        unchecked { var r=X86.Avx.mm256_set1_epi8(unchecked((Byte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0418()
    {
        unchecked { var r=X86.Avx.mm256_set1_epi16(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0419()
    {
        unchecked { var r=X86.Avx.mm256_set1_epi32(2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0420()
    {
        unchecked { var r=X86.Avx.mm256_set1_epi64x(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0421()
    {
        unchecked { var r=X86.Avx.mm256_castpd_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0422()
    {
        unchecked { var r=X86.Avx.mm256_castps_pd(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0423()
    {
        unchecked { var r=X86.Avx.mm256_castps_si256(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0424()
    {
        unchecked { var r=X86.Avx.mm256_castpd_si256(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0425()
    {
        unchecked { var r=X86.Avx.mm256_castsi256_ps(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0426()
    {
        unchecked { var r=X86.Avx.mm256_castsi256_pd(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0427()
    {
        unchecked { var r=X86.Avx.mm256_castps256_ps128(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0428()
    {
        unchecked { var r=X86.Avx.mm256_castpd256_pd128(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0429()
    {
        unchecked { var r=X86.Avx.mm256_castsi256_si128(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0430()
    {
        unchecked { var r=X86.Avx.mm256_castps128_ps256(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0431()
    {
        unchecked { var r=X86.Avx.mm256_castpd128_pd256(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0432()
    {
        unchecked { var r=X86.Avx.mm256_castsi128_si256(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0433()
    {
        unchecked { var r=X86.Avx.undefined_ps(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0434()
    {
        unchecked { var r=X86.Avx.undefined_pd(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0435()
    {
        unchecked { var r=X86.Avx.undefined_si128(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0436()
    {
        unchecked { var r=X86.Avx.mm256_undefined_ps(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0437()
    {
        unchecked { var r=X86.Avx.mm256_undefined_pd(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0438()
    {
        unchecked { var r=X86.Avx.mm256_undefined_si256(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0439()
    {
        unchecked { var r=X86.Avx.mm256_zextps128_ps256(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0440()
    {
        unchecked { var r=X86.Avx.mm256_zextpd128_pd256(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0441()
    {
        unchecked { var r=X86.Avx.mm256_zextsi128_si256(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0442()
    {
        unchecked { var r=X86.Avx.mm256_insert_epi8(V256A(),0,0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0443()
    {
        unchecked { var r=X86.Avx.mm256_insert_epi16(V256A(),0,0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0444()
    {
        unchecked { var r=X86.Avx.mm256_insert_epi32(V256A(),0,0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0445()
    {
        unchecked { var r=X86.Avx.mm256_insert_epi64(V256A(),unchecked((Int64)0xbfa02614c0ad26d4UL),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0446()
    {
        unchecked { var r=X86.Avx.mm256_extract_epi32(V256A(),0); return new int[]{(int)r}; }
    }
    public static int[] M0447()
    {
        unchecked { var r=X86.Avx.mm256_extract_epi64(V256A(),0); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0448()
    {
        unchecked { var r=X86.Avx2.IsAvx2Supported; return new int[]{r?1:0}; }
    }
    public static int[] M0449()
    {
        unchecked { var r=X86.Avx2.mm256_movemask_epi8(V256A()); return new int[]{(int)r}; }
    }
    public static int[] M0450()
    {
        unchecked { var r=X86.Avx2.mm256_extract_epi8(V256A(),0); return new int[]{(int)r}; }
    }
    public static int[] M0451()
    {
        unchecked { var r=X86.Avx2.mm256_extract_epi16(V256A(),0); return new int[]{(int)r}; }
    }
    public static int[] M0452()
    {
        unchecked { var r=X86.Avx2.mm256_cvtsd_f64(V256A()); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M0453()
    {
        unchecked { var r=X86.Avx2.mm256_cvtsi256_si32(V256A()); return new int[]{(int)r}; }
    }
    public static int[] M0454()
    {
        unchecked { var r=X86.Avx2.mm256_cvtsi256_si64(V256A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0455()
    {
        unchecked { var r=X86.Avx2.mm256_cmpeq_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0456()
    {
        unchecked { var r=X86.Avx2.mm256_cmpeq_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0457()
    {
        unchecked { var r=X86.Avx2.mm256_cmpeq_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0458()
    {
        unchecked { var r=X86.Avx2.mm256_cmpeq_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0459()
    {
        unchecked { var r=X86.Avx2.mm256_cmpgt_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0460()
    {
        unchecked { var r=X86.Avx2.mm256_cmpgt_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0461()
    {
        unchecked { var r=X86.Avx2.mm256_cmpgt_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0462()
    {
        unchecked { var r=X86.Avx2.mm256_cmpgt_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0463()
    {
        unchecked { var r=X86.Avx2.mm256_max_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0464()
    {
        unchecked { var r=X86.Avx2.mm256_max_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0465()
    {
        unchecked { var r=X86.Avx2.mm256_max_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0466()
    {
        unchecked { var r=X86.Avx2.mm256_max_epu8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0467()
    {
        unchecked { var r=X86.Avx2.mm256_max_epu16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0468()
    {
        unchecked { var r=X86.Avx2.mm256_max_epu32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0469()
    {
        unchecked { var r=X86.Avx2.mm256_min_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0470()
    {
        unchecked { var r=X86.Avx2.mm256_min_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0471()
    {
        unchecked { var r=X86.Avx2.mm256_min_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0472()
    {
        unchecked { var r=X86.Avx2.mm256_min_epu8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0473()
    {
        unchecked { var r=X86.Avx2.mm256_min_epu16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0474()
    {
        unchecked { var r=X86.Avx2.mm256_min_epu32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0475()
    {
        unchecked { var r=X86.Avx2.mm256_and_si256(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0476()
    {
        unchecked { var r=X86.Avx2.mm256_andnot_si256(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0477()
    {
        unchecked { var r=X86.Avx2.mm256_or_si256(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0478()
    {
        unchecked { var r=X86.Avx2.mm256_xor_si256(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0479()
    {
        unchecked { var r=X86.Avx2.mm256_abs_epi8(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0480()
    {
        unchecked { var r=X86.Avx2.mm256_abs_epi16(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0481()
    {
        unchecked { var r=X86.Avx2.mm256_abs_epi32(V256A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0482()
    {
        unchecked { var r=X86.Avx2.mm256_add_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0483()
    {
        unchecked { var r=X86.Avx2.mm256_add_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0484()
    {
        unchecked { var r=X86.Avx2.mm256_add_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0485()
    {
        unchecked { var r=X86.Avx2.mm256_add_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0486()
    {
        unchecked { var r=X86.Avx2.mm256_adds_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0487()
    {
        unchecked { var r=X86.Avx2.mm256_adds_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0488()
    {
        unchecked { var r=X86.Avx2.mm256_adds_epu8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0489()
    {
        unchecked { var r=X86.Avx2.mm256_adds_epu16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0490()
    {
        unchecked { var r=X86.Avx2.mm256_sub_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0491()
    {
        unchecked { var r=X86.Avx2.mm256_sub_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0492()
    {
        unchecked { var r=X86.Avx2.mm256_sub_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0493()
    {
        unchecked { var r=X86.Avx2.mm256_sub_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0494()
    {
        unchecked { var r=X86.Avx2.mm256_subs_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0495()
    {
        unchecked { var r=X86.Avx2.mm256_subs_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0496()
    {
        unchecked { var r=X86.Avx2.mm256_subs_epu8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0497()
    {
        unchecked { var r=X86.Avx2.mm256_subs_epu16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0498()
    {
        unchecked { var r=X86.Avx2.mm256_avg_epu8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0499()
    {
        unchecked { var r=X86.Avx2.mm256_avg_epu16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0500()
    {
        unchecked { var r=X86.Avx2.mm256_hadd_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0501()
    {
        unchecked { var r=X86.Avx2.mm256_hadd_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0502()
    {
        unchecked { var r=X86.Avx2.mm256_hadds_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0503()
    {
        unchecked { var r=X86.Avx2.mm256_hsub_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0504()
    {
        unchecked { var r=X86.Avx2.mm256_hsub_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0505()
    {
        unchecked { var r=X86.Avx2.mm256_hsubs_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0506()
    {
        unchecked { var r=X86.Avx2.mm256_madd_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0507()
    {
        unchecked { var r=X86.Avx2.mm256_maddubs_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0508()
    {
        unchecked { var r=X86.Avx2.mm256_mulhi_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0509()
    {
        unchecked { var r=X86.Avx2.mm256_mulhi_epu16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0510()
    {
        unchecked { var r=X86.Avx2.mm256_mullo_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0511()
    {
        unchecked { var r=X86.Avx2.mm256_mullo_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0512()
    {
        unchecked { var r=X86.Avx2.mm256_mul_epu32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0513()
    {
        unchecked { var r=X86.Avx2.mm256_mul_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0514()
    {
        unchecked { var r=X86.Avx2.mm256_sign_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0515()
    {
        unchecked { var r=X86.Avx2.mm256_sign_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0516()
    {
        unchecked { var r=X86.Avx2.mm256_sign_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0517()
    {
        unchecked { var r=X86.Avx2.mm256_mulhrs_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0518()
    {
        unchecked { var r=X86.Avx2.mm256_sad_epu8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0519()
    {
        unchecked { var r=X86.Avx2.mm256_mpsadbw_epu8(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0520()
    {
        unchecked { var r=X86.Avx2.mm256_slli_si256(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0521()
    {
        unchecked { var r=X86.Avx2.mm256_bslli_epi128(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0522()
    {
        unchecked { var r=X86.Avx2.mm256_srli_si256(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0523()
    {
        unchecked { var r=X86.Avx2.mm256_bsrli_epi128(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0524()
    {
        unchecked { var r=X86.Avx2.mm256_sll_epi16(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0525()
    {
        unchecked { var r=X86.Avx2.mm256_sll_epi32(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0526()
    {
        unchecked { var r=X86.Avx2.mm256_sll_epi64(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0527()
    {
        unchecked { var r=X86.Avx2.mm256_slli_epi16(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0528()
    {
        unchecked { var r=X86.Avx2.mm256_slli_epi32(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0529()
    {
        unchecked { var r=X86.Avx2.mm256_slli_epi64(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0530()
    {
        unchecked { var r=X86.Avx2.mm256_sllv_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0531()
    {
        unchecked { var r=X86.Avx2.mm256_sllv_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0532()
    {
        unchecked { var r=X86.Avx2.sllv_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0533()
    {
        unchecked { var r=X86.Avx2.sllv_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0534()
    {
        unchecked { var r=X86.Avx2.mm256_sra_epi16(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0535()
    {
        unchecked { var r=X86.Avx2.mm256_sra_epi32(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0536()
    {
        unchecked { var r=X86.Avx2.mm256_srai_epi16(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0537()
    {
        unchecked { var r=X86.Avx2.mm256_srai_epi32(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0538()
    {
        unchecked { var r=X86.Avx2.mm256_srav_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0539()
    {
        unchecked { var r=X86.Avx2.srav_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0540()
    {
        unchecked { var r=X86.Avx2.mm256_srl_epi16(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0541()
    {
        unchecked { var r=X86.Avx2.mm256_srl_epi32(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0542()
    {
        unchecked { var r=X86.Avx2.mm256_srl_epi64(V256A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0543()
    {
        unchecked { var r=X86.Avx2.mm256_srli_epi16(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0544()
    {
        unchecked { var r=X86.Avx2.mm256_srli_epi32(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0545()
    {
        unchecked { var r=X86.Avx2.mm256_srli_epi64(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0546()
    {
        unchecked { var r=X86.Avx2.mm256_srlv_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0547()
    {
        unchecked { var r=X86.Avx2.mm256_srlv_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0548()
    {
        unchecked { var r=X86.Avx2.srlv_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0549()
    {
        unchecked { var r=X86.Avx2.srlv_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0550()
    {
        unchecked { var r=X86.Avx2.blend_epi32(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0551()
    {
        unchecked { var r=X86.Avx2.mm256_blend_epi32(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0552()
    {
        unchecked { var r=X86.Avx2.mm256_alignr_epi8(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0553()
    {
        unchecked { var r=X86.Avx2.mm256_blendv_epi8(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0554()
    {
        unchecked { var r=X86.Avx2.mm256_blend_epi16(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0555()
    {
        unchecked { var r=X86.Avx2.mm256_packs_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0556()
    {
        unchecked { var r=X86.Avx2.mm256_packs_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0557()
    {
        unchecked { var r=X86.Avx2.mm256_packus_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0558()
    {
        unchecked { var r=X86.Avx2.mm256_packus_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0559()
    {
        unchecked { var r=X86.Avx2.mm256_unpackhi_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0560()
    {
        unchecked { var r=X86.Avx2.mm256_unpackhi_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0561()
    {
        unchecked { var r=X86.Avx2.mm256_unpackhi_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0562()
    {
        unchecked { var r=X86.Avx2.mm256_unpackhi_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0563()
    {
        unchecked { var r=X86.Avx2.mm256_unpacklo_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0564()
    {
        unchecked { var r=X86.Avx2.mm256_unpacklo_epi16(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0565()
    {
        unchecked { var r=X86.Avx2.mm256_unpacklo_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0566()
    {
        unchecked { var r=X86.Avx2.mm256_unpacklo_epi64(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0567()
    {
        unchecked { var r=X86.Avx2.mm256_shuffle_epi8(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0568()
    {
        unchecked { var r=X86.Avx2.mm256_shuffle_epi32(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0569()
    {
        unchecked { var r=X86.Avx2.mm256_shufflehi_epi16(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0570()
    {
        unchecked { var r=X86.Avx2.mm256_shufflelo_epi16(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0571()
    {
        unchecked { var r=X86.Avx2.mm256_extracti128_si256(V256A(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0572()
    {
        unchecked { var r=X86.Avx2.mm256_inserti128_si256(V256A(),V128B(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0573()
    {
        unchecked { var r=X86.Avx2.broadcastss_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0574()
    {
        unchecked { var r=X86.Avx2.mm256_broadcastss_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0575()
    {
        unchecked { var r=X86.Avx2.broadcastsd_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0576()
    {
        unchecked { var r=X86.Avx2.mm256_broadcastsd_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0577()
    {
        unchecked { var r=X86.Avx2.broadcastb_epi8(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0578()
    {
        unchecked { var r=X86.Avx2.broadcastw_epi16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0579()
    {
        unchecked { var r=X86.Avx2.broadcastd_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0580()
    {
        unchecked { var r=X86.Avx2.broadcastq_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0581()
    {
        unchecked { var r=X86.Avx2.mm256_broadcastb_epi8(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0582()
    {
        unchecked { var r=X86.Avx2.mm256_broadcastw_epi16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0583()
    {
        unchecked { var r=X86.Avx2.mm256_broadcastd_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0584()
    {
        unchecked { var r=X86.Avx2.mm256_broadcastq_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0585()
    {
        unchecked { var r=X86.Avx2.mm256_broadcastsi128_si256(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0586()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepi8_epi16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0587()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepi8_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0588()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepi8_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0589()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepi16_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0590()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepi16_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0591()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepi32_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0592()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepu8_epi16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0593()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepu8_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0594()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepu8_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0595()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepu16_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0596()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepu16_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0597()
    {
        unchecked { var r=X86.Avx2.mm256_cvtepu32_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0606()
    {
        unchecked { var r=X86.Avx2.mm256_permutevar8x32_epi32(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0607()
    {
        unchecked { var r=X86.Avx2.mm256_permutevar8x32_ps(V256A(),V256B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0608()
    {
        unchecked { var r=X86.Avx2.mm256_permute4x64_epi64(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0609()
    {
        unchecked { var r=X86.Avx2.mm256_permute4x64_pd(V256A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0610()
    {
        unchecked { var r=X86.Avx2.mm256_permute2x128_si256(V256A(),V256B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0644()
    {
        unchecked { var r=X86.Bmi1.IsBmi1Supported; return new int[]{r?1:0}; }
    }
    public static int[] M0645()
    {
        unchecked { var r=X86.Bmi1.andn_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M0646()
    {
        unchecked { var r=X86.Bmi1.andn_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0647()
    {
        unchecked { var r=X86.Bmi1.bextr_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL),unchecked((UInt32)0x4001146e40512afbUL)); return new int[]{(int)r}; }
    }
    public static int[] M0648()
    {
        unchecked { var r=X86.Bmi1.bextr_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL),unchecked((UInt32)0x4001146e40512afbUL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0649()
    {
        unchecked { var r=X86.Bmi1.bextr2_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M0650()
    {
        unchecked { var r=X86.Bmi1.bextr2_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0651()
    {
        unchecked { var r=X86.Bmi1.blsi_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{(int)r}; }
    }
    public static int[] M0652()
    {
        unchecked { var r=X86.Bmi1.blsi_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0653()
    {
        unchecked { var r=X86.Bmi1.blsmsk_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{(int)r}; }
    }
    public static int[] M0654()
    {
        unchecked { var r=X86.Bmi1.blsmsk_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0655()
    {
        unchecked { var r=X86.Bmi1.blsr_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{(int)r}; }
    }
    public static int[] M0656()
    {
        unchecked { var r=X86.Bmi1.blsr_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0657()
    {
        unchecked { var r=X86.Bmi1.tzcnt_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{(int)r}; }
    }
    public static int[] M0658()
    {
        unchecked { var r=X86.Bmi1.tzcnt_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0659()
    {
        unchecked { var r=X86.Bmi2.IsBmi2Supported; return new int[]{r?1:0}; }
    }
    public static int[] M0660()
    {
        unchecked { var r=X86.Bmi2.bzhi_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M0661()
    {
        unchecked { var r=X86.Bmi2.bzhi_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0664()
    {
        unchecked { var r=X86.Bmi2.pdep_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M0665()
    {
        unchecked { var r=X86.Bmi2.pdep_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0666()
    {
        unchecked { var r=X86.Bmi2.pext_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M0667()
    {
        unchecked { var r=X86.Bmi2.pext_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0668()
    {
        unchecked { var r=X86.F16C.IsF16CSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0669()
    {
        unchecked { var r=X86.F16C.cvtph_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0670()
    {
        unchecked { var r=X86.F16C.mm256_cvtph_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0671()
    {
        unchecked { var r=X86.F16C.cvtps_ph(V128A(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0672()
    {
        unchecked { var r=X86.F16C.mm256_cvtps_ph(V256A(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0673()
    {
        unchecked { var r=X86.Fma.IsFmaSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0674()
    {
        unchecked { var r=X86.Fma.fmadd_ps(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0675()
    {
        unchecked { var r=X86.Fma.mm256_fmadd_ps(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0676()
    {
        unchecked { var r=X86.Fma.fmadd_ss(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0677()
    {
        unchecked { var r=X86.Fma.fmaddsub_ps(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0678()
    {
        unchecked { var r=X86.Fma.mm256_fmaddsub_ps(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0679()
    {
        unchecked { var r=X86.Fma.fmsub_ps(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0680()
    {
        unchecked { var r=X86.Fma.mm256_fmsub_ps(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0681()
    {
        unchecked { var r=X86.Fma.fmsub_ss(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0682()
    {
        unchecked { var r=X86.Fma.fmsubadd_ps(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0683()
    {
        unchecked { var r=X86.Fma.mm256_fmsubadd_ps(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0684()
    {
        unchecked { var r=X86.Fma.fnmadd_ps(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0685()
    {
        unchecked { var r=X86.Fma.mm256_fnmadd_ps(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0686()
    {
        unchecked { var r=X86.Fma.fnmadd_ss(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0687()
    {
        unchecked { var r=X86.Fma.fnmsub_ps(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0688()
    {
        unchecked { var r=X86.Fma.mm256_fnmsub_ps(V256A(),V256B(),V256C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3,r.SInt4,r.SInt5,r.SInt6,r.SInt7}; }
    }
    public static int[] M0689()
    {
        unchecked { var r=X86.Fma.fnmsub_ss(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0690()
    {
        unchecked { var r=X86.Popcnt.IsPopcntSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0691()
    {
        unchecked { var r=X86.Popcnt.popcnt_u32(unchecked((UInt32)0x40512afb3f84d687UL)); return new int[]{(int)r}; }
    }
    public static int[] M0692()
    {
        unchecked { var r=X86.Popcnt.popcnt_u64(unchecked((UInt64)0x40512afb3f84d687UL)); return new int[]{(int)r}; }
    }
    public static int[] M0693()
    {
        unchecked { var r=X86.Sse.IsSseSupported; return new int[]{r?1:0}; }
    }
    public static int[] M0699()
    {
        unchecked { var r=X86.Sse.cvtsi32_ss(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0700()
    {
        unchecked { var r=X86.Sse.cvtsi64_ss(V128A(),unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0701()
    {
        unchecked { var r=X86.Sse.add_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0702()
    {
        unchecked { var r=X86.Sse.add_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0703()
    {
        unchecked { var r=X86.Sse.sub_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0704()
    {
        unchecked { var r=X86.Sse.sub_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0705()
    {
        unchecked { var r=X86.Sse.mul_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0706()
    {
        unchecked { var r=X86.Sse.mul_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0707()
    {
        unchecked { var r=X86.Sse.div_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0708()
    {
        unchecked { var r=X86.Sse.div_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0709()
    {
        unchecked { var r=X86.Sse.sqrt_ss(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0710()
    {
        unchecked { var r=X86.Sse.sqrt_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0711()
    {
        unchecked { var r=X86.Sse.rcp_ss(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0712()
    {
        unchecked { var r=X86.Sse.rcp_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0713()
    {
        unchecked { var r=X86.Sse.rsqrt_ss(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0714()
    {
        unchecked { var r=X86.Sse.rsqrt_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0715()
    {
        unchecked { var r=X86.Sse.min_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0716()
    {
        unchecked { var r=X86.Sse.min_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0717()
    {
        unchecked { var r=X86.Sse.max_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0718()
    {
        unchecked { var r=X86.Sse.max_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0719()
    {
        unchecked { var r=X86.Sse.and_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0720()
    {
        unchecked { var r=X86.Sse.andnot_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0721()
    {
        unchecked { var r=X86.Sse.or_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0722()
    {
        unchecked { var r=X86.Sse.xor_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0723()
    {
        unchecked { var r=X86.Sse.cmpeq_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0724()
    {
        unchecked { var r=X86.Sse.cmpeq_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0725()
    {
        unchecked { var r=X86.Sse.cmplt_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0726()
    {
        unchecked { var r=X86.Sse.cmplt_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0727()
    {
        unchecked { var r=X86.Sse.cmple_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0728()
    {
        unchecked { var r=X86.Sse.cmple_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0729()
    {
        unchecked { var r=X86.Sse.cmpgt_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0730()
    {
        unchecked { var r=X86.Sse.cmpgt_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0731()
    {
        unchecked { var r=X86.Sse.cmpge_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0732()
    {
        unchecked { var r=X86.Sse.cmpge_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0733()
    {
        unchecked { var r=X86.Sse.cmpneq_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0734()
    {
        unchecked { var r=X86.Sse.cmpneq_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0735()
    {
        unchecked { var r=X86.Sse.cmpnlt_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0736()
    {
        unchecked { var r=X86.Sse.cmpnlt_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0737()
    {
        unchecked { var r=X86.Sse.cmpnle_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0738()
    {
        unchecked { var r=X86.Sse.cmpnle_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0739()
    {
        unchecked { var r=X86.Sse.cmpngt_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0740()
    {
        unchecked { var r=X86.Sse.cmpngt_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0741()
    {
        unchecked { var r=X86.Sse.cmpnge_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0742()
    {
        unchecked { var r=X86.Sse.cmpnge_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0743()
    {
        unchecked { var r=X86.Sse.cmpord_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0744()
    {
        unchecked { var r=X86.Sse.cmpord_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0745()
    {
        unchecked { var r=X86.Sse.cmpunord_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0746()
    {
        unchecked { var r=X86.Sse.cmpunord_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0747()
    {
        unchecked { var r=X86.Sse.comieq_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0748()
    {
        unchecked { var r=X86.Sse.comilt_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0749()
    {
        unchecked { var r=X86.Sse.comile_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0750()
    {
        unchecked { var r=X86.Sse.comigt_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0751()
    {
        unchecked { var r=X86.Sse.comige_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0752()
    {
        unchecked { var r=X86.Sse.comineq_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0753()
    {
        unchecked { var r=X86.Sse.ucomieq_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0754()
    {
        unchecked { var r=X86.Sse.ucomilt_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0755()
    {
        unchecked { var r=X86.Sse.ucomile_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0756()
    {
        unchecked { var r=X86.Sse.ucomigt_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0757()
    {
        unchecked { var r=X86.Sse.ucomige_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0758()
    {
        unchecked { var r=X86.Sse.ucomineq_ss(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0759()
    {
        unchecked { var r=X86.Sse.cvtss_si32(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0760()
    {
        unchecked { var r=X86.Sse.cvt_ss2si(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0761()
    {
        unchecked { var r=X86.Sse.cvtss_si64(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0762()
    {
        unchecked { var r=X86.Sse.cvtss_f32(V128A()); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M0763()
    {
        unchecked { var r=X86.Sse.cvttss_si32(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0764()
    {
        unchecked { var r=X86.Sse.cvtt_ss2si(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0765()
    {
        unchecked { var r=X86.Sse.cvttss_si64(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0766()
    {
        unchecked { var r=X86.Sse.set_ss(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0767()
    {
        unchecked { var r=X86.Sse.set1_ps(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0768()
    {
        unchecked { var r=X86.Sse.set_ps1(1.375f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0769()
    {
        unchecked { var r=X86.Sse.set_ps(1.375f,-3.5f,1.375f,-3.5f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0770()
    {
        unchecked { var r=X86.Sse.setr_ps(1.375f,-3.5f,1.375f,-3.5f); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0771()
    {
        unchecked { var r=X86.Sse.move_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0772()
    {
        unchecked { var r=X86.Sse.SHUFFLE(2,3,4,5); return new int[]{(int)r}; }
    }
    public static int[] M0773()
    {
        unchecked { var r=X86.Sse.shuffle_ps(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0774()
    {
        unchecked { var r=X86.Sse.unpackhi_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0775()
    {
        unchecked { var r=X86.Sse.unpacklo_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0776()
    {
        unchecked { var r=X86.Sse.movehl_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0777()
    {
        unchecked { var r=X86.Sse.movelh_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0778()
    {
        unchecked { var r=X86.Sse.movemask_ps(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0780()
    {
        unchecked { var r=X86.Sse.setzero_ps(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0785()
    {
        unchecked { var r=X86.Sse2.IsSse2Supported; return new int[]{r?1:0}; }
    }
    public static int[] M0786()
    {
        unchecked { var r=X86.Sse2.SHUFFLE2(2,3); return new int[]{(int)r}; }
    }
    public static int[] M0791()
    {
        unchecked { var r=X86.Sse2.add_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0792()
    {
        unchecked { var r=X86.Sse2.add_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0793()
    {
        unchecked { var r=X86.Sse2.add_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0794()
    {
        unchecked { var r=X86.Sse2.add_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0795()
    {
        unchecked { var r=X86.Sse2.adds_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0796()
    {
        unchecked { var r=X86.Sse2.adds_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0797()
    {
        unchecked { var r=X86.Sse2.adds_epu8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0798()
    {
        unchecked { var r=X86.Sse2.adds_epu16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0799()
    {
        unchecked { var r=X86.Sse2.avg_epu8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0800()
    {
        unchecked { var r=X86.Sse2.avg_epu16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0801()
    {
        unchecked { var r=X86.Sse2.madd_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0802()
    {
        unchecked { var r=X86.Sse2.max_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0803()
    {
        unchecked { var r=X86.Sse2.max_epu8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0804()
    {
        unchecked { var r=X86.Sse2.min_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0805()
    {
        unchecked { var r=X86.Sse2.min_epu8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0806()
    {
        unchecked { var r=X86.Sse2.mulhi_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0807()
    {
        unchecked { var r=X86.Sse2.mulhi_epu16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0808()
    {
        unchecked { var r=X86.Sse2.mullo_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0809()
    {
        unchecked { var r=X86.Sse2.mul_epu32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0810()
    {
        unchecked { var r=X86.Sse2.sad_epu8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0811()
    {
        unchecked { var r=X86.Sse2.sub_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0812()
    {
        unchecked { var r=X86.Sse2.sub_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0813()
    {
        unchecked { var r=X86.Sse2.sub_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0814()
    {
        unchecked { var r=X86.Sse2.sub_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0815()
    {
        unchecked { var r=X86.Sse2.subs_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0816()
    {
        unchecked { var r=X86.Sse2.subs_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0817()
    {
        unchecked { var r=X86.Sse2.subs_epu8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0818()
    {
        unchecked { var r=X86.Sse2.subs_epu16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0819()
    {
        unchecked { var r=X86.Sse2.slli_si128(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0820()
    {
        unchecked { var r=X86.Sse2.bslli_si128(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0821()
    {
        unchecked { var r=X86.Sse2.bsrli_si128(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0822()
    {
        unchecked { var r=X86.Sse2.slli_epi16(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0823()
    {
        unchecked { var r=X86.Sse2.sll_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0824()
    {
        unchecked { var r=X86.Sse2.slli_epi32(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0825()
    {
        unchecked { var r=X86.Sse2.sll_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0826()
    {
        unchecked { var r=X86.Sse2.slli_epi64(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0827()
    {
        unchecked { var r=X86.Sse2.sll_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0828()
    {
        unchecked { var r=X86.Sse2.srai_epi16(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0829()
    {
        unchecked { var r=X86.Sse2.sra_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0830()
    {
        unchecked { var r=X86.Sse2.srai_epi32(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0831()
    {
        unchecked { var r=X86.Sse2.sra_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0832()
    {
        unchecked { var r=X86.Sse2.srli_si128(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0833()
    {
        unchecked { var r=X86.Sse2.srli_epi16(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0834()
    {
        unchecked { var r=X86.Sse2.srl_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0835()
    {
        unchecked { var r=X86.Sse2.srli_epi32(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0836()
    {
        unchecked { var r=X86.Sse2.srl_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0837()
    {
        unchecked { var r=X86.Sse2.srli_epi64(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0838()
    {
        unchecked { var r=X86.Sse2.srl_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0839()
    {
        unchecked { var r=X86.Sse2.and_si128(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0840()
    {
        unchecked { var r=X86.Sse2.andnot_si128(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0841()
    {
        unchecked { var r=X86.Sse2.or_si128(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0842()
    {
        unchecked { var r=X86.Sse2.xor_si128(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0843()
    {
        unchecked { var r=X86.Sse2.cmpeq_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0844()
    {
        unchecked { var r=X86.Sse2.cmpeq_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0845()
    {
        unchecked { var r=X86.Sse2.cmpeq_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0846()
    {
        unchecked { var r=X86.Sse2.cmpgt_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0847()
    {
        unchecked { var r=X86.Sse2.cmpgt_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0848()
    {
        unchecked { var r=X86.Sse2.cmpgt_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0849()
    {
        unchecked { var r=X86.Sse2.cmplt_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0850()
    {
        unchecked { var r=X86.Sse2.cmplt_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0851()
    {
        unchecked { var r=X86.Sse2.cmplt_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0852()
    {
        unchecked { var r=X86.Sse2.cvtepi32_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0853()
    {
        unchecked { var r=X86.Sse2.cvtsi32_sd(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0854()
    {
        unchecked { var r=X86.Sse2.cvtsi64_sd(V128A(),unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0855()
    {
        unchecked { var r=X86.Sse2.cvtsi64x_sd(V128A(),unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0856()
    {
        unchecked { var r=X86.Sse2.cvtepi32_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0857()
    {
        unchecked { var r=X86.Sse2.cvtsi32_si128(2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0858()
    {
        unchecked { var r=X86.Sse2.cvtsi64_si128(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0859()
    {
        unchecked { var r=X86.Sse2.cvtsi64x_si128(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0860()
    {
        unchecked { var r=X86.Sse2.cvtsi128_si32(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0861()
    {
        unchecked { var r=X86.Sse2.cvtsi128_si64(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0862()
    {
        unchecked { var r=X86.Sse2.cvtsi128_si64x(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0863()
    {
        unchecked { var r=X86.Sse2.set_epi64x(unchecked((Int64)0x40512afb3f84d687UL),unchecked((Int64)0xbfa02614c0ad26d4UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0864()
    {
        unchecked { var r=X86.Sse2.set_epi32(2,3,4,5); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0865()
    {
        unchecked { var r=X86.Sse2.set_epi16(unchecked((Int16)0x40512afb3f84d687UL),unchecked((Int16)0xbfa02614c0ad26d4UL),unchecked((Int16)0x4001146e40512afbUL),unchecked((Int16)0x4056abc3bfa02614UL),unchecked((Int16)0xbf53a2344001146eUL),unchecked((Int16)0x3feb28514056abc3UL),unchecked((Int16)0x3d899719bf53a234UL),unchecked((Int16)0x401f82cb3feb2851UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0866()
    {
        unchecked { var r=X86.Sse2.set_epi8(unchecked((SByte)0x40512afb3f84d687UL),unchecked((SByte)0xbfa02614c0ad26d4UL),unchecked((SByte)0x4001146e40512afbUL),unchecked((SByte)0x4056abc3bfa02614UL),unchecked((SByte)0xbf53a2344001146eUL),unchecked((SByte)0x3feb28514056abc3UL),unchecked((SByte)0x3d899719bf53a234UL),unchecked((SByte)0x401f82cb3feb2851UL),unchecked((SByte)0x3d87c54b3d899719UL),unchecked((SByte)0xbfec3810401f82cbUL),unchecked((SByte)0x3ff603c93d87c54bUL),unchecked((SByte)0x3fb4fdf0bfec3810UL),unchecked((SByte)0x40521d853ff603c9UL),unchecked((SByte)0xc05449373fb4fdf0UL),unchecked((SByte)0x3f84d68740521d85UL),unchecked((SByte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0867()
    {
        unchecked { var r=X86.Sse2.set1_epi64x(unchecked((Int64)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0868()
    {
        unchecked { var r=X86.Sse2.set1_epi32(2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0869()
    {
        unchecked { var r=X86.Sse2.set1_epi16(unchecked((Int16)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0870()
    {
        unchecked { var r=X86.Sse2.set1_epi8(unchecked((SByte)0x40512afb3f84d687UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0871()
    {
        unchecked { var r=X86.Sse2.setr_epi32(2,3,4,5); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0872()
    {
        unchecked { var r=X86.Sse2.setr_epi16(unchecked((Int16)0x40512afb3f84d687UL),unchecked((Int16)0xbfa02614c0ad26d4UL),unchecked((Int16)0x4001146e40512afbUL),unchecked((Int16)0x4056abc3bfa02614UL),unchecked((Int16)0xbf53a2344001146eUL),unchecked((Int16)0x3feb28514056abc3UL),unchecked((Int16)0x3d899719bf53a234UL),unchecked((Int16)0x401f82cb3feb2851UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0873()
    {
        unchecked { var r=X86.Sse2.setr_epi8(unchecked((SByte)0x40512afb3f84d687UL),unchecked((SByte)0xbfa02614c0ad26d4UL),unchecked((SByte)0x4001146e40512afbUL),unchecked((SByte)0x4056abc3bfa02614UL),unchecked((SByte)0xbf53a2344001146eUL),unchecked((SByte)0x3feb28514056abc3UL),unchecked((SByte)0x3d899719bf53a234UL),unchecked((SByte)0x401f82cb3feb2851UL),unchecked((SByte)0x3d87c54b3d899719UL),unchecked((SByte)0xbfec3810401f82cbUL),unchecked((SByte)0x3ff603c93d87c54bUL),unchecked((SByte)0x3fb4fdf0bfec3810UL),unchecked((SByte)0x40521d853ff603c9UL),unchecked((SByte)0xc05449373fb4fdf0UL),unchecked((SByte)0x3f84d68740521d85UL),unchecked((SByte)0xc0ad26d4c0544937UL)); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0874()
    {
        unchecked { var r=X86.Sse2.setzero_si128(); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0875()
    {
        unchecked { var r=X86.Sse2.move_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0876()
    {
        unchecked { var r=X86.Sse2.packs_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0877()
    {
        unchecked { var r=X86.Sse2.packs_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0878()
    {
        unchecked { var r=X86.Sse2.packus_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0879()
    {
        unchecked { var r=X86.Sse2.extract_epi16(V128A(),0); return new int[]{(int)r}; }
    }
    public static int[] M0880()
    {
        unchecked { var r=X86.Sse2.insert_epi16(V128A(),0,0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0881()
    {
        unchecked { var r=X86.Sse2.movemask_epi8(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0882()
    {
        unchecked { var r=X86.Sse2.shuffle_epi32(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0883()
    {
        unchecked { var r=X86.Sse2.shufflehi_epi16(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0884()
    {
        unchecked { var r=X86.Sse2.shufflelo_epi16(V128A(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0885()
    {
        unchecked { var r=X86.Sse2.unpackhi_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0886()
    {
        unchecked { var r=X86.Sse2.unpackhi_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0887()
    {
        unchecked { var r=X86.Sse2.unpackhi_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0888()
    {
        unchecked { var r=X86.Sse2.unpackhi_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0889()
    {
        unchecked { var r=X86.Sse2.unpacklo_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0890()
    {
        unchecked { var r=X86.Sse2.unpacklo_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0891()
    {
        unchecked { var r=X86.Sse2.unpacklo_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0892()
    {
        unchecked { var r=X86.Sse2.unpacklo_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0893()
    {
        unchecked { var r=X86.Sse2.add_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0894()
    {
        unchecked { var r=X86.Sse2.add_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0895()
    {
        unchecked { var r=X86.Sse2.div_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0896()
    {
        unchecked { var r=X86.Sse2.div_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0897()
    {
        unchecked { var r=X86.Sse2.max_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0898()
    {
        unchecked { var r=X86.Sse2.max_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0899()
    {
        unchecked { var r=X86.Sse2.min_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0900()
    {
        unchecked { var r=X86.Sse2.min_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0901()
    {
        unchecked { var r=X86.Sse2.mul_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0902()
    {
        unchecked { var r=X86.Sse2.mul_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0903()
    {
        unchecked { var r=X86.Sse2.sqrt_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0904()
    {
        unchecked { var r=X86.Sse2.sqrt_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0905()
    {
        unchecked { var r=X86.Sse2.sub_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0906()
    {
        unchecked { var r=X86.Sse2.sub_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0907()
    {
        unchecked { var r=X86.Sse2.and_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0908()
    {
        unchecked { var r=X86.Sse2.andnot_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0909()
    {
        unchecked { var r=X86.Sse2.or_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0910()
    {
        unchecked { var r=X86.Sse2.xor_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0911()
    {
        unchecked { var r=X86.Sse2.cmpeq_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0912()
    {
        unchecked { var r=X86.Sse2.cmplt_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0913()
    {
        unchecked { var r=X86.Sse2.cmple_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0914()
    {
        unchecked { var r=X86.Sse2.cmpgt_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0915()
    {
        unchecked { var r=X86.Sse2.cmpge_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0916()
    {
        unchecked { var r=X86.Sse2.cmpord_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0917()
    {
        unchecked { var r=X86.Sse2.cmpunord_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0918()
    {
        unchecked { var r=X86.Sse2.cmpneq_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0919()
    {
        unchecked { var r=X86.Sse2.cmpnlt_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0920()
    {
        unchecked { var r=X86.Sse2.cmpnle_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0921()
    {
        unchecked { var r=X86.Sse2.cmpngt_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0922()
    {
        unchecked { var r=X86.Sse2.cmpnge_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0923()
    {
        unchecked { var r=X86.Sse2.cmpeq_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0924()
    {
        unchecked { var r=X86.Sse2.cmplt_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0925()
    {
        unchecked { var r=X86.Sse2.cmple_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0926()
    {
        unchecked { var r=X86.Sse2.cmpgt_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0927()
    {
        unchecked { var r=X86.Sse2.cmpge_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0928()
    {
        unchecked { var r=X86.Sse2.cmpord_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0929()
    {
        unchecked { var r=X86.Sse2.cmpunord_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0930()
    {
        unchecked { var r=X86.Sse2.cmpneq_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0931()
    {
        unchecked { var r=X86.Sse2.cmpnlt_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0932()
    {
        unchecked { var r=X86.Sse2.cmpnle_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0933()
    {
        unchecked { var r=X86.Sse2.cmpngt_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0934()
    {
        unchecked { var r=X86.Sse2.cmpnge_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0935()
    {
        unchecked { var r=X86.Sse2.comieq_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0936()
    {
        unchecked { var r=X86.Sse2.comilt_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0937()
    {
        unchecked { var r=X86.Sse2.comile_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0938()
    {
        unchecked { var r=X86.Sse2.comigt_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0939()
    {
        unchecked { var r=X86.Sse2.comige_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0940()
    {
        unchecked { var r=X86.Sse2.comineq_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0941()
    {
        unchecked { var r=X86.Sse2.ucomieq_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0942()
    {
        unchecked { var r=X86.Sse2.ucomilt_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0943()
    {
        unchecked { var r=X86.Sse2.ucomile_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0944()
    {
        unchecked { var r=X86.Sse2.ucomigt_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0945()
    {
        unchecked { var r=X86.Sse2.ucomige_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0946()
    {
        unchecked { var r=X86.Sse2.ucomineq_sd(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M0947()
    {
        unchecked { var r=X86.Sse2.cvtpd_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0948()
    {
        unchecked { var r=X86.Sse2.cvtps_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0949()
    {
        unchecked { var r=X86.Sse2.cvtpd_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0950()
    {
        unchecked { var r=X86.Sse2.cvtsd_si32(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0951()
    {
        unchecked { var r=X86.Sse2.cvtsd_si64(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0952()
    {
        unchecked { var r=X86.Sse2.cvtsd_si64x(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0953()
    {
        unchecked { var r=X86.Sse2.cvtsd_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0954()
    {
        unchecked { var r=X86.Sse2.cvtsd_f64(V128A()); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M0955()
    {
        unchecked { var r=X86.Sse2.cvtss_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0956()
    {
        unchecked { var r=X86.Sse2.cvttpd_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0957()
    {
        unchecked { var r=X86.Sse2.cvttsd_si32(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0958()
    {
        unchecked { var r=X86.Sse2.cvttsd_si64(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0959()
    {
        unchecked { var r=X86.Sse2.cvttsd_si64x(V128A()); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M0960()
    {
        unchecked { var r=X86.Sse2.cvtps_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0961()
    {
        unchecked { var r=X86.Sse2.cvttps_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0962()
    {
        unchecked { var r=X86.Sse2.set_sd(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0963()
    {
        unchecked { var r=X86.Sse2.set1_pd(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0964()
    {
        unchecked { var r=X86.Sse2.set_pd1(1.8125d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0965()
    {
        unchecked { var r=X86.Sse2.set_pd(1.8125d,-0.625d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0966()
    {
        unchecked { var r=X86.Sse2.setr_pd(1.8125d,-0.625d); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0967()
    {
        unchecked { var r=X86.Sse2.unpackhi_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0968()
    {
        unchecked { var r=X86.Sse2.unpacklo_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0969()
    {
        unchecked { var r=X86.Sse2.movemask_pd(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M0970()
    {
        unchecked { var r=X86.Sse2.shuffle_pd(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0971()
    {
        unchecked { var r=X86.Sse2.move_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0979()
    {
        unchecked { var r=X86.Sse3.IsSse3Supported; return new int[]{r?1:0}; }
    }
    public static int[] M0980()
    {
        unchecked { var r=X86.Sse3.addsub_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0981()
    {
        unchecked { var r=X86.Sse3.addsub_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0982()
    {
        unchecked { var r=X86.Sse3.hadd_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0983()
    {
        unchecked { var r=X86.Sse3.hadd_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0984()
    {
        unchecked { var r=X86.Sse3.hsub_pd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0985()
    {
        unchecked { var r=X86.Sse3.hsub_ps(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0986()
    {
        unchecked { var r=X86.Sse3.movedup_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0987()
    {
        unchecked { var r=X86.Sse3.movehdup_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0988()
    {
        unchecked { var r=X86.Sse3.moveldup_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0989()
    {
        unchecked { var r=X86.Sse4_1.IsSse41Supported; return new int[]{r?1:0}; }
    }
    public static int[] M0991()
    {
        unchecked { var r=X86.Sse4_1.blend_pd(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0992()
    {
        unchecked { var r=X86.Sse4_1.blend_ps(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0993()
    {
        unchecked { var r=X86.Sse4_1.blendv_pd(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0994()
    {
        unchecked { var r=X86.Sse4_1.blendv_ps(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0995()
    {
        unchecked { var r=X86.Sse4_1.blendv_epi8(V128A(),V128B(),V128C()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0996()
    {
        unchecked { var r=X86.Sse4_1.blend_epi16(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0997()
    {
        unchecked { var r=X86.Sse4_1.dp_pd(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0998()
    {
        unchecked { var r=X86.Sse4_1.dp_ps(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M0999()
    {
        unchecked { var r=X86.Sse4_1.extract_ps(V128A(),0); return new int[]{(int)r}; }
    }
    public static int[] M1000()
    {
        unchecked { var r=X86.Sse4_1.extractf_ps(V128A(),0); return new int[]{new v64(r).SInt0,new v64(r).SInt1}; }
    }
    public static int[] M1001()
    {
        unchecked { var r=X86.Sse4_1.extract_epi8(V128A(),0); return new int[]{(int)r}; }
    }
    public static int[] M1002()
    {
        unchecked { var r=X86.Sse4_1.extract_epi32(V128A(),0); return new int[]{(int)r}; }
    }
    public static int[] M1003()
    {
        unchecked { var r=X86.Sse4_1.extract_epi64(V128A(),0); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M1004()
    {
        unchecked { var r=X86.Sse4_1.insert_ps(V128A(),V128B(),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1005()
    {
        unchecked { var r=X86.Sse4_1.insert_epi8(V128A(),unchecked((Byte)0xbfa02614c0ad26d4UL),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1006()
    {
        unchecked { var r=X86.Sse4_1.insert_epi32(V128A(),0,0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1007()
    {
        unchecked { var r=X86.Sse4_1.insert_epi64(V128A(),unchecked((Int64)0xbfa02614c0ad26d4UL),0); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1008()
    {
        unchecked { var r=X86.Sse4_1.max_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1009()
    {
        unchecked { var r=X86.Sse4_1.max_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1010()
    {
        unchecked { var r=X86.Sse4_1.max_epu32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1011()
    {
        unchecked { var r=X86.Sse4_1.max_epu16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1012()
    {
        unchecked { var r=X86.Sse4_1.min_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1013()
    {
        unchecked { var r=X86.Sse4_1.min_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1014()
    {
        unchecked { var r=X86.Sse4_1.min_epu32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1015()
    {
        unchecked { var r=X86.Sse4_1.min_epu16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1016()
    {
        unchecked { var r=X86.Sse4_1.packus_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1017()
    {
        unchecked { var r=X86.Sse4_1.cmpeq_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1018()
    {
        unchecked { var r=X86.Sse4_1.cvtepi8_epi16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1019()
    {
        unchecked { var r=X86.Sse4_1.cvtepi8_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1020()
    {
        unchecked { var r=X86.Sse4_1.cvtepi8_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1021()
    {
        unchecked { var r=X86.Sse4_1.cvtepi16_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1022()
    {
        unchecked { var r=X86.Sse4_1.cvtepi16_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1023()
    {
        unchecked { var r=X86.Sse4_1.cvtepi32_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1024()
    {
        unchecked { var r=X86.Sse4_1.cvtepu8_epi16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1025()
    {
        unchecked { var r=X86.Sse4_1.cvtepu8_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1026()
    {
        unchecked { var r=X86.Sse4_1.cvtepu8_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1027()
    {
        unchecked { var r=X86.Sse4_1.cvtepu16_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1028()
    {
        unchecked { var r=X86.Sse4_1.cvtepu16_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1029()
    {
        unchecked { var r=X86.Sse4_1.cvtepu32_epi64(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1030()
    {
        unchecked { var r=X86.Sse4_1.mul_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1031()
    {
        unchecked { var r=X86.Sse4_1.mullo_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1032()
    {
        unchecked { var r=X86.Sse4_1.testz_si128(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M1033()
    {
        unchecked { var r=X86.Sse4_1.testc_si128(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M1034()
    {
        unchecked { var r=X86.Sse4_1.testnzc_si128(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M1035()
    {
        unchecked { var r=X86.Sse4_1.test_all_zeros(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M1036()
    {
        unchecked { var r=X86.Sse4_1.test_mix_ones_zeroes(V128A(),V128B()); return new int[]{(int)r}; }
    }
    public static int[] M1037()
    {
        unchecked { var r=X86.Sse4_1.test_all_ones(V128A()); return new int[]{(int)r}; }
    }
    public static int[] M1038()
    {
        unchecked { var r=X86.Sse4_1.round_pd(V128A(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1039()
    {
        unchecked { var r=X86.Sse4_1.floor_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1040()
    {
        unchecked { var r=X86.Sse4_1.ceil_pd(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1041()
    {
        unchecked { var r=X86.Sse4_1.round_ps(V128A(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1042()
    {
        unchecked { var r=X86.Sse4_1.floor_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1043()
    {
        unchecked { var r=X86.Sse4_1.ceil_ps(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1044()
    {
        unchecked { var r=X86.Sse4_1.round_sd(V128A(),V128B(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1045()
    {
        unchecked { var r=X86.Sse4_1.floor_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1046()
    {
        unchecked { var r=X86.Sse4_1.ceil_sd(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1047()
    {
        unchecked { var r=X86.Sse4_1.round_ss(V128A(),V128B(),2); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1048()
    {
        unchecked { var r=X86.Sse4_1.floor_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1049()
    {
        unchecked { var r=X86.Sse4_1.ceil_ss(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1050()
    {
        unchecked { var r=X86.Sse4_1.minpos_epu16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1051()
    {
        unchecked { var r=X86.Sse4_1.mpsadbw_epu8(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1052()
    {
        unchecked { var r=X86.Sse4_1.MK_INSERTPS_NDX(2,3,4); return new int[]{(int)r}; }
    }
    public static int[] M1053()
    {
        unchecked { var r=X86.Sse4_2.IsSse42Supported; return new int[]{r?1:0}; }
    }
    public static int[] M1054()
    {
        unchecked { var r=X86.Sse4_2.cmpistrm(V128A(),V128B(),3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1055()
    {
        unchecked { var r=X86.Sse4_2.cmpistri(V128A(),V128B(),3); return new int[]{(int)r}; }
    }
    public static int[] M1056()
    {
        unchecked { var r=X86.Sse4_2.cmpestrm(V128A(),6,V128C(),6,3); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1057()
    {
        unchecked { var r=X86.Sse4_2.cmpestri(V128A(),6,V128C(),6,3); return new int[]{(int)r}; }
    }
    public static int[] M1058()
    {
        unchecked { var r=X86.Sse4_2.cmpistrz(V128A(),V128B(),3); return new int[]{(int)r}; }
    }
    public static int[] M1059()
    {
        unchecked { var r=X86.Sse4_2.cmpistrc(V128A(),V128B(),3); return new int[]{(int)r}; }
    }
    public static int[] M1060()
    {
        unchecked { var r=X86.Sse4_2.cmpistrs(V128A(),V128B(),3); return new int[]{(int)r}; }
    }
    public static int[] M1061()
    {
        unchecked { var r=X86.Sse4_2.cmpistro(V128A(),V128B(),3); return new int[]{(int)r}; }
    }
    public static int[] M1062()
    {
        unchecked { var r=X86.Sse4_2.cmpistra(V128A(),V128B(),3); return new int[]{(int)r}; }
    }
    public static int[] M1063()
    {
        unchecked { var r=X86.Sse4_2.cmpestrz(V128A(),6,V128C(),6,3); return new int[]{(int)r}; }
    }
    public static int[] M1064()
    {
        unchecked { var r=X86.Sse4_2.cmpestrc(V128A(),6,V128C(),6,3); return new int[]{(int)r}; }
    }
    public static int[] M1065()
    {
        unchecked { var r=X86.Sse4_2.cmpestrs(V128A(),6,V128C(),6,3); return new int[]{(int)r}; }
    }
    public static int[] M1066()
    {
        unchecked { var r=X86.Sse4_2.cmpestro(V128A(),6,V128C(),6,3); return new int[]{(int)r}; }
    }
    public static int[] M1067()
    {
        unchecked { var r=X86.Sse4_2.cmpestra(V128A(),6,V128C(),6,3); return new int[]{(int)r}; }
    }
    public static int[] M1068()
    {
        unchecked { var r=X86.Sse4_2.cmpgt_epi64(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1069()
    {
        unchecked { var r=X86.Sse4_2.crc32_u32(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt32)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M1070()
    {
        unchecked { var r=X86.Sse4_2.crc32_u8(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((Byte)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M1071()
    {
        unchecked { var r=X86.Sse4_2.crc32_u16(unchecked((UInt32)0x40512afb3f84d687UL),unchecked((UInt16)0xbfa02614c0ad26d4UL)); return new int[]{(int)r}; }
    }
    public static int[] M1073()
    {
        unchecked { var r=X86.Sse4_2.crc32_u64(unchecked((UInt64)0x40512afb3f84d687UL),unchecked((UInt64)0xbfa02614c0ad26d4UL)); return new int[]{(int)r,(int)(r>>32)}; }
    }
    public static int[] M1074()
    {
        unchecked { var r=X86.Ssse3.IsSsse3Supported; return new int[]{r?1:0}; }
    }
    public static int[] M1075()
    {
        unchecked { var r=X86.Ssse3.abs_epi8(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1076()
    {
        unchecked { var r=X86.Ssse3.abs_epi16(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1077()
    {
        unchecked { var r=X86.Ssse3.abs_epi32(V128A()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1078()
    {
        unchecked { var r=X86.Ssse3.shuffle_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1079()
    {
        unchecked { var r=X86.Ssse3.alignr_epi8(V128A(),V128B(),4); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1080()
    {
        unchecked { var r=X86.Ssse3.hadd_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1081()
    {
        unchecked { var r=X86.Ssse3.hadds_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1082()
    {
        unchecked { var r=X86.Ssse3.hadd_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1083()
    {
        unchecked { var r=X86.Ssse3.hsub_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1084()
    {
        unchecked { var r=X86.Ssse3.hsubs_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1085()
    {
        unchecked { var r=X86.Ssse3.hsub_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1086()
    {
        unchecked { var r=X86.Ssse3.maddubs_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1087()
    {
        unchecked { var r=X86.Ssse3.mulhrs_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1088()
    {
        unchecked { var r=X86.Ssse3.sign_epi8(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1089()
    {
        unchecked { var r=X86.Ssse3.sign_epi16(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
    public static int[] M1090()
    {
        unchecked { var r=X86.Ssse3.sign_epi32(V128A(),V128B()); return new int[]{r.SInt0,r.SInt1,r.SInt2,r.SInt3}; }
    }
}
