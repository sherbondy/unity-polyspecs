// NoDrive leaves the drivetrain with the Unity script. The wheel ids here
// share the collider namespace, but wheels never become solid PxShapes.
template<class T> struct FreeVehicle {
    void operator()(T* v) const noexcept {v->free();}
};
template<class T> using VehiclePtr=std::unique_ptr<T,FreeVehicle<T>>;

struct TireCurve {
    float peak,atPeak,tail,atTail,stiffness;
    static TireCurve read(Reader& r){
        return {r.number(0,1e5f),r.number(0,1e5f),r.number(0,1e5f),r.number(0,1e5f),r.number(0,1e5f)};
    }
    float operator()(float slip) const {
        const float s=PxAbs(slip);
        if(s==0)return 0;
        float force=atTail;
        if(s<peak){
            const float t=s/peak;
            // First cubic runs from the secant tangent at zero slip to
            // a horizontal tangent at the extremum. Both tail tangents
            // are horizontal. Evaluate normalized slip for either axis.
            force=atPeak*(t+t*t*(1.f-t));
        }else if(s<tail){
            const float t=(s-peak)/(tail-peak);
            force=atPeak+(atTail-atPeak)*(t*t*(3.f-2.f*t));
        }
        return std::copysign(force*stiffness,slip);
    }
};
struct Suspension {
    PxU32 id;
    PxTransform mount;
    PxFilterData filter;
    Filter::Rule overrideRule;
    float mass,radius,damping,travel,strength,damper,target,sprung,application;
    TireCurve forward,side;
    static Suspension read(Reader& r,PxU32 owner){
        const auto id=r.id();
        const auto p=r.pose();
        const auto layer=r.index(31),mask=r.mask();
        const Filter::Rule rule{r.mask(),r.mask(),int(r.number(-16777215,16777215))};
        return {id,p,PxFilterData(1u<<layer,mask,owner,id),rule,
            r.number(.0001f,1e6f),r.number(.0001f,1e4f),r.number(0,1e6f),r.number(0,1e4f),
            r.number(0),r.number(0),r.number(0,1),r.number(0),r.number(),
            TireCurve::read(r),TireCurve::read(r)};
    }
    static void tire(const void* data,float,float longitudinal,float lateral,float,float,float radius,float,
                     float,float,float load,float,float,float& torque,float& rolling,float& sideways,float& align){
        const auto& t=*static_cast<const Suspension*>(data);
        // Apply a common scale outside the friction ellipse. Independent
        // clamping would give a braking wheel its full cornering force.
        const float x=t.forward(longitudinal),y=t.side(lateral);
        const float sx=t.forward.atPeak*t.forward.stiffness;
        const float sy=t.side.atPeak*t.side.stiffness;
        const float u=sx>0?x/sx:0,v=sy>0?y/sy:0;
        const float square=u*u+v*v;
        const float force=square>1?load/PxSqrt(square):load;
        rolling=x*force;
        sideways=-y*force;
        torque=-rolling*radius;
        align=0;
    }
};
struct WheelSet {
    std::vector<Suspension> wheels;
    // Unlike the scene filter, PxBatchQuery borrows its shader block.
    // The owner stays at a fixed address for the lifetime of the query.
    const WheelSet* self=this;
    const Filter* rules=nullptr;
    std::vector<PxRaycastQueryResult> rays;
    std::vector<PxRaycastHit> hits;
    std::vector<PxWheelQueryResult> results;
    std::vector<PxU32> ground;
    Handle<PxBatchQuery> query;
    VehiclePtr<PxVehicleNoDrive> car;

