// Parsed and validated before touching the live constraint. Both actors use
// local coordinates. An actor id of zero selects a fixed frame in the world.
struct Connection {
    PxU32 a,b,kind;
    Handle<PxJoint> joint;
};

struct JointSetup {
    enum Kind : PxU32 { Fixed=1, Hinge=2, Spring=3, D6=4 };
    PxU32 id,kind,a,b,flags;
    float breakForce,breakTorque,mass0,mass1;
    PxTransform frame0,frame1;
    PxU32 hinge=0;
    float speed=0,torque=0,minimum=0,maximum=0,tolerance=0,stiffness=0,damping=0;
    float projection=0,projectionAngle=0;
    PxJointAngularLimitPair twist{-1.f,1.f};
    PxJointLimitCone swing{1.f,1.f};
    PxJointLinearLimit linear{PxTolerancesScale(),1.f};
    std::array<PxD6Motion::Enum,6> motions{};
    std::array<PxD6JointDrive,6> drives{};
    PxTransform target{PxIdentity};
    PxVec3 velocity{0},spin{0};
    static float force(Reader& r){
        const float value=r.number(-1.f,PX_MAX_F32);
        return value<0.f?PX_MAX_F32:value;
    }
    static void parameters(Reader& r,PxJointLimitParameters& limit){
        limit.restitution=r.number(0,1);
        limit.bounceThreshold=r.number(0);
        limit.stiffness=r.number(0);
        limit.damping=r.number(0);
        limit.contactDistance=r.number(0);
    }
    void readTwist(Reader& r){
        twist.lower=r.number(-PxTwoPi,PxTwoPi);
        twist.upper=r.number(twist.lower,PxTwoPi);
        parameters(r,twist);
    }
    explicit JointSetup(Reader& r){
        id=r.id();kind=r.index(4,1);a=r.index();b=r.index();
        require(a!=b);
        flags=r.index(31);
        breakForce=force(r);breakTorque=force(r);
        mass0=r.number(0,1e6f);mass1=r.number(0,1e6f);
        frame0=r.pose();frame1=r.pose();
        if(kind==Hinge){
            hinge=r.index(7);
            speed=r.number();torque=force(r);
            readTwist(r);
        }else if(kind==Spring){
            minimum=r.number(0);maximum=r.number(minimum);
            tolerance=r.number(0);stiffness=r.number(0);damping=r.number(0);
        }else if(kind==D6){
            projection=r.number(0);
            projectionAngle=r.number(0,PxPi);
            for(auto& mode:motions)mode=PxD6Motion::Enum(r.index(2));
            linear.value=r.number(1e-7f);parameters(r,linear);
            readTwist(r);
            swing.yAngle=r.number(1e-5f,PxPi-1e-5f);
            swing.zAngle=r.number(1e-5f,PxPi-1e-5f);
            parameters(r,swing);
            for(auto& drive:drives){
                const auto k=r.number(0),c=r.number(0),f=force(r);
                drive=PxD6JointDrive(k,c,f,r.index(1)!=0);
                require(drive.isValid());
            }
            target=r.pose();velocity=r.vector();spin=r.vector();
        }
        r.end();
    }
    Connection create(PxPhysics& sdk,PxRigidActor* owner,PxRigidActor* other) const {
        PxJoint* joint=nullptr;
        switch(kind) {
            case Fixed:joint=PxFixedJointCreate(sdk,owner,frame0,other,frame1);break;
            case Spring:joint=PxDistanceJointCreate(sdk,owner,frame0,other,frame1);break;
            case Hinge:joint=PxRevoluteJointCreate(sdk,owner,frame0,other,frame1);break;
            case D6:joint=PxD6JointCreate(sdk,owner,frame0,other,frame1);break;
        }
        checked(joint)->userData=handle(id);
        return {a,b,kind,Handle<PxJoint>(joint)};
    }
    void apply(PxJoint& j) const {
        j.setLocalPose(PxJointActorIndex::eACTOR0,frame0);
        j.setLocalPose(PxJointActorIndex::eACTOR1,frame1);
        j.setBreakForce(breakForce,breakTorque);
        j.setInvMassScale0(mass0);j.setInvInertiaScale0(mass0);
        j.setInvMassScale1(mass1);j.setInvInertiaScale1(mass1);
        PxConstraintFlags enabled=PxConstraintFlag::eDRIVE_LIMITS_ARE_FORCES;
        if(flags&1)enabled|=PxConstraintFlag::eCOLLISION_ENABLED;
        if(flags&2)enabled|=PxConstraintFlag::eDISABLE_PREPROCESSING;
        if(flags&4)enabled|=PxConstraintFlag::ePROJECTION;
        if(flags&8)enabled|=PxConstraintFlag::eENABLE_EXTENDED_LIMITS;
        if(flags&16)enabled|=PxConstraintFlag::eIMPROVED_SLERP;
        j.setConstraintFlags(enabled);
        if(kind==Hinge){
            auto& motor=static_cast<PxRevoluteJoint&>(j);
            PxRevoluteJointFlags on;
            if(hinge&1)on|=PxRevoluteJointFlag::eLIMIT_ENABLED;
            if(hinge&2)on|=PxRevoluteJointFlag::eDRIVE_ENABLED;
            if(hinge&4)on|=PxRevoluteJointFlag::eDRIVE_FREESPIN;
            motor.setLimit(twist);
            motor.setDriveVelocity(speed,false);
            motor.setDriveForceLimit(torque);
            motor.setRevoluteJointFlags(on);
        }else if(kind==Spring){
            auto& spring=static_cast<PxDistanceJoint&>(j);
            spring.setMinDistance(minimum);spring.setMaxDistance(maximum);
            spring.setTolerance(tolerance);
            spring.setStiffness(stiffness);spring.setDamping(damping);
            spring.setDistanceJointFlags(PxDistanceJointFlag::eMIN_DISTANCE_ENABLED|
                PxDistanceJointFlag::eMAX_DISTANCE_ENABLED|PxDistanceJointFlag::eSPRING_ENABLED);
        }else if(kind==D6){
            auto& d=static_cast<PxD6Joint&>(j);
            d.setProjectionLinearTolerance(projection);
            d.setProjectionAngularTolerance(projectionAngle);
            for(PxU32 i=0;i<6;i++){
                d.setMotion(PxD6Axis::Enum(i),motions[i]);
                d.setDrive(PxD6Drive::Enum(i),drives[i]);
            }
            d.setDistanceLimit(linear);d.setTwistLimit(twist);d.setSwingLimit(swing);
            d.setDrivePosition(target,false);
            d.setDriveVelocity(velocity,spin,false);
        }
    }
};
