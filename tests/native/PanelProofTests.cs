using System;
using System.Drawing;
using AgentMath;

class PanelProofTests {
    static int checks;
    static void Check(bool value, string label) { if (!value) throw new Exception(label); checks++; Console.WriteLine("PASS " + label); }
    static Capture Make(string key) {
        var a = new[] { "• Parent derivation remains exact.", "  \\[", "  x^2+y^2=z^2", "  \\]", "  Worked for 1s", "", "› Main input", "  GPT model status" };
        var b = new[] { " Side chat × + ›", "  A clipped side explanation stays exact.", "  \\[", "  p(x)=x^2/Z", "  \\]", "  Worked for 1s", "› Side input", "  GPT model status" };
        var lines = new string[16]; Array.Copy(a, lines, 8); Array.Copy(b, 0, lines, 8, 8);
        var rows = new Rectangle[16]; for (int i=0;i<16;i++) rows[i]=new Rectangle(i<8?10:900,10+(i%8)*28,800,28);
        return new Capture { Key=key,Hwnd=42,Pane="terminal",Lines=lines,Rows=rows,LeadingContext="",Foreground="#cccccc",Background="#0c0c0c",RowHeight=28,Width=1700,
            Panels=new[]{new PanelRange{startRow=0,endRow=7,width=800},new PanelRange{startRow=8,endRow=15,width=800}} };
    }
    static RenderResult Result(Capture c) {
        var ranges=new[]{new SourceRange{startRow=0,endRow=3},new SourceRange{startRow=9,endRow=12}};
        return new RenderResult{Key=c.Key,State="matched",Source=c,SourceRanges=ranges,VerifiedRanges=ranges,ReceivedAt=DateTime.UtcNow,
            Formulas=new[]{new WorkerFormula{startRow=1,endRow=3,imageId="parent",width=200,height=40},new WorkerFormula{startRow=10,endRow=12,imageId="side",width=200,height=40}}};
    }
    static void Main() {
        var old=Make("old");var result=Result(old);var next=Make("new");
        Check(next.CanReuse(result),"unchanged two-column geometry reuses independent source proofs");
        next.Lines[7]="  Working (2s • esc to interrupt)";
        Check(next.CanReuse(result),"parent status animation cannot invalidate a clipped side formula");
        next.Lines[11]="  p(x)=x^3/Z";
        Check(!next.CanReuse(result),"changed side mathematics cannot reuse its previous proof");
        var carry=next.CarryForward(result);
        Check(carry!=null&&carry.Formulas.Length==1&&carry.Formulas[0].imageId=="parent","changed side answer does not remove the independently verified parent");
        next=Make("new");next.Lines[2]="  x^2-y^2=z^2";
        carry=next.CarryForward(result);
        Check(carry!=null&&carry.Formulas.Length==1&&carry.Formulas[0].imageId=="side","changed parent cannot remove an unchanged side formula");
        next=Make("new");next.Lines[8]=" A different tab × + ›";
        carry=next.CarryForward(result);
        Check(carry!=null&&carry.Formulas.Length==1&&carry.Formulas[0].imageId=="parent","switching the side tab cannot borrow another tab's proof");
        next=Make("new");next.Panels=null;
        Check(next.CarryForward(result)==null&&!next.CanReuse(result),"closing the application split invalidates old split geometry");
        next=Make("new");next.Panels[0].width=700;next.Panels[1].width=700;
        Check(next.CarryForward(result)==null,"resizing columns requires new image geometry");
        Console.WriteLine(checks+" application panel proof checks passed");
    }
}
