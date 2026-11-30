"""Run with Playwright and Chromium against a locally served or published index.html."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
url = os.getenv('CALC_URL', 'http://localhost:8181')
root = Path(__file__).resolve().parents[1]
with sync_playwright() as runner:
    browser = runner.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
    context = browser.new_context(viewport={'width':390,'height':844})
    page = context.new_page()
    exceptions = []
    page.on('pageerror', lambda e: exceptions.append(str(e)))
    context.grant_permissions(["clipboard-read","clipboard-write"])
    page.goto(url)
    def click(s): page.locator(s).click()
    def field(key): return page.locator('#k-'+key)
    def fill(key,value): field(key).fill(value)
    def select(key,value): field(key).select_option(value)
    def details(title): page.locator('#panel-k summary',has_text=title).click()
    def text(key): return field(key).inner_text()
    def tab(key): click('[data-tab='+key+']')
    for key,weight,out in [('ips','weight','result'),('rer','nut-weight','rer-out'),('pep','pep-weight','pep-out')]:
        tab(key)
        if key=='pep': page.locator('#pep-aa-dose').fill('3')
        before=page.locator('#'+out).inner_text()
        page.locator('#'+weight).fill('8')
        assert before!=page.locator('#'+out).inner_text(),key
    assert page.locator('.topnav button').evaluate_all('(xs)=>xs.map(x=>x.dataset.tab)')==['ips','rer','k','pep']
    tab('k')
    fill('m','6,65'); fill('k','3,25')
    assert field('icu').get_attribute('aria-pressed')=='true'
    assert field('target').input_value()=='0.20' and 'Таблица ОРИТ' in text('guide')
    assert field('hours').input_value()=='6'
    assert field('needed').inner_text()=='14,87 мл'
    assert page.locator('[data-ratio="1"]').get_attribute('aria-pressed')=='true'
    for key in ['plan','check','volume','method','step','q','manualQ','confirm','report']:
        assert field(key).count()==0
    def clipboard():
        click('#k-copy')
        page.wait_for_function("document.querySelector('#k-feedback').textContent.includes('скопирован')")
        return page.evaluate('navigator.clipboard.readText()')
    def ratio(i): click(f'[data-ratio="{i}"]')
    for width in [320,360,375,390,430,520,1200]:
        page.set_viewport_size({'width':width,'height':844})
        for protocol in ['icu','aaha']:
            click('#k-'+protocol)
            assert field('dose-source').text_content() == ('По локальной таблице отделения „Стартовая скорость инфузии 4% KCl“ (Павлюченко А. Ю.).' if protocol=='icu' else 'По рекомендациям AAHA 2024, раздел 5, таблица 11.')
            need=text('needed')
            dose=field('target').input_value()
            for i in range(1,5):
                ratio(i)
                assert field('target').input_value()==dose and text('needed')==need and field('hours').input_value()=='6'
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                for selector in ['.navcard','#k-ratios button']:
                    rects=page.locator(selector).evaluate_all('(xs)=>xs.map(x=>[x.offsetWidth,x.offsetHeight,x.offsetTop])')
                    assert all(abs(w-rects[0][0])<=1 and [h,y]==rects[0][1:] for w,h,y in rects)
                a,b=[field(x).bounding_box() for x in ['access','percent']]
                assert all(abs(a[k]-b[k])<=1 for k in ['y','height','width'])
                if protocol=='icu':
                    assert ['4,96','7,44','9,92','12,39'][i-1]+' мл/ч' in text('result')
                    assert 'вне ориентира' not in text('messages')
        if width==390 and os.getenv('CAPTURE'):
            click('#k-icu');ratio(1)
            page.screenshot(path=root/'screenshots'/'review.png',full_page=True)
    click('#k-icu');ratio(1)
    assert field('result').locator('.kerror').count()==2
    assert 'Рекомендуемая осмолярность не более 600 мОсм/л' in text('messages')
    assert 'Максимальная концентрация не более 60 ммоль/л' in text('messages')
    assert 'Превышен лимит концентрации' not in text('messages') and 'Превышен лимит осмолярности' not in text('messages')
    failed=clipboard()
    assert failed.startswith('ПРЕВЫШЕНИЕ ЛИМИТОВ') and 'НЕ ДЛЯ НАЗНАЧЕНИЯ' in failed
    assert 'лимит осмолярности' in failed and 'лимит концентрации' in failed
    select('access','ЦВК')
    assert text('needed')=='14,87 мл' and 'Задайте лимит осмолярности' in text('messages')
    assert clipboard().startswith('ОГРАНИЧЕНИЯ НЕ ПОДТВЕРЖДЕНЫ')
    details('Расширенные')
    fill('limit','300');fill('osm-limit','700')
    assert 'не более 700 мОсм/л' in text('messages') and 'не более 300 ммоль/л' in text('messages')
    assert 'Математические проверки пройдены' in text('messages')
    assert clipboard().startswith('Математический расчёт')
    ratio(4)
    if os.getenv('CAPTURE'):
        page.set_viewport_size({'width':390,'height':844})
        details('Расширенные');page.screenshot(path=root/'screenshots'/'plan.png',full_page=True);details('Расширенные')
    fill('parallel','2');fill('maxFlow','14');fill('extra','3')
    assert 'суммарной дозы' in text('messages') and 'лимит жидкости' in text('messages')
    assert 'ПРЕВЫШЕНИЕ ЛИМИТОВ' in clipboard()
    fill('extra','0');fill('parallel','0');fill('maxFlow','')
    fill('stock-osm','1600');fill('saline-osm','310');ratio(1)
    assert '955 мОсм/л' in text('result')
    select('percent','10');assert field('stock-osm').input_value()==''
    click('#k-aaha');fill('k','2,55')
    assert field('target').input_value()=='' and field('copy').is_disabled()
    assert '0,30–0,40' in text('guide') and '0,20–0,25' in text('guide')
    select('target','0.25');assert field('copy').is_enabled()
    fill('k','4');assert field('target').input_value()==''
    field('maintenance').check();assert field('target').input_value()=='0.05'
    fill('upper','3,9');assert 'выше лабораторного' in text('messages')
    fill('m','0');assert field('copy').is_disabled() and text('needed')=='—'
    fill('m','6,65');details('Рекомендации')
    assert field('table').is_visible()
    reference=page.locator('#k-table').locator('..')
    assert reference.locator('table').count()==2 and reference.locator('p').count()==3 and reference.locator('a').count()==0
    assert all(x in reference.inner_text() for x in ['0,53655', '1,00604', '1,34138'])
    assert 'ммоль/кг/ч' in field('icu-table').inner_text()
    assert [row.locator('td').nth(0).inner_text() for row in field('icu-table').locator('tr').all()[1:]] == ['0,10','0,20','0,30','0,40','0,50']
    assert field('icu-table').locator('tr').nth(1).inner_text().endswith('0,2')
    select('table-weight','50')
    assert field('icu-table').locator('tr').nth(1).inner_text().endswith('9')
    assert field('icu-table').locator('tr').nth(5).inner_text().endswith('47')
    assert field('m').input_value()=='6,65'
    assert page.locator('#panel-k summary',has_text='Рекомендации').count()==1
    assert page.locator('.k-dose-help summary').bounding_box()['y'] > field('target').bounding_box()['y']
    details('Рекомендации');assert not field('table').is_visible()
    details('Как получен');assert field('work').locator('.kfrac').count()>0
    context.set_offline(True)
    saved=context.new_page()
    saved.set_content((root/'index.html').read_text())
    saved.click('[data-tab=k]');saved.fill('#k-m','6,65');saved.fill('#k-k','3,25')
    saved.click('[data-ratio="4"]')
    assert '12,39 мл/ч' in saved.locator('#k-result').inner_text()
    assert not exceptions,exceptions
    print('PASS: three legacy modules, seven widths × two protocols × four dilutions, limits, clipboard, offline HTML.')
