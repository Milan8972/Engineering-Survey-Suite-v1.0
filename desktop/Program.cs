using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace EngineeringSurveySuite;

internal static class Program
{
    private const string EmbeddedDistResourceName = "EngineeringSurveySuite.dist.zip";
    private const string EmbeddedIconResourceName = "EngineeringSurveySuite.app.ico";

    [STAThread]
    private static int Main(string[] args)
    {
        var version = typeof(Program).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?
            .InformationalVersion?.Split('+')[0] ?? "1.0.0";

        if (HasArg(args, "--version") || HasArg(args, "-v"))
        {
            Console.WriteLine($"Engineering Survey Suite v{version} (win-x64)");
            return 0;
        }

        IAssetStore assetStore;
        try
        {
            assetStore = AssetStoreFactory.Create();
        }
        catch (Exception ex)
        {
            var msg = $"Failed to initialize application assets: {ex.Message}";
            if (HasArg(args, "--smoke-test"))
            {
                Console.Error.WriteLine(msg);
                return 1;
            }
            MessageBox.Show(msg, "Engineering Survey Suite", MessageBoxButton.OK, MessageBoxImage.Error);
            return 1;
        }

        using var server = new LocalLoopbackServer(assetStore);
        try
        {
            server.Start();
        }
        catch (Exception ex)
        {
            var msg = $"Unable to start local application server: {ex.Message}";
            if (HasArg(args, "--smoke-test"))
            {
                Console.Error.WriteLine(msg);
                return 1;
            }
            MessageBox.Show(msg, "Engineering Survey Suite", MessageBoxButton.OK, MessageBoxImage.Error);
            return 1;
        }

        if (HasArg(args, "--smoke-test"))
        {
            return RunSmokeTest(server.BaseUrl, version);
        }

        var app = new Application
        {
            ShutdownMode = ShutdownMode.OnMainWindowClose
        };

        var window = CreateMainWindow(server.BaseUrl, version);
        app.MainWindow = window;
        window.Show();
        return app.Run();
    }

