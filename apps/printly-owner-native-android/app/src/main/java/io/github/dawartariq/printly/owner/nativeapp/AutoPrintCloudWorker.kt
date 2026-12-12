package io.github.dawartariq.printly.owner.nativeapp

import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import javax.net.ssl.HttpsURLConnection
import java.net.URL

/** QA-only blocking worker: invoke on Dispatchers.IO, never on the UI thread.
 * Pairing UI, encrypted device-token storage and lifecycle scheduling still need
 * wiring. No payment secret is accepted or embedded in the APK.
 */
class AutoPrintCloudWorker(private val directory: File) {
    private fun persist(file: File, text: String) {
        FileOutputStream(file).use { it.write(text.toByteArray()); it.fd.sync() }
    }
    private fun call(token: String, body: JSONObject): JSONObject {
        require(BuildConfig.ISOLATED_TEST_MODE)
        require(token.matches(Regex("[a-f0-9]{64}")))
        val connection = URL("https://printly-native-test.vercel.app/api/print-agent").openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.requestMethod = "POST"; connection.doOutput = true
            connection.connectTimeout = 10000; connection.readTimeout = 60000
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Content-Type", "application/json")
            val data = body.toString().toByteArray()
            connection.setFixedLengthStreamingMode(data.size)
            connection.outputStream.use { it.write(data) }
            require(connection.responseCode == 200) { "Print queue unavailable" }
            val raw = connection.inputStream.use { stream ->
                val bytes = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val count = stream.read(buffer)
                    if (count < 0) break
                    require(bytes.size() + count <= 30 * 1024 * 1024)
                    bytes.write(buffer, 0, count)
                }
                bytes.toString("UTF-8")
            }
            return JSONObject(raw)
        } finally { connection.disconnect() }
    }

    @Synchronized fun cycle(token: String, device: AutoPrintDevice): String {
        require(BuildConfig.ISOLATED_TEST_MODE && device.enabled)
        require(directory.isDirectory || directory.mkdirs())
        val pending = File(directory, "cloud-claim")
        if (!pending.exists()) persist(pending, UUID.randomUUID().toString())
        val claim = pending.readText()
        require(UUID.fromString(claim).toString() == claim)
        val response = call(token, JSONObject().put("action", "claim").put("claim_id", claim))
        val value = response.optJSONObject("job") ?: return "waiting"
        if (value.getString("state") != "claimed") { pending.delete(); return "acknowledged" }
        require(value.getString("claim_id") == claim && value.getInt("version") == 1)
        val job = AutoPrintJob(value.getString("id"), value.getString("shop_id"), value.getString("sha256"), value.getInt("copies"), value.getString("paper_size"), value.getString("color"), value.getString("sides"))
        val pdf = Base64.decode(response.getString("pdf_base64"), Base64.NO_WRAP)
        val result = AutoPrintEngine(File(directory, "jobs")).submit(job, device, pdf) { j, d, bytes -> IppsAutoPrintTransport().submit(j, d, bytes) }
        val outcome = when(result) {
            AutoPrintResult.SUBMITTED -> "submitted"
            AutoPrintResult.NEEDS_REVIEW -> "needs_review"
            AutoPrintResult.ALREADY_RECORDED -> {
                val state = File(File(directory, "jobs"), "${job.id}.state").readText()
                if (state == "submitted") "submitted" else "needs_review"
            }
        }
        val finished = call(token, JSONObject().put("action", "finish").put("claim_id", claim).put("outcome", outcome))
        require(finished.optJSONObject("job")?.optString("state") == outcome)
        pending.delete()
        return outcome
    }
}
