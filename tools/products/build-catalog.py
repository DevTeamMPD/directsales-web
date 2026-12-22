"""สร้าง lib/server/productCatalog.json จากไฟล์ Excel ข้อมูลสินค้า (ชีต Bebeplay / Hosttail)
ใช้: python3 -I tools/products/build-catalog.py <ไฟล์.xlsx> lib/server/productCatalog.json
คอลัมน์: ลำดับ | ชื่อสินค้า | รายละเอียดสินค้า | อายุที่เหมาะสม | ลิงก์สินค้า
ageMin / ageMax = เดือน (null = ไม่จำกัด) แปลงจากข้อความอายุส่วนหน้า (ก่อนวงเล็บ) — ข้อความเต็มเก็บใน age ให้ AI อ่าน
"""
import json, re, sys, urllib.parse
import openpyxl

DESC_MAX = 2500
UNIT = {'เดือน': 1, 'ปี': 12, 'ขวบ': 12}
NUM = r'(\d+(?:\.\d+)?)'
U = r'(เดือน|ปี|ขวบ)'

def parse_age(text):
    t = re.sub(r'\(.*', '', text).replace('ประมาณ', '').strip()
    if t.startswith('ได้ทุกวัย') or not t:
        return None, None
    m = re.match(rf'^แรกเกิด\s*-\s*{NUM}\s*{U}', t)
    if m: return 0, round(float(m.group(1)) * UNIT[m.group(2)])
    if t.startswith('แรกเกิด'): return 0, None
    m = re.match(rf'^{NUM}\s*{U}?\s*-\s*{NUM}\s*{U}', t)
    if m:
        u2 = UNIT[m.group(4)]; u1 = UNIT[m.group(2)] if m.group(2) else u2
        return round(float(m.group(1)) * u1), round(float(m.group(3)) * u2)
    m = re.match(rf'^{NUM}\s*{U}\s*ขึ้นไป', t)
    if m: return round(float(m.group(1)) * UNIT[m.group(2)]), None
    raise SystemExit(f'อ่านช่วงอายุไม่ได้: {text!r}')

def clean(s):
    s = re.sub(r'[ \t\u00a0]+', ' ', str(s or '').replace('\r', ''))
    return re.sub(r'\s*\n\s*', '\n', s).strip()

def main(src, dst):
    wb = openpyxl.load_workbook(src, read_only=True, data_only=True)
    out = []
    for ws in wb.worksheets:
        brand = 'bebeplay' if 'bebeplay' in ws.title.lower() else 'hosttail' if 'hosttail' in ws.title.lower() else None
        if not brand: raise SystemExit(f'ไม่รู้จักชีต {ws.title}')
        for r in list(ws.iter_rows(values_only=True))[1:]:
            if not r or not r[1]: continue
            name, age = clean(r[1]).replace('\n', ' '), clean(r[3]).replace('\n', ' ')
            desc = clean(r[2])
            if desc.lower().startswith(name.lower()): desc = desc[len(name):].strip()
            lo, hi = parse_age(age)
            out.append({'brand': brand, 'name': name, 'desc': desc[:DESC_MAX], 'age': age, 'ageMin': lo, 'ageMax': hi,
                        'url': urllib.parse.unquote(str(r[4] or '').strip())})
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(len(out), 'products', {b: sum(1 for p in out if p['brand'] == b) for b in ('bebeplay', 'hosttail')},
          'with age range', sum(1 for p in out if p['ageMin'] is not None))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