    private static bool HasArg(string[] args, string flag)
    {
        foreach (var arg in args)
        {
            if (string.Equals(arg, flag, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static int RunSmokeTest(string baseUrl, string version)
    {
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
            var response = http.GetAsync($"{baseUrl}index.html").GetAwaiter().GetResult();
            var html = response.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            if (!response.IsSuccessStatusCode || !html.Contains("<div id=\"root\">", StringComparison.OrdinalIgnoreCase))
            {
                Console.Error.WriteLine($"[smoke-test] FAIL: Unexpected HTTP {(int)response.StatusCode} or missing root mount in index.html.");
                return 1;
            }
            Console.WriteLine($"[smoke-test] PASS: EngineeringSurveySuite.exe v{version} served dist/index.html ({html.Length} chars) at {baseUrl}");
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"[smoke-test] FAIL: {ex.Message}");
            return 1;
        }
    }

    private static Window CreateMainWindow(string baseUrl, string version)
    {
        var window = new Window
        {
            Title = $"Engineering Survey Suite v{version} — AutoCAD | Survey | GIS | Road | Excel Tools",
            Width = 1440,
            Height = 900,
            MinWidth = 1024,
            MinHeight = 680,
            WindowStartupLocation = WindowStartupLocation.CenterScreen,
            Background = new SolidColorBrush(Color.FromRgb(6, 24, 51))
        };

        try
        {
            using var iconStream = typeof(Program).Assembly.GetManifestResourceStream(EmbeddedIconResourceName);
            if (iconStream != null)
            {
                window.Icon = BitmapFrame.Create(iconStream);
            }
        }
        catch
        {
            // Non-fatal if icon bitmap decoding fails
        }

        var webView = new WebView2
        {
            DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 6, 24, 51)
        };
        window.Content = webView;

        window.Loaded += async (_, _) =>
        {
            try
            {
                var userDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "EngineeringSurveySuite",
                    "WebView2"
                );
                Directory.CreateDirectory(userDataDir);

                var env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
                await webView.EnsureCoreWebView2Async(env);

                webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
                webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                webView.CoreWebView2.Settings.AreDevToolsEnabled = true;
                webView.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = true;

                webView.CoreWebView2.NewWindowRequested += (_, e) =>
                {
                    if (!string.IsNullOrWhiteSpace(e.Uri) &&
                        (e.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                         e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
                    {
                        e.Handled = true;
                        Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
                    }
                };

                webView.CoreWebView2.Navigate(baseUrl);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                var choice = MessageBox.Show(
                    "Microsoft Edge WebView2 Runtime is required to display the integrated desktop window.\n\nClick Yes to open Engineering Survey Suite in your default web browser instead.",
                    "Engineering Survey Suite — WebView2 Runtime Required",
                    MessageBoxButton.YesNo,
                    MessageBoxImage.Warning
                );
                if (choice == MessageBoxResult.Yes)
                {
                    Process.Start(new ProcessStartInfo(baseUrl) { UseShellExecute = true });
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    $"Failed to initialize desktop workspace: {ex.Message}\n\nOpening {baseUrl} in your default browser.",
                    "Engineering Survey Suite",
                    MessageBoxButton.OK,
                    MessageBoxImage.Warning
                );
                try
                {
                    Process.Start(new ProcessStartInfo(baseUrl) { UseShellExecute = true });
                }
                catch
                {
                    // Ignore browser fallback errors
                }
            }
        };

        window.Closed += (_, _) =>
        {
            webView.Dispose();
        };

        return window;
    }

    private interface IAssetStore
    {
        bool TryGetAsset(string relativePath, out byte[] bytes, out string contentType);
    }

    private sealed class CompositeAssetStore : IAssetStore
    {
        private readonly string? _diskRoot;
        private readonly Dictionary<string, byte[]> _embedded;

        public CompositeAssetStore(string? diskRoot, Dictionary<string, byte[]> embedded)
        {
            _diskRoot = diskRoot;
            _embedded = embedded;
        }

        public bool TryGetAsset(string relativePath, out byte[] bytes, out string contentType)
        {
            var clean = relativePath.TrimStart('/').Replace('\\', '/');
            if (string.IsNullOrEmpty(clean))
            {
                clean = "index.html";
            }

            if (_diskRoot != null)
            {
                var candidate = Path.GetFullPath(Path.Combine(_diskRoot, clean.Replace('/', Path.DirectorySeparatorChar)));
                if (candidate.StartsWith(_diskRoot, StringComparison.OrdinalIgnoreCase) && File.Exists(candidate))
                {
                    bytes = File.ReadAllBytes(candidate);
                    contentType = MimeTypes.FromPath(candidate);
                    return true;
                }
            }

            if (_embedded.TryGetValue(clean, out var found))
            {
                bytes = found;
                contentType = MimeTypes.FromPath(clean);
                return true;
            }

            // SPA fallback for client routes without file extensions
            if (!Path.HasExtension(clean))
            {
                if (_diskRoot != null)
                {
                    var indexFile = Path.Combine(_diskRoot, "index.html");
                    if (File.Exists(indexFile))
                    {
                        bytes = File.ReadAllBytes(indexFile);
                        contentType = "text/html; charset=utf-8";
                        return true;
                    }
                }
                if (_embedded.TryGetValue("index.html", out var indexBytes))
                {
                    bytes = indexBytes;
                    contentType = "text/html; charset=utf-8";
                    return true;
                }
            }

            bytes = Array.Empty<byte>();
            contentType = "application/octet-stream";
            return false;
        }
    }

    private static class AssetStoreFactory
    {
        public static IAssetStore Create()
        {
            string? diskRoot = null;
            var baseDirDist = Path.Combine(AppContext.BaseDirectory, "dist");
            if (Directory.Exists(baseDirDist) && File.Exists(Path.Combine(baseDirDist, "index.html")))
            {
                diskRoot = Path.GetFullPath(baseDirDist);
            }

            var embedded = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
            using var zipStream = typeof(Program).Assembly.GetManifestResourceStream(EmbeddedDistResourceName);
            if (zipStream != null)
            {
                using var archive = new ZipArchive(zipStream, ZipArchiveMode.Read);
                foreach (var entry in archive.Entries)
                {
                    if (string.IsNullOrEmpty(entry.Name)) continue;
                    using var entryStream = entry.Open();
                    using var ms = new MemoryStream();
                    entryStream.CopyTo(ms);
                    var key = entry.FullName.Replace('\\', '/').TrimStart('/');
                    embedded[key] = ms.ToArray();
                }
            }

            if (diskRoot == null && embedded.Count == 0)
            {
                throw new InvalidOperationException("Neither on-disk 'dist/index.html' nor embedded application bundle was found.");
            }

            return new CompositeAssetStore(diskRoot, embedded);
        }
    }

    private sealed class LocalLoopbackServer : IDisposable
    {
        private readonly IAssetStore _assets;
        private HttpListener? _listener;
        private CancellationTokenSource? _cts;
        private Task? _acceptLoop;

        public string BaseUrl { get; private set; } = string.Empty;

        public LocalLoopbackServer(IAssetStore assets)
        {
            _assets = assets;
        }

        public void Start()
        {
            // Prefer deterministic ports so localStorage persists across desktop launches.
            for (int port = 41730; port <= 41745; port++)
            {
                if (TryStartOnPort(port)) return;
            }

            // Fallback to OS ephemeral port
            using var probe = new TcpListener(IPAddress.Loopback, 0);
            probe.Start();
            int freePort = ((IPEndPoint)probe.LocalEndpoint).Port;
            probe.Stop();

            if (!TryStartOnPort(freePort))
            {
                throw new InvalidOperationException($"Could not bind loopback HTTP listener on port {freePort}.");
            }
        }

        private bool TryStartOnPort(int port)
        {
            var candidate = new HttpListener();
            var url = $"http://127.0.0.1:{port}/";
            candidate.Prefixes.Add(url);
            try
            {
                candidate.Start();
                _listener = candidate;
                BaseUrl = url;
                _cts = new CancellationTokenSource();
                _acceptLoop = Task.Run(() => ServeLoopAsync(_cts.Token));
                return true;
            }
            catch
            {
                candidate.Close();
                return false;
            }
        }

        private async Task ServeLoopAsync(CancellationToken ct)
        {
            while (!ct.IsCancellationRequested && _listener is { IsListening: true })
            {
                HttpListenerContext ctx;
                try
                {
                    ctx = await _listener.GetContextAsync().ConfigureAwait(false);
                }
                catch
                {
                    break;
                }

                _ = Task.Run(() => HandleRequest(ctx), ct);
            }
        }

        private void HandleRequest(HttpListenerContext ctx)
        {
            try
            {
                var relPath = Uri.UnescapeDataString(ctx.Request.Url?.AbsolutePath ?? "/");
                if (_assets.TryGetAsset(relPath, out var data, out var mime))
                {
                    ctx.Response.StatusCode = 200;
                    ctx.Response.ContentType = mime;
                    ctx.Response.ContentLength64 = data.Length;
                    ctx.Response.Headers["Cache-Control"] = "no-cache";
                    ctx.Response.OutputStream.Write(data, 0, data.Length);
                }
                else
                {
                    var notFound = Encoding.UTF8.GetBytes("404 Not Found");
                    ctx.Response.StatusCode = 404;
                    ctx.Response.ContentType = "text/plain; charset=utf-8";
                    ctx.Response.ContentLength64 = notFound.Length;
                    ctx.Response.OutputStream.Write(notFound, 0, notFound.Length);
                }
            }
            catch
            {
                // Client disconnected mid-response
            }
            finally
            {
                try
                {
                    ctx.Response.OutputStream.Close();
                }
                catch
                {
                    // Ignore close error
                }
            }
        }

        public void Dispose()
        {
            try
            {
                _cts?.Cancel();
                _listener?.Stop();
                _listener?.Close();
            }
            catch
            {
                // Ignore shutdown exceptions
            }
        }
    }

    private static class MimeTypes
    {
        private static readonly Dictionary<string, string> Map = new(StringComparer.OrdinalIgnoreCase)
        {
            [".html"] = "text/html; charset=utf-8",
            [".htm"] = "text/html; charset=utf-8",
            [".js"] = "application/javascript; charset=utf-8",
            [".mjs"] = "application/javascript; charset=utf-8",
            [".css"] = "text/css; charset=utf-8",
            [".json"] = "application/json; charset=utf-8",
            [".svg"] = "image/svg+xml",
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".webp"] = "image/webp",
            [".ico"] = "image/x-icon",
            [".woff"] = "font/woff",
            [".woff2"] = "font/woff2",
            [".ttf"] = "font/ttf",
            [".wasm"] = "application/wasm",
            [".txt"] = "text/plain; charset=utf-8",
            [".md"] = "text/markdown; charset=utf-8",
            [".lsp"] = "text/plain; charset=utf-8",
            [".scr"] = "text/plain; charset=utf-8",
            [".dxf"] = "text/plain; charset=utf-8",
            [".kml"] = "application/vnd.google-earth.kml+xml",
            [".kmz"] = "application/vnd.google-earth.kmz",
            [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        };

        public static string FromPath(string path)
        {
            var ext = Path.GetExtension(path);
            return ext != null && Map.TryGetValue(ext, out var mime) ? mime : "application/octet-stream";
        }
    }
}
