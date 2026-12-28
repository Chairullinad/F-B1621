package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.core.util.sanitizeDecimalInput
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kotlin.test.Test
import kotlin.test.assertEquals

class InputSanitizerTest {

    @Test
    fun sanitizeIntegerInputRemovesLeadingZerosWhenTypingDigits() {
        assertEquals("", sanitizeIntegerInput(""))
        assertEquals("", sanitizeIntegerInput("abc"))
        assertEquals("0", sanitizeIntegerInput("0"))
        assertEquals("0", sanitizeIntegerInput("00"))
        assertEquals("0", sanitizeIntegerInput("000"))
        assertEquals("1", sanitizeIntegerInput("01"))
        assertEquals("100000", sanitizeIntegerInput("0100000"))
        assertEquals("50000", sanitizeIntegerInput("Rp 050.000"))
        assertEquals("100000", sanitizeIntegerInput("100000"))
    }

    @Test
    fun sanitizeDecimalInputRemovesRedundantLeadingZerosAndPreservesDecimals() {
        assertEquals("", sanitizeDecimalInput(""))
        assertEquals("", sanitizeDecimalInput("abc"))
        assertEquals("0", sanitizeDecimalInput("0"))
        assertEquals("0", sanitizeDecimalInput("00"))
        assertEquals("5", sanitizeDecimalInput("05"))
        assertEquals("5", sanitizeDecimalInput("005"))
        assertEquals("0.5", sanitizeDecimalInput("0.5"))
        assertEquals("0.5", sanitizeDecimalInput("00.5"))
        assertEquals("0.5", sanitizeDecimalInput(".5"))
        assertEquals("0.5", sanitizeDecimalInput(",5"))
        assertEquals("0.", sanitizeDecimalInput("0."))
        assertEquals("0.", sanitizeDecimalInput("00."))
        assertEquals("5.25", sanitizeDecimalInput("05,25"))
        assertEquals("12.34", sanitizeDecimalInput("12.3.4"))
    }
}
