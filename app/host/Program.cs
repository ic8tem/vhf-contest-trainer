// VHF Contest Trainer host: serves the web app on 127.0.0.1 and bridges the UDP broadcasts
// of N1MM Logger+ / QARTest (contactinfo, lookupinfo, RadioInfo...) to the page via Server-Sent Events.
// usage: VHFContestTrainer.exe [--port 8973] [--udp 12060] [--web <folder>] [--no-browser]
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;

int port = 8973, udpPort = 12060; bool openBrowser = true;
string web = Path.Combine(AppContext.BaseDirectory, "web");
for (int i = 0; i < args.Length; i++)
{
    if (args[i] == "--port") port = int.Parse(args[++i]);
    else if (args[i] == "--udp") udpPort = int.Parse(args[++i]);
    else if (args[i] == "--web") web = Path.GetFullPath(args[++i]);
    else if (args[i] == "--no-browser") openBrowser = false;
}
// the web app is built into the exe (web.zip resource); a "web" folder next to the exe, or --web, overrides it
System.IO.Compression.ZipArchive? zip = null;
var zipLock = new object();
var cache = new ConcurrentDictionary<string, byte[]>();
var entries = new Dictionary<string, System.IO.Compression.ZipArchiveEntry>(StringComparer.OrdinalIgnoreCase);
if (!File.Exists(Path.Combine(web, "index.html")))
{
    var rs = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("web.zip");
    if (rs == null) { Console.WriteLine($"web folder not found: {web}"); return 1; }
    zip = new System.IO.Compression.ZipArchive(rs, System.IO.Compression.ZipArchiveMode.Read);
    foreach (var e in zip.Entries) entries["/" + e.FullName.Replace('\\', '/')] = e;
}
byte[]? ReadWeb(string path)
{
    if (zip == null)
    {
        var file = Path.GetFullPath(Path.Combine(web, path.TrimStart('/')));
        return file.StartsWith(web, StringComparison.OrdinalIgnoreCase) && File.Exists(file) ? File.ReadAllBytes(file) : null;
    }
    if (cache.TryGetValue(path, out var c)) return c;
    if (!entries.TryGetValue(path, out var en)) return null;
    byte[] b;
    lock (zipLock) { using var st = en.Open(); using var ms = new MemoryStream((int)en.Length); st.CopyTo(ms); b = ms.ToArray(); }
    if (b.Length < 4_000_000) cache[path] = b;      // big files (voices, models) are read once by the page
    return b;
}

var clients = new ConcurrentDictionary<int, HttpListenerResponse>();
DateTime? lastPing = null;
// quit when the trainer window has been closed (no heartbeat for 3 minutes)
_ = Task.Run(async () =>
{
    while (true)
    {
        await Task.Delay(10000);
        if (lastPing is DateTime t && DateTime.UtcNow - t > TimeSpan.FromMinutes(3)) { Console.WriteLine("Window closed: exiting."); Environment.Exit(0); }
    }
});
int clientId = 0;

// ---- HTTP ----
HttpListener http = new();
for (int tries = 0; ; tries++)
{
    try { http = new HttpListener(); http.Prefixes.Add($"http://127.0.0.1:{port}/"); http.Start(); break; }
    catch when (tries < 20) { port++; }
}
string url = $"http://127.0.0.1:{port}/";
Console.WriteLine($"VHF Contest Trainer  ->  {url}");
Console.WriteLine($"UDP bridge listening on port {udpPort} (N1MM Logger+ / QARTest broadcasts)");
Console.WriteLine("Close this window to quit.");

var mime = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
{
    [".html"] = "text/html; charset=utf-8", [".js"] = "text/javascript; charset=utf-8", [".css"] = "text/css; charset=utf-8",
    [".json"] = "application/json", [".bin"] = "application/octet-stream", [".svg"] = "image/svg+xml", [".png"] = "image/png", [".ico"] = "image/x-icon", [".wasm"] = "application/wasm",
};

_ = Task.Run(async () =>
{
    while (http.IsListening)
    {
        HttpListenerContext ctx;
        try { ctx = await http.GetContextAsync(); } catch { break; }
        _ = Task.Run(() => Handle(ctx));
    }
});

void Handle(HttpListenerContext ctx)
{
    var res = ctx.Response;
    try
    {
        string path = Uri.UnescapeDataString(ctx.Request.Url!.AbsolutePath);
        if (path == "/events")
        {
            res.ContentType = "text/event-stream"; res.Headers["Cache-Control"] = "no-cache"; res.SendChunked = true;
            var id = Interlocked.Increment(ref clientId); clients[id] = res;
            Send(res, "{\"type\":\"hello\",\"f\":{}}");
            return; // keep open
        }
        if (path == "/ping") { lastPing = DateTime.UtcNow; res.StatusCode = 204; res.Close(); return; }
        if (path == "/") path = "/index.html";
        var bytes = ReadWeb(path);
        if (bytes == null) { res.StatusCode = 404; res.Close(); return; }
        res.ContentType = mime.GetValueOrDefault(Path.GetExtension(path), "application/octet-stream");
        res.Headers["Cache-Control"] = "no-cache";
        res.ContentLength64 = bytes.Length; res.OutputStream.Write(bytes); res.Close();
    }
    catch { try { res.Abort(); } catch { } }
}

bool Send(HttpListenerResponse r, string json)
{
    try { var b = Encoding.UTF8.GetBytes("data: " + json + "\n\n"); lock (r) { r.OutputStream.Write(b); r.OutputStream.Flush(); } return true; }
    catch { return false; }
}
void Broadcast(string json)
{
    foreach (var (id, r) in clients) if (!Send(r, json)) clients.TryRemove(id, out _);
}
// keep-alive comments so dead clients are detected
_ = Task.Run(async () => { while (true) { await Task.Delay(15000); Broadcast("{\"type\":\"ping\",\"f\":{}}"); } });

// ---- UDP (N1MM / QARTest) ----
_ = Task.Run(async () =>
{
    try
    {
        using var udp = new UdpClient();
        udp.Client.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
        udp.EnableBroadcast = true;
        udp.Client.Bind(new IPEndPoint(IPAddress.Any, udpPort));
        while (true)
        {
            var r = await udp.ReceiveAsync();
            var text = Encoding.UTF8.GetString(r.Buffer).Trim('\0', ' ', '\r', '\n', '﻿');
            try
            {
                var x = XDocument.Parse(text).Root!;
                var f = new Dictionary<string, string>();
                foreach (var e in x.Elements()) f[e.Name.LocalName] = e.Value;
                var json = JsonSerializer.Serialize(new { type = x.Name.LocalName, f });
                Console.WriteLine($"UDP {x.Name.LocalName} {(f.TryGetValue("call", out var c) ? c : "")}");
                Broadcast(json);
            }
            catch (Exception ex) { Console.WriteLine("UDP non-XML packet ignored: " + ex.Message); }
        }
    }
    catch (Exception ex) { Console.WriteLine($"UDP port {udpPort} unavailable: {ex.Message}"); }
});

if (openBrowser)
{
    // app-style window in Edge/Chrome if available, else default browser
    string[] cands = {
        Environment.ExpandEnvironmentVariables(@"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        Environment.ExpandEnvironmentVariables(@"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        Environment.ExpandEnvironmentVariables(@"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
    };
    var br = cands.FirstOrDefault(File.Exists);
    try
    {
        if (br != null) Process.Start(br, $"--app={url} --autoplay-policy=no-user-gesture-required");
        else Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }
    catch { Console.WriteLine("Open " + url + " in your browser."); }
}
await Task.Delay(Timeout.Infinite);
return 0;
