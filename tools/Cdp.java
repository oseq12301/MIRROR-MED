import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tiny headless-Chrome driver over the DevTools protocol, so the project can be checked
 * end-to-end on a machine that has a JDK but no Node.js.
 *
 *   java tools/Cdp.java [--chrome-flag ...] nav URL | wait MS | waitfor JS | eval JS | shot FILE | size W H ...
 *
 * Chrome is started with a fake camera so getUserMedia works without hardware or prompts.
 * Set CHROME to the browser executable if it is not in the default Windows location.
 */
public class Cdp {
  static WebSocket ws;
  static final Map<Integer, CompletableFuture<String>> pending = new ConcurrentHashMap<>();
  static int nextId = 1;
  static int errors = 0;

  static String esc(String s) {
    return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "") + "\"";
  }

  static String call(String method, String params) throws Exception {
    int id = nextId++;
    CompletableFuture<String> f = new CompletableFuture<>();
    pending.put(id, f);
    ws.sendText("{\"id\":" + id + ",\"method\":\"" + method + "\",\"params\":" + params + "}", true).join();
    return f.get(120, TimeUnit.SECONDS);
  }

  static String eval(String js) throws Exception {
    return call("Runtime.evaluate", "{\"expression\":" + esc(js) + ",\"awaitPromise\":true,\"returnByValue\":true}");
  }

  static String clip(String s, int n) { return s.length() > n ? s.substring(0, n) + "…" : s; }

  public static void main(String[] a) throws Exception {
    String chrome = System.getenv().getOrDefault("CHROME", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe");
    int port = 9333;
    Path profile = Files.createTempDirectory("mirror-med-chrome");
    List<String> cmd = new ArrayList<>(List.of(chrome, "--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + profile,
        "--no-first-run", "--no-default-browser-check", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        "--window-size=1600,1000", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"));
    int i = 0;
    while (i < a.length && a[i].startsWith("--")) cmd.add(a[i++]);
    cmd.add("about:blank");
    Process proc = new ProcessBuilder(cmd).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
    try {
      HttpClient http = HttpClient.newHttpClient();
      String wsUrl = null;
      for (int t = 0; t < 75 && wsUrl == null; t++) {
        try {
          String list = http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/json/list")).build(), HttpResponse.BodyHandlers.ofString()).body();
          Matcher m = Pattern.compile("\"webSocketDebuggerUrl\":\\s*\"(ws://[^\"]+/devtools/page/[^\"]+)\"").matcher(list);
          if (m.find()) wsUrl = m.group(1);
        } catch (Exception e) { /* browser still starting */ }
        if (wsUrl == null) Thread.sleep(200);
      }
      if (wsUrl == null) throw new IllegalStateException("Chrome did not expose a DevTools page target");

      StringBuilder buf = new StringBuilder();
      Pattern idRe = Pattern.compile("^\\{\"id\":(\\d+)");
      ws = http.newWebSocketBuilder().buildAsync(URI.create(wsUrl), new WebSocket.Listener() {
        public CompletionStage<?> onText(WebSocket w, CharSequence data, boolean last) {
          buf.append(data);
          if (last) {
            String msg = buf.toString();
            buf.setLength(0);
            Matcher m = idRe.matcher(msg);
            if (m.find()) {
              CompletableFuture<String> f = pending.remove(Integer.parseInt(m.group(1)));
              if (f != null) f.complete(msg);
            } else if (msg.contains("XNNPACK") || msg.contains("gl_context") || msg.contains("face_landmarker_graph")) {
              // MediaPipe prints routine start-up information through console.error / console.warn
            } else if (msg.contains("Runtime.exceptionThrown") || msg.contains("\"type\":\"error\"") || msg.contains("\"level\":\"error\"")) {
              errors++;
              System.out.println("[page error] " + clip(msg, 900));
            } else if (msg.contains("\"type\":\"warning\"")) {
              System.out.println("[page warn] " + clip(msg, 300));
            }
          }
          w.request(1);
          return null;
        }
      }).join();
      call("Runtime.enable", "{}");
      call("Log.enable", "{}");
      call("Page.enable", "{}");

      while (i < a.length) {
        String op = a[i++];
        switch (op) {
          case "nav" -> { call("Page.navigate", "{\"url\":" + esc(a[i++]) + "}"); Thread.sleep(400); }
          case "wait" -> Thread.sleep(Long.parseLong(a[i++]));
          case "size" -> call("Emulation.setDeviceMetricsOverride", "{\"width\":" + a[i++] + ",\"height\":" + a[i++] + ",\"deviceScaleFactor\":1,\"mobile\":false}");
          case "eval" -> System.out.println("[eval] " + clip(eval(a[i++]), 6000));
          case "waitfor" -> {
            String js = a[i++];
            long end = System.currentTimeMillis() + 180000;
            boolean ok = false;
            while (System.currentTimeMillis() < end && !(ok = eval("!!(" + js + ")").contains("\"value\":true"))) Thread.sleep(300);
            System.out.println("[waitfor] " + (ok ? "ok" : "TIMEOUT") + " " + clip(js, 80));
          }
          case "shot" -> {
            String res = call("Page.captureScreenshot", "{\"format\":\"png\"}");
            Matcher m = Pattern.compile("\"data\":\"([^\"]+)\"").matcher(res);
            if (m.find()) { Path out = Path.of(a[i++]); Files.write(out, Base64.getDecoder().decode(m.group(1))); System.out.println("[shot] " + out); }
            else { i++; System.out.println("[shot] failed " + clip(res, 300)); }
          }
          default -> throw new IllegalArgumentException("Unknown op: " + op);
        }
      }
      System.out.println("[done] page errors: " + errors);
    } finally {
      proc.destroy();
      proc.waitFor(5, TimeUnit.SECONDS);
      proc.destroyForcibly();
    }
    System.exit(errors > 0 ? 1 : 0);
  }
}
