using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.IO;

class Overlay : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr handle,int id,uint mods,uint key);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr handle,uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr handle,out RECT r);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr handle,uint mode);
    [StructLayout(LayoutKind.Sequential)] struct RECT {public int x,y,right,bottom;}
    bool picking=true;
    Point? start;
    Rectangle selection;
    IntPtr target;
    RECT original;
    Bitmap bitmap;
    Timer check=new Timer { Interval=150 };
    protected override CreateParams CreateParams {
        get { var p=base.CreateParams; p.ExStyle|=0x80; if(!picking)p.ExStyle|=0x80000|0x20|0x08000000; return p; }
    }
    protected override bool ShowWithoutActivation {get{return !picking;}}
    protected override void WndProc(ref Message m){
        if(m.Msg==0x312){Close();return;}
        if(!picking&&m.Msg==0x84){m.Result=new IntPtr(-1);return;}
        base.WndProc(ref m);
    }
    Overlay(){
        Text="PLYT Ink";
        AutoScaleMode=AutoScaleMode.None;
        FormBorderStyle=FormBorderStyle.None;
        StartPosition=FormStartPosition.Manual;
        ShowInTaskbar=false;
        TopMost=true;
        DoubleBuffered=true;
        BackColor=Color.Black;
        Opacity=.36;
        Cursor=Cursors.Cross;
        Bounds=SystemInformation.VirtualScreen;
        KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape) Close();};
        MouseDown+=(s,e)=>{if(e.Button!=MouseButtons.Left){Close();return;}start=e.Location;};
        MouseMove+=(s,e)=>{
            if(!start.HasValue)return;
            Point a=start.Value;
            selection=Rectangle.FromLTRB(Math.Min(a.X,e.X),Math.Min(a.Y,e.Y),Math.Max(a.X,e.X),Math.Max(a.Y,e.Y));
            Invalidate();
        };
        MouseUp+=(s,e)=>{
            if(!picking||selection.Width<60||selection.Height<60){Close();return;}
            var rect=RectangleToScreen(selection);
            Hide();
            target=GetAncestor(WindowFromPoint(new Point(rect.Left+rect.Width/2,rect.Top+rect.Height/2)),2);
            if(target==IntPtr.Zero||!GetWindowRect(target,out original)){Close();return;}
            picking=false;
            Opacity=1;
            BackColor=TransparencyKey=Color.FromArgb(1,2,3);
            Cursor=Cursors.Default;
            RecreateHandle();
            Bounds=rect;
            Show();
            SetWindowDisplayAffinity(Handle,0x11);
            RegisterHotKey(Handle,1,6,(uint)Keys.F8);
            Console.WriteLine("ready");
            check.Start();
        };
        check.Tick+=(s,e)=>{
            RECT r;
            if(!GetWindowRect(target,out r)||!IsWindowVisible(target)||IsIconic(target)||!original.Equals(r)){Close();return;}
        };
        Shown+=(s,e)=>Task.Run(()=>{
            try{
                string line;
                while((line=Console.ReadLine())!=null){
                    if(line=="exit")break;
                    if(line.Length>4000000||picking)continue;
                    using(var ms=new MemoryStream(Convert.FromBase64String(line)))
                    using(var img=Image.FromStream(ms)){
                        var next=new Bitmap(img);
                        Invoke((Action)(()=>{if(bitmap!=null)bitmap.Dispose();bitmap=next;Invalidate();}));
                    }
                }
            }catch(Exception){}
            if(IsHandleCreated)BeginInvoke((Action)Close);
        });
    }
    protected override void OnPaint(PaintEventArgs e){
        if(picking){
            using(var font=new Font("Malgun Gothic",20,FontStyle.Bold))
            e.Graphics.DrawString("PLYT   원본의 영상 영역을 드래그하세요   ·   Esc 취소",font,Brushes.White,40,40);
            e.Graphics.DrawRectangle(Pens.Aqua,selection);
        }else if(bitmap!=null){
            e.Graphics.InterpolationMode=InterpolationMode.NearestNeighbor;
            e.Graphics.DrawImage(bitmap,ClientRectangle);
        }
    }
    [STAThread] static void Main(){
        try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{SetProcessDPIAware();}
        Application.Run(new Overlay());
    }
}
