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
    readonly string mode;
    readonly double ratio;
    IntPtr content;
    delegate bool ChildProc(IntPtr h,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent,ChildProc cb,IntPtr data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,System.Text.StringBuilder name,int capacity);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int key,out RECT rect,int size);
    static Rectangle Rect(RECT r){return Rectangle.FromLTRB(r.x,r.y,r.right,r.bottom);}
    static Rectangle Frame(IntPtr h, RECT fallback){
        RECT r;
        return DwmGetWindowAttribute(h,9,out r,16)==0?Rect(r):Rect(fallback);
    }
    Rectangle Locate(Point click){
        if(mode=="monitor")return Screen.FromPoint(click).Bounds;
        RECT r;
        if(!GetWindowRect(target,out r))return Rectangle.Empty;
        Rectangle frame=Frame(target,r);
        if(mode!="browser")return frame;
        Rectangle best=Rectangle.Empty;
        double score=0.1;
        EnumChildWindows(target,delegate(IntPtr child,IntPtr data){
            RECT inner;
            var name=new System.Text.StringBuilder(128);
            GetClassName(child,name,128);
            if(!name.ToString().StartsWith("Chrome_RenderWidgetHostHWND")||!IsWindowVisible(child)||!GetWindowRect(child,out inner))return true;
            var rect=Rectangle.Intersect(frame,Rect(inner));
            if(rect.Width<60||rect.Height<60||!rect.Contains(click))return true;
            double diff=Math.Abs((double)rect.Width/rect.Height/ratio-1);
            if(diff<score){score=diff;best=rect;content=child;}
            return true;
        },IntPtr.Zero);
        if(!best.IsEmpty)return best;
        // For browsers without an exposed render child, fit a bottom-aligned viewport.
        int height=Math.Min(frame.Height,(int)Math.Round(frame.Width/ratio));
        int width=Math.Min(frame.Width,(int)Math.Round(height*ratio));
        return new Rectangle(frame.Left+(frame.Width-width)/2,frame.Bottom-height,width,height);
    }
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
    Overlay(string surface,double aspect){
        mode=surface;ratio=aspect;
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
        MouseUp+=(s,e)=>{
            if(!picking||e.Button!=MouseButtons.Left){Close();return;}
            Point click=PointToScreen(e.Location);
            Hide();
            target=GetAncestor(WindowFromPoint(click),2);
            if(target==IntPtr.Zero||!GetWindowRect(target,out original)){Close();return;}
            var rect=Locate(click);
            if(!rect.Contains(click)||rect.Width<60||rect.Height<60){Close();return;}
            picking=false;
            Opacity=1;
            BackColor=TransparencyKey=Color.FromArgb(1,2,3);
            Cursor=Cursors.Default;
            RecreateHandle();
            Bounds=rect;
            Show();
            SetWindowDisplayAffinity(Handle,0x11);
            RegisterHotKey(Handle,1,6,(uint)Keys.F8);
            Console.WriteLine(mode=="browser" && content==IntPtr.Zero?"estimated":"ready");
            check.Start();
        };
        check.Tick+=(s,e)=>{
            RECT r;
            if(!GetWindowRect(target,out r)||!IsWindowVisible(target)||IsIconic(target)){Close();return;}
            if(mode=="monitor")return;
            if(content!=IntPtr.Zero){
                RECT inner;
                if(!IsWindowVisible(content)||!GetWindowRect(content,out inner)){Close();return;}
                Rectangle next=Rectangle.Intersect(Frame(target,r),Rect(inner));
                if(next.Width<60||next.Height<60){Close();return;}
                if(Bounds!=next)Bounds=next;
            }else if(!original.Equals(r)){
                if(mode=="browser"&&(r.right-r.x!=original.right-original.x||r.bottom-r.y!=original.bottom-original.y)){Close();return;}
                Bounds=mode=="browser"?new Rectangle(Left+r.x-original.x,Top+r.y-original.y,Width,Height):Frame(target,r);
            }
            original=r;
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
            e.Graphics.DrawString("PLYT   공유 중인 원본 안쪽을 한 번 클릭하세요   ·   Esc 취소",font,Brushes.White,40,40);

        }else if(bitmap!=null){
            e.Graphics.InterpolationMode=InterpolationMode.NearestNeighbor;
            e.Graphics.DrawImage(bitmap,ClientRectangle);
        }
    }
    [STAThread] static void Main(string[] args){
        try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{SetProcessDPIAware();}
        double ratio;
        if(args.Length!=2||!double.TryParse(args[1],System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out ratio)||!(ratio>0 && ratio<100))return;
        Application.Run(new Overlay(args[0],ratio));
    }
}
