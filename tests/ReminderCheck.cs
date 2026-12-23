// WinForms integration test. Never send start or call Sample. Keep stdin open via the runner.
using System;
using System.Drawing;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using System.Runtime.InteropServices;

class ReminderCheck {
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  static readonly BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic;
  static Type host;
  static object instance;
  static T Field<T>(string name){return (T)host.GetField(name,flags).GetValue(instance);}
  static void Check(bool ok,string message){if(!ok)throw new Exception(message);}
  static void Ack(bool show){
    var type=host.GetNestedType("Command");
    var msg=Activator.CreateInstance(type);
    type.GetProperty("type").SetValue(msg,"ack",null);
    type.GetProperty("minutes").SetValue(msg,15,null);
    type.GetProperty(show?"remind":"clear").SetValue(msg,true,null);
    host.GetMethod("Handle",flags).Invoke(instance,new[]{msg});
    Application.DoEvents();
  }
  static Form Card(){
    Ack(true);
    Form f=Field<Form>("card");
    Check(f!=null && f.Visible && IsWindowVisible(f.Handle) && f.TopMost,"card not shown");
    Check(Screen.FromControl(f).WorkingArea.Contains(f.Bounds),"card outside screen");
    Check(f.Controls.OfType<Button>().Count()==3,"missing controls");
    foreach(Control c in f.Controls)Check(c.Visible && f.ClientRectangle.Contains(c.Bounds),"clipped control");
    using(var bitmap=new Bitmap(f.Width,f.Height)){
      f.DrawToBitmap(bitmap,new Rectangle(Point.Empty,f.Size));
      int light=0,dark=0;
      for(int x=0;x<bitmap.Width;x++)for(int y=0;y<bitmap.Height;y++){
        if(bitmap.GetPixel(x,y).GetBrightness()>.6)light++;else dark++;
      }
      Check(light>100 && dark>100,"empty rendering");
    }
    return f;
  }
  static void Click(string text){
    var f=Card();
    f.Controls.OfType<Button>().Single(b=>b.Text==text).PerformClick();
    Application.DoEvents();
    Check(f.IsDisposed,"card did not close");
  }
  [STAThread] static int Main(string[] args){
    try{
      Application.EnableVisualStyles();
      host=Assembly.LoadFrom(args[0]).GetType("Focus",true);
      instance=Activator.CreateInstance(host,true);
      var timer=Field<Timer>("timer");
      // No foreground polling during UI tests.
      timer.Interval=int.MaxValue;timer.Start();
      var tray=Field<NotifyIcon>("tray");
      tray.Visible=true;
      if(args[1]=="watchdog"){
        Ack(false);
        System.Threading.Thread.Sleep(12500);
        var lease=Field<System.Diagnostics.Stopwatch>("lease");
        Check(lease.ElapsedMilliseconds>12000,"lease still active");
        host.GetMethod("Tick",flags).Invoke(instance,null);
      }else if(args[1]=="card"){
        var first=Card();
        Check(tray.Text.Contains("15 min focused"),"tray timer");
        Ack(true);Check(first==Field<Form>("card"),"duplicate card");
        Ack(false);Check(first.IsDisposed,"return did not close card");
        Click("Dismiss");Click("Research");Click("Take a break");
      }else{
        tray.ContextMenuStrip.Items.Cast<ToolStripItem>().Single(i=>i.Text==args[1]).PerformClick();
      }
      Check(Field<bool>("closed") && !timer.Enabled && !tray.Visible,"did not stop");
      Console.Error.WriteLine("PASS "+args[1]);return 0;
    }catch(Exception e){Console.Error.WriteLine(e);return 1;}
  }
}
