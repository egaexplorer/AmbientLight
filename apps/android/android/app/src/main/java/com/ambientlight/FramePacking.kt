package com.ambientlight

import java.nio.ByteBuffer

internal fun packRgba(buffer: ByteBuffer, width: Int, height: Int, rowStride: Int, pixelStride: Int): ByteArray {
    val pixels = ByteArray(width * height * 4)
    val start = buffer.position()
    for (y in 0 until height) {
        val row = start + y * rowStride
        if (pixelStride == 4) {
            buffer.position(row)
            buffer.get(pixels, y * width * 4, width * 4)
        } else for (x in 0 until width) for (channel in 0..3)
            pixels[(y * width + x) * 4 + channel] = buffer.get(row + x * pixelStride + channel)
    }
    return pixels
}
