// A controller may move before the first simulation, between separate
// simulation stages or during a collision callback. A private query scene
// uses the caller's current broadphase subset, including unsimulated shapes.
// Never insert a second kinematic capsule into the live rigidbody graph.
struct CharacterQuery final : PxUserControllerHitReport {
    struct Impact {
        PxU32 index;
        PxVec3 point,normal,direction;
        PxReal distance;
    };
    static constexpr PxU32 capacity=256;
    static constexpr PxU32 maximum=16384;
    PxPhysics& sdk;
    Handle<PxScene> scene;
    Handle<PxMaterial> material;
    Handle<PxControllerManager> manager;
    std::vector<Handle<PxRigidActor>> proxies;
    std::vector<std::uint8_t> previous;
    std::array<Impact,capacity> hits;
    PxU32 count=0;
    bool overflow=false;
    CharacterQuery(PxPhysics& physics,PxCpuDispatcher& dispatcher):sdk(physics){
        PxSceneDesc desc(sdk.getTolerancesScale());
        desc.cpuDispatcher=&dispatcher;
        desc.filterShader=PxDefaultSimulationFilterShader;
        desc.flags.clear(PxSceneFlag::eENABLE_ACTIVE_ACTORS);
        scene.reset(checked(sdk.createScene(desc)));
        material.reset(checked(sdk.createMaterial(.5f,.5f,0)));
        manager.reset(checked(PxCreateControllerManager(*scene)));
        manager->setPreciseSweeps(true);
    }
    void onShapeHit(const PxControllerShapeHit& hit) override {
        if(count==capacity){overflow=true;return;}
        const auto& p=hit.worldPos;
        hits[count++]={key(hit.actor->userData),PxVec3(float(p.x),float(p.y),float(p.z)),
            hit.worldNormal,hit.dir,hit.length};
    }
    // Other controllers enter the query as capsules with ordinary stable
    // input indices. No controller-controller or obstacle context callbacks.
    void onControllerHit(const PxControllersHit&) override {}
    void onObstacleHit(const PxControllerObstacleHit&) override {}

    template<class Geometry> void replace(Reader& r,Geometry geometry){
        const auto packet=r.data;
        const auto size=r.index(maximum);
        require(r.data.size()==size_t(size)*13*4);
        if(packet.size()==previous.size()&&!std::memcmp(packet.data(),previous.data(),packet.size())){
            r.data=r.data.subspan(r.data.size());
            return;
        }
        // Validate the entire packet before releasing the cached view.
        std::vector<Handle<PxRigidActor>> next;
        next.reserve(size);
        for(PxU32 i=0;i<size;i++){
            const bool dynamic=r.index(1);
            const auto target=geometry(r);
            Handle<PxRigidActor> actor;
            if(dynamic){
                auto moving=checked(sdk.createRigidDynamic(target.pose));
                actor.reset(moving);
                moving->setRigidBodyFlag(PxRigidBodyFlag::eKINEMATIC,true);
            }else actor.reset(checked(sdk.createRigidStatic(target.pose)));
            actor->userData=handle(i+1);
            Handle<PxShape> proxy(checked(sdk.createShape(target.geometry.any(),*material,true,PxShapeFlag::eSCENE_QUERY_SHAPE)));
            require(actor->attachShape(*proxy),BadShape);
            next.emplace_back(std::move(actor));
        }
        r.end();
        std::vector<std::uint8_t> saved(packet.begin(),packet.end());
        previous.clear();
        proxies.clear();
        for(auto& actor:next)scene->addActor(*actor);
        proxies.swap(next);
        previous.swap(saved);
    }
    template<class Geometry> void move(Reader& r,Writer& w,Geometry geometry){
        PxCapsuleControllerDesc desc;
        const auto p=r.vector(),direction=r.vector();
        desc.position=PxExtendedVec3(p.x,p.y,p.z);
        desc.upDirection=r.vector(-1.001f,1.001f);
        require(desc.upDirection.isNormalized());
        desc.radius=r.number(.00001f,1e5f);
        desc.height=r.number(.00001f,1e5f);
        desc.contactOffset=r.number(.00001f,1e5f);
        desc.stepOffset=r.number(0,1e5f);
        desc.slopeLimit=r.number(0,1);
        desc.material=material.get();
        desc.reportCallback=this;
        const auto minDist=r.number(0,1e5f),dt=r.number(0,10);
        const auto flags=r.index(3);
        if(flags&2)desc.climbingMode=PxCapsuleClimbingMode::eCONSTRAINED;
        require(desc.isValid(),BadShape);
        w.room(5);
        replace(r,geometry);
        manager->setOverlapRecoveryModule((flags&1)!=0);
        // Keep contact history local to one call. An arbitrary number of
        // players, teleports and platforms may share the same query view.
        Handle<PxController> controller(checked(manager->createController(desc)));
        count=0;overflow=false;
        const auto collision=controller->move(direction,minDist,dt,PxControllerFilters());
        require(!overflow,Limit);
        const auto& end=controller->getPosition();
        w.room(5+11*count);
        w.vector(PxVec3(float(end.x-p.x),float(end.y-p.y),float(end.z-p.z)));
        w.number(float(PxU32(collision)));w.number(float(count));
        for(PxU32 i=0;i<count;i++){
            const auto& h=hits[i];
            require(h.index>0&&h.index<=proxies.size(),Simulation);
            w.number(float(h.index));w.vector(h.normal);w.vector(h.point);
            w.vector(h.direction);w.number(h.distance);
        }
    }
};
