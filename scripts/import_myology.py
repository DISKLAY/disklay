#!/usr/bin/env python3
"""Extract the supplied myology lists and page references, preserving originals.
Requires PyMuPDF and Pillow. Run from repository root:
    python3 scripts/import_myology.py /путь/к/папке/с/pdf
The folder must contain skills-list.pdf, skills-variant-1.pdf, skills-variant-2.pdf,
questions-list.pdf and questions-source.pdf. The PDFs are not stored in the
repository (removed in December 2026); get them from the material owner.
Page previews are still written to assets/anatomy/myology/.
"""
from pathlib import Path
import json,re,sys
import pymupdf as fitz
ROOT=Path(__file__).resolve().parents[1]
assets=ROOT/'assets/anatomy/myology'
base=Path(sys.argv[1]) if len(sys.argv)>1 else assets
if not (base/'skills-list.pdf').exists():sys.exit(f'Нет {base}/skills-list.pdf. Исходные PDF в репозитории не хранятся (удалены в декабре 2026): получите их у владельца материалов.')

# Подсказки («Ориентир») топографических образований — границы и содержимое, написаны вручную.
# Для остальных навыков ориентир — название группы.
HINT={
 171:'Сверху — заднее брюшко двубрюшной мышцы, спереди и снизу — верхнее брюшко лопаточно-подъязычной мышцы, сзади — передний край грудино-ключично-сосцевидной мышцы',
 172:'Сверху — нижний край нижней челюсти, спереди и снизу — переднее брюшко двубрюшной мышцы, сзади и снизу — её заднее брюшко',
 173:'Сверху и латерально — верхнее брюшко лопаточно-подъязычной мышцы, снизу и латерально — передний край грудино-ключично-сосцевидной мышцы, медиально — передняя срединная линия шеи',
 174:'Спереди — задний край грудино-ключично-сосцевидной мышцы, сзади — передний край трапециевидной мышцы, снизу — нижнее брюшко лопаточно-подъязычной мышцы',
 175:'Снизу — ключица, спереди — задний край грудино-ключично-сосцевидной мышцы, сверху и сзади — нижнее брюшко лопаточно-подъязычной мышцы',
 176:'Щель между передней и средней лестничными мышцами, снизу — I ребро. Проходят подключичная артерия и плечевое сплетение',
 177:'Сзади — передняя лестничная мышца, спереди — грудино-подъязычная и грудино-щитовидная мышцы. Проходит подключичная вена',
 178:'Над яремной вырезкой грудины, между поверхностной (спереди) и предтрахеальной (сзади) пластинками шейной фасции. Содержит яремную венозную дугу',
 179:'Между фасцией глотки и пищевода (спереди) и предпозвоночной пластинкой шейной фасции (сзади). Книзу переходит в заднее средостение',
 180:'На передней стенке подмышечной полости: сверху — ключица, снизу — верхний край малой грудной мышцы',
 181:'Совпадает с контурами малой грудной мышцы',
 182:'Сверху — нижний край малой грудной мышцы, снизу — нижний край большой грудной мышцы',
 183:'Образовано апоневрозами трёх широких мышц живота. Ниже дугообразной линии все апоневрозы проходят спереди, и задняя стенка — только поперечная фасция',
 184:'Сухожильная полоса по срединной линии от мечевидного отростка до лобкового симфиза — переплетение апоневрозов широких мышц живота обеих сторон',
 185:'Подвёрнутый нижний край апоневроза наружной косой мышцы живота между передней верхней подвздошной остью и лобковым бугорком',
 186:'Стенки: передняя — апоневроз наружной косой мышцы, задняя — поперечная фасция, верхняя — нижние края внутренней косой и поперечной мышц, нижняя — паховая связка. Содержит семенной канатик (у женщин — круглую связку матки)',
 187:'Щель в апоневрозе наружной косой мышцы над лобковым бугорком. Ограничена медиальной и латеральной ножками, межножковыми волокнами и загнутой связкой',
 188:'Верхне-медиальный край поверхностного пахового кольца: часть апоневроза наружной косой мышцы, прикрепляется к лобковому симфизу',
 189:'Нижне-латеральный край поверхностного пахового кольца: часть апоневроза наружной косой мышцы, прикрепляется к лобковому бугорку',
 190:'Дугообразные волокна над поверхностным паховым кольцом, соединяют медиальную и латеральную ножки и замыкают кольцо сверху',
 191:'Волокна латеральной ножки, которые загибаются за медиальную ножку. Ограничивает поверхностное паховое кольцо сзади и медиально',
 192:'Воронкообразное углубление поперечной фасции в латеральной паховой ямке, на 1–1,5 см выше середины паховой связки',
 193:'Между медиальной и латеральной пупочными складками. Соответствует поверхностному паховому кольцу',
 194:'Соответствует расположению глубокого (внутреннего) пахового кольца. Лежит латеральнее латеральной пупочной складки',
 195:'Треугольник Лесгафта — Грюнфельда: сверху — XII ребро и нижняя задняя зубчатая мышца, медиально — мышца, выпрямляющая позвоночник, латерально — внутренняя косая мышца живота. Дно — апоневроз поперечной мышцы живота',
 196:'Треугольник Пти: снизу — подвздошный гребень, медиально — край широчайшей мышцы спины, латерально — край наружной косой мышцы живота. Дно — внутренняя косая мышца',
 197:'Спереди — большая грудная мышца, сзади — широчайшая мышца спины, медиально — грудная стенка, латерально — плечо',
 198:'Сверху — подлопаточная и малая круглая мышцы, снизу — большая круглая мышца, латерально — длинная головка трёхглавой мышцы. Проходит артерия, огибающая лопатку',
 199:'Сверху — подлопаточная и малая круглая мышцы, снизу — большая круглая мышца, медиально — длинная головка трёхглавой мышцы, латерально — хирургическая шейка плечевой кости. Проходят подмышечный нерв и задняя артерия, огибающая плечевую кость',
 200:'Между бороздой лучевого нерва плечевой кости и трёхглавой мышцей плеча. Проходят лучевой нерв и глубокая артерия плеча',
 201:'Латерально — плечелучевая мышца, медиально — круглый пронатор, дно — плечевая мышца',
 202:'Лучевая борозда предплечья: между плечелучевой мышцей (латерально) и лучевым сгибателем запястья (медиально). Проходят лучевые артерия и вены, поверхностная ветвь лучевого нерва',
 203:'Срединная борозда предплечья: между лучевым сгибателем запястья (латерально) и поверхностным сгибателем пальцев (медиально). Проходит срединный нерв',
 204:'Локтевая борозда предплечья: между локтевым сгибателем запястья (медиально) и поверхностным сгибателем пальцев (латерально). Проходят локтевые артерия, вены и нерв',
 205:'Между бороздой запястья и удерживателем сгибателей. Проходят сухожилия сгибателей пальцев, длинного сгибателя большого пальца и срединный нерв',
 206:'Канал Гийона у гороховидной кости, между удерживателем сгибателей и ладонной связкой запястья. Проходят локтевые артерия и нерв',
 207:'В расщеплении удерживателя сгибателей у кости-трапеции. Проходит сухожилие лучевого сгибателя запястья',
 208:'Между запирательной бороздой лобковой кости и верхним краем запирательной мембраны с запирательными мышцами. Проходят запирательные сосуды и нерв',
 209:'Спереди и сверху — паховая связка, сзади и снизу — гребенчатая связка, латерально — подвздошно-гребенчатая дуга, медиально — лакунарная связка. Проходят бедренные артерия и вена',
 210:'Спереди и сверху — паховая связка, сзади — подвздошная кость, медиально — подвздошно-гребенчатая дуга. Проходят подвздошно-поясничная мышца и бедренный нерв',
 211:'Утолщение подвздошной фасции от паховой связки к подвздошно-лобковому возвышению. Разделяет мышечную и сосудистую лакуны',
 212:'Сверху — паховая связка, латерально — портняжная мышца, медиально — длинная приводящая мышца',
 213:'В дне бедренного треугольника: латерально — подвздошно-поясничная мышца, медиально — гребенчатая. К борозде прилежат бедренные артерия и вена',
 214:'Продолжение подвздошно-гребенчатой борозды вниз: между медиальной широкой мышцей бедра (латерально) и длинной и большой приводящими мышцами (медиально). Ведёт к приводящему каналу',
 215:'Спереди — паховая связка, латерально — бедренная вена, медиально — лакунарная связка, сзади — гребенчатая связка',
 216:'Латерально — медиальная широкая мышца бедра, медиально — большая приводящая мышца, спереди — фиброзная пластинка между ними. Проходят бедренные артерия, вена и подкожный нерв',
 217:'Между верхним краем грушевидной мышцы и краем большой седалищной вырезки. Проходят верхние ягодичные сосуды и нерв',
 218:'Между нижним краем грушевидной мышцы и крестцово-остистой связкой. Проходят седалищный нерв, нижние ягодичные сосуды и нерв, половой нерв, внутренние половые сосуды',
 219:'Сверху и медиально — полусухожильная и полуперепончатая мышцы, сверху и латерально — двуглавая мышца бедра, снизу — головки икроножной мышцы',
 220:'Спереди — задняя большеберцовая мышца, сзади — камбаловидная мышца. Проходят задние большеберцовые сосуды и большеберцовый нерв',
 221:'Границы: медиально — мышца, отводящая большой палец; латерально — короткий сгибатель пальцев',
 222:'Границы: медиально — короткий сгибатель пальцев; латерально — мышца, отводящая мизинец'}

