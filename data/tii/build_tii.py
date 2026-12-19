import json,re,sys
dump=json.load(open(sys.argv[1])); det=json.load(open(sys.argv[2])); out=sys.argv[3]
LAB={'F':'商品內容說明','A':'保單條款','B':'要保書','C':'費率表','E':'理賠文件','K':'簽署人員名冊'}
def roc2iso(s):
    m=re.match(r'0?(\d+)/(\d+)/(\d+)',s or '')
    return f"{int(m[1])+1911:04d}-{int(m[2]):02d}-{int(m[3]):02d}" if m else None
def riders(s):
    if not s or s.strip() in ('無',''): return []
    return [{'name':n.strip(),'tii_id':i} for n,i in re.findall(r'(.+?)(\d{3}\d{3}[A-Z0-9]{9,})',s)]
P={}
for pid,rows in dump['match'].items():
    latest=rows[0]; d=det.get(latest[0],{})
    files={}
    for t,fn,g in d.get('files',[]):
        m=re.search(r'-([A-Z])\d*\.pdf$',fn,re.I); k=m[1].upper() if m else '?'
        files.setdefault(k,[]).append({'file':fn,'open2_id':g})
    open_=any(r[3] in ('未停售','') for r in rows)
    P[pid]={
     'tii_id':latest[0],'tii_name':latest[1],
     'status':'未停售' if open_ else '已停售',
     'first_sale':roc2iso(rows[-1][2]),'latest_sale':roc2iso(latest[2]),
     'stop':None if latest[3] in ('未停售','') else roc2iso(latest[3]),
     'appr_date':roc2iso(d.get('apprDate')),'appr_no':d.get('apprNo'),
     'company':d.get('company'),
     'match_note':dump['note'].get(pid),
     'versions':[{'tii_id':r[0],'name':r[1],'sale':roc2iso(r[2]),'stop':None if r[3] in ('未停售','') else roc2iso(r[3])} for r in rows],
     'riders':riders(d.get('riders')),
     'files':{LAB.get(k,k):v for k,v in files.items()},
    }
res={'meta':{'source':'財團法人保險事業發展中心 保險商品查詢資料庫 https://insprod.tii.org.tw/',
 'fetched_at':'2026-12-19','total_life_products_in_tii':dump['total'],
 'matched':len(P),'unmatched':['P680','P696','P747'],
 'notes':['以公司代碼＋商品名稱比對；match_note 有值者為名稱不同、待人工確認。',
          'versions 依銷售日新到舊排列；每次部分變更在保發中心是獨立一筆。',
          'open2_id 為 https://insprod.tii.org.tw/Open2.ashx?id=… 的參數，需先通過查詢驗證碼的瀏覽器 session 才能下載，不能直接給使用者點。',
          '日期由民國年轉西元；保發中心未載明者為 null，不推估。']},
 'products':dict(sorted(P.items()))}
json.dump(res,open(out,'w'),ensure_ascii=False,indent=1)
# candidates not in our 376
cand=[{'tii_id':r[0],'name':r[1],'sale':roc2iso(r[2])} for r in dump['cand']]
json.dump({'meta':{'note':'保發中心標示未停售、名稱含變額／分紅／利率變動型、屬本站已收 13 家公司、但不在本站 376 張內的商品（不含附約、批註、團體）。部分公司停售後未更新，數字可能偏高。'},'products':cand},open(out.replace('tii-products','tii-not-in-site'),'w'),ensure_ascii=False,indent=1)
print(len(P),len(cand))
