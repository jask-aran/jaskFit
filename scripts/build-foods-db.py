#!/usr/bin/env python3
# Builds public/foods-db.json, the bundled common-foods database, from two public-domain USDA FoodData Central
# CSV releases. Download and unzip them into one folder, then run from that folder:
#   https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_csv_2024-10-31.zip  -> raw/
#   https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip   -> sr/
#   python3 -I path/to/scripts/build-foods-db.py path/to/public/foods-db.json
import csv,json,re,glob,collections,sys,math
def rows(p): return csv.DictReader(open(glob.glob(p)[0],newline='',encoding='utf-8'))
NUT={'208':'kcal','203':'p','205':'c','204':'f','1008':'kcal','2047':'kcal2','2048':'kcal3','1003':'p','1005':'c','1004':'f'}
def build(d,kind):
    foods={r['fdc_id']:r for r in rows(d+'/food.csv')}
    n=collections.defaultdict(dict)
    for r in rows(d+'/food_nutrient.csv'):
        k=NUT.get(r['nutrient_id'])
        if k and r['amount']: n[r['fdc_id']][k]=float(r['amount'])
    units=collections.defaultdict(list)
    mu={r['id']:r['name'] for r in rows(d+'/measure_unit.csv')}
    for r in sorted(rows(d+'/food_portion.csv'),key=lambda r:(r['fdc_id'],int(r['seq_num'] or 0))):
        g=float(r['gram_weight'] or 0)
        if g<=0: continue
        if kind=='fndds':
            m=re.match(r'^\s*(\d+\s+\d+/\d+|\d+(?:\.\d+)?(?:/\d+)?)\s+(.+)$',r['portion_description'])
            if not m: continue
            num=m.group(1); label=m.group(2).strip()
        else:
            num=r['amount'] or '1'; u=mu.get(r['measure_unit_id'],'')
            label=(r['modifier'] if u in('undetermined','') else (u+(' '+r['modifier'] if r['modifier'] else ''))).strip()
        try:
            parts=num.split(); v=0
            for x in parts: v+= (lambda a,b: float(a)/float(b))(*x.split('/')) if '/' in x else float(x)
        except: continue
        if v<=0 or not label or re.search(r'not specified|^guideline',label,re.I): continue
        label=re.sub(r'\s+',' ',label)[:40].rstrip()
        grams=g/v
        if not math.isfinite(grams) or label=='g': continue
        units[r['fdc_id']].append((label,round(grams,1) or grams))
    return foods,n,units
skip_f={'Baby food: cereals','Baby food: fruit','Baby food: vegetables','Baby food: meat and dinners','Baby food: yogurt','Baby food: snacks and sweets','Baby juice','Baby water','Formula, ready-to-feed','Formula, prepared from powder','Human milk','Baby food: mixtures'}
cats={r['wweia_food_category']:r['wweia_food_category_description'] for r in rows('raw/*/wweia_food_category.csv')}
out=[];seen=set()
def clean(s):
    s=re.sub(r',?\s*NFS\b','',s); s=re.sub(r'\s*\(Includes foods for USDA.*?\)','',s); s=s.replace(', broilers or fryers','').replace('  ',' ').strip(' ,')
    return s
for kind,d in [('fndds','raw/*'),('sr','sr/*')]:
    foods,n,units=build(d,kind)
    for fid,r in foods.items():
        if kind=='fndds' and cats.get(r['food_category_id'],'') in skip_f: continue
        if kind=='sr' and r['food_category_id'] in('3','24','26','27'): continue
        x=n.get(fid,{}); kcal=x.get('kcal',x.get('kcal2',x.get('kcal3')))
        if kcal is None or 'p' not in x: continue
        name=clean(r['description'])
        if name.lower() in seen: continue
        seen.add(name.lower())
        us=[];ls=set()
        for l,g in units.get(fid,[]):
            l=re.sub(r'^tablespoons?\b','tbsp',l); l=re.sub(r'^teaspoons?\b','tsp',l); l=re.sub(r'^fl oz\b','fl oz',l)
            if l.lower() in ls: continue
            ls.add(l.lower()); us.append([l,g])
        # The first unit is the default amount: a countable portion if there is one, else the one nearest 150 kcal.
        COUNT=re.compile(r'^(piece|slice|roll|medium|large|small|item|egg|bar|cookie|sandwich|burrito|taco|patty|fillet|breast|thigh|drumstick|wing|link|sausage|muffin|bagel|bun|serving|container|can|bottle|packet|pot)\b',re.I)
        kc=lambda g: abs(math.log(max(g*kcal/100,1)/150))
        noun=re.split(r'[^a-z]+',name.lower())[0].rstrip('s')
        def tier(u):
            if noun and u[0].lower().startswith(noun): return 0
            if COUNT.match(u[0]) and u[1]*kcal/100>=25: return 1
            return 2
        us.sort(key=lambda u:(tier(u), kc(u[1])))
        us=us[:4]
        rec=[int(fid),name,round(kcal),round(x.get('p',0),1),round(x.get('c',0),1),round(x.get('f',0),1)]
        if us: rec.append(us)
        out.append(rec)
json.dump({"source":"USDA FoodData Central: FNDDS 2021-2023 (survey foods, 2024-10-31) and SR Legacy (2018-04). Public domain. Per 100 g.","foods":out},open(sys.argv[1],'w'),separators=(',',':'),ensure_ascii=False)
# The typical portion's energy, from the data: the median kcal of every named portion. The app sizes a food's default
# amount from it (src/domain/portion.ts), so nothing about portion sizes is typed in by hand.
import statistics,os
ks=[r[2]*g/100 for r in out if len(r)>6 and r[2]>0 for _,g in r[6]]
mod=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','src','domain','portion.ts')
open(mod,'w').write('// Generated by scripts/build-foods-db.py from public/foods-db.json: the median energy of every named portion in the\n'
  '// USDA data. A food\'s default amount is the round number of grams nearest this much energy.\n'
  f'export const PORTION_KCAL = {round(statistics.median(ks))};\n')
print(len(out))
