// Coque Windows : une fenêtre qui affiche site/ avec le moteur de Microsoft Edge (WebView2), sans serveur ni port ouvert.
using System.Diagnostics;
using System.Net.Http;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Programme
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new Fenetre());
    }
}

sealed class Fenetre : Form
{
    const string Hote = "explorateur.example"; // domaine réservé : jamais une adresse réelle
    const string Photos = "images-assets.nasa.gov";
    static readonly HttpClient relais = Relais();
    static readonly string Donnees = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ExplorateurSpatial");
    static readonly Color Nuit = Color.FromArgb(4, 6, 15);
    readonly WebView2 vue = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Nuit };
    StreamWriter? journal;

    public Fenetre()
    {
        Text = "Explorateur spatial";
        BackColor = Nuit;
        Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
        ClientSize = new Size(1280, 760);
        MinimumSize = new Size(640, 480);
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Maximized;
        Controls.Add(vue);
        Load += async (_, _) =>
        {
            try { await Ouvrir(); }
            catch (Exception e)
            {
                Noter($"ouverture {e.Message}");
                MessageBox.Show(this, $"L'explorateur n'a pas pu s'ouvrir.\n\n{e.Message}", Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        };
        FormClosed += (_, _) => { journal?.Dispose(); journal = null; };
    }

    async Task Ouvrir()
    {
        Directory.CreateDirectory(Donnees);
        OuvrirJournal();
        var site = Path.Combine(AppContext.BaseDirectory, "site");
        if (!File.Exists(Path.Combine(site, "index.html"))) throw new FileNotFoundException($"Dossier introuvable : {site}");

        await vue.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(Donnees, "WebView2")));
        var web = vue.CoreWebView2;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false; // F5, Ctrl+P… n'ont pas de sens ici
        web.Settings.AreDefaultContextMenusEnabled = false;    // le clic droit dirige le vaisseau
        web.Settings.IsZoomControlEnabled = false;
        web.Settings.IsPinchZoomEnabled = false;
        web.Settings.IsSwipeNavigationEnabled = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.IsReputationCheckingRequired = false;     // la seule page affichée est la nôtre

        web.SetVirtualHostNameToFolderMapping(Hote, site, CoreWebView2HostResourceAccessKind.Deny);
        // Photos d'Apollo : ce service n'autorise pas les autres sites, l'application les demande donc elle-même.
        web.AddWebResourceRequestedFilter($"https://{Photos}/image/*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
        web.WebResourceRequested += async (_, e) =>
        {
            if (e.Request.Method != "GET" || !Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var u) || u.Scheme != "https" || u.Host != Photos) return;
            using var attente = e.GetDeferral();
            var code = 502; byte[] corps = [];
            try
            {
                using var r = await relais.GetAsync(u);
                code = (int)r.StatusCode;
                if (code == 200) corps = await r.Content.ReadAsByteArrayAsync(); else if (code < 400) code = 502;
            }
            catch (Exception x) when (x is HttpRequestException or TaskCanceledException) { code = 502; }
            e.Response = web.Environment.CreateWebResourceResponse(new MemoryStream(corps), code, code == 200 ? "OK" : "Absent", $"Content-Type: {(code == 200 ? "image/jpeg" : "text/plain")}\r\nAccess-Control-Allow-Origin: https://{Hote}");
        };
        web.PermissionRequested += (_, e) =>
        {
            // La page ne demande la position que si l'on a coché « Montrer ma position » ou choisi « Ma position ».
            var admise = e.PermissionKind == CoreWebView2PermissionKind.Geolocation && EstNotre(e.Uri);
            e.State = admise ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            e.SavesInProfile = false;
        };
        // Les liens des crédits s'ouvrent dans le navigateur habituel.
        web.NavigationStarting += (_, e) => { if (!EstNotre(e.Uri)) { e.Cancel = true; if (e.IsUserInitiated) Dehors(e.Uri); } };
        web.NewWindowRequested += (_, e) => { e.Handled = true; if (e.IsUserInitiated) Dehors(e.Uri); };
        web.ContainsFullScreenElementChanged += (_, _) => PleinEcran(web.ContainsFullScreenElement);
        web.WebMessageReceived += (_, e) => { if (EstNotre(e.Source)) Noter(e.TryGetWebMessageAsString()); };
        web.ProcessFailed += (_, e) =>
        {
            Noter($"processus {e.ProcessFailedKind} {e.Reason}");
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) web.Navigate($"https://{Hote}/index.html?reprise");
            else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) Close();
        };
        web.NavigationCompleted += (_, _) => vue.Focus(); // le clavier répond sans avoir à cliquer

        // Après une mise à jour, rien ne doit rester de l'ancienne version ; les réglages sont conservés.
        await web.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache);
        await web.AddScriptToExecuteOnDocumentCreatedAsync("window.Bureau = { noter: (t) => chrome.webview.postMessage(String(t)) };");
        web.Navigate($"https://{Hote}/index.html");
    }

    static HttpClient Relais()
    {
        var c = new HttpClient(new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(40) };
        c.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0");
        return c;
    }

    static bool EstNotre(string adresse) => Uri.TryCreate(adresse, UriKind.Absolute, out var u) && u.Scheme == "https" && u.Host == Hote;

    static void Dehors(string adresse)
    {
        if (Uri.TryCreate(adresse, UriKind.Absolute, out var u) && u.Scheme == "https") Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
    }

    void PleinEcran(bool plein)
    {
        // Repasser par l'état normal : une fenêtre déjà agrandie laisserait voir la barre des tâches.
        WindowState = FormWindowState.Normal;
        FormBorderStyle = plein ? FormBorderStyle.None : FormBorderStyle.Sizable;
        WindowState = FormWindowState.Maximized;
    }

    // Boîte noire, comme sur Android : cette séance et la précédente, sans position réelle.
    void OuvrirJournal()
    {
        try
        {
            var chemin = Path.Combine(Donnees, "journal.txt");
            if (File.Exists(chemin)) File.Copy(chemin, Path.Combine(Donnees, "journal-avant.txt"), true);
            journal = new StreamWriter(new FileStream(chemin, FileMode.Create, FileAccess.Write, FileShare.Read)) { AutoFlush = true };
        }
        catch (IOException) { journal = null; } // une autre fenêtre le tient déjà
    }
    void Noter(string? texte) => journal?.WriteLine($"{DateTime.Now:HH:mm:ss} {texte}");
}
