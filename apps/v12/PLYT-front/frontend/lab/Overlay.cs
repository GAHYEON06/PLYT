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
    [DllImport("user32.dll")] static extern bool EnumWindows(ChildProc cb,IntPtr data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,System.Text.StringBuilder text,int length);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h,IntPtr dc);
    [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc,int mode);
    [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr dest,int x,int y,int w,int h,IntPtr src,int sx,int sy,int sw,int sh,uint op);
    const int W=64,H=40;
    static double Score(Rectangle r, byte[] reference){
        if(r.Width<60||r.Height<60||!SystemInformation.VirtualScreen.Contains(r))return 999;
        using(var mini=new Bitmap(W,H)){
            using(var g=Graphics.FromImage(mini)){
                IntPtr dc=GetDC(IntPtr.Zero),dst=g.GetHdc();
                try{
                    SetStretchBltMode(dst,4);
                    if(!StretchBlt(dst,0,0,W,H,dc,r.X,r.Y,r.Width,r.Height,0x00CC0020))return 999;
                }finally{g.ReleaseHdc(dst);ReleaseDC(IntPtr.Zero,dc);}
            }
            double error=0,variation=0;
            for(int y=1;y<H-1;y++)for(int x=1;x<W-1;x++){
                int i=(y*W+x)*4;
                Color c=mini.GetPixel(x,y);
                error+=Math.Abs(c.R-reference[i])+Math.Abs(c.G-reference[i+1])+Math.Abs(c.B-reference[i+2]);
                variation+=Math.Abs(reference[i]-reference[i-4])+Math.Abs(reference[i+1]-reference[i-3])+Math.Abs(reference[i+2]-reference[i-2]);
            }
            return variation<5000?999:error/(3*(W-2)*(H-2));
        }
    }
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
    Rectangle Find(string label,byte[] pixels){
        double best=999,second=999;
        Rectangle chosen=Rectangle.Empty;
        IntPtr winner=IntPtr.Zero,view=IntPtr.Zero;
        if(mode=="monitor"){
            foreach(var screen in Screen.AllScreens){
                var bounds=screen.Bounds;
                if(Math.Abs((double)bounds.Width/bounds.Height/ratio-1)>.03)continue;
                double value=Screen.AllScreens.Length==1?0:Score(bounds,pixels);
                if(value<best){second=best;best=value;chosen=bounds;}else second=Math.Min(value,second);
            }
        }else EnumWindows(delegate(IntPtr h,IntPtr unused){
            RECT r;
            if(!IsWindowVisible(h)||IsIconic(h)||!GetWindowRect(h,out r))return true;
            var title=new System.Text.StringBuilder(512);
            GetWindowText(h,title,512);
            if(title.Length==0||title.ToString().Contains("PLYT · 미디어 테스트"))return true;
            var frame=Frame(h,r);
            if(frame.Width<80||frame.Height<80)return true;
            var center=new Point(frame.Left+frame.Width/2,frame.Top+frame.Height/2);
            var candidate=frame;
            IntPtr child=IntPtr.Zero;
            double value;
            if(mode=="browser"){
                var cls=new System.Text.StringBuilder(128);
                GetClassName(h,cls,128);
                if(!cls.ToString().StartsWith("Chrome_WidgetWin")&&!cls.ToString().StartsWith("MozillaWindowClass"))return true;
                content=IntPtr.Zero;
                candidate=TabBounds(h,frame);
                child=content;
            }
            if(Math.Abs((double)candidate.Width/candidate.Height/ratio-1)>.055)return true;
            if(GetAncestor(WindowFromPoint(center),2)!=h)return true;
            bool named=mode=="window"&&label.Length>0&&label==title.ToString();
            long number;
            bool native=mode=="window"&&label.StartsWith("window:")&&long.TryParse(label.Split(':')[1],out number)&&number==h.ToInt64();
            value=native?-100:named?-50:Score(candidate,pixels);
            if(value<best){
                second=best;best=value;winner=h;view=child;chosen=candidate;original=r;
            }else second=Math.Min(second,value);
            return true;
        },IntPtr.Zero);
        if(best>16||second-best<2.0)return Rectangle.Empty;
        target=winner;content=view;
        return chosen;
    }
    Rectangle TabBounds(IntPtr h,Rectangle frame){
        Rectangle best=Rectangle.Empty;
        double delta=.04;
        EnumChildWindows(h,delegate(IntPtr child,IntPtr data){
            RECT inner;
            var name=new System.Text.StringBuilder(128);
            GetClassName(child,name,128);
            if(!name.ToString().StartsWith("Chrome_RenderWidgetHostHWND")||!IsWindowVisible(child)||!GetWindowRect(child,out inner))return true;
            var rect=Rectangle.Intersect(frame,Rect(inner));
            if(rect.Width<frame.Width/2||rect.Height<60)return true;
            double diff=Math.Abs((double)rect.Width/rect.Height/ratio-1);
            if(diff<delta){delta=diff;best=rect;content=child;}
            return true;
        },IntPtr.Zero);
        if(!best.IsEmpty)return best;
        int height=Math.Min(frame.Height,(int)Math.Round(frame.Width/ratio));
        int width=Math.Min(frame.Width,(int)Math.Round(height*ratio));
        return new Rectangle(frame.Left+(frame.Width-width)/2,frame.Bottom-height,width,height);
    }
    public bool Matched;
    IntPtr target;
    RECT original;
    Bitmap bitmap;
    Timer check=new Timer { Interval=150 };
    protected override CreateParams CreateParams {
        get { var p=base.CreateParams; p.ExStyle|=0x80; p.ExStyle|=0x80000|0x20|0x08000000; return p; }
    }
    protected override bool ShowWithoutActivation {get{return true;}}
    protected override void WndProc(ref Message m){
        if(m.Msg==0x312){Close();return;}
        if(m.Msg==0x84){m.Result=new IntPtr(-1);return;}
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
        BackColor=TransparencyKey=Color.FromArgb(1,2,3);
        Bounds=new Rectangle(-30000,-30000,1,1);
        Console.WriteLine("probe");
        string probe=Console.ReadLine();
        if(probe==null)return;
        var parts=probe.Split('|');
        if(parts.Length!=2)return;
        byte[] pixels=Convert.FromBase64String(parts[1]);
        if(pixels.Length!=W*H*4)return;
        var rect=Find(System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(parts[0])),pixels);
        if(rect.IsEmpty){Console.WriteLine("unmatched");return;}
        Bounds=rect;
        Matched=true;
        Shown+=(s,e)=>{
            SetWindowDisplayAffinity(Handle,0x11);
            RegisterHotKey(Handle,1,6,(uint)Keys.F8);
            Console.WriteLine(mode=="browser"&&content==IntPtr.Zero?"estimated":"ready");
            check.Start();
        };
        check.Tick+=(s,e)=>{
            if(mode=="monitor")return;
            RECT r;
            if(!GetWindowRect(target,out r)||!IsWindowVisible(target)||IsIconic(target)){Close();return;}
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
                    if(line.Length>4000000)continue;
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
        if(bitmap!=null){
            e.Graphics.InterpolationMode=InterpolationMode.NearestNeighbor;
            e.Graphics.DrawImage(bitmap,ClientRectangle);
        }
    }
    [STAThread] static void Main(string[] args){
        try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{SetProcessDPIAware();}
        double ratio;
        if(args.Length!=2||!double.TryParse(args[1],System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out ratio)||!(ratio>0 && ratio<100))return;
        using(var form=new Overlay(args[0],ratio)){if(form.Matched)Application.Run(form);}
    }
}
