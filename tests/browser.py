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
    assert '17,93' in text('result') and field('copy').is_disabled()
    for width in [320,360,375,390,430,520,1200]:
        page.set_viewport_size({'width':width,'height':844})
        for review in [False,True]:
            click('#k-check' if review else '#k-plan')
            if review:
                fill('vk','15');fill('vn','15');select('q','5')
            else: select('q','12')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            rects=page.locator('.navcard').evaluate_all('(xs)=>xs.map(x=>[x.offsetWidth,x.offsetHeight])')
            assert all(abs(w-rects[0][0])<=1 and h==rects[0][1] for w,h in rects)
            a,b=[field(x).bounding_box() for x in ['access','percent']]
            assert all(abs(a[k]-b[k])<=1 for k in ['y','height','width'])
            assert all(page.locator('.navcard').evaluate_all('(xs)=>xs.map(x=>x.scrollWidth<=x.clientWidth && x.scrollHeight<=x.clientHeight)'))
            if width==390 and os.getenv('CAPTURE'):
                page.screenshot(path=root/'screenshots'/('review.png' if review else 'plan.png'),full_page=True)
            if review: assert 'лимите 60' in text('messages') and 'выше диапазона' in text('messages')
    fill('planned','5')
    assert 'расходится' in text('messages')
    select('access','ЦВК')
    assert 'задайте предел' in text('messages') and '268,28' in text('result')
    fill('limit','300')
    assert 'задайте предел' not in text('messages')
    select('access','ПВК');click('#k-plan');select('q','12')
    assert field('m').input_value()=='6,65'
    details('Расширенные');fill('upper','5,5');select('renal','Оценены, диурез сохранён')
    details('Подтверждения')
    def confirm():
        for i in range(6):field('ok'+str(i)).check()
    confirm();assert field('copy').is_enabled()
    click('#k-copy');page.wait_for_function("document.querySelector('#k-feedback').textContent.includes('скопирован')")
    assert page.evaluate('navigator.clipboard.readText()').startswith('Коррекция гипокалиемии')
    fill('extra','4');confirm();assert field('copy').is_disabled() and field('report').is_visible()
    click('#k-report');page.wait_for_function("document.querySelector('#k-feedback').textContent.includes('скопирован')")
    copied=page.evaluate('navigator.clipboard.readText()')
    assert copied.startswith('Отчёт проверки') and 'превышает 0,50' in copied
    fill('extra','0');select('renal','Олигурия');confirm();assert field('copy').is_disabled()
    fill('k','2,55');assert field('target').input_value()=='' and 'соседних' in text('guide')
    fill('k','4');assert field('target').input_value()==''
    field('maintenance').check();assert field('target').input_value()=='0.05'
    fill('k','6');field('maintenance').check();assert 'референса' in text('messages')
    fill('k','3,25');select('method','ratio');select('ratio','auto');fill('maxFlow','5')
    assert 'невозможно подобрать' in text('messages')
    details('Рекомендации и референсы');assert field('table').is_visible()
    select('method','rate');details('Как получен');assert field('work').locator('.kfrac').count()>0
    context.set_offline(True)
    saved=context.new_page()
    saved.set_content((root/'index.html').read_text())
    saved.click('[data-tab=k]');saved.fill('#k-m','6,65');saved.fill('#k-k','3,25')
    assert '17,93' in saved.locator('#k-result').inner_text()
    assert not exceptions,exceptions
    print('PASS: three legacy modules, seven widths × two modes, access, confirmation, clinical limits, offline HTML.')
