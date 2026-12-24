using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

class Focus : ApplicationContext {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint id);
  [StructLayout(LayoutKind.Sequential)] struct Input {public uint size,time;}
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Input info);
  int desktopPid;
  NamedPipeClientStream desktop;
  string Sample(){
    var input=new Input{size=8};
    if(!GetLastInputInfo(ref input))return "other";
    if(unchecked((uint)Environment.TickCount-input.time)>=180000)return "away";
    var window=GetForegroundWindow();
    uint id;
    if(window==IntPtr.Zero || GetWindowThreadProcessId(window,out id)==0)return "other";
    try{
      using(var process=Process.GetProcessById((int)id)){
        if(id==desktopPid)return "study";
        switch(process.ProcessName.ToLowerInvariant()){
          case "chrome":return "chrome";
          case "code":case "devenv":case "pycharm64":case "idea64":case "rstudio":return "editor";
          case "winword":case "excel":case "powerpnt":case "onenote":return "office";
          case "discord":case "steam":return "social";
          default:return "other";
        }
      }
    }catch{return "other";}
  }
  public class Command {public string source{get;set;} public int match{get;set;} public string type{get;set;} public bool remind{get;set;} public bool clear{get;set;} public int minutes{get;set;}}
  readonly BinaryWriter output=new BinaryWriter(Console.OpenStandardOutput());
  readonly JavaScriptSerializer json=new JavaScriptSerializer();
  readonly Control dispatcher=new Control();
  readonly NotifyIcon tray=new NotifyIcon();
  readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=3000};
  readonly Stopwatch lease=new Stopwatch();
  class Reminder : Form {
    protected override bool ShowWithoutActivation {get{return true;}}
  }
  Form card;
  bool started,closed;
  void Send(object value){
    if(desktop==null){ToChrome(value);return;}
    try{SessionPipe.Write(desktop,json.Serialize(value));}catch{Stop();}
  }
  void ToChrome(object value){
    if(closed)return;
    try{
      byte[] bytes=System.Text.Encoding.UTF8.GetBytes(json.Serialize(value));
      output.Write(bytes.Length);output.Write(bytes);output.Flush();
    }catch{Stop();}
  }
  void Stop(){
    if(closed)return;
    closed=true;timer.Stop();tray.Visible=false;tray.Dispose();
    if(card!=null)card.Close();
    ExitThread();
  }
  void Pause(){Send(new {type="pause"});Stop();}
  void ShowCard(){
    if(card!=null && !card.IsDisposed)return;
    card=new Reminder{Text="After Hours",BackColor=Color.FromArgb(22,30,47),ForeColor=Color.Wheat,
      ClientSize=new Size(352,106),StartPosition=FormStartPosition.Manual,TopMost=true,
      ShowInTaskbar=false,FormBorderStyle=FormBorderStyle.FixedToolWindow};
    var bounds=Screen.PrimaryScreen.WorkingArea;
    card.Location=new Point(bounds.Right-card.Width-16,bounds.Bottom-card.Height-16);
    card.Controls.Add(new Label{Text="Three minutes away from your goal. Still researching?",Left=12,Top=14,Width=330,Height=36});
    string[] names={"Dismiss","Research","Take a break"};
    for(int i=0;i<3;i++){
      int index=i;
      var button=new Button{Left=10+i*112,Top=55,Width=106,Height=34,Text=names[i],FlatStyle=FlatStyle.Flat};
      button.Click+=(s,e)=>{card.Close();if(index==1)Send(new {type="research"});if(index==2)Pause();};
      card.Controls.Add(button);
    }
    card.Show();
  }
  void Pair(){
    desktop=new NamedPipeClientStream(".",SessionPipe.Name,PipeDirection.InOut,PipeOptions.Asynchronous,
      System.Security.Principal.TokenImpersonationLevel.Identification);
    desktop.Connect(1500);
    desktopPid=SessionPipe.Verify(desktop,false);
    var start=json.DeserializeObject(SessionPipe.Read(desktop,65536));
    ToChrome(new {type="preferences",settings=start});
    new Thread(()=>{
      try{
        while(true){
          var ack=new JavaScriptSerializer().Deserialize<Command>(SessionPipe.Read(desktop,1024));
          if(ack.type!="ack")break;
          dispatcher.BeginInvoke((Action)(()=>Handle(ack)));
        }
      }catch{}
      Environment.Exit(0);
    }){IsBackground=true}.Start();
    Handle(new Command{type="start"});
  }
  void Handle(Command c){
    if(closed)return;
    if(!started && c.type=="ping"){Send(new {type="pong"});return;}
    if(!started && c.type=="start"){
      started=true;
      Send(new {type="ready"});
      if(MessageBox.Show("Allow After Hours to monitor this session? Active app categories, idle time and Chrome title matches stay local. Use the tray to stop.","After Hours",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){Stop();return;}
      if(closed)return;
      tray.Visible=true;lease.Restart();timer.Start();Tick();
    }else if(timer.Enabled && c.type=="ack"){
      lease.Restart();
      tray.Text="After Hours | Monitoring | "+c.minutes+" min focused";
      if(c.clear && card!=null && !card.IsDisposed)card.Close();
      else if(c.remind)ShowCard();
    }
  }
  void Tick(){
    if(lease.ElapsedMilliseconds>12000){Stop();return;}
    var source=Sample();
    if(desktop==null || source=="chrome")ToChrome(new {type="sample",source});
    else Send(new {type="sample",source,match=0});
  }
  void Read(){
    try{
      using(var reader=new BinaryReader(Console.OpenStandardInput())){
        while(true){
          int length=reader.ReadInt32();
          if(length<1 || length>1024)break;
          var cmd=json.Deserialize<Command>(System.Text.Encoding.UTF8.GetString(reader.ReadBytes(length)));
          dispatcher.BeginInvoke((Action)(()=>{
            if(desktop!=null){
              if(timer.Enabled && cmd.type=="signal" && cmd.match>=0 && cmd.match<=2)
                Send(new {type="sample",source=cmd.source,match=cmd.match});
            }else if(!started && cmd.type=="desktop"){
              try{Pair();}catch{Stop();}
            }else Handle(cmd);
          }));
        }
      }
    }catch{}
    Environment.Exit(0);
  }
  Focus(){
    dispatcher.CreateControl();
    tray.Icon=SystemIcons.Information;tray.Text="After Hours | Monitoring";
    var menu=new ContextMenuStrip();
    menu.Items.Add("Pause session",null,(s,e)=>Pause());
    menu.Items.Add("Stop monitoring",null,(s,e)=>Stop());
    tray.ContextMenuStrip=menu;
    timer.Tick+=(s,e)=>Tick();
    Microsoft.Win32.SystemEvents.SessionSwitch+=(s,e)=>{
      if(e.Reason==Microsoft.Win32.SessionSwitchReason.SessionLock)dispatcher.BeginInvoke((Action)Pause);
    };
    Microsoft.Win32.SystemEvents.PowerModeChanged+=(s,e)=>{
      if(e.Mode==Microsoft.Win32.PowerModes.Suspend)dispatcher.BeginInvoke((Action)Pause);
    };
    new Thread(Read){IsBackground=true}.Start();
  }
  [STAThread] static void Main(string[] args){
    if(args.Length==1 && args[0]=="--probe"){
      // An explicit diagnostics run checks API availability without identifying any app.
      var info=new Input{size=8};
      Console.WriteLine("Input API available: "+GetLastInputInfo(ref info)+"; foreground handle available: "+(GetForegroundWindow()!=IntPtr.Zero));
      return;
    }
    Application.EnableVisualStyles();
    Application.Run(new Focus());
  }
}
