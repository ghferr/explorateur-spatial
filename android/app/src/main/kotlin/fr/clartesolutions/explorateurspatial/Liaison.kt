package fr.clartesolutions.explorateurspatial

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.nio.ByteBuffer
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Liaison directe entre la tablette qui pilote et le casque qui montre, sur le réseau local, sans serveur ni Internet.
 * Chacun appelle à la ronde une fois par seconde ; quand ils se sont trouvés, la tablette envoie l'état du vol.
 *
 * En partage de connexion, l'appareil qui partage est la passerelle de l'autre : l'appel lui est aussi adressé en propre, car
 * certains téléphones ne relaient pas les appels à la ronde.
 *
 * Tout message est chiffré et authentifié (AES-GCM) par une clé tirée du code commun : sans ce code, on ne peut ni piloter le
 * casque, ni savoir ce qu'il montre. Contenu : nature (1 octet), numéro de session (8), rang (8), texte.
 * Le port n'est ouvert que pendant une liaison, l'application étant à l'écran.
 *
 * [recu] : un état du vol ; [relies] : nombre d'appareils en face. Appelés hors du fil principal.
 */
class Liaison(contexte: Context, private val pilote: Boolean, private val code: String, private val recu: (String) -> Unit, private val relies: (Int) -> Unit) {
    private val wifi = contexte.applicationContext.getSystemService(WifiManager::class.java)
    // Sans eux, Android met le Wi-Fi en veille entre deux paquets, ou écarte les appels à la ronde.
    private val reseaux = contexte.applicationContext.getSystemService(ConnectivityManager::class.java)
    private val eveil = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_LOW_LATENCY, "explorateur:liaison").apply { setReferenceCounted(false) }
    private val ronde = wifi.createMulticastLock("explorateur:liaison").apply { setReferenceCounted(false) }

    private val envois = Executors.newSingleThreadScheduledExecutor()
    private val hasard = SecureRandom()
    private val session = hasard.nextLong()
    private var rang = 0L
    private lateinit var cle: SecretKeySpec
    @Volatile private var prise: DatagramSocket? = null
    @Volatile private var finie = false
    /** Envois forcés par le Wi-Fi, quand Android lui préfère les données mobiles faute d'Internet. */
    private var secours: Pair<String, DatagramSocket>? = null
    private val autres = ConcurrentHashMap<InetAddress, Long>()
    private var nombre = -1

    // Dernier message admis : un ancien, rejoué ou en retard, est ignoré.
    private var sessionVue = 0L
    private var rangVu = -1L
    private var vuA = 0L

    fun ouvrir() {
        runCatching { eveil.acquire(); ronde.acquire() }
        envois.execute {
            val derivee = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(PBEKeySpec(code.toCharArray(), SEL, 120_000, 256))
            cle = SecretKeySpec(derivee.encoded, "AES")
            val p = try {
                DatagramSocket(null).apply { reuseAddress = true; broadcast = true; bind(InetSocketAddress(PORT)) }
            } catch (_: Exception) {
                relies(-1)
                return@execute
            }
            prise = p
            if (finie) p.close() else Thread({ ecouter(p) }, "liaison").start()
        }
        envois.scheduleWithFixedDelay({ runCatching { battre() } }, 200, 1000, TimeUnit.MILLISECONDS)
    }

    fun fermer() {
        finie = true
        envois.shutdownNow()
        prise?.close()
        runCatching { secours?.second?.close() }
        runCatching { eveil.release(); ronde.release() }
    }

    /** L'état du vol, vers chaque casque relié. */
    fun envoyer(texte: String) {
        if (finie || autres.isEmpty()) return
        runCatching { envois.execute { for (a in autres.keys) runCatching { emettre(ETAT, texte, a) } } }
    }

    private fun battre() {
        if (prise == null) return
        val limite = maintenant() - 4000
        autres.values.removeIf { it < limite }
        preparerSecours()
        for (a in autres.keys) if (!pilote) runCatching { emettre(PRESENT, "", a) }
        if (pilote || autres.isEmpty()) for (a in appels()) runCatching { emettre(if (pilote) APPEL else PRESENT, "", a) }
        if (autres.size != nombre) {
            nombre = autres.size
            relies(nombre)
        }
    }

    /** À la ronde sur chaque réseau local, y compris celui que l'appareil partage, jamais sur le réseau mobile ; et la passerelle Wi-Fi. */
    private fun appels(): Set<InetAddress> {
        val ronde = NetworkInterface.getNetworkInterfaces().asSequence()
            .filter { it.isUp && !it.isLoopback && !it.isPointToPoint && MOBILES.none { m -> it.name.startsWith(m) } }
            .flatMap { it.interfaceAddresses }.mapNotNull { it.broadcast }
        val passerelles = wifis().flatMap { reseaux.getLinkProperties(it)?.routes.orEmpty() }.filter { it.isDefaultRoute }.mapNotNull { it.gateway }
            .filter { it is Inet4Address && !it.isAnyLocalAddress }
        return (ronde + passerelles).toSet()
    }

    @Suppress("DEPRECATION") // la liste complète n'a pas d'équivalent immédiat
    private fun wifis() = reseaux.allNetworks.filter { reseaux.getNetworkCapabilities(it)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true }

    private fun preparerSecours() {
        val w = runCatching { wifis().firstOrNull { it != reseaux.activeNetwork } }.getOrNull()
        if (w?.toString() == secours?.first) return
        runCatching { secours?.second?.close() }
        secours = w?.let { runCatching { it.toString() to DatagramSocket().apply { broadcast = true; it.bindSocket(this) } }.getOrNull() }
    }

    /** Toujours depuis le fil des envois : un même rang ne sert jamais deux fois. */
    private fun emettre(nature: Byte, texte: String, a: InetAddress) {
        val t = texte.toByteArray()
        val clair = ByteBuffer.allocate(17 + t.size).put(nature).putLong(session).putLong(rang++).put(t).array()
        val iv = ByteArray(12).also(hasard::nextBytes)
        val c = Cipher.getInstance(CHIFFRE).apply { init(Cipher.ENCRYPT_MODE, cle, GCMParameterSpec(128, iv)) }
        val m = iv + c.doFinal(clair)
        val paquet = DatagramPacket(m, m.size, a, PORT)
        val direct = runCatching { prise?.send(paquet) }
        // Reçu deux fois, un message ne compte qu'une : son rang est déjà vu.
        secours?.let { (_, s) -> runCatching { s.send(paquet) } } ?: direct.getOrThrow()
    }

    private fun ecouter(p: DatagramSocket) {
        val tampon = ByteArray(4096)
        while (!finie) {
            val m = DatagramPacket(tampon, tampon.size)
            try {
                p.receive(m)
            } catch (_: Exception) {
                if (p.isClosed) return
                continue
            }
            if (m.length < 45) continue
            // Autre code, autre programme ou message abîmé : le déchiffrement échoue, on ignore.
            val b = runCatching {
                val c = Cipher.getInstance(CHIFFRE).apply { init(Cipher.DECRYPT_MODE, cle, GCMParameterSpec(128, tampon, 0, 12)) }
                ByteBuffer.wrap(c.doFinal(tampon, 12, m.length - 12))
            }.getOrNull() ?: continue
            val nature = b.get()
            val s = b.getLong()
            val r = b.getLong()
            if (s == session || (nature == PRESENT) != pilote) continue // soi-même, ou un appareil du même rôle
            if (pilote) {
                autres[m.address] = maintenant()
                continue
            }
            // Une seule tablette à la fois : une autre ne prend la suite qu'après deux secondes de silence.
            if (s == sessionVue) { if (r <= rangVu) continue } else if (maintenant() - vuA < 2000) continue
            sessionVue = s
            rangVu = r
            vuA = maintenant()
            autres.keys.retainAll(setOf(m.address))
            if (autres.put(m.address, vuA) == null) runCatching { envois.execute { runCatching { emettre(PRESENT, "", m.address) } } }
            if (nature == ETAT) recu(String(b.array(), b.position(), b.remaining()))
        }
    }

    private fun maintenant() = System.nanoTime() / 1_000_000

    private companion object {
        const val PORT = 47811
        val MOBILES = listOf("rmnet", "ccmni", "pdp", "tun", "wwan")
        const val CHIFFRE = "AES/GCM/NoPadding"
        const val APPEL: Byte = 1
        const val PRESENT: Byte = 2
        const val ETAT: Byte = 3
        val SEL = "explorateurspatial/liaison/3".toByteArray()
    }
}
