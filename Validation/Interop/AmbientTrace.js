// Read back the native Lens material after rendering each Unity update.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let observed=0,done=false;
    return s=>{
        if(done)return;
        const client=s.find('Client').scripts[0];
        if(!client.done||client.frame<4)return;
        if(client.failed||client.checks!==38||client.hash!==754203448)
            throw Error('Ambient client '+client.checks+' '+client.failed+' '+client.hash);
        const pass=global.PolySpecs.object(s.find('Receiver').id).getComponent('Component.RenderMeshVisual').mainMaterial.mainPass;
        function near(v,t,label){if(!Number.isFinite(v)||Math.abs(v-t)>.00002)throw Error(label+' '+v+' expected '+t)}
        const i=client.frame;
        if(i>=6&&i<11){
            near(pass.sky0.w,.2*2.44006157,'sky');
            near(pass.sky6.w,.2,'reflection');
            observed|=1;
        }
        if(i>=16&&i<30){
            near(pass.sky0.w,.132868335,'flat red');
            near(pass.sky1.w,.4479884,'flat green');
            near(pass.sky2.w,.78741235,'flat blue');
            near(pass.sky6.y,0,'flat quadratic');
            observed|=2;
        }
        if(i>=36&&i<50){
            for(let c=0;c<3;++c){
                const k=c*9,l=pass['sky'+c],q=pass['sky'+(c+3)];
                near(l.x,(k+4)/8,'linear X');near(l.y,(k+2)/8,'linear Y');near(l.z,(k+3)/8,'linear Z');
                near(l.w,-6/8,'constant');
                near(q.x,(k+5)/8,'xy');near(q.y,(k+8)/8,'xz');near(q.z,(k+6)/8,'yz');near(q.w,(k+9)/8,'difference');
                near(pass.sky6['xyz'[c]],3*(k+7)/8,'quadratic Z');
            }
            observed|=4;
        }
        if(i>=56&&i<70){
            near(pass.sky6.w,1.75,'changed reflection');
            near(pass.sky6.z,75/8,'preserved quadratic');
            observed|=8;
        }
        if(i>=80){
            near(pass.sky0.w,(.132868335+.07323896+4*.214041144)/6-(2*.214041144-.132868335-.07323896)*5/192,'gradient');
            near(pass.hazeTerms.w,0,'fog disabled');
            if(observed!==15)throw Error('Missing ambient lighting phases '+observed);
            print('[PolySpecs] Ambient lighting | 38 C# checks, 27 shader coefficients, five lighting phases PASS');
            done=true;
        }
    };
})();
