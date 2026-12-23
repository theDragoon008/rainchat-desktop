// Rain Chat Desktop, GPL-3.0-only. Single input device, Float32 at 48 kHz.
#import <Foundation/Foundation.h>
#include <dispatch/dispatch.h>
#import <CoreAudio/CoreAudio.h>
#include <stdatomic.h>
#include <signal.h>
#include <unistd.h>

static UInt32 readUInt(AudioObjectID idNum, UInt32 key, UInt32 scope) {
  AudioObjectPropertyAddress a={key,scope,0};
  UInt32 v=0,n=sizeof v;
  return AudioObjectGetPropertyData(idNum,&a,0,NULL,&n,&v) ? 0 : v;
}
static double rate(AudioDeviceID dev) {
  AudioObjectPropertyAddress a={kAudioDevicePropertyNominalSampleRate,kAudioObjectPropertyScopeGlobal,0};
  Float64 r=0; UInt32 n=sizeof r;
  return AudioObjectGetPropertyData(dev,&a,0,NULL,&n,&r) ? 0 : r;
}
static UInt32 channels(AudioDeviceID dev) {
  AudioObjectPropertyAddress a={kAudioDevicePropertyStreamConfiguration,kAudioDevicePropertyScopeInput,0};
  UInt32 n=0,count=0;
  if(AudioObjectGetPropertyDataSize(dev,&a,0,NULL,&n)||!n) return 0;
  AudioBufferList *list=calloc(1,n);
  if(list && !AudioObjectGetPropertyData(dev,&a,0,NULL,&n,list))
    for(UInt32 i=0;i<list->mNumberBuffers;i++) count+=list->mBuffers[i].mNumberChannels;
  free(list);
  return count;
}
static UInt32 block(AudioDeviceID dev) {
  return readUInt(dev,kAudioDevicePropertyBufferFrameSize,kAudioObjectPropertyScopeGlobal);
}
static NSArray *devices(void) {
  NSMutableArray *result=[NSMutableArray array];
  AudioObjectPropertyAddress a={kAudioHardwarePropertyDevices,kAudioObjectPropertyScopeGlobal,0};
  UInt32 n=0;
  if(AudioObjectGetPropertyDataSize(kAudioObjectSystemObject,&a,0,NULL,&n)||!n) return result;
  AudioDeviceID *ids=calloc(1,n);
  if(ids && !AudioObjectGetPropertyData(kAudioObjectSystemObject,&a,0,NULL,&n,ids)){
    a.mSelector=kAudioObjectPropertyName;
    for(UInt32 i=0;i<n/sizeof(*ids);i++){
      UInt32 count=channels(ids[i]),size=sizeof(CFStringRef);
      CFStringRef name=NULL;
      if(!count || AudioObjectGetPropertyData(ids[i],&a,0,NULL,&size,&name)||!name) continue;
      [result addObject:@{@"name":CFBridgingRelease(name),@"index":@(ids[i]),@"maxInputChannels":@(MIN(count,32)),@"maxOutputChannels":@0,@"rate":@(rate(ids[i])),@"block":@(block(ids[i]))}];
    }
  }
  free(ids);
  return result;
}

#define SLOTS 8
static float audio[SLOTS][1024*2];
static _Atomic unsigned written, consumed, failed, drops;
static UInt32 frames, first, width;
static dispatch_semaphore_t ready;
static volatile sig_atomic_t exiting;
static void finish(int s){exiting=1;}
static OSStatus capture(AudioDeviceID d,const AudioTimeStamp *now,const AudioBufferList *in,
 const AudioTimeStamp *when,AudioBufferList *out,const AudioTimeStamp *outTime,void *ctx){
  unsigned w=atomic_load(&written);
  if(w-atomic_load(&consumed)>=SLOTS){ atomic_fetch_add(&drops,1);return noErr; }
  UInt32 next=0,copied=0;
  for(UInt32 i=0;in && i<in->mNumberBuffers;i++){
    const AudioBuffer *b=&in->mBuffers[i];
    UInt32 stride=b->mNumberChannels;
    for(UInt32 j=0;j<stride;j++,next++){
      if(next<first || next>=first+width) continue;
      if(!b->mData || b->mDataByteSize!=frames*stride*sizeof(float)) goto bad;
      for(UInt32 f=0;f<frames;f++)
        audio[w%SLOTS][copied*frames+f]=((const float*)b->mData)[f*stride+j];
      copied++;
    }
  }
  if(copied!=width) goto bad;
  atomic_store(&written,w+1);
  dispatch_semaphore_signal(ready);
  return noErr;
bad:
  atomic_store(&failed,1);
  dispatch_semaphore_signal(ready);
  return noErr;
}
static int run(int argc,char **argv){
  if(argc==1){
    NSData *json=[NSJSONSerialization dataWithJSONObject:devices() options:0 error:nil];
    return fwrite(json.bytes,1,json.length,stdout)==json.length?0:1;
  }
  if(argc!=5) return 2;
  AudioDeviceID dev=atoi(argv[1]);
  frames=atoi(argv[2]); first=atoi(argv[3]); width=atoi(argv[4]);
  if(!width||width>2||first>31||first+width>channels(dev)||frames<64||frames>1024||rate(dev)!=48000) return 3;
  signal(SIGTERM,finish); signal(SIGINT,finish); signal(SIGPIPE,SIG_IGN);
  AudioObjectPropertyAddress a={kAudioDevicePropertyBufferFrameSize,kAudioObjectPropertyScopeGlobal,0};
  UInt32 original=block(dev);
  if(!original) return 4;
  if(original!=frames && AudioObjectSetPropertyData(dev,&a,0,NULL,sizeof frames,&frames)) return 4;
  for(int i=0;i<40 && block(dev)!=frames;i++) usleep(10000);
  ready=dispatch_semaphore_create(0);
  AudioDeviceIOProcID proc=NULL;
  int result=4;
  if(block(dev)==frames && !AudioDeviceCreateIOProcID(dev,capture,NULL,&proc)){
    result=5;
    if(!AudioDeviceStart(dev,proc)){
      result=0;
      unsigned checks=0;
      while(!exiting && !atomic_load(&failed)){
        if(dispatch_semaphore_wait(ready,dispatch_time(DISPATCH_TIME_NOW,200*NSEC_PER_MSEC))) continue;
        unsigned r=atomic_load(&consumed);
        if(r==atomic_load(&written)) continue;
        if(checks++%(48000/frames)==0 && (rate(dev)!=48000||block(dev)!=frames)){result=4;break;}
        UInt32 lost=atomic_load(&drops);
        size_t samples=width*frames;
        if(fwrite(&lost,4,1,stdout)!=1 || fwrite(audio[r%SLOTS],4,samples,stdout)!=samples || fflush(stdout)) break;
        atomic_store(&consumed,r+1);
      }
      AudioDeviceStop(dev,proc);
      if(atomic_load(&failed)) result=6;
    }
    AudioDeviceDestroyIOProcID(dev,proc);
  }
  if(original!=frames && block(dev)==frames) AudioObjectSetPropertyData(dev,&a,0,NULL,sizeof original,&original);
  return result;
}
int main(int argc,char **argv){ @autoreleasepool { return run(argc,argv); } }
