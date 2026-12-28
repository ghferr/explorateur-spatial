package fr.clartesolutions.explorateurspatial

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import java.io.IOException
import java.net.URL
import java.util.concurrent.atomic.AtomicReference
import javax.net.ssl.HttpsURLConnection
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.sign
import org.json.JSONObject

/**
 * Coque de l'explorateur : la page de site/ en plein écran, et les entrées qu'un navigateur garde pour lui. Aucune touche
 * d'un appareil extérieur (télécommande, manette, clavier) n'atteint Android : ni « retour », ni volume, ni lecture.
 *
 * Vers la page, entreeNative(genre, ...) :
 * ('touche', code Android, 1 ou 0) ; ('souris', bouton, 1 ou 0) ; ('direction', x, y) joystick en mode souris, 0 0 au
 * relâchement ; ('sticks', gaucheX, gaucheY, droiteX, droiteY) ; ('telephone') bouton ou geste « retour » du téléphone ;
 * ('liaison', n) appareils reliés, -1 si le port est pris ; l'état du vol arrive par liaisonRecue(texte) ;
 * ('position', latitude, longitude) position approximative, ('position') si elle est refusée.
 */
class MainActivity : Activity() {
    private lateinit var page: WebView
    private lateinit var cadre: Cadre
    private val fil = Handler(Looper.getMainLooper())
    private var direction = 0f to 0f
    @Volatile private var liaison: Liaison? = null
    private var role = "" to ""
    private var casque = false
    private val attente = AtomicReference<String?>()
    private val lacher = Runnable { diriger(0f, 0f) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(etat: Bundle?) {
        super.onCreate(etat)
        page = WebView(this).apply {
            setBackgroundColor(getColor(R.color.nuit))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.textZoom = 100
            settings.mediaPlaybackRequiresUserGesture = false // le bruit du moteur part sans toucher l'écran
            webViewClient = Fichiers()
            addJavascriptInterface(Pont(), "Natif")
            isFocusableInTouchMode = true
        }
        cadre = Cadre().apply { addView(page) }
        setContentView(cadre)
        page.requestFocus()
        pleinEcran()
        page.loadUrl("https://$HOTE/index.html" + if (intent.getBooleanExtra(REPRISE, false)) "?reprise" else "")
        intent.removeExtra(REPRISE)
    }

    /** Reçoit la souris capturée avant toute vue : la suite ne dépend plus de l'élément qui a la main dans la page. */
    private inner class Cadre : FrameLayout(this@MainActivity) {
        override fun dispatchCapturedPointerEvent(e: MotionEvent) = souris(e)
    }

    /** Sert site/ depuis l'APK sous une adresse HTTPS fictive : le gyroscope et les modules l'exigent. */
    private inner class Fichiers : WebViewClient() {
        override fun shouldInterceptRequest(vue: WebView, r: WebResourceRequest): WebResourceResponse? {
            // Rien ne sort, sauf la haute définition, demandée à des services publics (site/js/fabrique.js et ign.js).
            if (r.url.scheme == "https" && r.method == "GET" && SOURCES[r.url.host]?.any { r.url.path.orEmpty().startsWith(it) } == true) return null
            if (r.url.scheme == "https" && r.method == "GET" && r.url.host == PHOTOS && r.url.path.orEmpty().startsWith("/image/")) return relayer(r.url)
            if (r.url.host != HOTE) return WebResourceResponse("text/plain", "utf-8", 403, "Interdit", emptyMap(), "".byteInputStream())
            val chemin = r.url.path.orEmpty().trimStart('/').ifEmpty { "index.html" }
            val type = when (chemin.substringAfterLast('.')) {
                "html" -> "text/html"
                "js" -> "text/javascript"
                "css" -> "text/css"
                "jpg" -> "image/jpeg"
                "png" -> "image/png"
                "json" -> "application/json"
                "webmanifest" -> "application/manifest+json"
                else -> "application/octet-stream"
            }
            val texte = if (type.startsWith("text/")) "utf-8" else null
            return try {
                WebResourceResponse(type, texte, assets.open(chemin))
            } catch (_: IOException) {
                WebResourceResponse("text/plain", "utf-8", 404, "Absent", emptyMap(), "".byteInputStream())
            }
        }

        /** Appelé hors du fil principal : attendre la réponse ne bloque pas l'affichage. */
        private fun relayer(adresse: Uri): WebResourceResponse {
            val libre = mapOf("Access-Control-Allow-Origin" to "https://$HOTE")
            fun refus(code: Int) = WebResourceResponse("text/plain", "utf-8", code, "Absent", libre, "".byteInputStream())
            return try {
                val c = URL(adresse.toString()).openConnection() as HttpsURLConnection
                c.instanceFollowRedirects = false
                c.connectTimeout = 15000
                c.readTimeout = 30000
                c.setRequestProperty("User-Agent", "Mozilla/5.0")
                val code = c.responseCode
                if (code == 200) WebResourceResponse("image/jpeg", null, 200, "OK", libre, c.inputStream) else { c.disconnect(); refus(if (code in 400..599) code else 502) }
            } catch (_: IOException) {
                refus(502)
            }
        }

        /** La page s'est arrêtée (mémoire) : sans cela l'application se fermerait. On repart au même endroit. */
        override fun onRenderProcessGone(vue: WebView, detail: RenderProcessGoneDetail): Boolean {
            Log.e(JOURNAL, "page arrêtée, plantage=${detail.didCrash()}")
            cadre.removeView(page)
            page.destroy()
            intent.putExtra(REPRISE, true)
            recreate()
            return true
        }

        override fun shouldOverrideUrlLoading(vue: WebView, r: WebResourceRequest): Boolean {
            if (r.url.host == HOTE) return false
            // Liens des crédits : dans le navigateur.
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, r.url)) }
            return true
        }
    }

    private inner class Pont {
        @JavascriptInterface
        fun casque(oui: Boolean) = runOnUiThread { basculer(oui) }

        /** Boîte noire de la page, lisible par « adb logcat -s Explorateur ». */
        @JavascriptInterface
        fun noter(texte: String) {
            Log.i(JOURNAL, texte)
        }

        @JavascriptInterface
        fun fermer() = runOnUiThread { finish() }

        @JavascriptInterface
        fun position() = runOnUiThread { situer() }

        /** Rôle : « tablette », « casque » ou rien. */
        @JavascriptInterface
        fun liaison(nom: String, code: String) = runOnUiThread {
            role = nom to code
            relier()
        }

        /** Page du partage de connexion ; à défaut, celle des réseaux. */
        @JavascriptInterface
        fun partage() = runOnUiThread {
            if (runCatching { startActivity(Intent("android.settings.TETHER_SETTINGS")) }.isFailure) runCatching { startActivity(Intent(android.provider.Settings.ACTION_WIRELESS_SETTINGS)) }
        }

        @JavascriptInterface
        fun envoyer(etat: String) {
            liaison?.envoyer(etat)
        }
    }

    // ---------- liaison avec l'autre appareil ----------

    private fun relier() {
        delier()
        veiller()
        val (nom, code) = role
        if (nom.isEmpty() || code.isEmpty()) return
        lateinit var l: Liaison
        l = Liaison(this, nom == "tablette", code, ::transmettre) { n -> runOnUiThread { if (liaison === l) dire("liaison", n) } }
        liaison = l
        l.ouvrir()
    }

    private fun delier() {
        liaison?.fermer()
        liaison = null
    }

    /** Si la page prend du retard, elle ne reçoit que l'état le plus récent. */
    private fun transmettre(etat: String) {
        if (attente.getAndSet(etat) == null) fil.post {
            attente.getAndSet(null)?.let { page.evaluateJavascript("window.liaisonRecue?.(${JSONObject.quote(it)})", null) }
        }
    }

    /** L'écran reste allumé en casque et pendant une liaison. */
    private fun veiller() {
        if (casque || role.first.isNotEmpty()) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    // ---------- position : approximative (quelques kilomètres), donnée à la page seulement ----------

    private fun situer() {
        if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION), DEMANDE_POSITION)
            return
        }
        val service = getSystemService(LocationManager::class.java)
        val sources = service.getProviders(true)
        // La dernière position connue tout de suite, puis une position fraîche.
        sources.mapNotNull { runCatching { service.getLastKnownLocation(it) }.getOrNull() }.maxByOrNull { it.time }?.let(::placer)
        val source = listOf("fused", LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER).firstOrNull { it in sources } ?: return
        if (Build.VERSION.SDK_INT >= 30) runCatching { service.getCurrentLocation(source, null, mainExecutor) { it?.let(::placer) } }
    }

    private fun placer(l: Location) = dire("position", l.latitude, l.longitude)

    override fun onRequestPermissionsResult(code: Int, noms: Array<out String>, reponses: IntArray) {
        super.onRequestPermissionsResult(code, noms, reponses)
        if (code != DEMANDE_POSITION) return
        if (reponses.firstOrNull() == PackageManager.PERMISSION_GRANTED) situer() else dire("position")
    }

    private fun basculer(oui: Boolean) {
        requestedOrientation = if (oui) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        casque = oui
        veiller()
        capturer()
        pleinEcran()
    }

    /** Le curseur disparaît, partout dans l'application, et ses mouvements arrivent entiers, même au bord de l'écran. */
    private fun capturer() {
        fil.removeCallbacks(lacher)
        diriger(0f, 0f)
        cadre.requestPointerCapture()
    }

    private fun pleinEcran() {
        window.setDecorFitsSystemWindowsCompat()
        if (android.os.Build.VERSION.SDK_INT >= 30) window.insetsController?.apply {
            systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsets.Type.systemBars())
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = 0x1706 // immersif persistant, barres masquées, contenu dessous
        }
    }

    private fun android.view.Window.setDecorFitsSystemWindowsCompat() {
        if (android.os.Build.VERSION.SDK_INT >= 30) setDecorFitsSystemWindows(false)
    }

    override fun onWindowFocusChanged(oui: Boolean) {
        super.onWindowFocusChanged(oui)
        if (!oui) return
        pleinEcran()
        capturer() // Android rend le curseur dès que la fenêtre perd la main
    }

    /** Un téléphone tourné ou une télécommande qui se reconnecte peut faire perdre la capture. */
    override fun onConfigurationChanged(c: Configuration) {
        super.onConfigurationChanged(c)
        if (hasWindowFocus()) capturer()
    }

    override fun onResume() {
        super.onResume()
        page.onResume()
        if (liaison == null) relier()
    }

    override fun onPause() {
        delier()
        page.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        page.destroy()
        super.onDestroy()
    }

    private fun dire(genre: String, vararg v: Number) =
        page.evaluateJavascript("window.entreeNative?.('$genre'${v.joinToString("") { ",$it" }})", null)

    // ---------- télécommande ----------

    private fun exterieur(d: InputDevice?) = d != null && !d.isVirtual && d.isExternal

    /** Lettres, chiffres, ponctuation, fonctions et défilement d'un vrai clavier : la page les reçoit telles quelles, pour ses raccourcis et la saisie. */
    private fun deClavier(k: Int) = k in KeyEvent.KEYCODE_A..KeyEvent.KEYCODE_Z || k in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 ||
        k in KeyEvent.KEYCODE_NUMPAD_0..KeyEvent.KEYCODE_NUMPAD_COMMA || k in KeyEvent.KEYCODE_F1..KeyEvent.KEYCODE_F12 ||
        k in KeyEvent.KEYCODE_GRAVE..KeyEvent.KEYCODE_AT || k in KeyEvent.KEYCODE_COMMA..KeyEvent.KEYCODE_ALT_RIGHT ||
        k in setOf(KeyEvent.KEYCODE_SPACE, KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_PAGE_DOWN, KeyEvent.KEYCODE_DEL, KeyEvent.KEYCODE_TAB,
            KeyEvent.KEYCODE_SHIFT_LEFT, KeyEvent.KEYCODE_SHIFT_RIGHT, KeyEvent.KEYCODE_PLUS, KeyEvent.KEYCODE_FORWARD_DEL, KeyEvent.KEYCODE_INSERT,
            KeyEvent.KEYCODE_MOVE_HOME, KeyEvent.KEYCODE_MOVE_END, KeyEvent.KEYCODE_CTRL_LEFT, KeyEvent.KEYCODE_CTRL_RIGHT)

    /** Les autres touches d'un appareil extérieur vont à la télécommande ; celles du téléphone restent au téléphone. */
    override fun dispatchKeyEvent(e: KeyEvent): Boolean {
        if (!exterieur(e.device)) return super.dispatchKeyEvent(e)
        if (deClavier(e.keyCode)) { page.dispatchKeyEvent(e); return true }
        if (e.repeatCount == 0 && e.action != KeyEvent.ACTION_MULTIPLE) dire("touche", e.keyCode, if (e.action == KeyEvent.ACTION_DOWN) 1 else 0)
        return true
    }

    @Deprecated("Seul moyen quand la touche « retour » est livrée à l'ancienne, voir le manifeste")
    override fun onBackPressed() {
        dire("telephone")
    }

    /** Un joystick en mode souris envoie de petits pas tant qu'il est poussé : seul leur sens compte. */
    private fun souris(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_MOVE, MotionEvent.ACTION_HOVER_MOVE -> {
                var x = e.getAxisValue(MotionEvent.AXIS_RELATIVE_X)
                var y = e.getAxisValue(MotionEvent.AXIS_RELATIVE_Y)
                if (x == 0f && y == 0f && e.isFromSource(InputDevice.SOURCE_MOUSE_RELATIVE)) {
                    x = e.x
                    y = e.y
                }
                if (x == 0f && y == 0f) return true
                val l = hypot(x, y)
                // Huit directions : un léger travers ne fait pas dévier.
                diriger(if (abs(x) / l < .4f) 0f else sign(x), if (abs(y) / l < .4f) 0f else sign(y))
                fil.removeCallbacks(lacher)
                fil.postDelayed(lacher, 140)
            }
            // Le bouton de côté arrive aussi comme touche « retour » : il n'est compté que là.
            MotionEvent.ACTION_BUTTON_PRESS, MotionEvent.ACTION_BUTTON_RELEASE -> {
                val bouton = when (e.actionButton) {
                    MotionEvent.BUTTON_PRIMARY -> 0
                    MotionEvent.BUTTON_TERTIARY -> 1
                    MotionEvent.BUTTON_SECONDARY -> 2
                    else -> return true
                }
                dire("souris", bouton, if (e.actionMasked == MotionEvent.ACTION_BUTTON_PRESS) 1 else 0)
            }
        }
        return true
    }

    private fun diriger(x: Float, y: Float) {
        if (direction == x to y) return
        direction = x to y
        dire("direction", x, y)
    }

    private fun sourisExterieure(e: MotionEvent) = e.isFromSource(InputDevice.SOURCE_MOUSE) && exterieur(e.device)

    override fun dispatchTouchEvent(e: MotionEvent) = if (sourisExterieure(e)) souris(e) else super.dispatchTouchEvent(e)

    override fun dispatchGenericMotionEvent(e: MotionEvent): Boolean {
        if (sourisExterieure(e)) return souris(e)
        if (!e.isFromSource(InputDevice.SOURCE_JOYSTICK) || e.action != MotionEvent.ACTION_MOVE) return super.dispatchGenericMotionEvent(e)
        fun axe(a: Int) = e.getAxisValue(a)
        // Croix directionnelle confondue avec le stick gauche.
        val x = axe(MotionEvent.AXIS_X).let { if (it == 0f) axe(MotionEvent.AXIS_HAT_X) else it }
        val y = axe(MotionEvent.AXIS_Y).let { if (it == 0f) axe(MotionEvent.AXIS_HAT_Y) else it }
        dire("sticks", x, y, axe(MotionEvent.AXIS_Z), axe(MotionEvent.AXIS_RZ))
        return true
    }

    private companion object {
        const val HOTE = "explorateur.localhost"
        /** Sources de la haute définition : hôte, début du chemin. */
        val SOURCES = mapOf(
            "data.geopf.fr" to listOf("/wmts"),
            "gibs.earthdata.nasa.gov" to listOf("/wmts/"),
            "trek.nasa.gov" to listOf("/tiles/"),
            "s3.amazonaws.com" to listOf("/elevation-tiles-prod/terrarium/"),
            "assets.science.nasa.gov" to listOf("/content/dam/science/cds/svs/", "/dynamicimage/assets/science/psd/photojournal/"),
        )
        /** Photos d'Apollo : ce service n'autorise pas les autres sites, l'application les demande donc elle-même. */
        const val PHOTOS = "images-assets.nasa.gov"
        const val DEMANDE_POSITION = 1
        const val JOURNAL = "Explorateur"
        const val REPRISE = "reprise"
    }
}
