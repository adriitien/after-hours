using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

// Only an app-launched "serve" and its children enter this job. Never adopt an
// existing service or shut down processes by name, port or discovered PID.
sealed class OllamaProcess : IDisposable {
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern SafeFileHandle CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool SetInformationJobObject(SafeFileHandle job, int info, ref Limits limits, int size);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);
    // x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION, with only BasicLimitInformation.LimitFlags set.
    [StructLayout(LayoutKind.Explicit,Size=144)]
    struct Limits { [FieldOffset(16)] public uint flags; }
    [DllImport("iphlpapi.dll")]
    static extern uint GetExtendedTcpTable(byte[] table, ref int size, bool sorted, int family, int kind, int reserved);

    internal static readonly string Executable = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Ollama","ollama.exe");
    readonly SafeFileHandle job;
    readonly Process server;
    internal readonly int Port;
    internal int Id { get { return server.Id; } }
    internal bool Exited { get { return server.HasExited; } }

    // AF_INET / TCP_TABLE_OWNER_PID_LISTENER. Check before sending any text.
    internal static int Listener(int port) {
        int size=0;
        GetExtendedTcpTable(null,ref size,false,2,3,0);
        for(int attempt=0;attempt<3 && size>=4;attempt++){
            byte[] rows=new byte[size];
            if(GetExtendedTcpTable(rows,ref size,false,2,3,0)!=0)continue;
            int count=BitConverter.ToInt32(rows,0);
            for(int i=0;i<count;i++){
                int offset=4+24*i;
                if(rows[offset+8]*256+rows[offset+9]!=port)continue;
                int address=BitConverter.ToInt32(rows,offset+4);
                if(address==0x0100007f || address==0)return BitConverter.ToInt32(rows,offset+20);
            }
            return 0;
        }
        throw new InvalidOperationException("Windows could not verify the local Ollama listener.");
    }

    internal OllamaProcess() {
        if(!Environment.Is64BitProcess || !File.Exists(Executable))
            throw new InvalidOperationException("Install Ollama for this Windows user or start it manually.");
        var socket=new TcpListener(IPAddress.Loopback,0);
        try{
            socket.Start();
            Port=((IPEndPoint)socket.LocalEndpoint).Port;
        }finally{socket.Stop();}
        var start=new ProcessStartInfo(Executable,"serve"){
            WorkingDirectory=Path.GetDirectoryName(Executable),UseShellExecute=false,CreateNoWindow=true
        };
        start.EnvironmentVariables["OLLAMA_HOST"]="127.0.0.1:"+Port;
        start.EnvironmentVariables["OLLAMA_NO_CLOUD"]="1";
        start.EnvironmentVariables["OLLAMA_NUM_PARALLEL"]="1";
        start.EnvironmentVariables["OLLAMA_MAX_LOADED_MODELS"]="1";
        start.EnvironmentVariables["OLLAMA_KEEP_ALIVE"]="2m";
        start.EnvironmentVariables.Remove("OLLAMA_ORIGINS");
        job=CreateJobObject(IntPtr.Zero,null);
        try {
            var limits=new Limits{flags=0x2000}; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if(job.IsInvalid || !SetInformationJobObject(job,9,ref limits,Marshal.SizeOf(limits)))
                throw new InvalidOperationException("Windows could not isolate the optional Ollama service.");
            server=Process.Start(start);
            if(!AssignProcessToJobObject(job,server.Handle)){
                if(!server.HasExited)server.Kill();
                throw new InvalidOperationException("Ollama could not be managed safely. Start it manually.");
            }
        }catch{Dispose();throw;}
    }

    public void Dispose(){
        job.Dispose();
        if(server!=null)server.Dispose();
    }
}
