import json,numpy as np
R=json.load(open('/tmp/atlas/real.json')); M=160
# name, geo id, metres above sea level of the lowest point, names: [text, corner number] ('+' = just after that corner) or [text, fraction]
S=[
('Melbourne','au-1953',2,[('Brabham',1),('Jones',2),('Whiteford',3),('Marina',6),('Lakeside Drive',8),('Waite',9),('Ascari',11),('Stewart',13),('Prost',14)]),
('Shanghai','cn-2004',3,[('The Snail',1),('Turn 5',5),('Turn 6',6),('The Esses',7),('Turn 9',9),('The Banking',11),('Back Straight','13+'),('Hairpin',14),('Final Corner',16)]),
('Suzuka','jp-1962',28,[('First Curve',1),('S Curves',3),('Reverse Bank',6),('Degner',8),('Hairpin',11),('200R','11+'),('Spoon',13),('Back Straight','14+'),('130R',15),('Final Chicane',16),('Home Straight','18+')]),
('Sakhir','bh-2002',0,[('Turn 1',1),('Turn 4',4),('The Esses',5),('Hairpin',8),('Turn 10',9),('Oasis Straight','10+'),('Turn 11',11),('Turn 13',13),('Turn 14',14)]),
('Jeddah','sa-2021',3,[('Turn 1',1),('The Esses',4),('The Banking',13),('Corniche',16),('Turn 22',22),('Last Chicane',23),('Seafront',25),('Final Hairpin',27)]),
('Miami','us-2022',2,[('Turn 1',1),('The Esses',4),('Marina',7),('Turn 11',11),('Flyover Chicane',14),('Back Straight','16+'),('Turn 17',17),('Final Corner',19)]),
('Montreal','ca-1978',12,[('Senna Curve',1),('Turn 3',3),('Turn 6',6),('Bridge Chicane',8),('Hairpin',10),('Casino Straight','10+'),('Wall of Champions',13)]),
('Barcelona','es-1991',105,[('Turn 1',1),('Long Right',3),('Turn 4',4),('Turn 5',5),('Turn 7',7),('The Crest',9),('Back Straight','9+'),('Turn 10',10),('Stadium',12),('Final Corner',14)]),
('Spielberg','at-1969',677,[('Lauda',1),('The Climb','1+'),('Hilltop',3),('Turn 4',4),('Turn 6',6),('Rindt',9),('Final Corner',10)]),
('Silverstone','gb-1948',143,[('Abbey',1),('Farm',2),('Village',3),('The Loop',4),('Aintree',5),('Wellington Straight','5+'),('Brooklands',6),('Luffield',7),('Woodcote',8),('Copse',9),('Maggotts',10),('Becketts',11),('Chapel',14),('Hangar Straight','14+'),('Stowe',15),('Vale',16),('Club',17)]),
('Spa','be-1925',369,[('La Source',1),('Eau Rouge',2),('Raidillon',3),('Kemmel Straight','4+'),('Les Combes',5),('Bruxelles',8),('Pouhon',10),('Les Fagnes',12),('Stavelot',14),('Blanchimont',16),('Bus Stop',18)]),
('Budapest','hu-1986',205,[('Turn 1',1),('Turn 2',2),('Turn 3',3),('Mansell',4),('Turn 5',5),('Hill Chicane',6),('Turn 8',8),('Alesi',11),('Turn 12',12.0),('Turn 13',13),('Final Corner',14)]),
('Zandvoort','nl-1948',4,[('Tarzan',1),('Gerlach',2),('Hugenholtz',3),('Hunserug',4),('Slotemaker',5),('Scheivlak',7),('Masters',8),('Turn 10',10),('Hans Ernst',11),('Turn 13',13),('Luyendyk Banking',14)]),
('Monza','it-1922',177,[('Rettifilo',1),('Curva Grande',3),('Roggia',4),('Lesmo 1',6),('Lesmo 2',7),('Serraglio','7+'),('Ascari',8),('Back Straight','10+'),('Alboreto',11)]),
('Madrid','es-2026',671,[('Turn 1',.075),('Hortaleza',.10),('Ribera del Sena',.15),('Turn 5',.245),('C\u00e1rcavas Climb',.285),('El B\u00fanker',.345),('Turn 9',.375),('La Chicane',.39),('La Monumental',.42),('Turn 13',.52),('Valdebebas',.60),('Turn 17',.73),('Tunnel Exit',.78),('Exhibition Halls',.83),('El Parque',.92)]),
('Baku','az-2016',-28,[('Turn 1',1),('Turn 3',3),('Turn 5',5),('Turn 7',7),('Old City',8),('Castle Walls',10),('Turn 13',13),('Turn 15',15),('Turn 16',16),('Seafront','16+'),('Final Kinks',19),('Neftchilar Avenue','20+')]),
('Singapore','sg-2008',3,[('Sheares',1),('Turn 5',5),('Raffles Boulevard','5+'),('Memorial',7),('Padang',9),('Anderson Bridge',11),('Hairpin',13),('Esplanade','13+'),('Connaught',14),('Raffles Avenue',15),('Bay Chicane',16),('Final Corners',18)]),
('Austin','us-2012',133,[('Big Red',1),('The Esses',3),('Turn 8',8),('Hairpin',11),('Back Straight','11+'),('Turn 12',12),('Stadium',13),('Triple Right',16),('Turn 19',19),('Final Corner',20)]),
('Mexico City','mx-1962',2227,[('Turn 1',1),('Turn 4',4),('Turn 6',6),('The Esses',7),('The Stadium',12),('Mansell',17)]),
('S\u00e3o Paulo','br-1940',743,[('Senna S',1),('Curva do Sol',3),('Opposite Straight','3+'),('Descida do Lago',4),('Ferradura',6),('Laranjinha',8),('Pinheirinho',9),('Bico de Pato',10),('Mergulho',11),('Jun\u00e7\u00e3o',12),('Up to the Pits',13)]),
('Las Vegas','us-2023',613,[('Turn 1',1),('Koval Lane','4+'),('The Globe',6),('Turn 10',10),('The Strip',12),('Harmon',14),('Final Corner',17)]),
('Lusail','qa-2004',10,[('Turn 1',1),('Turn 2',2),('Turn 4',4),('Turn 6',6),('Turn 10',10),('Triple Right',12),('Turn 15',15),('Final Corner',16)]),
('Abu Dhabi','ae-2009',2,[('Turn 1',1),('The Esses',2),('North Hairpin',5),('Long Straight','5+'),('Turn 6',6),('Back Straight','7+'),('Marina Banking',9),('Marina',10),('Hotel',13),('Turn 15',15),('Final Corner',16)]),
('Sepang','my-1999',25,[]),('Imola','it-1953',37,[('Tamburello',2),('Villeneuve',5),('Tosa',7),('Piratella',9),('Acque Minerali',11),('Variante Alta',14),('Rivazza',17),('Home Straight','18+')]),
('Mugello','it-1914',255,[]),('Portim\u00e3o','pt-2008',80,[]),('Istanbul','tr-2005',125,[('Turn 1',1),('Turn 8',8),('Back Straight','10+'),('Last Chicane',12)]),
('N\u00fcrburg','de-1927',570,[]),('Hockenheim','de-1932',100,[('North Curve',1),('Parabolica',5),('Hairpin',6),('Stadium',12),('South Curve',16)]),('Le Castellet','fr-1969',405,[]),
]
b36=lambda v:'0123456789abcdefghijklmnopqrstuvwxyz'[v//36]+'0123456789abcdefghijklmnopqrstuvwxyz'[v%36]
o=[]
for name,k,alt,names in S:
    r=R[k]; s=r['start']; rev=r['rev']; 
    if k=='gb-1948': sh=.022
    elif rev: sh=(s-0)%1 if s<.2 else 0       # line sits a little further on in the running direction
    else: sh=(-s)%1 if s>.5 and s<.999 else 0
    if k=='fr-1969': sh=.008
    if k=='us-2023' or k=='sa-2021': pass
    start=(s+(-sh if rev else sh))%1
    z=np.array(r['z']); u=np.arange(M)/M; z2=np.interp((u+sh)%1,np.r_[u,1],np.r_[z,z[0]]); z2-=z2.min()
    c={}; 
    for n,f in r['corners']: c.setdefault(n,round((f-sh)%1,3))
    nm=[]
    for t,w in names:
        if isinstance(w,float) and w<1: f=w-sh
        elif isinstance(w,str): f=c[int(w[:-1])]+.022
        else: f=c[int(w)]-.018
        nm.append([t,round(f%1,3)])
    nm.sort(key=lambda q:q[1]); o.append([name,rev,round(start,4),alt,''.join(b36(int(round(v*10))) for v in z2),nm]); print(name,'shift',round(sh,3),'start',round(start,3),'climb',round(z2.max(),1),nm)
js="""// Measured shape of the real circuits: height every 1/160th of a lap (decimetres, two base-36 digits each), where the
// start line is, which way round they run, and the names of the corners. Heights worked out from car positions in the
// public timing data of TracingInsights (Apache-2.0); see licenses/.
const N = %d, DATA = [
%s
];
// name -> { rev, start, alt: metres above the sea at the lowest point, climb, z: metres above that point, names: [[text, lap fraction]] }
export const SURVEY = Object.fromEntries(DATA.map(([name, rev, start, alt, h, names]) => { const z = Array.from({ length: N }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 36) / 10); return [name, { rev: !!rev, start, alt, z, climb: Math.max(...z), names }]; }));
""" % (M, '\n'.join('  '+json.dumps(x,ensure_ascii=True,separators=(', ',':'))+',' for x in o))
open('/home/claude/apexstorm-gp/js/survey.js','w').write(js)
