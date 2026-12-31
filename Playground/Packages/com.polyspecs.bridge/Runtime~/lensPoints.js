// The point cloud is spatial input. Read its numeric IDs and positions on
// the Lens, without camera access, persistence or network transport.
function polyLensPoints(coords,script,device,log,confidence){
    let old,active=false,closed=false,failed=false,reset=false,hook=null,warned=false;
    function available(){
        try{return !failed&&!closed&&device.worldTrackingCapabilities?.trackedWorldPointsSupported===true&&
            typeof device.getPointCloud==='function'}
        catch{return false}
    }
    function release(){
        if(hook)try{script.removeEvent(hook)}catch{}
        hook=null;
        if(active)try{
            if(device.worldOptions.pointCloudEnabled)device.worldOptions.pointCloudEnabled=old;
        }catch{}
        active=false;
    }
    function configure(on){
        if(!on){release();return true}
        if(active)return true;
        if(!available())return false;
        try{
            old=device.worldOptions.pointCloudEnabled;
            hook=script.createEvent('WorldTrackingResetEvent');
            hook.bind(()=>{reset=true});
            if(!old)device.worldOptions.pointCloudEnabled=true;
            active=true;return true;
        }catch{release();failed=true;log('Point tracking unavailable');return false}
    }
    function scan(){
        if(!active)return;
        if(reset){reset=false;return null}
        try{
            const points=device.getPointCloud();
            if(!points)return null;
            const input=points.positions;
            if(!input||input.length>262144)return null;
            const data={positions:coords.points(input),ids:points.ids};
            if(confidence)try{data.confidence=confidence(points)}catch{}
            return data;
        }catch{
            if(!warned){warned=true;log('Unable to read point cloud')}
            return null;
        }
    }
    return {get available(){return available()},confidence:!!confidence,configure,scan,reset(){reset=true},
        close(){closed=true;release()}};
}
