export const runWorker=(p,url,input)=>p.evaluate(({input,url})=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('solver-worker.js',url),{type:'module'});
    const timer=setTimeout(()=>{worker.terminate();reject(Error('solver timeout'))},input.res===4?1800000:300000);
    worker.onerror=e=>reject(Error(e.message));
    worker.onmessage=({data})=>{
      if(data.type==='progress'){
        if(input.res===4&&(data.step%1600===0||data.stage==='heat'))console.log('fine',JSON.stringify(data));
        return;
      }
      worker.terminate();clearTimeout(timer);
      if(data.type==='error')reject(Error(data.message));
      else if(data.type==='duct')resolve(data.gradient);
      else{
        const a=new Int16Array(data.data);
        let maxT=0;
        for(let i=8;i<data.meta.cells*9;i+=9)maxT=Math.max(maxT,a[i]);
        for(let i=data.meta.cells*9;i<a.length;i++)maxT=Math.max(maxT,a[i]);
        resolve({...data.meta,bytes:a.byteLength,maxT});
      }
    };
    worker.postMessage(input);
  }),{url,input});
