// Linked only in standalone builds that explicitly opt into raw location.
// Declare the capability at compile time. Do not construct a service or
// subscribe to the compass until the application actually requests it.
function polyLensLocation(){
    try{
        require('LensStudio:RawLocationModule');
        if(typeof GeoLocation==='undefined'||typeof GeoLocationAccuracy==='undefined')return null;
    }catch{return null}
    return {open(){
        const service=GeoLocation.createLocationService();
        if(!service)throw Error('Location service unavailable');
        let listener=null;
        const stopHeading=()=>{
            const old=listener;
            listener=null;
            if(old)try{service.onNorthAlignedOrientationUpdate.remove(old)}catch{}
        };
        return {
            configure(accuracy,distance){
                // Native rates vary with signal quality. Navigation can
                // supply a fused fix at render rate, or a coarse GPS fix.
                const a=GeoLocationAccuracy;
                const mode=accuracy<=20?(distance<10?a.Navigation:a.High):accuracy<=50?a.Medium:a.Low;
                service.accuracy=mode;
                return mode===a.Navigation?0:mode===a.High?10:mode===a.Medium?15:30;
            },
            position(accept,reject){
                service.getCurrentPosition(p=>{
                    if(!p){reject(false);return}
                    let timestamp;
                    try{timestamp=p.timestamp.getTime()*.001}catch{}
                    accept({timestamp,latitude:p.latitude,longitude:p.longitude,altitude:p.altitude,
                        horizontalAccuracy:p.horizontalAccuracy,verticalAccuracy:p.verticalAccuracy});
                },reason=>reject(/denied|disabled|not authorized|permission|forbidden/i.test(String(reason))));
            },
            heading(accept){
                stopHeading();
                if(!accept)return;
                const update=(rotation,quality)=>{
                    if(listener!==update)return;
                    let degrees;
                    try{degrees=GeoLocation.getNorthAlignedHeading(rotation)}catch{return}
                    if(!Number.isFinite(degrees))return;
                    // Snap supplies true north and a qualitative status.
                    // It does not expose a magnetometer or angular error.
                    accept({timestamp:Date.now()*.001,trueHeading:(degrees%360+360)%360,
                        headingAccuracy:quality<=1?-1:0});
                };
                listener=update;
                try{service.onNorthAlignedOrientationUpdate.add(update)}
                catch(e){stopHeading();throw e}
            },
            close:stopHeading
        };
    }};
}
