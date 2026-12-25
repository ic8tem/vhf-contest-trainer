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
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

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

// ---- lingua di questa finestra ----
// le traduzioni sono quelle della pagina (lang/<codice>.txt, chiavi in italiano): all'avvio la lingua del sistema,
// poi quella scelta nella pagina, che arriva con /ping?lang=xx
try { Console.OutputEncoding = Encoding.UTF8; } catch { }
var texts = new Dictionary<string, string>();
string langCode = "";
void SetLang(string? code)
{
    code = (code ?? "").ToLowerInvariant();
    if (code == langCode || !System.Text.RegularExpressions.Regex.IsMatch(code, "^[a-z]{2}(-[a-z]{2})?$")) return;
    var m = new Dictionary<string, string>();
    if (code != "it")
    {
        var b = ReadWeb("/lang/" + code + ".txt");
        if (b == null) return;                       // lingua sconosciuta: resta quella di prima
        foreach (var l in Encoding.UTF8.GetString(b).Split('\n'))
        {
            int p = l.IndexOf('\t');
            if (p > 0 && l[0] != '#') m[l[..p]] = l[(p + 1)..].TrimEnd('\r');
        }
    }
    texts = m; langCode = code;
}
string T(string key, params object[] a) => string.Format(texts.GetValueOrDefault(key, key), a);
string SystemLang()
{
    string n = "";
    try
    {
        if (OperatingSystem.IsWindows()) { var sb = new StringBuilder(85); if (LCIDToLocaleName(GetUserDefaultUILanguage(), sb, sb.Capacity, 0) > 0) n = sb.ToString(); }
        else foreach (var v in new[] { "LC_ALL", "LC_MESSAGES", "LANG" }) if (n == "") n = Environment.GetEnvironmentVariable(v) ?? "";
    }
    catch { }
    n = n.ToLowerInvariant().Replace('_', '-').Split('.', '@')[0];
    string two = n.Split('-')[0];
    return n.StartsWith("pt-br") ? "pt-br" : two == "zh" && (n.Contains("tw") || n.Contains("hk") || n.Contains("mo") || n.Contains("hant")) ? "zh-tw"
        : two is "no" or "nn" ? "nb" : two == "fil" ? "tl" : two;
}
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern ushort GetUserDefaultUILanguage();
[System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern int LCIDToLocaleName(uint lcid, StringBuilder name, int size, uint flags);
SetLang("it"); SetLang(SystemLang());

// CW Skimmer: DeepCW model (web/models/deepcw_narrow.onnx), loaded on first use
InferenceSession? cwModel = null;
var cwLock = new object();

var clients = new ConcurrentDictionary<int, HttpListenerResponse>();
DateTime? lastPing = null;
// quit when the trainer window has been closed (no heartbeat for 3 minutes)
_ = Task.Run(async () =>
{
    while (true)
    {
        await Task.Delay(10000);
        if (lastPing is DateTime t && DateTime.UtcNow - t > TimeSpan.FromMinutes(3)) { Console.WriteLine(T("Finestra chiusa: il programma si chiude.")); Environment.Exit(0); }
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
Console.WriteLine(T("Ponte UDP in ascolto sulla porta {0} (N1MM Logger+ / QARTest)", udpPort));
Console.WriteLine(T("Chiudi questa finestra per uscire."));

var mime = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
{
    [".html"] = "text/html; charset=utf-8", [".js"] = "text/javascript; charset=utf-8", [".css"] = "text/css; charset=utf-8",
    [".json"] = "application/json", [".bin"] = "application/octet-stream", [".svg"] = "image/svg+xml", [".png"] = "image/png", [".ico"] = "image/x-icon", [".txt"] = "text/plain; charset=utf-8", [".wasm"] = "application/wasm",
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
        if (path == "/cwdecode" && ctx.Request.HttpMethod == "POST") { CwDecode(ctx); return; }
        if (path == "/ping") { SetLang(ctx.Request.QueryString["lang"]); lastPing = DateTime.UtcNow; res.StatusCode = 204; res.Close(); return; }
        if (path == "/") path = "/index.html";
        var bytes = ReadWeb(path);
        if (bytes == null) { res.StatusCode = 404; res.Close(); return; }
        res.ContentType = mime.GetValueOrDefault(Path.GetExtension(path), "application/octet-stream");
        res.Headers["Cache-Control"] = "no-cache";
        res.ContentLength64 = bytes.Length; res.OutputStream.Write(bytes); res.Close();
    }
    catch { try { res.Abort(); } catch { } }
}

// spectrogram [frames x bins] float32 in, CTC log-probs [T x classes] float32 out (header X-Out-Frames)
void CwDecode(HttpListenerContext c)
{
    var res = c.Response;
    int.TryParse(c.Request.Headers["X-Frames"], out int frames);
    int.TryParse(c.Request.Headers["X-Bins"], out int bins);
    using var ms = new MemoryStream(); c.Request.InputStream.CopyTo(ms);
    var body = ms.ToArray();
    if (frames <= 0 || bins <= 0 || frames > 100000 || body.Length != frames * bins * 4) { res.StatusCode = 400; res.Close(); return; }
    var data = new float[frames * bins];
    Buffer.BlockCopy(body, 0, data, 0, body.Length);
    float[] outData; int outFrames;
    lock (cwLock)
    {
        if (cwModel == null)
        {
            var model = ReadWeb("/models/deepcw_narrow.onnx");
            if (model == null) { res.StatusCode = 503; res.Close(); return; }
            var so = new SessionOptions { IntraOpNumThreads = 2 };
            cwModel = new InferenceSession(model, so);
            Console.WriteLine(T("CW Skimmer: modello DeepCW caricato"));
        }
        var input = new DenseTensor<float>(data, new[] { 1, 1, frames, bins });
        using var outs = cwModel.Run(new[] { NamedOnnxValue.CreateFromTensor("spectrogram", input) });
        var t = outs.First().AsTensor<float>();
        outFrames = t.Dimensions[1];
        outData = t.ToArray();
    }
    var ob = new byte[outData.Length * 4];
    Buffer.BlockCopy(outData, 0, ob, 0, ob.Length);
    res.Headers["X-Out-Frames"] = outFrames.ToString();
    res.ContentType = "application/octet-stream";
    res.ContentLength64 = ob.Length; res.OutputStream.Write(ob); res.Close();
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
            catch (Exception ex) { Console.WriteLine(T("Pacchetto UDP non XML ignorato: {0}", ex.Message)); }
        }
    }
    catch (Exception ex) { Console.WriteLine(T("Porta UDP {0} non disponibile: {1}", udpPort, ex.Message)); }
});

if (openBrowser)
{
    // app-style window in Edge/Chrome if available, else default browser
    string[] cands = {
        Environment.ExpandEnvironmentVariables(@"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        Environment.ExpandEnvironmentVariables(@"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        Environment.ExpandEnvironmentVariables(@"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge", "/snap/bin/chromium",
    };
    var br = cands.FirstOrDefault(p => !p.Contains('%') && File.Exists(p));
    try
    {
        if (br != null) Process.Start(br, $"--app={url} --autoplay-policy=no-user-gesture-required");
        else Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }
    catch { Console.WriteLine(T("Apri {0} nel browser.", url)); }
}
await Task.Delay(Timeout.Infinite);
return 0;