def clean(s): return re.sub(r'\s+',' ',s).strip()
def norm(s): return re.sub(r'[^a-z0-9]+',' ',s.lower()).strip()
groups=[('face','Мимические мышцы',1),('chewing','Жевательные мышцы',15),('neck','Мышцы шеи',19),('back','Мышцы спины',39),('chest','Мышцы груди',54),('diaphragm','Диафрагма',65),('abdomen','Мышцы живота',74),('upper','Верхняя конечность',83),('lower','Нижняя конечность',120),('topography','Топографические образования',171)]
sp=fitz.open(base/'skills-list.pdf');flat='\n'.join(p.get_text() for p in sp)
parts=re.split(r'(?m)^\s*(\d{1,3})\.\s*',flat)
assert len(parts)==445, len(parts)
items=[]
for i in range(1,len(parts),2):
 n=int(parts[i]);raw=parts[i+1]; lines=[x.strip() for x in raw.splitlines() if x.strip()];
 # Group headings start on their own line and are not part of a skill.
 lines=[x for x in lines if x not in ['Musculi faciei','Musculi masticatorii','Musculi colli','Musculi dorsi','Musculi thoracis','Diaphragma','Musculi abdominis','Musculi membri superioris','Musculi membri inferioris','Топографические образования']]
 latin=clean(' '.join(lines));group=next(g for g in reversed(groups) if n>=g[2]);
 page=next(p.number+1 for p in sp if re.search(r'(?m)^\s*'+str(n)+r'\.\s*',p.get_text()))
 items.append({'id':n,'latin':latin,'group':group[0],'hint':HINT.get(n,group[1]),'page':page})
