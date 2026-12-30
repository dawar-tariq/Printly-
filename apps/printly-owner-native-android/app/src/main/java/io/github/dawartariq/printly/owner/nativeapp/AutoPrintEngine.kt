package io.github.dawartariq.printly.owner.nativeapp

import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.URI
import java.security.MessageDigest
import java.util.UUID
import javax.net.ssl.HttpsURLConnection

/** Isolated candidate only. Not connected to app sessions, polling or UI yet.
 * The system PrintManager is intentionally NOT used: it requires user review.
 * IPPS works only with printers supporting native PDF and all requested options.
 */
data class AutoPrintJob(
    val id: String, val shopId: String, val sha256: String,
    val copies: Int, val paper: String, val color: String, val sides: String,
)
data class AutoPrintDevice(
    val shopId: String, val enabled: Boolean, val ippsUri: String,
    val pdfSupported: Boolean, val papers: Set<String>,
    val colors: Set<String>, val sides: Set<String>,
)
enum class AutoPrintResult { SUBMITTED, NEEDS_REVIEW, ALREADY_RECORDED }

object AutoPrintProtocol {
    const val MAX_PDF_BYTES = 20 * 1024 * 1024
    private val media = mapOf("A4" to "iso_a4_210x297mm", "A3" to "iso_a3_297x420mm", "A5" to "iso_a5_148x210mm", "Legal" to "na_legal_8.5x14in")
    private fun uuid(value: String) { require(UUID.fromString(value).toString() == value) }

    fun validate(job: AutoPrintJob, device: AutoPrintDevice, pdf: ByteArray) {
        uuid(job.id); uuid(job.shopId)
        require(device.enabled && job.shopId == device.shopId && device.pdfSupported)
        require(job.copies in 1..100 && job.paper in media && job.paper in device.papers)
        require(job.color in setOf("bw", "color") && job.color in device.colors)
        require(job.sides in setOf("single", "duplex") && job.sides in device.sides)
        require(pdf.size in 5..MAX_PDF_BYTES && pdf.copyOfRange(0, 5).contentEquals("%PDF-".toByteArray()))
        val hash = MessageDigest.getInstance("SHA-256").digest(pdf).joinToString("") { "%02x".format(it.toInt() and 255) }
        require(job.sha256.matches(Regex("[0-9a-f]{64}")) && hash == job.sha256)
        endpoint(device.ippsUri)
    }

    fun endpoint(ippsUri: String): URI {
        val uri = URI(ippsUri)
        require(uri.scheme == "ipps" && !uri.host.isNullOrBlank() && uri.rawUserInfo == null && uri.rawQuery == null && uri.rawFragment == null)
        require(uri.port == -1 || uri.port in 1..65535)
        require(uri.path.startsWith("/") && ippsUri.length <= 512)
        return URI("https", null, uri.host, if (uri.port == -1) 631 else uri.port, uri.path, null, null)
    }

    /** IPP 2.0 Print-Job. TLS identity checking is left at platform defaults. */
    fun request(job: AutoPrintJob, device: AutoPrintDevice, pdf: ByteArray, requestId: Int): ByteArray {
        validate(job, device, pdf)
        require(requestId > 0)
        val bytes = ByteArrayOutputStream()
        val out = DataOutputStream(bytes)
        out.writeByte(2); out.writeByte(0); out.writeShort(2); out.writeInt(requestId)
        fun attr(tag: Int, name: String, value: ByteArray) {
            val key = name.toByteArray(Charsets.UTF_8)
            out.writeByte(tag); out.writeShort(key.size); out.write(key); out.writeShort(value.size); out.write(value)
        }
        fun text(tag: Int, name: String, value: String) = attr(tag, name, value.toByteArray(Charsets.UTF_8))
        out.writeByte(1) // operation attributes
        text(0x47, "attributes-charset", "utf-8")
        text(0x48, "attributes-natural-language", "en")
        text(0x45, "printer-uri", device.ippsUri)
        text(0x42, "requesting-user-name", "Printly")
        text(0x42, "job-name", "Printly-${job.id}") // no customer name
        text(0x49, "document-format", "application/pdf")
        out.writeByte(2) // job attributes
        val copyBytes = ByteArrayOutputStream().also { DataOutputStream(it).writeInt(job.copies) }.toByteArray()
        attr(0x21, "copies", copyBytes)
        text(0x44, "media", media.getValue(job.paper))
        text(0x44, "print-color-mode", if (job.color == "bw") "monochrome" else "color")
        text(0x44, "sides", if (job.sides == "single") "one-sided" else "two-sided-long-edge")
        text(0x44, "multiple-document-handling", "separate-documents-collated-copies")
        out.writeByte(3); out.write(pdf)
        return bytes.toByteArray()
    }

    fun accepted(header: ByteArray, requestId: Int): Boolean {
        if (header.size != 8 || requestId <= 0) return false
        val input = java.io.DataInputStream(header.inputStream())
        val major = input.readUnsignedByte(); input.readUnsignedByte()
        val status = input.readUnsignedShort(); val actualId = input.readInt()
        // Attribute substitution/ignored options is NOT considered success.
        return major in 1..2 && status == 0 && actualId == requestId
    }
}

/** No retry here: an I/O exception may happen after paper was already spooled. */
class IppsAutoPrintTransport {
    fun submit(job: AutoPrintJob, device: AutoPrintDevice, pdf: ByteArray): Boolean {
        val requestId = java.security.SecureRandom().nextInt(Int.MAX_VALUE - 1) + 1
        val request = AutoPrintProtocol.request(job, device, pdf, requestId)
        val connection = AutoPrintProtocol.endpoint(device.ippsUri).toURL().openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 10_000; connection.readTimeout = 30_000
            connection.requestMethod = "POST"; connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/ipp")
            connection.setFixedLengthStreamingMode(request.size)
            connection.outputStream.use { it.write(request) }
            if (connection.responseCode != 200 || connection.contentType?.substringBefore(';')?.trim() != "application/ipp") return false
            val header = ByteArray(8)
            connection.inputStream.use { java.io.DataInputStream(it).readFully(header) }
            return AutoPrintProtocol.accepted(header, requestId)
        } finally { connection.disconnect() }
    }
}

/** Use only an app-private directory. Existing claims are never replayed,
 * even if a previous process died before the transport returned.
 */
class AutoPrintEngine(private val stateDirectory: File) {
    fun submit(job: AutoPrintJob, device: AutoPrintDevice, pdf: ByteArray,
               transport: (AutoPrintJob, AutoPrintDevice, ByteArray) -> Boolean): AutoPrintResult {
        // Freeze bytes to prevent mutation after checking their digest.
        val frozen = pdf.copyOf()
        AutoPrintProtocol.validate(job, device, frozen)
        require(stateDirectory.isDirectory || stateDirectory.mkdirs())
        val journal = File(stateDirectory, "${job.id}.state")
        if (!journal.createNewFile()) return AutoPrintResult.ALREADY_RECORDED
        // Empty journal after a crash is also a durable no-replay marker.
        FileOutputStream(journal).use { it.write("needs_review".toByteArray()); it.fd.sync() }
        val submitted = try { transport(job, device, frozen) } catch (_: Exception) { false }
        if (submitted) FileOutputStream(journal).use { it.write("submitted".toByteArray()); it.fd.sync() }
        return if (submitted) AutoPrintResult.SUBMITTED else AutoPrintResult.NEEDS_REVIEW
    }
}
