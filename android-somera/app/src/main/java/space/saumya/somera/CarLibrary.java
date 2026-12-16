package space.saumya.somera;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.graphics.*;
import android.media.*;
import android.media.browse.MediaBrowser.MediaItem;
import android.media.session.*;
import android.net.Uri;
import android.os.*;
import android.service.media.MediaBrowserService;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import java.io.*;
import org.json.*;

public final class CarLibrary extends MediaBrowserService {
    private static final String GOOGLE = "f0fd6c5b410f25cb25c3b53346c8972fae30f8ee7411df910480ad6b2d60db83";
    static final String REFRESH = "somera.refresh";
    static final String MARK="somera.mark", STAR="somera.star", REPEAT="somera.repeat";
    static final String CHANNEL="somera.audio";
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService artWorker=Executors.newSingleThreadExecutor();
    Future<?> artJob;
    Shelf shelf;
    MediaSession session;
    MediaPlayer player;
    AudioManager audio;
    AudioFocusRequest focus;
    boolean ownsFocus, prepared, foreground, intended, alive, started;
    JSONObject current;
    long pending;
    int state=PlaybackState.STATE_NONE;
    String error="";
    Bitmap art;
    List<String> queue=new ArrayList<>();
    long revision;

    @Override public void onCreate() {
        super.onCreate();
        alive=true;
        shelf=new Shelf(this);
        audio=getSystemService(AudioManager.class);
        AudioAttributes attrs=attributes();
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attrs)
                .setOnAudioFocusChangeListener(change -> {
                    if(change==AudioManager.AUDIOFOCUS_LOSS || change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) pause();
                    else if(player!=null && prepared) {
                        float gain=change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK?.25f:1f;
                        player.setVolume(gain,gain);
                    }
                },main).build();
        session=new MediaSession(this,"Somera");
        session.setSessionActivity(openNotebook());
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS|MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){ allowed(()->resume()); }
            @Override public void onPlayFromMediaId(String id,Bundle extras){ allowed(()->select(id)); }
            @Override public void onPlayFromSearch(String q,Bundle extras){ allowed(()->search(q)); }
            @Override public void onPause(){ pause(); }
            @Override public void onStop(){ stopPlayback(); }
            @Override public void onSeekTo(long ms){ allowed(()->seek(ms)); }
            @Override public void onSkipToNext(){ allowed(()->step(1)); }
            @Override public void onSkipToPrevious(){ allowed(()->step(-1)); }
            @Override public void onSkipToQueueItem(long index){ allowed(()->{if(index>=0 && index<queue.size()) load(queue.get((int)index),0);}); }
            @Override public void onCustomAction(String action,Bundle args){allowed(()->custom(action));}
        },main);
        setSessionToken(session.getSessionToken());
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL,"Somera playback",NotificationManager.IMPORTANCE_LOW));
        IntentFilter filter=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if(Build.VERSION.SDK_INT>=33) registerReceiver(noisy,filter,Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy,filter);
        main.post(heartbeat);
    }
    private AudioAttributes attributes(){return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();}
    private final BroadcastReceiver noisy=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){pause();}
    };
    private final Runnable heartbeat=new Runnable(){
        @Override public void run(){
            if(!alive)return;
            if(current!=null) {
                if(!OwnerAccess.ready()) OwnerAccess.check(CarLibrary.this, ok->{ if(alive && !ok) lock(); });
                else if(prepared && intended) shelf.remember(id(),position());
            }
            main.postDelayed(this,5000);
        }
    };
    private void allowed(Runnable action){ OwnerAccess.check(this,ok->{if(!alive)return;if(ok) action.run();else lock();}); }
    private void lock(){
        stopPlayback();
        current=null; queue.clear(); art=null;
        session.setQueue(null); session.setMetadata(null); session.setActive(false);
        for(String group:Shelf.SHELVES) notifyChildrenChanged(group);
        notifyChildrenChanged(Shelf.ROOT);
    }
    private boolean trusted(String pkg,int uid){
        if(uid==android.os.Process.myUid()) return true;
        if(!"com.google.android.projection.gearhead".equals(pkg) && !"com.google.android.googlequicksearchbox".equals(pkg)) return false;
        try {
            byte[] cert=new byte[32];
            for(int i=0;i<cert.length;i++) cert[i]=(byte)Integer.parseInt(GOOGLE.substring(i*2,i*2+2),16);
            return getPackageManager().getPackageUid(pkg,0)==uid && getPackageManager().hasSigningCertificate(pkg,cert,PackageManager.CERT_INPUT_SHA256);
        } catch(PackageManager.NameNotFoundException e){return false;}
    }
    @Override public BrowserRoot onGetRoot(String pkg,int uid,Bundle hints){
        return OwnerAccess.enrolled(this) && trusted(pkg,uid) ? new BrowserRoot(Shelf.ROOT,null) : null;
    }
    private MediaDescription desc(String key,String title,String subtitle){
        return new MediaDescription.Builder().setMediaId(key).setTitle(title).setSubtitle(subtitle).build();
    }
    @Override public void onLoadChildren(String parent,Result<List<MediaItem>> result){
        result.detach();
        OwnerAccess.check(this,ok->{
            List<MediaItem> items=new ArrayList<>();
            if(alive && ok) {
                if(Shelf.ROOT.equals(parent)){
                    for(int i=0;i<Shelf.SHELVES.length;i++)items.add(new MediaItem(desc(Shelf.SHELVES[i],Shelf.LABELS[i],""),MediaItem.FLAG_BROWSABLE));
                }else if("moments".equals(parent)){
                    JSONArray marks=shelf.rows("marks");
                    for(int i=0;i<marks.length();i++){
                        JSONObject m=marks.optJSONObject(i),t=shelf.track(m.optString("id"));
                        if(t!=null)items.add(new MediaItem(desc(m.optString("key"),t.optString("title"),Shelf.clock(m.optLong("at"))+" · "+t.optString("artist")),MediaItem.FLAG_PLAYABLE));
                    }
                }else for(JSONObject t:shelf.list(parent)){
                    items.add(new MediaItem(desc(parent+"|"+t.optString("id"),t.optString("title"),t.optString("artist")),MediaItem.FLAG_PLAYABLE));
                }
            }
            result.sendResult(items);
        });
    }
    private void setQueue(List<JSONObject> tracks){
        queue=new ArrayList<>();
        List<MediaSession.QueueItem> entries=new ArrayList<>();
        for(JSONObject t:tracks){
            String key=t.optString("id");
            entries.add(new MediaSession.QueueItem(desc(key,t.optString("title"),t.optString("artist")),queue.size()));
            queue.add(key);
        }
        session.setQueue(entries);session.setQueueTitle("Somera");
    }
    private void select(String key){
        if(key==null)return;
        if(key.startsWith("m.")){
            JSONObject m=shelf.mark(key);
            if(m==null)return;
            setQueue(shelf.tracks());load(m.optString("id"),m.optLong("at"));return;
        }
        String[] parts=key.split("\\|",2);
        if(parts.length!=2)return;
        List<JSONObject> group=shelf.list(parts[0]);
        if(group.stream().noneMatch(t->parts[1].equals(t.optString("id"))))return;
        setQueue("continue".equals(parts[0])?shelf.tracks():group);
        load(parts[1],"continue".equals(parts[0])?shelf.position(parts[1]):0);
    }
    private void search(String raw){
        String q=raw==null?"":raw.trim().toLowerCase(Locale.ROOT);
        if(q.isEmpty()){resume();return;}
        List<JSONObject> matches=shelf.tracks();
        matches.removeIf(t->!Shelf.searchText(t).contains(q));
        if(matches.isEmpty()){fail("No matching track in your notebook");return;}
        setQueue(matches);load(queue.get(0),0);
    }
    private String id(){return current==null?"":current.optString("id");}
    private void resume(){
        if(current!=null && prepared){
            if(!getFocus())return;
            intended=true;
            try{player.start();state=PlaybackState.STATE_PLAYING;promote();publish();}catch(RuntimeException e){fail("Could not resume this track");}
            return;
        }
        if(current!=null && player!=null){intended=true;return;}
        String key=current==null?shelf.db.getString("current",""):id();
        if(shelf.track(key)==null){fail("Choose a track in All tracks");return;}
        if(!queue.contains(key))setQueue(shelf.tracks());
        load(key,shelf.position(key));
    }
    private void load(String key,long start){
        JSONObject row=shelf.track(key);
        if(row==null){fail("Track unavailable");return;}
        if(current!=null && prepared)shelf.remember(id(),position());
        releasePlayer();
        current=row;pending=Math.max(0,start);error="";art=null;
        state=PlaybackState.STATE_BUFFERING;intended=true;
        session.setActive(true);
        if(!getFocus())return;
        try{
            promote();publish();
            MediaPlayer next=new MediaPlayer();player=next;
            next.setAudioAttributes(attributes());
            next.setOnPreparedListener(mp->{
                if(mp!=player)return;
                if(!OwnerAccess.ready()){lock();return;}
                prepared=true;
                pending=Math.min(pending,Math.max(0,mp.getDuration()-1));
                if(pending>0)mp.seekTo(pending,MediaPlayer.SEEK_CLOSEST);
                if(intended){
                    if(!getFocus())return;
                    mp.start();state=PlaybackState.STATE_PLAYING;shelf.heard(id());
                }else state=PlaybackState.STATE_PAUSED;
                shelf.remember(id(),pending);publish();refresh();
            });
            next.setOnCompletionListener(mp->{if(mp==player && intended)allowed(()->{if(mp==player)complete();});});
            next.setOnSeekCompleteListener(mp->{if(mp==player && prepared){shelf.remember(id(),position());publish();}});
            next.setOnErrorListener((mp,what,extra)->{if(mp==player)fail("Track unavailable. Reimport the file or refresh Vault on your phone.");return true;});
            next.setDataSource(this,Uri.parse(row.getString("uri")));
            next.prepareAsync(); artwork(row,revision);
        }catch(Exception e){fail("Could not open this track");}
    }
    private void complete(){
        String repeat=shelf.db.getString("repeat","off");
        int i=queue.indexOf(id());
        if("one".equals(repeat))load(id(),0);
        else if(i>=0 && i+1<queue.size())load(queue.get(i+1),0);
        else if("all".equals(repeat)&&!queue.isEmpty())load(queue.get(0),0);
        else{pause();seek(0);}
    }
    private void step(int delta){
        if(current==null)return;
        int i=queue.indexOf(id());
        if(delta<0 && position()>3000){seek(0);return;}
        int n=i+delta;
        if(n>=0 && n<queue.size())load(queue.get(n),0);
        else if("all".equals(shelf.db.getString("repeat","off"))&&!queue.isEmpty())load(queue.get(Math.floorMod(n,queue.size())),0);
        else if(delta<0)seek(0);
        else pause();
    }
    private void custom(String action){
        if (REFRESH.equals(action)) { refresh(); return; }
        if(current==null)return;
        if(STAR.equals(action))shelf.toggle(id());
        else if(MARK.equals(action))shelf.mark(id(),position());
        else if(REPEAT.equals(action)){
            String old=shelf.db.getString("repeat","off");
            shelf.db.edit().putString("repeat","off".equals(old)?"one":"one".equals(old)?"all":"off").apply();
        }
        publish();refresh();
    }
    private void refresh(){for(String group:Shelf.SHELVES)notifyChildrenChanged(group);}
    private boolean getFocus(){
        if(ownsFocus)return true;
        ownsFocus=audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        if(!ownsFocus)fail("Audio focus unavailable");
        return ownsFocus;
    }
    private void dropFocus(){if(ownsFocus){ownsFocus=false;audio.abandonAudioFocusRequest(focus);}}
    private long position(){return prepared && player!=null ? player.getCurrentPosition():pending;}
    private long duration(){return prepared && player!=null ? player.getDuration():current==null?0:current.optLong("duration");}
    private void seek(long target){
        pending=Math.max(0,Math.min(target,duration()));
        if(prepared)player.seekTo(pending,MediaPlayer.SEEK_CLOSEST);
        shelf.remember(id(),pending);
    }
    private void pause(){
        if(current==null)return;
        intended=false;
        if(prepared && player.isPlaying())player.pause();
        shelf.remember(id(),position());state=PlaybackState.STATE_PAUSED;dropFocus();publish();demote();
    }
    private void fail(String reason){
        if(prepared) {
            try { shelf.remember(id(),position()); } catch (IllegalStateException ignored) {}
        }
        releasePlayer();dropFocus();intended=false;error=reason;state=PlaybackState.STATE_ERROR;publish();demote();
    }
    private void releasePlayer(){
        revision++;
        if(artJob!=null)artJob.cancel(true);
        if(player!=null){MediaPlayer old=player;player=null;old.release();}
        prepared=false;
    }
    private void stopPlayback(){
        if(current!=null && prepared)shelf.remember(id(),position());
        releasePlayer();dropFocus();intended=false;state=PlaybackState.STATE_STOPPED;publish();demote();
        getSystemService(NotificationManager.class).cancel(37);started=false;stopSelf();
    }
    private void promote(){
        if(!started){startForegroundService(new Intent(this,CarLibrary.class));started=true;}
        startForeground(37,notification());foreground=true;
    }
    private void demote(){if(foreground){stopForeground(STOP_FOREGROUND_DETACH);foreground=false;}}
    @Override public int onStartCommand(Intent i,int flags,int startId){return START_NOT_STICKY;}
    private PendingIntent openNotebook(){
        return PendingIntent.getActivity(this,0,new Intent(this,Notebook.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    public static final class TransportReceiver extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            MediaSession.Token token = intent.getParcelableExtra("session");
            if (token == null || intent.getAction() == null) return;
            MediaController.TransportControls controls = new MediaController(context, token).getTransportControls();
            switch (intent.getAction()) {
                case "previous": controls.skipToPrevious(); break;
                case "pause": controls.pause(); break;
                case "play": controls.play(); break;
                case "next": controls.skipToNext(); break;
            }
        }
    }
    private Notification.Action action(String id, String label, int icon) {
        Intent intent = new Intent(this, TransportReceiver.class).setAction(id).putExtra("session", session.getSessionToken());
        PendingIntent pendingAction = PendingIntent.getBroadcast(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, icon), label, pendingAction).build();
    }
    private Notification notification(){
        Notification.Builder b=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.mark)
            .setContentTitle(current==null?"Somera":current.optString("title")).setContentText(current==null?"":current.optString("artist"))
            .setContentIntent(openNotebook()).setOnlyAlertOnce(true).setOngoing(intended)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(action("previous", "Previous", android.R.drawable.ic_media_previous))
            .addAction(intended ? action("pause", "Pause", android.R.drawable.ic_media_pause) : action("play", "Play", android.R.drawable.ic_media_play))
            .addAction(action("next", "Next", android.R.drawable.ic_media_next))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        if(art!=null)b.setLargeIcon(art);
        if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }
    private void publish(){
        long actions=PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE|PlaybackState.ACTION_SEEK_TO
            |PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SKIP_TO_PREVIOUS|PlaybackState.ACTION_PLAY_FROM_MEDIA_ID
            |PlaybackState.ACTION_PLAY_FROM_SEARCH|PlaybackState.ACTION_SKIP_TO_QUEUE_ITEM|PlaybackState.ACTION_STOP;
        PlaybackState.Builder b=new PlaybackState.Builder().setActions(actions)
            .setState(state,position(),state==PlaybackState.STATE_PLAYING?1f:0f,SystemClock.elapsedRealtime())
            .setActiveQueueItemId(queue.indexOf(id()));
        if(current!=null && OwnerAccess.ready()){
            b.addCustomAction(MARK,"Save this moment",android.R.drawable.ic_menu_save)
             .addCustomAction(STAR,shelf.favorite(id())?"Remove favorite":"Favorite",shelf.favorite(id())?android.R.drawable.btn_star_big_on:android.R.drawable.btn_star_big_off)
             .addCustomAction(REPEAT,"Repeat: "+shelf.db.getString("repeat","off"),android.R.drawable.ic_menu_rotate);
            MediaMetadata.Builder metadata=new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_MEDIA_ID,id())
                .putString(MediaMetadata.METADATA_KEY_TITLE,current.optString("title")).putString(MediaMetadata.METADATA_KEY_ARTIST,current.optString("artist"))
                .putString(MediaMetadata.METADATA_KEY_ALBUM,current.optString("album")).putLong(MediaMetadata.METADATA_KEY_DURATION,duration());
            if(art!=null)metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,art);
            session.setMetadata(metadata.build());
        }
        if(state==PlaybackState.STATE_ERROR)b.setErrorMessage(error);
        session.setPlaybackState(b.build());
        if(foreground)startForeground(37,notification());
    }
    private void artwork(JSONObject track,long seq){
        artJob=artWorker.submit(()->{
            Bitmap bitmap=null;
            try{
                byte[] bytes;
                if(track.optString("id").startsWith("local:")){
                    MediaMetadataRetriever reader=new MediaMetadataRetriever();
                    try{reader.setDataSource(this,Uri.parse(track.getString("uri")));bytes=reader.getEmbeddedPicture();}
                    finally{reader.release();}
                }else{
                    String link=track.optString("art");
                    if(!link.startsWith("https://gatekeep.saumya.space/api/vault/artwork/"))return;
                    HttpsURLConnection conn=(HttpsURLConnection)new URL(link).openConnection();
                    conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(4000);conn.setReadTimeout(4000);
                    try(InputStream input=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                        byte[] buf=new byte[8192];int n;
                        while((n=input.read(buf))!=-1){if(out.size()+n>3*1024*1024 || Thread.interrupted())return;out.write(buf,0,n);}
                        bytes=out.toByteArray();
                    }finally{conn.disconnect();}
                }
                if(bytes==null || bytes.length>3*1024*1024)return;
                BitmapFactory.Options opt=new BitmapFactory.Options();opt.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(bytes,0,bytes.length,opt);
                opt.inSampleSize=1;while(Math.max(opt.outWidth,opt.outHeight)/opt.inSampleSize>512)opt.inSampleSize*=2;
                opt.inJustDecodeBounds=false;bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.length,opt);
            }catch(Exception ignored){}
            Bitmap result=bitmap;
            main.post(()->{if(alive && OwnerAccess.ready() && seq==revision && result!=null){art=result;publish();}});
        });
    }
    @Override public void onDestroy(){
        alive=false;main.removeCallbacksAndMessages(null);
        if(current!=null && prepared)shelf.remember(id(),position());
        releasePlayer();dropFocus();artWorker.shutdownNow();unregisterReceiver(noisy);session.release();
        stopForeground(STOP_FOREGROUND_REMOVE);getSystemService(NotificationManager.class).cancel(37);
        super.onDestroy();
    }
}
