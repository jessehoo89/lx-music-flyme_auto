package cn.toside.music.mobile.utils;

import android.graphics.Bitmap;
import android.util.Base64;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 车机热点内的临时导入服务。
 * 手机扫码打开本地页面，把自定义源地址或 .js 文件提交给车机导入。
 */
public class LocalImportServerModule extends ReactContextBaseJavaModule {
  private static final String EVENT_NAME = "localImportScript";
  private static final int MAX_BODY_SIZE = 12 * 1024 * 1024;

  private final ReactApplicationContext reactContext;
  private final AtomicBoolean running = new AtomicBoolean(false);

  private ServerSocket serverSocket;
  private Thread acceptThread;
  private String token = "";

  LocalImportServerModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
  }

  @Override
  public String getName() {
    return "LocalImportServer";
  }

  @ReactMethod
  public void addListener(String eventName) {
    // NativeEventEmitter 需要这两个方法，实际事件通过 RCTDeviceEventEmitter 发出。
  }

  @ReactMethod
  public void removeListeners(Integer count) {
  }

  @ReactMethod
  public void start(int preferredPort, String token, Promise promise) {
    stopInternal();
    this.token = token == null ? "" : token;
    try {
      ServerSocket socket = bindServer(preferredPort);
      serverSocket = socket;
      running.set(true);
      acceptThread = new Thread(this::acceptLoop, "lx-local-import-server");
      acceptThread.start();

      String ip = findHotspotAddress();
      String url = ip == null ? "" : "http://" + ip + ":" + socket.getLocalPort() + "/?t=" + this.token;
      WritableMap result = Arguments.createMap();
      result.putInt("port", socket.getLocalPort());
      result.putString("ip", ip);
      result.putString("url", url);
      promise.resolve(result);
    } catch (Exception e) {
      stopInternal();
      promise.reject("start_failed", e.getMessage(), e);
    }
  }

  @ReactMethod
  public void stop(Promise promise) {
    stopInternal();
    promise.resolve(null);
  }

  @ReactMethod
  public void generateQr(String text, int size, Promise promise) {
    new Thread(() -> {
      try {
        int qrSize = Math.max(120, Math.min(size > 0 ? size : 240, 1024));
        Map<EncodeHintType, Object> hints = new HashMap<>();
        hints.put(EncodeHintType.CHARACTER_SET, "UTF-8");
        hints.put(EncodeHintType.MARGIN, 1);
        BitMatrix matrix = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, qrSize, qrSize, hints);
        Bitmap bitmap = Bitmap.createBitmap(qrSize, qrSize, Bitmap.Config.ARGB_8888);
        for (int y = 0; y < qrSize; y++) {
          for (int x = 0; x < qrSize; x++) {
            bitmap.setPixel(x, y, matrix.get(x, y) ? 0xFF000000 : 0xFFFFFFFF);
          }
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out);
        bitmap.recycle();
        String data = "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        promise.resolve(data);
      } catch (Exception e) {
        promise.reject("qr_failed", e.getMessage(), e);
      }
    }, "lx-local-import-qr").start();
  }

  private ServerSocket bindServer(int preferredPort) throws IOException {
    if (preferredPort <= 0) {
      ServerSocket socket = new ServerSocket();
      socket.setReuseAddress(true);
      socket.bind(new InetSocketAddress("0.0.0.0", 0));
      return socket;
    }
    IOException lastError = null;
    for (int port = preferredPort; port < preferredPort + 20; port++) {
      ServerSocket socket = null;
      try {
        socket = new ServerSocket();
        socket.setReuseAddress(true);
        socket.bind(new InetSocketAddress("0.0.0.0", port));
        return socket;
      } catch (IOException e) {
        lastError = e;
        if (socket != null) {
          try {
            socket.close();
          } catch (IOException ignored) {
          }
        }
      }
    }
    throw lastError == null ? new IOException("no available port") : lastError;
  }

  private void stopInternal() {
    running.set(false);
    if (serverSocket != null) {
      try {
        serverSocket.close();
      } catch (IOException ignored) {
      }
      serverSocket = null;
    }
    if (acceptThread != null) {
      acceptThread.interrupt();
      acceptThread = null;
    }
  }

  private void acceptLoop() {
    while (running.get()) {
      try {
        Socket client = serverSocket.accept();
        new Thread(() -> handleClient(client), "lx-local-import-client").start();
      } catch (IOException e) {
        if (running.get()) {
          // 服务仍在运行但 accept 失败，稍后重试。
          try {
            Thread.sleep(100);
          } catch (InterruptedException ignored) {
            return;
          }
        }
      }
    }
  }

  private void handleClient(Socket client) {
    try (Socket socket = client) {
      socket.setSoTimeout(15000);
      InputStream input = socket.getInputStream();
      String head = new String(readHead(input), StandardCharsets.UTF_8);
      String[] lines = head.split("\r\n");
      String[] requestLine = lines.length > 0 ? lines[0].split(" ") : new String[0];
      if (requestLine.length < 2) {
        respond(socket, 400, "text/plain; charset=utf-8", "Bad Request");
        return;
      }
      String method = requestLine[0].toUpperCase(Locale.ROOT);
      String target = requestLine[1];
      String path = target;
      String query = "";
      int q = target.indexOf('?');
      if (q >= 0) {
        path = target.substring(0, q);
        query = target.substring(q + 1);
      }
      Map<String, String> headers = new HashMap<>();
      for (int i = 1; i < lines.length; i++) {
        int colon = lines[i].indexOf(':');
        if (colon > 0) {
          headers.put(lines[i].substring(0, colon).trim().toLowerCase(Locale.ROOT), lines[i].substring(colon + 1).trim());
        }
      }
      int contentLength = 0;
      String contentLengthHeader = headers.get("content-length");
      if (contentLengthHeader != null) {
        try {
          contentLength = Integer.parseInt(contentLengthHeader.trim());
        } catch (NumberFormatException ignored) {
          contentLength = -1;
        }
      }
      if (contentLength < 0 || contentLength > MAX_BODY_SIZE) {
        respond(socket, 413, "text/plain; charset=utf-8", "Payload Too Large");
        return;
      }
      byte[] body = contentLength > 0 ? readExactly(input, contentLength) : new byte[0];
      if (!token.isEmpty() && !token.equals(queryParam(query, "t"))) {
        respond(socket, 403, "text/plain; charset=utf-8", "Forbidden");
        return;
      }
      if ("GET".equals(method) && ("/".equals(path) || "/index.html".equals(path))) {
        respond(socket, 200, "text/html; charset=utf-8", buildPage(token));
      } else if ("GET".equals(method) && "/ping".equals(path)) {
        respond(socket, 200, "text/plain; charset=utf-8", "ok");
      } else if ("POST".equals(method) && "/import-url".equals(path)) {
        handleImportUrl(socket, body);
      } else if ("POST".equals(method) && "/import-file".equals(path)) {
        handleImportFile(socket, headers.get("content-type"), body);
      } else {
        respond(socket, 404, "text/plain; charset=utf-8", "Not Found");
      }
    } catch (Exception e) {
      // 单次请求失败不影响服务继续运行。
    }
  }

  private void handleImportUrl(Socket socket, byte[] body) throws IOException {
    String form = new String(body, StandardCharsets.UTF_8);
    String url = queryParam(form, "url");
    if (url == null || !(url.startsWith("http://") || url.startsWith("https://")) || url.length() > 4096) {
      respond(socket, 400, "text/html; charset=utf-8", buildResultPage(token, "链接无效，请返回重试"));
      return;
    }
    emitScript("url", url, "");
    respond(socket, 200, "text/html; charset=utf-8", buildResultPage(token, "已提交，请回到车机查看导入结果"));
  }

  private void handleImportFile(Socket socket, String contentType, byte[] body) throws IOException {
    if (contentType == null || !contentType.toLowerCase(Locale.ROOT).startsWith("multipart/form-data")) {
      respond(socket, 400, "text/html; charset=utf-8", buildResultPage(token, "请求格式无效"));
      return;
    }
    int boundaryIndex = contentType.toLowerCase(Locale.ROOT).indexOf("boundary=");
    if (boundaryIndex < 0) {
      respond(socket, 400, "text/html; charset=utf-8", buildResultPage(token, "请求格式无效"));
      return;
    }
    String boundary = contentType.substring(boundaryIndex + 9).trim();
    if (boundary.startsWith("\"") && boundary.endsWith("\"") && boundary.length() > 1) {
      boundary = boundary.substring(1, boundary.length() - 1);
    }
    String text = new String(body, StandardCharsets.ISO_8859_1);
    String marker = "--" + boundary;
    int partStart = text.indexOf(marker);
    while (partStart >= 0) {
      int headerStart = partStart + marker.length();
      if (text.startsWith("\r\n", headerStart)) headerStart += 2;
      int headerEnd = text.indexOf("\r\n\r\n", headerStart);
      if (headerEnd < 0) break;
      int dataStart = headerEnd + 4;
      int nextPart = text.indexOf("\r\n" + marker, dataStart);
      if (nextPart < 0) break;
      String partHeader = text.substring(headerStart, headerEnd);
      if (partHeader.contains("name=\"file\"")) {
        int dataEnd = nextPart;
        if (dataEnd > dataStart && text.charAt(dataEnd - 1) == '\n') dataEnd--;
        if (dataEnd > dataStart && text.charAt(dataEnd - 1) == '\r') dataEnd--;
        byte[] fileBytes = Arrays.copyOfRange(body, dataStart, dataEnd);
        if (fileBytes.length == 0 || fileBytes.length > MAX_BODY_SIZE) {
          respond(socket, 400, "text/html; charset=utf-8", buildResultPage(token, "文件为空或过大"));
          return;
        }
        String script = new String(fileBytes, StandardCharsets.UTF_8);
        String filename = "";
        int nameIndex = partHeader.indexOf("filename=\"");
        if (nameIndex >= 0) {
          int nameEnd = partHeader.indexOf('"', nameIndex + 10);
          if (nameEnd > nameIndex) filename = partHeader.substring(nameIndex + 10, nameEnd);
        }
        emitScript("script", script, filename);
        respond(socket, 200, "text/html; charset=utf-8", buildResultPage(token, "已提交，请回到车机查看导入结果"));
        return;
      }
      partStart = nextPart + 2;
    }
    respond(socket, 400, "text/html; charset=utf-8", buildResultPage(token, "未找到上传文件"));
  }

  private void emitScript(String type, String value, String name) {
    try {
      WritableMap event = Arguments.createMap();
      event.putString("type", type);
      event.putString("value", value);
      event.putString("name", name);
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
        .emit(EVENT_NAME, event);
    } catch (Exception ignored) {
    }
  }

  private String findHotspotAddress() {
    String fallback = null;
    try {
      Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
      while (interfaces != null && interfaces.hasMoreElements()) {
        NetworkInterface network = interfaces.nextElement();
        if (!network.isUp() || network.isLoopback()) continue;
        String name = network.getName().toLowerCase(Locale.ROOT);
        if (name.startsWith("tun") || name.startsWith("rmnet") || name.startsWith("dummy") || name.startsWith("p2p")) continue;
        for (InterfaceAddress interfaceAddress : network.getInterfaceAddresses()) {
          InetAddress address = interfaceAddress.getAddress();
          if (!(address instanceof Inet4Address) || address.isLoopbackAddress()) continue;
          String ip = address.getHostAddress();
          if (name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("swlan")) return ip;
          if (fallback == null) fallback = ip;
        }
      }
    } catch (Exception ignored) {
    }
    return fallback;
  }

  private static byte[] readHead(InputStream input) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    int matched = 0;
    int value;
    while ((value = input.read()) != -1) {
      out.write(value);
      switch (matched) {
        case 0:
          matched = value == '\r' ? 1 : 0;
          break;
        case 1:
          matched = value == '\n' ? 2 : value == '\r' ? 1 : 0;
          break;
        case 2:
          matched = value == '\r' ? 3 : 0;
          break;
        case 3:
          matched = value == '\n' ? 4 : value == '\r' ? 1 : 0;
          break;
        default:
          break;
      }
      if (matched == 4) return out.toByteArray();
      if (out.size() > 64 * 1024) throw new IOException("header too large");
    }
    throw new IOException("connection closed");
  }

  private static byte[] readExactly(InputStream input, int length) throws IOException {
    byte[] data = new byte[length];
    int offset = 0;
    while (offset < length) {
      int read = input.read(data, offset, length - offset);
      if (read < 0) throw new IOException("unexpected end of request");
      offset += read;
    }
    return data;
  }

  private static String queryParam(String query, String key) {
    if (query == null || query.isEmpty()) return null;
    for (String pair : query.split("&")) {
      int eq = pair.indexOf('=');
      String k = eq >= 0 ? pair.substring(0, eq) : pair;
      if (!key.equals(k)) continue;
      try {
        return URLDecoder.decode(eq >= 0 ? pair.substring(eq + 1) : "", "UTF-8");
      } catch (Exception ignored) {
        return null;
      }
    }
    return null;
  }

  private static void respond(Socket socket, int status, String contentType, String body) throws IOException {
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    String reason = status == 200 ? "OK" : status == 400 ? "Bad Request" : status == 403 ? "Forbidden" : status == 404 ? "Not Found" : "Error";
    OutputStream out = socket.getOutputStream();
    String header = "HTTP/1.1 " + status + " " + reason + "\r\n"
      + "Content-Type: " + contentType + "\r\n"
      + "Content-Length: " + bytes.length + "\r\n"
      + "Cache-Control: no-store\r\n"
      + "Connection: close\r\n\r\n";
    out.write(header.getBytes(StandardCharsets.UTF_8));
    out.write(bytes);
    out.flush();
  }

  private static String buildPage(String token) {
    String t = token == null ? "" : token;
    return "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">"
      + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,maximum-scale=1\">"
      + "<title>LX Music 车机版</title><style>"
      + "*{box-sizing:border-box}body{margin:0;background:#f4f5f7;color:#1f2329;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}"
      + ".wrap{max-width:520px;margin:0 auto;padding:24px 18px 48px}h1{font-size:22px;margin:8px 0 4px}"
      + ".sub{color:#646a73;font-size:14px;line-height:1.6;margin-bottom:22px}"
      + ".card{background:#fff;border-radius:12px;padding:18px;margin-bottom:16px;box-shadow:0 1px 3px rgba(0,0,0,.06)}"
      + "h2{font-size:16px;margin:0 0 12px}label{display:block;font-size:13px;color:#646a73;margin-bottom:8px}"
      + "input[type=url],input[type=file]{width:100%;padding:12px;border:1px solid #d0d3d6;border-radius:8px;font-size:15px;background:#fafbfc;margin-bottom:12px}"
      + "button{width:100%;padding:13px;border:0;border-radius:8px;background:#3a7afe;color:#fff;font-size:16px;font-weight:600}"
      + "button:active{opacity:.8}.note{color:#8a9099;font-size:12px;line-height:1.6;margin-top:4px}"
      + ".ok{color:#1f9d55;font-weight:600}.err{color:#d93026;font-weight:600}"
      + "</style></head><body><div class=\"wrap\"><h1>LX Music 车机版</h1>"
      + "<div class=\"sub\">把自定义源提交到车机。提交后回到车机，导入结果会显示在屏幕上。</div>"
      + "<div class=\"card\"><h2>通过链接导入</h2><form method=\"post\" action=\"/import-url?t=" + t + "\">"
      + "<label for=\"url\">自定义源 .js 地址</label>"
      + "<input id=\"url\" name=\"url\" type=\"url\" inputmode=\"url\" placeholder=\"https://example.com/source.js\" required>"
      + "<button type=\"submit\">导入链接</button></form>"
      + "<div class=\"note\">支持 http/https 直链，内容需为 LX Music 自定义源脚本。</div></div>"
      + "<div class=\"card\"><h2>上传文件</h2><form method=\"post\" action=\"/import-file?t=" + t + "\" enctype=\"multipart/form-data\">"
      + "<label for=\"file\">选择 .js 文件</label>"
      + "<input id=\"file\" name=\"file\" type=\"file\" accept=\".js,text/javascript,application/javascript\" required>"
      + "<button type=\"submit\">上传并导入</button></form></div>"
      + "<div class=\"note\">仅在车机热点内可访问，关闭车机上的二维码弹窗后本页面失效。</div>"
      + "</div></body></html>";
  }

  private static String buildResultPage(String token, String message) {
    String t = token == null ? "" : token;
    boolean ok = message.startsWith("已提交");
    return "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">"
      + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
      + "<meta http-equiv=\"refresh\" content=\"2;url=/?t=" + t + "\">"
      + "<title>LX Music 车机版</title><style>body{margin:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}"
      + ".box{max-width:520px;margin:80px auto;padding:0 20px;text-align:center;font-size:17px;line-height:1.7}"
      + (ok ? ".msg{color:#1f9d55}" : ".msg{color:#d93026}") + "</style></head><body><div class=\"box\">"
      + "<div class=\"msg\">" + message + "</div><div class=\"note\">页面即将返回。</div></div></body></html>";
  }
}
