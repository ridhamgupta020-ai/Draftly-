export const canAutosave=status=>status==='draft';

export class DebouncedSaveQueue {
  constructor(save,{delay=1500,onState=()=>{}}={}){
    this.save=save;this.delay=delay;this.onState=onState;this.revision=0;this.latest=null;this.timer=null;this.running=null;this.lastResult=undefined;
  }
  schedule(value){
    const revision=++this.revision;this.latest={value,revision};clearTimeout(this.timer);this.onState({status:'unsaved',revision});
    this.timer=setTimeout(()=>{this.flush().catch(()=>{})},this.delay);return revision;
  }
  saveNow(value){this.schedule(value);return this.flush()}
  async flush(){
    clearTimeout(this.timer);this.timer=null;
    if(this.running){try{await this.running}catch{}if(this.latest)return this.flush();return this.lastResult}
    if(!this.latest)return this.lastResult;
    const job=this.latest;this.latest=null;this.onState({status:'saving',revision:job.revision});
    const operation=Promise.resolve().then(()=>this.save(job.value));this.running=operation;
    let result;
    try{
      result=await operation;this.lastResult=result;
      this.onState({status:job.revision===this.revision?'saved':'unsaved',revision:job.revision,result});
    }catch(error){
      if(job.revision===this.revision){this.latest=job;this.onState({status:'failed',revision:job.revision,error})}
      else this.onState({status:'unsaved',revision:this.revision});
      throw error;
    }finally{this.running=null}
    if(this.latest&&this.latest.revision!==job.revision)return this.flush();
    return result;
  }
  cancel(){clearTimeout(this.timer);this.timer=null;this.latest=null;this.revision++}
}