assert [x['id'] for x in items]==list(range(1,223));assert items[0]['latin']=='M. epicranius';assert items[-1]['latin']=='Sulcus plantaris lateralis'
qdoc=fitz.open(base/'questions-list.pdf');raw='\n'.join(p.get_text() for p in qdoc);raw=raw.replace('ТОПОГРАФИЯ И ФАСЦИИ','');questions=[clean(q.replace('- «','-«')) for q in raw.split('')[1:]]
assert len(questions)==66,len(questions)
# The handwritten source splits the combined question 7 into two and adds
# a separate fascia item; it omits a standalone heading for official question 10.
source=fitz.open(base/'questions-source.pdf');heads={}
for p in source:
 for b in p.get_text('dict')['blocks']:
  for line in b.get('lines',[]):
   for span in line['spans']:
    text=span['text'].strip()
    if span['size']>13.5 and span['flags']&16 and re.fullmatch(r'\d{1,2}\.',text):
     n=int(text[:-1]); assert n not in heads,(n,heads[n]); heads[n]=(p.number+1,span['bbox'][1])
assert set(heads)==set(range(1,68)),sorted(set(range(1,68))-set(heads))
def source_numbers(n):
 if n<=6:return [n]
 if n==7:return [7,8]
 if n==8:return [9]
 if n==9:return [10]
 if n==10:return [10]
 if n<=16:return [n]
 if n==17:return [17,18]
 return [n+1]
