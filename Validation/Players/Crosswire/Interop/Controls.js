function keys(frame){
        const result=[];
        if(frame>=12&&frame<45)result.push('right');
        if(frame>=39&&frame<76)result.push('up');
        if(frame>=89&&frame<111)result.push('left');
        if(frame>=111&&frame<125)result.push('down');
        if(frame===5||frame===24||frame===105)result.push('space');
        return result;
    }
