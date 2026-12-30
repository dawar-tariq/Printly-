package io.github.dawartariq.printly.owner.nativeapp

import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files
import java.security.MessageDigest

class AutoPrintEngineTest {
    private val pdf = "%PDF-1.7\nsynthetic fixture".toByteArray()
    private val shop = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    private val hash = MessageDigest.getInstance("SHA-256").digest(pdf).joinToString("") { "%02x".format(it.toInt() and 255) }
    private val job = AutoPrintJob("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", shop, hash, 2, "A4", "bw", "duplex")
    private val device = AutoPrintDevice(shop, true, "ipps://printer.example:631/ipp/print", true, setOf("A4"), setOf("bw"), setOf("duplex"))

    private fun invalid(block: () -> Unit) {
        try { block(); fail("Expected rejection") } catch (_: IllegalArgumentException) { }
    }

    @Test fun strictValidation() {
        AutoPrintProtocol.validate(job, device, pdf)
        invalid { AutoPrintProtocol.validate(job.copy(copies = 0), device, pdf) }
        invalid { AutoPrintProtocol.validate(job.copy(shopId = job.id), device, pdf) }
        invalid { AutoPrintProtocol.validate(job.copy(color = "color"), device, pdf) }
        invalid { AutoPrintProtocol.validate(job.copy(sha256 = "0".repeat(64)), device, pdf) }
        invalid { AutoPrintProtocol.validate(job, device.copy(enabled = false), pdf) }
        invalid { AutoPrintProtocol.validate(job, device.copy(pdfSupported = false), pdf) }
        invalid { AutoPrintProtocol.endpoint("ipp://printer.example/ipp/print") }
        invalid { AutoPrintProtocol.endpoint("ipps://user:secret@printer.example/ipp/print") }
        invalid { AutoPrintProtocol.endpoint("ipps://printer.example/ipp/print?override=1") }
    }

    @Test fun encodesIppPrintOptions() {
        val request = AutoPrintProtocol.request(job, device, pdf, 7)
        assertArrayEquals(byteArrayOf(2, 0, 0, 2, 0, 0, 0, 7, 1), request.copyOfRange(0, 9))
        val text = request.toString(Charsets.ISO_8859_1)
        assertTrue(text.contains("iso_a4_210x297mm"))
        assertTrue(text.contains("two-sided-long-edge"))
        assertTrue(text.contains("monochrome"))
        assertTrue(text.contains("application/pdf"))
        assertArrayEquals(pdf, request.copyOfRange(request.size - pdf.size, request.size))
    }

    @Test fun rejectsIppSubstitutionAndWrongRequest() {
        val header = byteArrayOf(2, 0, 0, 0, 0, 0, 0, 7)
        assertTrue(AutoPrintProtocol.accepted(header, 7))
        assertFalse(AutoPrintProtocol.accepted(header, 8))
        header[3] = 1 // successful-ok-ignored-or-substituted-attributes
        assertFalse(AutoPrintProtocol.accepted(header, 7))
        assertFalse(AutoPrintProtocol.accepted(byteArrayOf(), 7))
    }

    @Test fun successfulSubmissionIsNotPhysicalCompletionOrReplayable() {
        val directory = Files.createTempDirectory("printly-test").toFile()
        try {
            val engine = AutoPrintEngine(directory)
            var calls = 0
            assertEquals(AutoPrintResult.SUBMITTED, engine.submit(job, device, pdf) { _, _, _ -> calls++; true })
            assertEquals(AutoPrintResult.ALREADY_RECORDED, engine.submit(job, device, pdf) { _, _, _ -> calls++; true })
            assertEquals(1, calls)
        } finally { directory.deleteRecursively() }
    }

    @Test fun uncertaintyIsNeverAutomaticallyReplayed() {
        val directory = Files.createTempDirectory("printly-test").toFile()
        try {
            val engine = AutoPrintEngine(directory)
            assertEquals(AutoPrintResult.NEEDS_REVIEW, engine.submit(job, device, pdf) { _, _, _ -> throw java.io.IOException("synthetic") })
            assertEquals(AutoPrintResult.ALREADY_RECORDED, engine.submit(job, device, pdf) { _, _, _ -> fail("Must not retry"); false })
        } finally { directory.deleteRecursively() }
    }
}
