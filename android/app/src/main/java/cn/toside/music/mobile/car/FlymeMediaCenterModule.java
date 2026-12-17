package cn.toside.music.mobile.car;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.ReadableType;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import java.util.ArrayList;
import java.util.List;

/**
 * LX Music 自己的 RN 层与车机媒体中心之间的桥。
 *
 * 播放状态、曲目、封面、歌词由落雪的播放事件直接送进来，不经过 MediaSession，
 * 也不再需要外部车机助手进程。
 */
public class FlymeMediaCenterModule extends ReactContextBaseJavaModule {

    public static final String EVENT_ACTION = "FlymeMediaCenterAction";
    private static volatile FlymeMediaCenterModule instance;
    /** 冷启动时车机可能先发恢复广播、RN 桥后就绪，先把播放意图存下来。 */
    private static volatile boolean pendingPlay;
    private final ReactApplicationContext reactContext;

    public FlymeMediaCenterModule(ReactApplicationContext ctx) {
        super(ctx);
        reactContext = ctx;
        instance = this;
    }

    @NonNull
    @Override
    public String getName() {
        return "FlymeMediaCenter";
    }

    /** 车机恢复音源：桥已就绪就直接发，否则等 init 时补发。 */
    public static void requestPlayOnReady() {
        pendingPlay = true;
        emit("play");
    }

    /** 由 NativeMusicClient 在 Binder 线程调用（媒体中心下发控制动作）。 */
    public static void emit(String action) {
        emitAction(action, null, -1, null, -1L);
    }

    public static void emitCollect(boolean collect, String uuid) {
        emitAction(collect ? "collect" : "uncollect", uuid, -1, null, -1L);
    }

    public static void emitPlayIndex(int index) {
        emitAction("playIndex", null, index, null, -1L);
    }

    public static void emitPlayById(String id) {
        emitAction("playById", null, -1, id, -1L);
    }

    public static void emitSeek(long positionMs) {
        emitAction("seek", null, -1, null, positionMs);
    }

    private static void emitAction(String action, String uuid, int index, String id, long positionMs) {
        FlymeMediaCenterModule m = instance;
        if (m == null) {
            ProxyConfig.log("[bridge] 控制动作 " + action + " 到达时 RN 桥尚未就绪");
            return;
        }
        WritableMap params = Arguments.createMap();
        params.putString("action", action);
        if (uuid != null) params.putString("uuid", uuid);
        if (id != null) params.putString("id", id);
        if (index >= 0) params.putInt("index", index);
        if (positionMs >= 0L) params.putDouble("position", (double) positionMs);
        try {
            m.reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                    .emit(EVENT_ACTION, params);
        } catch (Throwable t) {
            ProxyConfig.log("[bridge] 控制事件发送失败: " + t);
        }
    }

    private static String str(ReadableMap m, String key) {
        return m.hasKey(key) && !m.isNull(key) && m.getString(key) != null
                ? m.getString(key) : "";
    }

    private static double dbl(ReadableMap m, String key) {
        if (!m.hasKey(key) || m.isNull(key)) return 0d;
        try {
            ReadableType type = m.getType(key);
            if (type == ReadableType.Number) return m.getDouble(key);
            if (type == ReadableType.String) return parseDuration(m.getString(key));
        } catch (Throwable ignored) {
        }
        return 0d;
    }

    /** 兼容 "04:57"、""、数字字符串等不同来源的时长格式。 */
    private static double parseDuration(String s) {
        if (s == null || s.length() == 0) return 0d;
        try {
            if (s.contains(":")) {
                String[] parts = s.split(":");
                if (parts.length == 2) {
                    return Double.parseDouble(parts[0]) * 60d + Double.parseDouble(parts[1]);
                }
                if (parts.length == 3) {
                    return Double.parseDouble(parts[0]) * 3600d
                            + Double.parseDouble(parts[1]) * 60d
                            + Double.parseDouble(parts[2]);
                }
            }
            return Double.parseDouble(s);
        } catch (Throwable ignored) {
            return 0d;
        }
    }

    private static Uri uri(String s) {
        if (s == null || s.length() == 0) return null;
        try {
            return Uri.parse(s);
        } catch (Throwable t) {
            return null;
        }
    }

