package space.saumya.somera;

import android.content.*;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.database.Cursor;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;

final class Shelf {
    static final String ROOT = "shelf";
    static final String[] SHELVES = {"continue","library","favorites","recent","moments"};
    static final String[] LABELS = {"Continue listening","All tracks","Favorites","Recently played","Saved moments"};
    private static final String SITE = "https://gatekeep.saumya.space";
    final Context context;
    final SharedPreferences db;
    Shelf(Context c) { context = c.getApplicationContext(); db = context.getSharedPreferences("notebook",0); }

    JSONArray rows(String key) {
        try { return new JSONArray(db.getString(key,"[]")); } catch (JSONException ignored) { return new JSONArray(); }
    }
    List<JSONObject> tracks() {
        List<JSONObject> result = new ArrayList<>();
        for (String key : new String[]{"local","vault"}) {
            JSONArray array = rows(key);
            for (int i=0; i<array.length(); i++) if (array.optJSONObject(i)!=null) result.add(array.optJSONObject(i));
        }
        return result;
    }
    JSONObject track(String id) {
        for (JSONObject row : tracks()) if (row.optString("id").equals(id)) return row;
        return null;
    }
    static String clock(long ms) { return String.format(Locale.ROOT,"%d:%02d",ms/60000,(ms/1000)%60); }
    boolean favorite(String id) { return db.getBoolean("star."+id,false); }
    void toggle(String id) { db.edit().putBoolean("star."+id,!favorite(id)).apply(); }
    void remember(String id, long ms) {
        if (id != null) db.edit().putString("current",id).putLong("at."+id,Math.max(0,ms)).apply();
    }
    long position(String id) { return db.getLong("at."+id,0); }
    void heard(String id) { db.edit().putLong("heard."+id,System.currentTimeMillis()).apply(); }
    void mark(String id, long ms) {
        try {
            JSONArray old = rows("marks"), next = new JSONArray();
            next.put(new JSONObject().put("key","m."+UUID.randomUUID()).put("id",id).put("at",ms));
            for (int i=0;i<old.length() && i<99;i++) next.put(old.get(i));
            db.edit().putString("marks",next.toString()).apply();
        } catch (JSONException ignored) {}
    }
    JSONObject mark(String key) {
        JSONArray a = rows("marks");
        for(int i=0;i<a.length();i++) if(key.equals(a.optJSONObject(i).optString("key"))) return a.optJSONObject(i);
        return null;
    }
    List<JSONObject> list(String group) {
        List<JSONObject> all = tracks();
        switch(group) {
            case "favorites": all.removeIf(t -> !favorite(t.optString("id"))); break;
            case "recent":
                all.removeIf(t -> !db.contains("heard."+t.optString("id")));
                all.sort((a,b)->Long.compare(db.getLong("heard."+b.optString("id"),0),db.getLong("heard."+a.optString("id"),0)));
                break;
            case "continue": all.removeIf(t -> !t.optString("id").equals(db.getString("current",""))); break;
            case "library": break;
            default: all.clear();
        }
        return all;
    }
    static String searchText(JSONObject t) {
        return (t.optString("title")+" "+t.optString("artist")+" "+t.optString("album")).toLowerCase(Locale.ROOT);
    }
    JSONObject readAudio(Uri uri) throws Exception {
        if (!"content".equals(uri.getScheme())) throw new IllegalArgumentException();
        String fileName="Untitled";
        try (Cursor cursor=context.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)) {
            if(cursor!=null && cursor.moveToFirst()) fileName=cursor.getString(0);
        }
        MediaMetadataRetriever reader=new MediaMetadataRetriever();
        try {
            reader.setDataSource(context,uri);
            String hasAudio=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO);
            if (!"yes".equalsIgnoreCase(hasAudio)) throw new IllegalArgumentException();
            String title=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
            String artist=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
            String album=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
            String ms=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            String id="local:"+UUID.nameUUIDFromBytes(uri.toString().getBytes(StandardCharsets.UTF_8));
            return new JSONObject().put("id",id).put("uri",uri.toString()).put("title",title==null?fileName:title)
                    .put("artist",artist==null?"On this device":artist).put("album",album==null?"":album).put("duration",Long.parseLong(ms));
        } finally {reader.release();}
    }
    void add(JSONObject t) {
        JSONArray a=rows("local");
        for(int i=0;i<a.length();i++) if(t.optString("id").equals(a.optJSONObject(i).optString("id"))) return;
        if(a.length()>=300) throw new IllegalStateException("Local library is full");
        db.edit().putString("local",a.put(t).toString()).apply();
    }
    void vault(JSONArray catalog) {
        JSONArray safe = new JSONArray();
        for(int i=0;i<catalog.length();i++) {
            JSONObject t = catalog.optJSONObject(i);
            if(t==null || !t.optString("id").matches("vault:[a-fA-F0-9-]{36}")) continue;
            String id=t.optString("id").substring(6);
            if(!t.optString("uri").startsWith("/api/vault/stream/"+id+"?")) continue;
            try {
                t.put("uri",SITE+t.getString("uri"));
                String art=t.optString("art");
                t.put("art", art.startsWith("/api/vault/artwork/"+id+"?") ? SITE+art : "");
                safe.put(t);
            } catch(JSONException ignored) {}
        }
        db.edit().putString("vault",safe.toString()).apply();
    }
    void clear() {
        for(JSONObject t : list("library")) {
            Uri u=Uri.parse(t.optString("uri"));
            if("content".equals(u.getScheme())) {
                try { context.getContentResolver().releasePersistableUriPermission(u,Intent.FLAG_GRANT_READ_URI_PERMISSION); }
                catch(SecurityException ignored) {}
            }
        }
        db.edit().clear().apply();
    }
}
