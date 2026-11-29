package com.ambientlight

import java.nio.ByteBuffer
import org.junit.Assert.assertArrayEquals
import org.junit.Test

class FramePackingTest {
    @Test fun handlesPaddingAndShortFinalRow() {
        for (stride in listOf(4, 6)) {
            val rowStride = 2 * stride + 5
            val buffer = ByteBuffer.allocate(1 + rowStride + stride + 4)
            val expected = ByteArray(16) { it.toByte() }
            for (i in expected.indices) {
                buffer.put(1 + i / 8 * rowStride + (i / 4 % 2) * stride + i % 4, expected[i])
            }
            buffer.position(1)
            assertArrayEquals(expected, packRgba(buffer, 2, 2, rowStride, stride))
        }
    }
}