    static PxQueryHitType::Enum test(PxFilterData wheel,PxFilterData target,
                                     const void* data,PxU32 size,PxHitFlags&){
        if(target.word2==0||wheel.word2==target.word2||size!=sizeof(const WheelSet*))
            return PxQueryHitType::eNONE;
        const WheelSet* set;
        std::memcpy(&set,data,sizeof(set));
        for(const auto& s:set->wheels)if(s.id==wheel.word3)
            return set->rules->accepts(wheel,target,&s.overrideRule)?PxQueryHitType::eBLOCK:PxQueryHitType::eNONE;
        return PxQueryHitType::eNONE;
    }
    void prepare(PxScene& scene,const Filter& filter,PxU32 count){
        rules=&filter;
        rays.resize(count);
        hits.resize(count);
        results.resize(count);
        ground.resize(count);
        PxBatchQueryDesc desc(count,0,0);
        desc.filterShaderData=&self;
        desc.filterShaderDataSize=sizeof(self);
        desc.preFilterShader=test;
        desc.queryMemory.userRaycastResultBuffer=rays.data();
        desc.queryMemory.userRaycastTouchBuffer=hits.data();
        desc.queryMemory.raycastTouchBufferSize=count;
        query.reset(checked(scene.createBatchQuery(desc)));
    }
    // Choose the distribution closest to equal loads subject to total mass
    // and torque balance in the xz plane. The rank-one case includes bikes.
    // An out-of-footprint centre of mass cannot be balanced by positive
    // springs. Fall back to equal loads rather than feed PhysX a negative.
    void distribute(PxVec3 com,float mass){
        double x=0,z=0,xx=0,xz=0,zz=0;
        const auto n=wheels.size();
        for(auto& s:wheels){x+=s.mount.p.x;z+=s.mount.p.z;}
        x/=n;z/=n;
        for(const auto& s:wheels){
            const double a=s.mount.p.x-x,b=s.mount.p.z-z;
            xx+=a*a;xz+=a*b;zz+=b*b;
        }
        const double dx=com.x-x,dz=com.z-z,det=xx*zz-xz*xz,sum=xx+zz;
        double ax=0,az=0;
        if(det>1e-9*sum*sum){
            ax=(zz*dx-xz*dz)/det;az=(xx*dz-xz*dx)/det;
        }else if(sum>1e-10){
            ax=(xx*dx+xz*dz)/(sum*sum);az=(xz*dx+zz*dz)/(sum*sum);
        }
        auto share=[=](const PxVec3& p){return 1./n+ax*(p.x-x)+az*(p.z-z);};
        bool valid=true;
        for(auto& s:wheels)if(share(s.mount.p)<=0)valid=false;
        for(auto& s:wheels)if(!s.sprung)s.sprung=float(mass*(valid?share(s.mount.p):1./n));
    }
    void build(PxPhysics& sdk,PxRigidDynamic& body,float threshold,PxU32 low,PxU32 high,bool limit,const WheelSet* previous){
        const auto n=PxU32(wheels.size());
        const auto com=body.getCMassLocalPose().p;
        distribute(com,body.getMass());
        VehiclePtr<PxVehicleWheelsSimData> simulation(checked(PxVehicleWheelsSimData::allocate(n)));
        simulation->setSubStepCount(threshold,low,high);
        if(limit)simulation->setFlags(PxVehicleWheelsSimFlag::eLIMIT_SUSPENSION_EXPANSION_VELOCITY);
        for(PxU32 i=0;i<n;i++){
            const auto& s=wheels[i];
            PxVehicleWheelData wheel;
            wheel.mRadius=s.radius;
            wheel.mWidth=s.radius*.5f;
            wheel.mMass=s.mass;
            wheel.mMOI=.5f*s.mass*s.radius*s.radius;
            wheel.mDampingRate=s.damping;
            PxVehicleSuspensionData spring;
            spring.mSpringStrength=PxMax(s.strength,1e-6f);
            spring.mSpringDamperRate=s.damper;
            spring.mMaxCompression=PxMax(s.travel,1e-6f)*(1.f-s.target);
            spring.mMaxDroop=PxMax(s.travel,1e-6f)*s.target;
            spring.mSprungMass=s.sprung;
            const auto down=s.mount.q.rotate(PxVec3(0,-1,0));
            const auto center=s.mount.p+down*spring.mMaxCompression-com;
            const auto force=center+down*(s.radius-s.application);
            auto offset=[](PxVec3 p){return p.isZero()?PxVec3(0,-1e-7f,0):p;};
            simulation->setWheelData(i,wheel);
            simulation->setSuspensionData(i,spring);
            simulation->setTireData(i,PxVehicleTireData());
            simulation->setSuspTravelDirection(i,down);
            simulation->setWheelCentreOffset(i,offset(center));
            simulation->setSuspForceAppPointOffset(i,offset(force));
            simulation->setTireForceAppPointOffset(i,offset(force));
            simulation->setSceneQueryFilterData(i,s.filter);
            simulation->setWheelShapeMapping(i,-1);
        }
        car.reset(checked(PxVehicleNoDrive::allocate(n)));
        car->setup(&sdk,&body,*simulation);
        auto& dyn=car->mWheelsDynData;
        dyn.setTireForceShaderFunction(Suspension::tire);
        for(PxU32 i=0;i<n;i++){
            dyn.setTireForceShaderData(i,&wheels[i]);
            if(!previous)continue;
            for(PxU32 k=0;k<previous->wheels.size();k++)if(previous->wheels[k].id==wheels[i].id){
                const auto& last=previous->car->mWheelsDynData;
                dyn.setWheelRotationSpeed(i,last.getWheelRotationSpeed(k));
                dyn.setWheelRotationAngle(i,last.getWheelRotationAngle(k));
                car->setDriveTorque(i,previous->car->getDriveTorque(k));
                car->setBrakeTorque(i,previous->car->getBrakeTorque(k));
                car->setSteerAngle(i,previous->car->getSteerAngle(k));
            }
        }
    }
    void control(Reader& r){
        const auto count=r.index(PX_MAX_NB_WHEELS,1);
        require(count==wheels.size());
        struct Command {float drive,brake,steer,speed;bool replace;};
        std::array<Command,PX_MAX_NB_WHEELS> controls;
        for(PxU32 i=0;i<count;i++){
            require(r.id()==wheels[i].id);
            controls[i]={r.number(),r.number(0),r.number(),r.number(),r.index(1)!=0};
        }
        r.end();
        for(PxU32 i=0;i<count;i++){
            const auto& c=controls[i];
            car->setDriveTorque(i,c.drive);
            car->setBrakeTorque(i,c.brake);
            car->setSteerAngle(i,c.steer);
            if(c.replace)car->mWheelsDynData.setWheelRotationSpeed(i,c.speed);
        }
    }
    void step(float dt,const PxVec3& gravity,const PxVehicleDrivableSurfaceToTireFrictionPairs& surfaces){
        const auto count=PxU32(wheels.size());
        PxVehicleWheels* vehicle=car.get();
        PxVehicleSuspensionRaycasts(query.get(),1,&vehicle,count,rays.data());
        PxVehicleWheelQueryResult buffer{results.data(),count};
        // PhysX requires a nonzero gravity magnitude to normalize the tire load.
        const auto g=gravity.magnitudeSquared()>1e-12f?gravity:PxVec3(0,-1e-6f,0);
        PxVehicleUpdates(dt,g,surfaces,1,&vehicle,&buffer);
        for(PxU32 i=0;i<count;i++){
            auto& sample=results[i];
            if(sample.isInAir)ground[i]=0;
            else if(sample.tireContactShape)ground[i]=key(sample.tireContactShape->userData);
            // A contact may disappear or change ownership before the next
            // query. Only the collider id survives a simulation tick.
            sample.tireContactShape=nullptr;
            sample.tireContactActor=nullptr;
            sample.tireSurfaceMaterial=nullptr;
        }
    }
    void sample(Writer& w) const {
        w.room(20*wheels.size());
        for(PxU32 i=0;i<wheels.size();i++){
            const auto& s=wheels[i];
            const auto& state=results[i];
            const auto jounce=state.suspJounce;
            const auto distance=ground[i]?PxClamp(s.travel*(1.f-s.target)-jounce,0.f,s.travel):s.travel;
            w.number(float(s.id));
            w.number(car->mWheelsDynData.getWheelRotationSpeed(i));
            w.number(car->mWheelsDynData.getWheelRotationAngle(i));
            w.number(distance);
            w.number(float(ground[i]));
            if(!ground[i]){
                for(int j=0;j<15;j++)w.number(0);
                continue;
            }
            w.vector(state.tireContactPoint);w.vector(state.tireContactNormal);
            w.vector(state.tireLongitudinalDir);w.vector(state.tireLateralDir);
            w.number(state.suspSpringForce);
            w.number(state.longitudinalSlip);w.number(state.lateralSlip);
        }
    }
};
struct Vehicles {
    Handle<PxMaterial> material;
    Handle<PxVehicleDrivableSurfaceToTireFrictionPairs> surfaces;
    std::unordered_map<PxU32,std::unique_ptr<WheelSet>> active;
    WheelSet& find(PxU32 id){
        auto i=active.find(id);
        require(i!=active.end(),Missing);
        return *i->second;
    }
    void configure(Reader& r,Writer& w,PxPhysics& sdk,PxScene& scene,Filter& filter,Actor& actor,PxU32 id){
        require(actor.body&&!actor.kinematic,BadShape);
        const auto threshold=r.number(0);
        const auto low=r.index(1024,1),high=r.index(1024,1),limit=r.index(1),count=r.index(PX_MAX_NB_WHEELS,1);
        w.room(count);
        auto replacement=std::make_unique<WheelSet>();
        auto& wheels=replacement->wheels;
        wheels.reserve(count);
        for(PxU32 i=0;i<count;i++){
            auto item=Suspension::read(r,id);
            for(const auto& s:wheels)require(s.id!=item.id);
            wheels.push_back(item);
        }
        r.end();
        auto old=active.find(id);
        require(old!=active.end()||active.size()<512,Limit);
        if(!surfaces){
            material.reset(checked(sdk.createMaterial(1,1,0)));
            const PxMaterial* table[]={material.get()};
            const PxVehicleDrivableSurfaceType type{0};
            surfaces.reset(checked(PxVehicleDrivableSurfaceToTireFrictionPairs::allocate(1,1)));
            surfaces->setup(1,1,table,&type);
            surfaces->setTypePairFriction(0,0,1);
        }
        actor.updateMass();
        replacement->prepare(scene,filter,count);
        replacement->build(sdk,*actor.body,threshold,low,high,limit!=0,old==active.end()?nullptr:old->second.get());
        for(const auto& wheel:wheels)w.number(wheel.sprung);
        active[id]=std::move(replacement);
    }
    void step(float dt,const PxVec3& gravity){
        for(auto& [id,set]:active)set->step(dt,gravity,*surfaces);
    }
};
