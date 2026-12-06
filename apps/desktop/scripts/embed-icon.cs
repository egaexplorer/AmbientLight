using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

internal static class EmbedIcon
{
    private const int Icon = 3;
    private const int IconGroup = 14;
    // The pinned Electron runtime stores its default app icon in group 1, language en-US.
    private const int AppIconGroup = 1;
    private const ushort Language = 1033;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr BeginUpdateResource(string path, bool deleteExistingResources);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool UpdateResource(IntPtr update, IntPtr type, IntPtr name,
        ushort language, byte[] data, uint size);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool EndUpdateResource(IntPtr update, bool discard);

    private static void WriteResource(IntPtr update, int type, int id, byte[] data)
    {
        if (!UpdateResource(update, (IntPtr)type, (IntPtr)id, Language, data, (uint)data.Length))
            throw new Win32Exception();
    }

    private static void Main(string[] args)
    {
        byte[] ico = File.ReadAllBytes(args[1]);
        const int headerSize = 6;
        const int fileEntrySize = 16;
        const int groupEntrySize = 14;
        if (ico.Length < headerSize || BitConverter.ToUInt16(ico, 0) != 0 || BitConverter.ToUInt16(ico, 2) != 1)
            throw new InvalidDataException("Expected an ICO file.");

        int count = BitConverter.ToUInt16(ico, 4);
        int directoryEnd = headerSize + count * fileEntrySize;
        if (count == 0 || directoryEnd > ico.Length)
            throw new InvalidDataException("Invalid ICO directory.");

        byte[] group = new byte[headerSize + count * groupEntrySize];
        Buffer.BlockCopy(ico, 0, group, 0, headerSize);

        IntPtr update = BeginUpdateResource(args[0], false);
        if (update == IntPtr.Zero) throw new Win32Exception();

        bool complete = false;
        try
        {
            for (int index = 0; index < count; index++)
            {
                int fileEntry = headerSize + index * fileEntrySize;
                int groupEntry = headerSize + index * groupEntrySize;
                int size = BitConverter.ToInt32(ico, fileEntry + 8);
                int offset = BitConverter.ToInt32(ico, fileEntry + 12);
                if (size <= 0 || offset < directoryEnd || offset > ico.Length - size)
                    throw new InvalidDataException("Invalid ICO image range.");

                int id = index + 1;
                byte[] image = new byte[size];
                Buffer.BlockCopy(ico, offset, image, 0, size);
                WriteResource(update, Icon, id, image);

                // Icon group entries store a resource ID in place of the ICO file offset.
                Buffer.BlockCopy(ico, fileEntry, group, groupEntry, 12);
                Buffer.BlockCopy(BitConverter.GetBytes((ushort)id), 0, group, groupEntry + 12, 2);
            }
            WriteResource(update, IconGroup, AppIconGroup, group);
            complete = true;
        }
        finally
        {
            if (!EndUpdateResource(update, !complete) && complete) throw new Win32Exception();
        }
    }
}
