using System;
using System.IO;
using System.IO.Pipes;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Security.Principal;
using Microsoft.Win32.SafeHandles;

// One local pipe per Windows account and sign-in session. Verify both executable
// paths before exchanging any preferences or categorical activity.
internal static class SessionPipe {
    [DllImport("kernel32.dll")] static extern bool GetNamedPipeClientProcessId(SafePipeHandle handle, out uint pid);
    [DllImport("kernel32.dll")] static extern bool GetNamedPipeServerProcessId(SafePipeHandle handle, out uint pid);
    internal static string Name {
        get {
            return "AfterHours.Focus." + WindowsIdentity.GetCurrent().User.Value + "." + Process.GetCurrentProcess().SessionId;
        }
    }

    internal static int Verify(PipeStream pipe, bool server) {
        uint pid;
        if (!(server ? GetNamedPipeClientProcessId(pipe.SafePipeHandle, out pid)
                     : GetNamedPipeServerProcessId(pipe.SafePipeHandle, out pid)))
            throw new IOException("Missing peer");
        using (var peer = Process.GetProcessById((int)pid))
        using (var self = Process.GetCurrentProcess()) {
#if PROBE
            const string app = "Probe.exe";
#else
            const string app = "AfterHours.exe";
#endif
            var expected = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, server ? "Focus.exe" : app);
            if (peer.SessionId != self.SessionId ||
                !String.Equals(peer.MainModule.FileName, expected, StringComparison.OrdinalIgnoreCase))
                throw new IOException("Unexpected peer");
        }
        return (int)pid;
    }

    internal static string Read(Stream stream, int limit) {
        var reader = new BinaryReader(stream);
        int length = reader.ReadInt32();
        if (length < 1 || length > limit) throw new InvalidDataException();
        byte[] data = reader.ReadBytes(length);
        if (data.Length != length) throw new EndOfStreamException();
        return Encoding.UTF8.GetString(data);
    }

    internal static void Write(Stream stream, string json) {
        var data = Encoding.UTF8.GetBytes(json);
        if (data.Length > 65536) throw new InvalidDataException();
        var writer = new BinaryWriter(stream);
        writer.Write(data.Length);
        writer.Write(data);
        writer.Flush();
    }
}
