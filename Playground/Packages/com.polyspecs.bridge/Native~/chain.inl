// Articulations own every link. A link's actor ID participates in the same
// scene, shapes, filtering and contacts as the ordinary rigid bodies.
struct AxisDrive {
    PxU32 mode,kind;
    float lower,upper,spring,damper,limit,target,speed;
    explicit AxisDrive(Reader& r)
        :mode(r.index(2)),kind(r.index(3)),lower(r.number()),upper(r.number()),
         spring(r.number(0,1e15f)),damper(r.number(0,1e15f)),limit(r.number(0,PX_MAX_F32)),
         target(r.number()),speed(r.number()){
        require(mode!=1 || lower<=upper);
    }
    void apply(PxArticulationJointReducedCoordinate& j,PxArticulationAxis::Enum axis,bool create) const {
        if(!mode)return;
        if(create)j.setMotion(axis,PxArticulationMotion::Enum(mode));
        if(mode==1)j.setLimit(axis,lower,upper);
        j.setDrive(axis,spring,damper,limit,PxArticulationDriveType::Enum(kind));
        j.setDriveTarget(axis,target);
        j.setDriveVelocity(axis,speed);
    }
};

struct ReducedJoint {
    PxU32 kind;
    float friction,speed;
    AxisDrive drives[3];
    explicit ReducedJoint(Reader& r)
        :kind(r.index(3)),friction(r.number(0)),speed(r.number(0,PX_MAX_F32)),
         drives{AxisDrive(r),AxisDrive(r),AxisDrive(r)}{
        const unsigned n=dofs();
        require((kind==0&&n==0)||(kind==1&&n==1)||(kind==2&&n==1&&drives[0].mode)||(kind==3&&n>0));
    }
    PxU32 dofs() const {
        return (drives[0].mode!=0)+(drives[1].mode!=0)+(drives[2].mode!=0);
    }
    void apply(PxArticulationJointReducedCoordinate& j,bool create) const {
        if(create)j.setJointType(PxArticulationJointType::Enum(kind));
        for(PxU32 a=0;a<3;++a)
            drives[a].apply(j,PxArticulationAxis::Enum(a+(kind==1?3:0)),create);
        j.setFrictionCoefficient(friction);
        j.setMaxJointVelocity(speed);
    }
};

struct Chain {
    Handle<PxArticulationReducedCoordinate> rig;
    PxArticulationCache* cache=nullptr;
    struct Link {
        PxU32 id;
        PxArticulationLink* actor;
        PxU32 offset=0,dofs=0;
    };
    std::vector<Link> links;
    PxU32 columns=0;
    bool fixed=false;
    ~Chain(){if(cache)rig->releaseCache(*cache);}
    void wake(){if(cache&&rig->isSleeping())rig->wakeUp();}
    void ready() const {require(cache!=nullptr,Missing);}
    using Cache=PxArticulationCache;
    void read(PxU32 flags){
        ready();rig->copyInternalStateToCache(*cache,PxArticulationCacheFlags(PxU8(flags)));
    }
    void commit(PxU32 flags){
        ready();rig->applyCache(*cache,PxArticulationCacheFlags(PxU8(flags)),true);
    }
};
