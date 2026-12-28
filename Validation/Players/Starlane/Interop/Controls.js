function keys(frame,trial){
        return trial&&trial.age>0&&trial.age<=245&&trial.firing?['left ctrl']:[];
    }