def pages_for(n):
 result=set()
 for k in source_numbers(n):
  start=heads[k][0];end=heads[k+1][0] if k<67 else len(source)
  result.update(range(start,end+1))
 return sorted(result)
# Verified against the original: some items are headings only, others are a
# diagram or an external-link QR rather than a written answer.
blank=set(range(11,14))|set(range(16,30))|set(range(31,43))|{50,55,57}
scheme={1,30}; external={56,65}; partial={10,15}
def source_status(n):
 return 'heading-only' if n in blank else 'diagram' if n in scheme else 'external' if n in external else 'partial' if n in partial else 'text'
qrows=[{'id':i+1,'text':q,'pages':pages_for(i+1),'sourceNumbers':source_numbers(i+1),'sourceStatus':source_status(i+1)} for i,q in enumerate(questions)]
# Conservative page candidates only: exact Latin phrase immediately before a
# dash/colon. Similar terms, variants and typos must not be auto-corrected.
variant_docs=[fitz.open(base/f'skills-variant-{i}.pdf') for i in [1,2]]
for item in items:
 term=item['latin'];item['references']=[]
 if len(term)>90 or '(' in term or ',' in term:continue
 words=re.findall(r'[A-Za-z]+',term)
 if len(words)<2:continue
 pattern=r'(?<![A-Za-z])'+r'[\s.\-]*'.join(map(re.escape,words))+r'\s*[–—:]'
 for variant,doc in enumerate(variant_docs,1):
  for p in doc:
   if re.search(pattern,p.get_text(),re.I):item['references'].append({'variant':variant,'page':p.number+1})
# Save page-level searchable text and small previews of complete original pages.
variant_pages=[]
for variant,doc in enumerate(variant_docs,1):
 rows=[]
 for p in doc:
  rows.append({'page':p.number+1,'text':clean(p.get_text())})
  out=assets/f'variant-{variant}-pages'/f'{p.number+1:02}.webp';out.parent.mkdir(exist_ok=True)
  pix=p.get_pixmap(matrix=fitz.Matrix(1.35,1.35),alpha=False)
  from PIL import Image
  Image.frombytes('RGB',[pix.width,pix.height],pix.samples).save(out,format='WEBP',quality=78,method=5)
 variant_pages.append(rows)
for p in source:
 out=assets/'question-pages'/f'{p.number+1:02}.webp';out.parent.mkdir(exist_ok=True)
 pix=p.get_pixmap(matrix=fitz.Matrix(1.35,1.35),alpha=False)
 from PIL import Image
 Image.frombytes('RGB',[pix.width,pix.height],pix.samples).save(out,format='WEBP',quality=80,method=5)
data={'groups':[{'id':x,'name':name,'from':n,'to':groups[i+1][2]-1 if i+1<len(groups) else 222} for i,(x,name,n) in enumerate(groups)],'skills':items,'questions':qrows,'variantPages':variant_pages,'theoryPages':[{'page':p.number+1,'text':p.get_text()} for p in source]}
(ROOT/'js/myology-data.js').write_text('/* Generated by scripts/import_myology.py from the supplied PDFs. */\nwindow.MedzoMyologyData = '+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf8')
print(f'{len(items)} skills, {len(questions)} questions; exact page candidates: {sum(bool(x["references"]) for x in items)}; {len(heads)} source headings')
