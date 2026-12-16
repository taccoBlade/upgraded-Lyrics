package space.saumya.somera;

import android.content.Context;
import android.graphics.*;
import android.view.View;

/** A pencil landscape drawn in a fixed 480 by 184 notebook panel. */
final class RoadSketch extends View {
    private final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path=new Path();
    static final int PAPER=0xfff5ebd3, INK=0xff27362f, FAINT=0xffcbbfa6, RUST=0xffad4938, SAGE=0xff728374;
    RoadSketch(Context c){super(c);setContentDescription("A pencilled switchback road leading through pine trees into the hills.");}
    private void stroke(Canvas c,int color,float width,float...points){
        pen.setColor(color);pen.setStyle(Paint.Style.STROKE);pen.setStrokeWidth(width);pen.setStrokeJoin(Paint.Join.ROUND);
        pen.setStrokeCap(Paint.Cap.ROUND);path.reset();path.moveTo(points[0],points[1]);
        for(int i=2;i<points.length;i+=2)path.lineTo(points[i],points[i+1]);
        c.drawPath(path,pen);
    }
    @Override protected void onDraw(Canvas c){
        super.onDraw(c);c.save();c.scale(getWidth()/480f,getHeight()/184f);c.drawColor(PAPER);
        pen.setStyle(Paint.Style.FILL);
        for(int i=0;i<850;i++){
            int x=(i*173)%479,y=(i*293)%181;
            pen.setColor(i%2==0?0x1638291b:0x26ffffff);c.drawCircle(x,y,.55f,pen);
        }
        pen.setColor(0xffdf9e77);c.drawCircle(363,55,23,pen);
        for(int i=0;i<5;i++)stroke(c,PAPER,1,341,58+i*3,385,58+i*3.2f);
        stroke(c,FAINT,1.5f,8,100,57,66,86,78,128,39,153,72,181,55,219,80,250,52,291,82,332,61,367,76,420,42,472,73);
        stroke(c,INK,2.3f,8,117,43,104,83,68,95,76,118,56,137,79,156,82,173,98,187,89,219,110,241,96,262,89,290,60,303,71,313,66,337,91,355,100,381,82,408,69,443,86,472,83);
        for(int i=0;i<13;i++)stroke(c,SAGE,1,88+i*2,78+i*.65f,75+i*2,96+i*.55f);
        for(int i=0;i<17;i++)stroke(c,SAGE,.9f,292+i*1.8f,68+i*.85f,277+i*2.1f,92+i*.9f);
        for(int i=0;i<37;i++){
            float x=i*13+3,y=123+6*(float)Math.sin(i*.7),h=7+i%5*2;
            stroke(c,SAGE,1,x-h*.35f,y-2,x,y-h,x+h*.4f,y-2);
            stroke(c,INK,.8f,x,y-h*.7f,x,y+2);
        }
        pen.setStyle(Paint.Style.FILL);pen.setColor(0xffd8c9a7);
        path.reset();path.moveTo(110,181);path.cubicTo(167,149,340,145,264,129);
        path.cubicTo(237,123,227,119,260,116);path.cubicTo(217,120,253,125,280,131);
        path.cubicTo(338,149,238,162,197,181);path.close();c.drawPath(path,pen);
        pen.setStyle(Paint.Style.STROKE);pen.setStrokeWidth(1.4f);pen.setColor(INK);c.drawPath(path,pen);
        stroke(c,RUST,2,155,177,174,170);stroke(c,RUST,1.5f,196,163,213,159);stroke(c,RUST,1,238,151,252,148);
        for(int i=0;i<10;i++)stroke(c,FAINT,.8f,13+i*8,150+i%3,32+i*8,146+i%3);
        stroke(c,INK,1.6f,4,5,124,4,237,6,366,3,476,5,477,95,475,179,325,181,182,179,4,181,5,88,4,5);
        stroke(c,FAINT,.8f,8,9,183,7,350,8,473,7);
        c.restore();
    }
}