    private static List<NativeMedia.Item> readPlaylist(ReadableArray arr) {
        List<NativeMedia.Item> out = new ArrayList<NativeMedia.Item>();
        if (arr == null) return out;
        for (int i = 0; i < arr.size(); i++) {
            ReadableMap m = arr.getMap(i);
            if (m == null) continue;
            NativeMedia.Item it = new NativeMedia.Item();
            String id = str(m, "id");
            it.uuid = id;
            it.mediaId = id;
            it.title = str(m, "name");
            it.artist = str(m, "singer");
            it.album = str(m, "album");
            it.duration = (long) (dbl(m, "interval") * 1000d);
            it.positionInQueue = i;
            it.sourceType = ProxyConfig.SOURCE_ONLINE;
            it.playingMediaListId = NativeUplink.LIST_ID;
            it.playingMediaListType = ProxyConfig.SOURCE_ONLINE;
            it.artWork = uri(str(m, "pic"));
            it.categoryStr = "";
            it.subCategoryStr = "";
            it.mediaCp = "";
            it.targetType = "";
            it.supportCollect = 1;
            it.collected = 0;
            out.add(it);
        }
        return out;
    }

    @ReactMethod
    public void init() {
        MediaCenterBridge.init(reactContext);
        if (pendingPlay) {
            pendingPlay = false;
            // JS 侧刚挂载，等监听器注册完再派发，避免动作丢失。
            new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
                @Override
                public void run() {
                    emit("play");
                }
            }, 1500L);
        }
    }

    /** 播放状态、曲目、封面、歌词一次性更新。 */
    @ReactMethod
    public void updateState(ReadableMap state) {
        String newMediaId = str(state, "mediaId");
        if (!newMediaId.equals(NowPlaying.mediaId)) {
            MediaCenterBridge.clearSeekGuard();
        }
        NowPlaying.title = str(state, "title");
        NowPlaying.artist = str(state, "artist");
        NowPlaying.album = str(state, "album");
        NowPlaying.artwork = str(state, "artwork");
        NowPlaying.durationMs = (long) dbl(state, "duration");
        NowPlaying.playing = state.hasKey("playing") && !state.isNull("playing")
                && state.getBoolean("playing");
        long pos = Math.max(0L, (long) dbl(state, "position"));
        if (!MediaCenterBridge.shouldIgnoreStaleProgress(pos)) {
            NowPlaying.positionMs = pos;
            MediaCenterBridge.onPositionAnchor(pos, 1f);
        }
        NowPlaying.mediaId = newMediaId;
        NowPlaying.collected = state.hasKey("collected") && !state.isNull("collected")
                && state.getBoolean("collected");
        NowPlaying.supportCollect = !state.hasKey("supportCollect") || state.isNull("supportCollect")
                || state.getBoolean("supportCollect");
        NowPlaying.positionInQueue = state.hasKey("positionInQueue") && !state.isNull("positionInQueue")
                ? state.getInt("positionInQueue") : 0;
        if (state.hasKey("playlist") && !state.isNull("playlist")) {
            NowPlaying.playlist = readPlaylist(state.getArray("playlist"));
        }
        ProxyConfig.log("[state] playlist=" + NowPlaying.playlist.size()
                + " collected=" + NowPlaying.collected
                + " index=" + NowPlaying.positionInQueue);
        if (state.hasKey("lyric")) NowPlaying.lyric = str(state, "lyric");
        if (state.hasKey("lyricLine")) NowPlaying.lyricLine = str(state, "lyricLine");
        MediaCenterBridge.pushState();
    }

    @ReactMethod
    public void updateLyric(String lyric) {
        NowPlaying.lyric = lyric;
        MediaCenterBridge.pushLyric();
    }

    /** HUD 单行歌词：车机通过 I_GET_CURRENT_LYRIC_SENTENCE 主动 pull。 */
    @ReactMethod
    public void updateLyricLine(String line) {
        NowPlaying.lyricLine = line == null ? "" : line;
    }

    @ReactMethod
    public void updateProgress(double positionMs) {
        long pos = Math.max(0L, (long) positionMs);
        if (MediaCenterBridge.shouldIgnoreStaleProgress(pos)) return;
        NowPlaying.positionMs = pos;
        MediaCenterBridge.onPositionAnchor(pos, 1f);
    }

    @ReactMethod
    public void addListener(String eventName) {
    }

    @ReactMethod
    public void removeListeners(Integer count) {
    }
}
