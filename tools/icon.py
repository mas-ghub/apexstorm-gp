import math
from playwright.sync_api import sync_playwright
# figure-eight circuit with a flyover, and a car seen from above
def P(t,a=196,b=150): return (256+a*math.sin(t), 256+b*math.sin(2*t)*.86)
def seg(t0,t1,n=80): return 'M'+' L'.join('%.1f %.1f'%P(t0+(t1-t0)*i/n) for i in range(n+1))
whole=seg(0,2*math.pi,200)+'Z'; over=seg(-.42,.42,24)
def car(x,y,ang,s):
    return f'''<g transform="translate({x} {y}) rotate({ang}) scale({s})">
<g fill="#10151a"><rect x="-31" y="-46" width="17" height="27" rx="5"/><rect x="14" y="-46" width="17" height="27" rx="5"/><rect x="-34" y="24" width="20" height="31" rx="6"/><rect x="14" y="24" width="20" height="31" rx="6"/></g>
<path d="M-15 -34H15M-15 38H15" stroke="#10151a" stroke-width="5"/>
<path d="M-30 -72Q0 -82 30 -72V-60Q0 -68 -30 -60Z" fill="#fff"/>
<path d="M-5 -76H5L10 -24Q22 -14 22 6V30L12 58H-12L-22 30V6Q-22 -14 -10 -24Z" fill="#e8201c"/>
<path d="M-2.500 -72H2.500L4 -26H-4Z" fill="#fff"/><rect x="-28" y="54" width="56" height="13" rx="3" fill="#e8201c"/><rect x="-28" y="63" width="56" height="5" fill="#fff"/>
<ellipse cx="0" cy="-6" rx="10" ry="15" fill="#10151a"/><circle cx="0" cy="-3" r="7.500" fill="#ffd21f"/></g>'''
def svg(k):
    # one big sweeping bend, centred off the bottom-right corner, with a kerb on the inside
    cx,cy,R=560,560,400
    def arc(r): return f'M{cx-r} {cy} A{r} {r} 0 0 1 {cx} {cy-r}'
    far=lambda r: f'<circle cx="{cx}" cy="{cy}" r="{r}"/>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#0a7ea4"/>
<g transform="translate(256 256) scale({k}) translate(-256 -256)"><g fill="none">
<circle cx="{cx}" cy="{cy}" r="{R}" stroke="#fff" stroke-width="256"/><circle cx="{cx}" cy="{cy}" r="{R}" stroke="#3b4851" stroke-width="226"/>
<circle cx="{cx}" cy="{cy}" r="268" stroke="#fff" stroke-width="40"/><circle cx="{cx}" cy="{cy}" r="268" stroke="#e8201c" stroke-width="40" stroke-dasharray="52.6 52.6"/></g>
{car(272,272,45,2.45)}</g></svg>'''
D='icons/' # run from the repository root
open(D+'icon.svg','w').write(svg(1.02))
with sync_playwright() as p:
    b=p.chromium.launch(); 
    for name,size,k in (('icon-192',192,1.02),('icon-512',512,1.02),('maskable-512',512,.8),('apple-touch-icon',180,.98)):
        pg=b.new_page(viewport={'width':size,'height':size}); pg.set_content(f'<style>*{{margin:0}}svg{{display:block;width:{size}px;height:{size}px}}</style>'+svg(k)); pg.screenshot(path=D+name+'.png')
    pg=b.new_page(viewport={'width':900,'height':420}); pg.set_content('<body style="background:#ddd;display:flex;gap:30px;align-items:center">'+''.join(f'<div style="width:{w}px;height:{w}px;border-radius:{r};overflow:hidden">{svg(k)}</div>' for w,r,k in ((360,'22%',1.02),(76,'22%',1.02),(48,'22%',1.02),(220,'50%',.8)))); pg.screenshot(path='icon-preview.png')
