// Browser cases for the forms and inputs elements (pk-input, textarea, select, field, form, checkbox, radio-group, range, rating, combobox, tag-input, otp-input, colour-input,
// dropzone, button additions, button-group, split-button, switch additions, form-section, form-actions). Same shape as cases.js: [name, async (t) => void].
const ev = (type, init = {}) => new Event(type, { bubbles: true, composed: true, ...init });
const press = (el, key) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }); el.dispatchEvent(e); return e; };
const type = async (t, inner, text) => { inner.value = text; inner.dispatchEvent(ev('input')); await t.settle(); };

const ready = async t => { for (const n of ['pk-popover', 'pk-button', 'pk-calendar']) await customElements.whenDefined(n); await t.settle(); await t.settle(); };

export const formCases = [
    ['field-group module: a plain field spec renders pk-field + the right control (in the pk-field-group element), initial values come from data, a commit updates data and calls onChange, and pk-form\'s own validation needs no wiring', async t => {
        const { mountFieldGroup } = await import('../../modules/field-group/field-group.js');
        const host = t.stage('<pk-form><form><div id="fields"></div><pk-button type="submit">Save</pk-button></form></pk-form>'); await t.load(host);
        const data = { name: 'Ada', qty: 2, active: true, status: 'open' };
        const changes = [];
        const group = mountFieldGroup(host.querySelector('#fields'), {
            fields: [
                { key: 'name', label: 'Name', required: true },
                { key: 'qty', label: 'Quantity', kind: 'number', min: '1' },
                { key: 'active', label: 'Active', kind: 'checkbox' },
                { key: 'status', label: 'Status', kind: 'select', options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }] },
            ],
            data,
            onChange: (key, value) => changes.push([key, value]),
        });
        await t.settle();
        await t.load(host); const el = host.querySelector('pk-field-group'); await t.load(el.shadowRoot); await t.settle();
        const [nameField, qtyField, activeField, statusField] = el.shadowRoot.querySelectorAll('pk-field');
        const nameInput = nameField.querySelector('pk-input'), qtyInput = qtyField.querySelector('pk-input');
        const activeBox = activeField.querySelector('pk-checkbox'), statusSelect = statusField.querySelector('pk-select');
        t.eq(nameInput.value, 'Ada'); t.eq(qtyInput.value, '2'); t.ok(activeBox.checked); t.eq(statusSelect.value, 'open');
        t.eq(statusSelect.options.length, 2);

        await type(t, nameInput.part('control'), 'Grace');
        nameInput.part('control').dispatchEvent(ev('change')); await t.settle();
        t.eq(data.name, 'Grace'); t.eq(JSON.stringify(changes.at(-1)), JSON.stringify(['name', 'Grace']));

        activeBox.part('input').click(); await t.settle();
        t.eq(data.active, false); t.eq(JSON.stringify(changes.at(-1)), JSON.stringify(['active', false]));

        const f = host.querySelector('form'); let invalid = 0; host.querySelector('pk-form').addEventListener('pk-invalid', () => invalid++);
        await type(t, nameInput.part('control'), ''); f.requestSubmit(); await t.settle();
        t.eq(invalid, 1, 'a required field this module rendered is validated by pk-form with no extra wiring');

        group.refresh({ name: 'Restored', qty: 9, active: true, status: 'closed' });
        t.eq(nameInput.value, 'Restored'); t.eq(qtyInput.value, '9'); t.ok(activeBox.checked); t.eq(statusSelect.value, 'closed');

        group.destroy();
        t.eq(host.querySelectorAll('pk-field-group').length, 0, 'destroy removes the group it built');
    }],

    ['input and textarea font (#1540): mono and sans reach the control inside the shadow tree, the label keeps its font, and the default inherits', async t => {
        const host = t.stage('<pk-input id="a" label="Q" show-label font="mono" value="select 1"></pk-input><pk-textarea id="b" label="Q" font="mono" value="a"></pk-textarea><pk-input id="c" label="Q" font="sans"></pk-input><pk-input id="d" label="Q"></pk-input><pk-textarea id="e" label="Q" font="sans"></pk-textarea>');
        await t.load(host); await t.settle();
        const ff = (id, sel) => getComputedStyle(host.querySelector('#' + id).shadowRoot.querySelector(sel)).fontFamily, mono = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim().split(',')[0].replace(/["']/g, '');
        t.ok(ff('a', 'input').includes(mono), 'the input control is mono: ' + ff('a', 'input')); t.ok(ff('b', 'textarea').includes(mono), 'the textarea control is mono: ' + ff('b', 'textarea'));
        t.ok(!ff('a', 'label').includes(mono), 'the label keeps the page font');
        t.ok(ff('c', 'input') !== ff('a', 'input') && ff('e', 'textarea') !== ff('b', 'textarea'), 'sans is not mono'); t.eq(ff('d', 'input'), getComputedStyle(host.querySelector('#d')).fontFamily, 'the default inherits the font around it');
        const el = host.querySelector('#b'); el.font = 'sans'; await t.settle(); t.ok(!ff('b', 'textarea').includes(mono), 'switching back to sans leaves mono');
    }],

    ['input (#1759): a value longer than the box is cut with an ellipsis, not silently clipped (the control sets text-overflow: ellipsis)', async t => {
        const host = t.stage('<div style="inline-size:220px"><pk-input id="q" label="Query" show-label font="mono" value="select id, total from orders where total > 100 order by total"></pk-input></div>');
        await t.load(host); await t.settle();
        const c = host.querySelector('#q').shadowRoot.querySelector('input');
        t.ok(c.scrollWidth > c.clientWidth + 1, `the value is longer than the control (${c.scrollWidth} > ${c.clientWidth})`);
        t.eq(getComputedStyle(c).textOverflow, 'ellipsis', 'the cut is shown with an ellipsis');
    }],

    ['input and select width (#1539): a size token or a CSS length sets a compact width, a bad value is ignored', async t => {
        const host = t.stage('<div style="inline-size:600px"><pk-input id="a" label="Qty" width="xs"></pk-input><pk-input id="b" label="Qty" width="2xl"></pk-input><pk-select id="c" label="Unit" width="7rem"><option>kg</option></pk-select><pk-input id="d" label="Qty" width="nonsense"></pk-input><pk-input id="e" label="Qty"></pk-input></div>');
        await t.load(host); await t.settle(); await t.settle();
        const w = id => host.querySelector('#' + id).getBoundingClientRect().width, px = rem => rem * parseFloat(getComputedStyle(document.documentElement).fontSize);
        t.ok(Math.abs(w('a') - px(4)) <= 1, 'xs is a compact field, 4rem (' + w('a') + 'px)'); t.ok(Math.abs(w('b') - px(24)) <= 1, '2xl is 24rem');
        t.ok(Math.abs(w('c') - px(7)) <= 1, 'a CSS length on a select, 7rem'); t.ok(w('d') === w('e') && w('e') > px(24) - 1, 'a bad value is ignored: the field fills the column like the default');
        const box = host.querySelector('#a').shadowRoot.querySelector('.box').getBoundingClientRect(); t.ok(Math.abs(box.width - w('a')) <= 1, 'the box fills the compact host');
        host.querySelector('#a').width = ''; await t.settle(); t.ok(w('a') > px(24) - 1, 'removing width restores the full width');
    }],
    ['input: typing updates value, reports input and change, and the form receives it', async t => {
        const host = t.stage('<form><pk-input name="q" label="Query" value="a"></pk-input></form>'); await t.load(host);
        const el = host.querySelector('pk-input'); const inner = el.part('control');
        t.eq(inner.value, 'a'); t.eq(inner.getAttribute('aria-label'), 'Query', 'label is the accessible name');
        let inputs = 0; let changes = 0; el.addEventListener('input', () => inputs++); el.addEventListener('change', () => changes++);
        await type(t, inner, 'abc');
        t.eq(el.value, 'abc'); t.eq(inputs, 1); t.eq(new FormData(host.firstElementChild).get('q'), 'abc');
        inner.dispatchEvent(new Event('change', { bubbles: true })); t.eq(changes, 1, 'change is re-dispatched, composed');
        el.value = 'xyz'; await t.settle(); t.eq(inner.value, 'xyz', 'property to inner');
        host.firstElementChild.reset(); await t.settle(); t.eq(el.value, 'a', 'form reset restores the initial value');
    }],

    ['input: required and pattern set validity through ElementInternals; invalid reflects to aria-invalid', async t => {
        const el = await t.mount('<pk-input label="Code" required pattern="[A-Z]+"></pk-input>');
        t.ok(!el.checkValidity(), 'required and empty is invalid'); t.ok(el.validity.valueMissing);
        await type(t, el.part('control'), 'abc'); t.ok(el.validity.patternMismatch, 'lowercase fails the pattern');
        await type(t, el.part('control'), 'ABC'); t.ok(el.checkValidity());
        el.invalid = true; await t.settle(); t.eq(el.part('control').getAttribute('aria-invalid'), 'true'); t.ok(el.hasAttribute('invalid'));
    }],

    ['input: clear button, password reveal and the number stepper', async t => {
        const c = await t.mount('<pk-input clearable value="x"></pk-input>');
        t.ok(c.hasAttribute('has-value')); c.part('clear').click(); await t.settle(); t.eq(c.value, ''); t.ok(!c.hasAttribute('has-value'));
        const p = await t.mount('<pk-input type="password" reveal value="s3"></pk-input>');
        t.eq(p.part('control').type, 'password'); p.part('reveal').click(); for (let i = 0; i < 100 && p.part('control').type !== 'text'; i++) await new Promise(r => setTimeout(r, 10)); await t.settle(); // the reveal code is a lazy part (#2362)
        t.eq(p.part('control').type, 'text'); t.eq(p.part('reveal').getAttribute('aria-pressed'), 'true');
        p.part('reveal').click(); await t.settle(); t.eq(p.part('control').type, 'password');
        const n = await t.mount('<pk-input type="number" stepper min="0" max="2" value="1"></pk-input>');
        n.part('step-up').click(); await t.settle(); t.eq(n.value, '2'); t.ok(n.part('step-up').disabled, 'disabled at the maximum');
        n.part('step-down').click(); n.part('step-down').click(); await t.settle(); t.eq(n.value, '0'); t.ok(n.part('step-down').disabled);
    }],

    ['input: the money and reveal parts load on demand without showing a raw amount or losing a first click (#2340)', async t => {
        const el = await t.mount('<pk-input label="Cost" format="money" value="1234.5"></pk-input>'), seen = new Set();
        for (let i = 0; i < 20 && el.part('control').value !== '1,234.50'; i++) { seen.add(el.part('control').value); await new Promise(r => setTimeout(r, 10)); }
        t.eq(el.part('control').value, '1,234.50'); t.ok(!seen.has('1234.5'), 'the plain number never shows while loading');
        const p = await t.mount('<pk-input type="password" reveal value="s3"></pk-input>'); p.part('reveal').click(); await new Promise(r => setTimeout(r, 200)); await t.settle();
        t.eq(p.part('control').type, 'text', 'the first click reveals');
    }],

    ['input: select-on-focus selects the value on focus and keeps it through the mouse-up', async t => {
        const el = await t.mount('<pk-input label="Qty" type="number" select-on-focus value="12345"></pk-input>'); const i = el.part('control');
        i.focus(); await t.settle();
        const up = new MouseEvent('mouseup', { bubbles: true, cancelable: true }); i.dispatchEvent(up); t.ok(up.defaultPrevented, 'the mouse-up after the focusing press is cancelled so the selection stays');
        const up2 = new MouseEvent('mouseup', { bubbles: true, cancelable: true }); i.dispatchEvent(up2); t.ok(!up2.defaultPrevented, 'only the first one');
        const off = await t.mount('<pk-input label="Qty" value="abc"></pk-input>'); off.part('control').focus(); await t.settle();
        t.ok(off.part('control').selectionStart === off.part('control').selectionEnd, 'nothing selected without the attribute');
        const txt = await t.mount('<pk-input label="Name" select-on-focus value="abcdef"></pk-input>'); const ti = txt.part('control'); ti.focus(); await t.settle();
        t.eq(ti.selectionStart, 0); t.eq(ti.selectionEnd, 6);
    }],

    ['input: select-on-focus selects the whole number of a money-formatted input and keeps it through the mouse-up (#1678)', async t => {
        const el = await t.mount('<pk-input label="Cost" format="money" currency="USD" select-on-focus value="1234.5"></pk-input>'); const i = el.part('control');
        i.focus(); await t.settle(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
        t.ok(i.selectionStart === 0 && i.selectionEnd === i.value.length && i.value.length > 0, 'the editing text is selected whole (' + i.selectionStart + '-' + i.selectionEnd + ' of "' + i.value + '")');
        const up = new MouseEvent('mouseup', { bubbles: true, cancelable: true }); i.dispatchEvent(up); t.ok(up.defaultPrevented, 'the mouse-up after the focusing press is cancelled so the selection stays');
        i.blur(); await t.settle();
        const off = await t.mount('<pk-input label="Cost" format="money" currency="USD" value="1234.5"></pk-input>'); const oi = off.part('control');
        oi.focus(); await t.settle(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
        const up2 = new MouseEvent('mouseup', { bubbles: true, cancelable: true }); oi.dispatchEvent(up2); t.ok(!up2.defaultPrevented, 'without the attribute the mouse-up is left alone');
    }],

    ['field-group: a spec with selectOnFocus selects the number of a money field when it gains focus (#1678)', async t => {
        const g = await t.mount('<pk-field-group label="Order" fields=\'[{"key":"cost","label":"Cost","kind":"number","format":"money","currency":"USD","selectOnFocus":true},{"key":"qty","label":"Qty","kind":"number"}]\' values=\'{"cost":"1234.5","qty":"7"}\'></pk-field-group>');
        await t.settle(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)));
        const inputs = g.shadowRoot.querySelectorAll('pk-input'), i = inputs[0].part('control'), q = inputs[1].part('control');
        i.focus(); await t.settle(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
        t.ok(inputs[0].hasAttribute('select-on-focus') && !inputs[1].hasAttribute('select-on-focus'), 'only the spec that asks gets the attribute');
        t.ok(i.value.length > 0 && i.selectionStart === 0 && i.selectionEnd === i.value.length, 'the money field selects its whole number on focus');
        q.focus(); await t.settle(); t.ok(q.selectionStart === q.selectionEnd, 'a field without it selects nothing');
    }],

    ['input: copyable copies the value, gives transient feedback, and disables itself while empty', async t => {
        const el = await t.mount('<pk-input type="password" label="API key" reveal copyable value="sk_live_1"></pk-input>');
        const copy = el.part('copy'); t.ok(!copy.disabled, 'a value makes the button live');
        let written = null;
        const original = navigator.clipboard;
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { written = text; } }, configurable: true });
        try {
            copy.click(); await t.settle();
            t.eq(written, 'sk_live_1', 'the current value went to the clipboard');
            t.eq(copy.getAttribute('aria-label'), 'Copied', 'transient feedback replaces the label');
            el.value = ''; await t.settle(); t.ok(copy.disabled, 'disabled once the field is empty');
        } finally {
            Object.defineProperty(navigator, 'clipboard', { value: original, configurable: true });
        }
    }],

    ['input: money shows the plain number while editing and the formatted amount when left, and keeps the number in value', async t => {
        const el = await t.mount('<pk-input format="money" value="1234.5"></pk-input>');
        const i = el.part('control'); for (let n = 0; n < 100 && !i.value; n++) await new Promise(r => setTimeout(r, 10)); // the money code is a lazy part (#2375)
        t.eq(i.value, '1,234.50'); t.eq(el.part('currency').textContent, '$');
        i.dispatchEvent(new Event('focus')); await t.settle(); t.eq(i.value, '1234.5');
        await type(t, i, '$99.999'); t.eq(el.value, '99.999');
        i.dispatchEvent(new Event('blur')); await t.settle(); t.eq(i.value, '100.00'); t.eq(el.value, '99.999');
        await type(t, i, 'abc'); t.ok(!el.checkValidity(), 'text that is not an amount is invalid');
    }],

    ['input: search debounces pk-search, Escape clears, and add-on slots and the floating label render', async t => {
        const el = await t.mount('<pk-input type="search" clearable debounce="30" label="Find"><span slot="prefix">$</span></pk-input>');
        const got = []; el.addEventListener('pk-search', e => got.push(e.detail.value));
        await type(t, el.part('control'), 'a'); await type(t, el.part('control'), 'ab');
        t.eq(got.length, 0, 'nothing yet'); await new Promise(r => setTimeout(r, 80)); t.eq(got.join('|'), 'ab', 'one event with the last text');
        press(el.part('control'), 'Escape'); await t.settle(); t.eq(el.value, ''); t.eq(got.at(-1), '', 'clearing reports an empty search');
        t.eq(el.slotted('prefix').length, 1);
        const f = await t.mount('<pk-input floating label="Title"></pk-input>'); t.eq(f.part('floating-label').textContent, 'Title'); t.eq(f.part('control').placeholder, ' ');
    }],
    ['input: search-on="enter" fires pk-search only on Enter and clear, never while typing, and change stays the default (#1769)', async t => {
        const el = await t.mount('<pk-input type="search" clearable search-on="enter" label="Code"></pk-input>');
        const got = []; el.addEventListener('pk-search', e => got.push(e.detail.value));
        await type(t, el.part('control'), '40'); await type(t, el.part('control'), '4012');
        await new Promise(r => setTimeout(r, 60)); t.eq(got.length, 0, 'typing does not search');
        press(el.part('control'), 'Enter'); await t.settle(); t.eq(got.join('|'), '4012', 'Enter searches with the text');
        el.part('clear').click(); await t.settle(); t.eq(got.join('|'), '4012|', 'the clear button searches with an empty text');
        await type(t, el.part('control'), 'x'); press(el.part('control'), 'Escape'); await t.settle(); t.eq(got.at(-1), '', 'Escape clears and searches');
        t.eq(got.length, 3, 'nothing else fired');
        const d = await t.mount('<pk-input type="search" label="Find"></pk-input>'); const seen = []; d.addEventListener('pk-search', e => seen.push(e.detail.value));
        await type(t, d.part('control'), 'a'); t.eq(seen.join('|'), 'a', 'the default still searches while typing');
    }],

    ['input: search-on="enter": the browser\'s own clear button (the box emptied by a native input event) raises pk-search with an empty value; typing still does not (#1798)', async t => {
        const el = await t.mount('<pk-input type="search" search-on="enter" label="Code"></pk-input>');
        const got = []; el.addEventListener('pk-search', e => got.push(e.detail.value));
        const c = el.part('control');
        await type(t, c, '4012'); press(c, 'Enter'); await t.settle();
        t.eq(got.join('|'), '4012', 'Enter searched');
        c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); await t.settle(); // what the native cancel button does
        t.eq(got.join('|'), '4012|', 'the emptied box searched with an empty value');
        await type(t, c, '9'); await new Promise(r => setTimeout(r, 60));
        t.eq(got.length, 2, 'typing a character still does not search');
    }],

    ['textarea: value, form entry and reset; autogrow reflects', async t => {
        const host = t.stage('<form><pk-textarea name="n" label="Notes" autogrow max-height="120" value="hi"></pk-textarea></form>'); await t.load(host);
        const el = host.querySelector('pk-textarea'); const inner = el.part('control');
        t.eq(inner.value, 'hi'); await type(t, inner, 'hello'); t.eq(new FormData(host.firstElementChild).get('n'), 'hello');
        t.eq(el.style.getPropertyValue('--pk-textarea-max-height'), '120px'); t.ok(el.hasAttribute('autogrow'));
        host.firstElementChild.reset(); await t.settle(); t.eq(el.value, 'hi');
    }],

    ['select: option children become the choices, value and change flow, multiple submits one entry each', async t => {
        const host = t.stage('<form><pk-select name="s" label="Status" value="b"><option value="a">A</option><option value="b">B</option></pk-select><pk-select name="m" multiple value="x,z"><option>x</option><option>y</option><option>z</option></pk-select></form>'); await t.load(host); await t.settle();
        const [s, m] = host.querySelectorAll('pk-select');
        t.eq(s.part('control').options.length, 2); t.eq(s.part('control').value, 'b');
        s.part('control').value = 'a'; s.part('control').dispatchEvent(new Event('change', { bubbles: true })); await t.settle(); t.eq(s.value, 'a'); t.eq(new FormData(host.firstElementChild).get('s'), 'a');
        t.eq(new FormData(host.firstElementChild).getAll('m').join(','), 'x,z');
        s.insertAdjacentHTML('beforeend', '<option value="c">C</option>'); await t.settle(); t.eq(s.part('control').options.length, 3, 'children changes are picked up');
    }],

    ['field: hands label, description and error to the control; counter follows the value; required marks the control', async t => {
        const f = await t.mount('<pk-field label="Title" help="Shown on invoices." max="10" required><pk-input value="abc"></pk-input></pk-field>'); await t.settle();
        const c = f.querySelector('pk-input');
        t.eq(c.label, 'Title'); t.ok(c.required); t.ok(c.description.includes('Shown on invoices.')); t.eq(f.part('count').textContent, '3 / 10');
        await type(t, c.part('control'), 'abcdefghij'); t.eq(f.part('count').dataset.state, 'near'); await type(t, c.part('control'), 'abcdefghijk'); t.eq(f.part('count').dataset.state, 'over');
        f.error = 'Too long.'; await t.settle(); t.ok(c.invalid, 'error puts the control into the invalid state'); t.eq(c.part('control').getAttribute('aria-invalid'), 'true'); t.ok(c.description.includes('Too long.'));
        f.error = ''; await t.settle(); t.ok(!c.invalid, 'clearing the error clears what the field set');
        f.part('label').click(); t.ok(c.shadowRoot.activeElement, 'clicking the label focuses the control');
    }],

    ['form: an invalid submit is stopped, messages appear in the fields, focus goes to the first problem, and fixing clears it', async t => {
        const host = t.stage('<pk-form summary><form><pk-field label="Name"><pk-input name="n" required data-msg-required="Enter a name."></pk-input></pk-field><pk-field label="Email"><pk-input name="e" type="email" required></pk-input></pk-field><pk-button type="submit">Save</pk-button></form></pk-form>'); await t.load(host); await t.settle();
        const sf = host.firstElementChild; const f = host.querySelector('form'); const [name, mail] = host.querySelectorAll('pk-field');
        let submitted = 0; let invalid = 0; host.addEventListener('submit', e => { if (!e.defaultPrevented) submitted++; e.preventDefault(); }); sf.addEventListener('pk-invalid', () => invalid++);
        f.requestSubmit(); await t.settle();
        t.eq(invalid, 1); t.eq(name.error, 'Enter a name.'); t.ok(mail.error.length > 0, 'native message is the fallback'); t.ok(!sf.part('summary').hidden); t.eq(sf.part('summary-list').children.length, 2);
        t.eq(sf.part('summary-list').children[0].textContent, 'Name: Enter a name.', 'each summary item names its field'); t.ok(sf.part('summary-list').children[1].textContent.startsWith('Email: '), 'the native message keeps its field name in front');
        const first = host.querySelector('pk-input'); t.ok(document.activeElement === first || first.shadowRoot.activeElement, 'focus moves to the first invalid control');
        await type(t, name.querySelector('pk-input').part('control'), 'Ann'); t.eq(name.error, '', 'a shown error clears as soon as it is fixed');
        await type(t, mail.querySelector('pk-input').part('control'), ['a', 'b.co'].join('@')); f.requestSubmit(); await t.settle();
        t.eq(submitted, 1, 'a valid form is submitted'); t.ok(sf.part('summary').hidden);
    }],

    ['checkbox: toggles, submits its value only when checked, resets, and a master mirrors its group with the mixed state', async t => {
        const host = t.stage('<form><pk-checkbox name="c" value="yes" checked>C</pk-checkbox><pk-checkbox master="rows">All</pk-checkbox><pk-checkbox group="rows" checked>1</pk-checkbox><pk-checkbox group="rows">2</pk-checkbox></form>'); await t.load(host); await t.settle();
        const [c, master, a, b] = host.querySelectorAll('pk-checkbox'); const fd = () => new FormData(host.firstElementChild);
        t.eq(fd().get('c'), 'yes'); c.toggle(); await t.settle(); t.ok(!c.checked); t.eq(fd().get('c'), null); host.firstElementChild.reset(); await t.settle(); t.ok(c.checked);
        master.sync(); await t.settle(); t.ok(master.indeterminate, 'one of two is mixed');
        master.toggle(); await t.settle(); t.ok(a.checked && b.checked, 'master checks every member');
        a.toggle(); await t.settle(); t.ok(master.indeterminate && !master.checked);
        t.eq(c.part('input').getAttribute('type'), 'checkbox');
    }],

    ['radio-group: options become native radios in one group; choosing sets value and submits it; segmented is a variant', async t => {
        const host = t.stage('<form><pk-radio-group name="r" label="Cond" value="b" required><option value="a">A</option><option value="b">B</option><option value="c" disabled>C</option></pk-radio-group><pk-radio-group variant="segmented" name="v" label="View"><option value="d">Day</option><option value="w">Week</option></pk-radio-group></form>'); await t.load(host); await t.settle();
        const [g, seg] = host.querySelectorAll('pk-radio-group'); const radios = g.part('group').querySelectorAll('input');
        t.eq(radios.length, 3); t.ok(radios[1].checked); t.ok(radios[2].disabled); t.eq(g.part('group').getAttribute('role'), 'radiogroup');
        radios[0].click(); await t.settle(); t.eq(g.value, 'a'); t.eq(new FormData(host.firstElementChild).get('r'), 'a');
        t.ok(seg.hasAttribute('variant')); t.eq(seg.value, '', 'nothing chosen yet'); seg.part('group').querySelectorAll('input')[1].click(); await t.settle(); t.eq(seg.value, 'w');
        t.ok(!g.hasAttribute('invalid'));
    }],

    ['range: single value and fill; dual keeps low below high and submits two entries', async t => {
        const host = t.stage('<form><pk-range name="s" value="25"></pk-range><pk-range name="d" dual value-low="20" value-high="80" output></pk-range></form>'); await t.load(host); await t.settle();
        const [s, d] = host.querySelectorAll('pk-range');
        t.eq(s.style.getPropertyValue('--f'), '0.25'); s.part('control').value = '60'; s.part('control').dispatchEvent(ev('input')); await t.settle(); t.eq(s.value, 60); t.eq(new FormData(host.firstElementChild).get('s'), '60');
        const lo = d.part('control'); lo.value = '95'; lo.dispatchEvent(ev('input')); await t.settle();
        t.eq(d.valueLow, 80, 'the low thumb stops at the high one'); t.eq(new FormData(host.firstElementChild).getAll('d').join(','), '80,80'); t.eq(d.part('output').textContent, '80 to 80');
    }],

    ['range: orientation=vertical is a tall track with aria-orientation and the fill growing upward; horizontal is unchanged', async t => {
        const host = t.stage('<div><pk-range id="v" orientation="vertical" label="Size" value="25"></pk-range><pk-range id="h" label="Flat" value="25"></pk-range></div>'); await t.load(host); await t.settle();
        const v = host.querySelector('#v'), h = host.querySelector('#h');
        const vi = v.part('control'), vr = vi.getBoundingClientRect(), hr = h.part('control').getBoundingClientRect();
        t.ok(vr.height > vr.width * 3, 'the vertical track is taller than wide: ' + vr.width + 'x' + vr.height); t.ok(hr.width > hr.height * 3, 'horizontal stays wide');
        t.eq(vi.getAttribute('aria-orientation'), 'vertical'); t.ok(!h.part('control').hasAttribute('aria-orientation'));
        t.eq(getComputedStyle(vi).writingMode, 'vertical-lr'); t.eq(getComputedStyle(vi).direction, 'rtl'); t.eq(getComputedStyle(vi).touchAction, 'pan-x');
        t.ok(getComputedStyle(v.part('track')).backgroundImage.includes('to top'), 'the fill grows from the bottom');
        v.value = 100; await t.settle(); t.eq(v.style.getPropertyValue('--f'), '1'); v.value = 0; await t.settle(); t.eq(v.style.getPropertyValue('--f'), '0');
        v.setAttribute('orientation', 'horizontal'); await t.settle(); t.ok(!vi.hasAttribute('aria-orientation'), 'removed again');
    }],

    ['rating: stars are radios, choosing sets value, readonly is an image with a text alternative', async t => {
        const r = await t.mount('<pk-rating label="Score" value="3"></pk-rating>');
        const stars = r.part('group').querySelectorAll('input'); t.eq(stars.length, 5); t.ok(stars[2].checked); t.eq(stars[0].getAttribute('aria-label'), '1 star');
        stars[3].click(); await t.settle(); t.eq(r.value, 4); t.eq(r.part('group').querySelectorAll('.on').length, 4);
        const ro = await t.mount('<pk-rating readonly value="4"></pk-rating>'); t.eq(ro.part('group').getAttribute('role'), 'img'); t.eq(ro.part('group').getAttribute('aria-label'), '4 out of 5 stars'); t.eq(ro.part('group').querySelectorAll('input').length, 0);
    }],

    ['combobox: typing filters, arrows and Enter pick, Escape closes; blur reverts stray text; select mode uses the trigger and typeahead', async t => {
        const host = t.stage('<form><pk-combobox name="v" label="Variant"><option value="1">Widget A</option><option value="2">Gadget</option><option value="3">Widget C</option></pk-combobox><pk-combobox mode="select" name="c" label="Channel" placeholder="Pick"><option value="s">Web</option><option value="e">Market</option></pk-combobox></form>'); await t.load(host); await t.settle();
        const [ac, sel] = host.querySelectorAll('pk-combobox'); const inp = ac.part('control'); const ops = () => [...ac.part('popup').querySelectorAll('.op')];
        t.eq(ops().length, 3); await type(t, inp, 'widget'); t.ok(ac.open); t.eq(ops().filter(o => !o.hidden).length, 2); t.eq(inp.getAttribute('aria-activedescendant'), ops()[0].id);
        press(inp, 'ArrowDown'); await t.settle(); t.ok(ops()[2].classList.contains('hl'), 'ArrowDown moves the highlight');
        press(inp, 'Enter'); await t.settle(); t.eq(ac.value, '3'); t.eq(inp.value, 'Widget C'); t.ok(!ac.open); t.eq(new FormData(host.firstElementChild).get('v'), '3');
        await type(t, inp, 'zzz'); t.ok(!ac.part('empty').hidden, 'no match message'); press(inp, 'Escape'); await t.settle(); t.ok(!ac.open);
        inp.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true })); await t.settle(); t.eq(inp.value, 'Widget C', 'stray text reverts to the chosen option');
        const tr = sel.part('trigger'); t.eq(tr.dataset.placeholder, 'Pick'); tr.click(); await t.settle(); t.ok(sel.open); press(tr, 'ArrowDown'); press(tr, 'Enter'); await t.settle(); t.eq(sel.value, 's'); t.eq(tr.textContent, 'Web');
        press(tr, 'm'); await t.settle(); t.eq(sel.value, 'e', 'a letter on the closed trigger picks the match');
    }],

    ['combobox Tab commit: Tab commits the highlighted option without preventing focus move, and no-commit-on-tab opts out (#2183)', async t => {
        const host = t.stage('<form><pk-combobox name="v" label="Variant"><option value="1">Widget A</option><option value="2">Gadget</option><option value="3">Widget C</option></pk-combobox><pk-combobox mode="select" name="c" label="Channel"><option value="s">Web</option><option value="e">Market</option></pk-combobox><pk-combobox no-commit-on-tab name="o" label="OptOut"><option value="1">Alpha</option><option value="2">Beta</option></pk-combobox></form>'); await t.load(host); await t.settle();
        const [ac, sel, optOut] = host.querySelectorAll('pk-combobox'), inp = ac.part('control'), got = [];
        ac.addEventListener('pk-combo-select', e => got.push(e.detail.value));
        await type(t, inp, 'gad'); t.ok(ac.open);
        const tabEv = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, composed: true });
        inp.dispatchEvent(tabEv); await t.settle();
        t.ok(!tabEv.defaultPrevented, 'Tab does not prevent focus from moving');
        t.eq(ac.value, '2', 'Tab commits the highlighted option'); t.eq(inp.value, 'Gadget'); t.ok(!ac.open); t.eq(got.join(','), '2');
        const tr = sel.part('trigger'); tr.click(); await t.settle(); t.ok(sel.open);
        press(tr, 'ArrowDown'); press(tr, 'ArrowDown'); press(tr, 'Tab'); await t.settle();
        t.eq(sel.value, 'e', 'Tab commits the highlighted option in select mode'); t.ok(!sel.open);
        await type(t, optOut.part('control'), 'alp'); t.ok(optOut.open);
        press(optOut.part('control'), 'Tab'); await t.settle();
        t.eq(optOut.value, '', 'no-commit-on-tab leaves value uncommitted'); t.ok(!optOut.open);
    }],

    ['combobox creatable: an Add row shows only for text no option matches, keyboard and click raise pk-combo-create without setting value, busy blocks it (#2150)', async t => {
        const host = t.stage('<pk-combobox creatable label="Supplier" value="1"><option value="1">Acme</option><option value="2">Birch</option></pk-combobox><pk-combobox label="Plain"><option value="1">Acme</option></pk-combobox>'); await t.load(host); await t.settle();
        const [ac, plain] = host.querySelectorAll('pk-combobox'), inp = ac.part('control'), row = ac.part('create'), got = [];
        ac.addEventListener('pk-combo-create', e => got.push(e.detail.query));
        await type(t, inp, 'acme'); t.ok(row.hidden, 'an exact match (any case) lists no Add row');
        await type(t, inp, 'Cedar'); t.ok(!row.hidden, 'unmatched text lists it'); t.eq(row.textContent, 'Add “Cedar”'); t.eq(row.getAttribute('aria-roledescription'), 'action'); t.ok(ac.part('empty').hidden, 'the empty message gives way');
        t.eq(inp.getAttribute('aria-activedescendant'), row.id, 'it is the highlighted row'); t.ok(row.getBoundingClientRect().height > 0 && row.getBoundingClientRect().bottom <= ac.part('popup').getBoundingClientRect().bottom + 1, 'it sits inside the list');
        press(inp, 'Enter'); await t.settle(); t.eq(got.join('|'), 'Cedar'); t.eq(ac.value, '1', 'value is untouched'); t.ok(!ac.open);
        await type(t, inp, 'Ce'); t.ok(!row.hidden); ac.setAttribute('create-label', 'New'); ac.busy = true; await t.settle(); t.eq(row.getAttribute('aria-busy'), 'true'); t.eq(row.textContent, 'New “Ce”');
        row.click(); await t.settle(); t.eq(got.length, 1, 'a busy row cannot be chosen'); ac.busy = false; await t.settle();
        row.click(); await t.settle(); t.eq(got.join('|'), 'Cedar|Ce', 'a click raises it');
        await type(t, plain.part('control'), 'zzz'); t.ok(plain.part('create').hidden, 'absent without creatable');
    }],
    ['combobox clearable: a clear button shows only while a value is chosen, sits inside the box, and an empty commit raises change and pk-combo-select (#1687)', async t => {
        const host = t.stage('<form><pk-combobox clearable name="v" label="Variant" value="2"><option value="1">Widget A</option><option value="2">Gadget</option></pk-combobox><pk-combobox name="w" label="Plain" value="2"><option value="2">Gadget</option></pk-combobox></form>'); await t.load(host); await t.settle();
        const [ac, plain] = host.querySelectorAll('pk-combobox'), clr = ac.part('clear');
        t.ok(!clr.hidden, 'visible while a value is chosen'); t.ok(plain.part('clear').hidden, 'absent without clearable');
        const box = ac.part('box').getBoundingClientRect(), c = clr.getBoundingClientRect();
        t.ok(c.width > 0 && c.left >= box.left && c.right <= box.right && c.top >= box.top && c.bottom <= box.bottom, 'the button sits inside the box');
        t.ok(c.left >= ac.part('control').getBoundingClientRect().right - 1, 'it sits after the input');
        const got = []; ac.addEventListener('change', () => got.push('change')); ac.addEventListener('pk-combo-select', e => got.push(JSON.stringify(e.detail)));
        clr.click(); await t.settle();
        t.eq(ac.value, ''); t.eq(ac.part('control').value, ''); t.ok(clr.hidden, 'hidden again once empty'); t.eq(got.join('|'), 'change|{"value":"","label":""}');
        t.eq(new FormData(host.firstElementChild).get('v'), ''); t.ok(ac.matches(':focus-within'), 'focus returns to the input');
        ac.value = '1'; await t.settle(); t.ok(!clr.hidden, 'shows again for a new value');
        ac.setAttribute('mode', 'select'); await t.settle(); t.ok(clr.hidden, 'not in select mode');
    }],

    ['combobox debounce: pk-combo-query waits for a pause in typing and carries the latest text; 0 fires on every keystroke; the client filter stays immediate (#1664)', async t => {
        const host = t.stage('<pk-combobox debounce="150" label="Variant"><option value="1">Widget A</option><option value="2">Gadget</option></pk-combobox><pk-combobox label="Plain"><option value="1">Widget A</option></pk-combobox>');
        await t.load(host); await t.settle();
        const [ac, plain] = host.querySelectorAll('pk-combobox'), q = [], pq = [];
        ac.addEventListener('pk-combo-query', e => q.push(e.detail.query)); plain.addEventListener('pk-combo-query', e => pq.push(e.detail.query));
        const type = async (c, s) => { const i = c.part('control'); i.value = s; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle(); };
        await type(ac, 'w'); await type(ac, 'wi'); await type(ac, 'wid');
        t.eq(q.length, 0, 'nothing fires while typing continues');
        t.eq([...ac.part('popup').querySelectorAll('.op')].filter(o => !o.hidden).length, 1, 'the client filter is not delayed');
        await new Promise(r => setTimeout(r, 260)); t.eq(q.join('|'), 'wid', 'one query with the latest text after the pause');
        await type(plain, 'a'); await type(plain, 'ab'); t.eq(pq.join('|'), 'a|ab', 'without debounce every keystroke fires');
    }],

    ['combobox search callback: the answer is the list, a newer query aborts the older signal and its late answer is dropped, disconnecting aborts, a failure keeps the list (#1664)', async t => {
        const c = await t.mount('<pk-combobox label="V" debounce="40"><option value="0">Seed</option></pk-combobox>'); await t.settle();
        const inp = c.part('control'), ops = () => [...c.part('popup').querySelectorAll('.op')].map(o => o.textContent).join();
        const calls = []; c.search = (query, { signal }) => new Promise((resolve, reject) => { calls.push({ query, signal, resolve }); signal.addEventListener('abort', () => reject(signal.reason)); });
        await type(t, inp, 'a'); await new Promise(r => setTimeout(r, 120)); t.eq(calls.length, 1, 'search runs once after the pause');
        await type(t, inp, 'ab'); t.ok(calls[0].signal.aborted, 'typing again aborts the superseded signal at once');
        await new Promise(r => setTimeout(r, 120)); t.eq(calls.map(x => x.query).join(), 'a,ab');
        calls[0].resolve([{ value: 's', label: 'stale' }]); await t.settle(); t.eq(ops(), 'Seed', 'a stale answer is not applied');
        calls[1].resolve([{ value: '1', label: 'Alpha' }, { value: '2', label: 'Abacus' }]); await t.settle(); t.eq(ops(), 'Alpha,Abacus', 'the answer is the list');
        t.ok([...c.part('popup').querySelectorAll('.op')].every(o => !o.hidden), 'the client filter is off while search is set'); t.eq(c.children.length, 1, 'the host option children are not touched');
        await type(t, inp, 'abc'); await new Promise(r => setTimeout(r, 120)); const last = calls[2];
        c.remove(); t.ok(last.signal.aborted, 'disconnecting aborts the pending search');
        const d = await t.mount('<pk-combobox label="V"><option value="0">Seed</option></pk-combobox>'); await t.settle();
        d.search = () => Promise.reject(new Error('down')); await type(t, d.part('control'), 'x'); await t.settle(); t.eq([...d.part('popup').querySelectorAll('.op')].map(o => o.textContent).join(), 'Seed', 'a failed search keeps the list');
    }],

    ['select multiple and tag-input: the values array and the JSON attribute drive the selection and the joined value; the commit event carries the array (#850)', async t => {
        const host = t.stage('<form><pk-select name="m" multiple values=\'["a,b","c"]\'><option value="a,b">AB</option><option value="c">C</option><option value="d">D</option></pk-select><pk-tag-input name="t"></pk-tag-input></form>'); await t.load(host); await t.settle();
        const [m, ti] = [host.querySelector('pk-select'), host.querySelector('pk-tag-input')];
        t.eq(m.value, 'a\\,b,c'); t.eq(m.values.join('|'), 'a,b|c'); t.eq([...m.part('control').selectedOptions].map(o => o.value).join('|'), 'a,b|c');
        m.values = ['d']; await t.settle(); t.eq(m.value, 'd'); t.eq([...m.part('control').selectedOptions].map(o => o.value).join('|'), 'd');
        const got = []; m.addEventListener('pk-value-change', e => got.push(e.detail)); ti.addEventListener('pk-tags-change', e => got.push(e.detail));
        m.part('control').options[1].selected = true; m.part('control').dispatchEvent(new Event('change', { bubbles: true })); await t.settle();
        t.eq(got[0].values.join('|'), 'c|d'); t.eq(got[0].value, 'c,d');
        ti.values = ['x,y', 'z\\w']; await t.settle(); t.eq(ti.value, 'x\\,y,z\\w'); t.eq(ti.values.join('|'), 'x,y|z\\w');
        ti.part('field').value = 'q'; ti.part('field').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await t.settle();
        t.eq(got[1].values.join('|'), 'x,y|z\\w|q'); t.eq(ti.values.length, 3);
        ti.setAttribute('values', '[]'); await t.settle(); t.eq(ti.value, '');
    }],

    ['tag-input: Enter and separators add, duplicates and the limit are refused, Backspace and the cross remove, the form gets one entry per tag', async t => {
        const host = t.stage('<form><pk-tag-input name="t" label="Tags" value="dc" max="3"></pk-tag-input></form>'); await t.load(host); await t.settle();
        const el = host.querySelector('pk-tag-input'); const f = el.part('field'); const labels = () => [...el.part('box').querySelectorAll('.pl')].map(x => x.textContent);
        t.eq(labels().join(), 'dc'); f.value = 'variant'; press(f, 'Enter'); await t.settle(); t.eq(el.value, 'dc,variant');
        f.value = 'DC'; press(f, 'Enter'); await t.settle(); t.ok(el.part('status').textContent.includes('already')); t.eq(labels().length, 2);
        f.value = 'foil'; press(f, ','); await t.settle(); f.value = 'x'; press(f, 'Enter'); await t.settle(); t.eq(labels().length, 3, 'the limit holds'); t.ok(el.part('status').textContent.includes('limit'));
        t.eq(new FormData(host.firstElementChild).getAll('t').join(), 'dc,variant,foil');
        press(f, 'Backspace'); await t.settle(); t.eq(labels().join(), 'dc,variant');
        el.part('box').querySelector('.px').click(); await t.settle(); t.eq(labels().join(), 'variant');
        let changes = 0; el.addEventListener('pk-tags-change', () => changes++); f.value = 'a'; f.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await t.settle(); t.eq(changes, 1, 'leaving the field adds what is typed');
    }],

    ['tag-input: locked tags render before the editable ones, without a remove button, and Backspace never touches them', async t => {
        const host = t.stage('<pk-tag-input label="Tags" locked-tags="system" locked-title="Inferred" value="dc,variant"></pk-tag-input>'); await t.load(host); await t.settle();
        const el = host.querySelector('pk-tag-input'); const f = el.part('field'); const pills = () => [...el.part('box').querySelectorAll('.pill')];
        t.eq(pills().map(p => p.querySelector('.pl').textContent).join(), 'system,dc,variant');
        const locked = pills()[0];
        t.ok(locked.hasAttribute('data-locked')); t.eq(locked.title, 'Inferred'); t.eq(locked.querySelector('.px'), null);
        t.eq(el.value, 'dc,variant', 'the locked tag never joins value');
        press(f, 'Backspace'); await t.settle(); t.eq(el.value, 'dc', 'Backspace removes only the last editable tag, never a locked one');
        for (let i = 0; i < 3; i++) { press(f, 'Backspace'); await t.settle(); }
        t.eq(pills().map(p => p.querySelector('.pl').textContent).join(), 'system', 'the locked tag survives removing every editable one');
    }],

    ['otp-input: typing advances, a pasted or autofilled code spreads, Backspace steps back, completion is an event', async t => {
        const host = t.stage('<form><pk-otp-input name="code" length="4" label="Code"></pk-otp-input></form>'); await t.load(host); await t.settle();
        const el = host.querySelector('pk-otp-input'); const cells = () => [...el.part('group').querySelectorAll('input')]; t.eq(cells().length, 4); t.eq(cells()[1].getAttribute('aria-label'), 'Digit 2 of 4');
        let done = ''; el.addEventListener('pk-otp-complete', e => { done = e.detail.value; });
        cells()[0].value = '7'; cells()[0].dispatchEvent(ev('input')); await t.settle(); t.eq(el.value, '7'); t.eq(el.shadowRoot.activeElement, cells()[1]);
        cells()[1].value = 'x'; cells()[1].dispatchEvent(ev('input')); await t.settle(); t.eq(el.value, '7', 'letters are refused in numeric mode');
        cells()[0].value = '1234'; cells()[0].dispatchEvent(ev('input')); await t.settle(); t.eq(el.value, '1234'); t.eq(done, '1234'); t.eq(new FormData(host.firstElementChild).get('code'), '1234');
        cells()[3].value = ''; press(cells()[3], 'Backspace'); await t.settle(); t.eq(el.shadowRoot.activeElement, cells()[2]);
    }],

    ['colour-input: the swatch and hex field stay in step, short hex is expanded, junk is invalid', async t => {
        const host = t.stage('<form><pk-colour-input name="c" value="#4a90e2" label="Accent"></pk-colour-input></form>'); await t.load(host); await t.settle();
        const el = host.querySelector('pk-colour-input'); const sw = el.part('swatch'); const hex = el.part('control');
        t.eq(sw.value, '#4a90e2'); t.eq(hex.value, '#4a90e2'); await type(t, hex, 'F00'); t.eq(el.value, '#ff0000'); t.eq(sw.value, '#ff0000');
        sw.value = '#112233'; sw.dispatchEvent(ev('input')); await t.settle(); t.eq(hex.value, '#112233');
        await type(t, hex, 'zz'); t.ok(!el.checkValidity()); t.eq(hex.getAttribute('aria-invalid'), 'true'); t.eq(new FormData(host.firstElementChild).get('c'), '#112233', 'the last good colour is submitted');
    }],

    ['textarea and colour-input: show-label shows a visible label linked to the control, hidden by default', async t => {
        for (const tag of ['pk-textarea', 'pk-colour-input']) {
            const el = await t.mount('<' + tag + ' label="Notes"></' + tag + '>'); await t.settle();
            const l = el.part('label'); t.eq(getComputedStyle(l).display, 'none', tag + ' label hidden by default');
            el.showLabel = true; await t.settle(); t.ok(el.hasAttribute('show-label')); t.ok(getComputedStyle(l).display !== 'none'); t.eq(l.textContent, 'Notes'); t.eq(l.htmlFor, 'c'); t.eq(el.shadowRoot.getElementById('c'), el.part('control'));
        }
    }],

    ['dropzone: accepted files are listed and submitted, rejected ones get a reason, Remove drops a file', async t => {
        const host = t.stage('<form><pk-dropzone name="f" label="Files" accept=".csv" multiple max-size="1KB" max-files="2">Drop</pk-dropzone></form>'); await t.load(host); await t.settle();
        const el = host.querySelector('pk-dropzone'); const input = el.part('control');
        const dt = new DataTransfer(); for (const [n, s] of [['a.csv', 10], ['b.exe', 10], ['c.csv', 5000], ['d.csv', 10], ['e.csv', 10]]) dt.items.add(new File([new Uint8Array(s)], n));
        let got; el.addEventListener('pk-files', e => { got = e.detail; });
        input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); await t.settle();
        t.eq(got.files.map(f => f.name).join(), 'a.csv,d.csv'); t.eq(got.rejected.length, 3); t.eq(el.part('list').children.length, 5);
        t.eq(new FormData(host.firstElementChild).getAll('f').length, 2, 'the form submits the accepted files');
        el.part('list').querySelector('.rm').click(); await t.settle(); t.eq(el.files.map(f => f.name).join(), 'd.csv');
        el.part('zone').dispatchEvent(new Event('dragover', { cancelable: true })); t.ok(el.hasAttribute('dragover')); el.part('zone').dispatchEvent(new Event('dragleave')); t.ok(!el.hasAttribute('dragover'));
    }],

    ['button: busy ignores clicks without losing focus, a toggle flips pressed and reports it, icon and block reflect', async t => {
        const b = await t.mount('<pk-button busy busy-text="Saving">Save</pk-button>'); let clicks = 0; b.addEventListener('click', () => clicks++);
        b.part('control').click(); b.click(); t.eq(clicks, 0, 'a busy button swallows clicks'); t.ok(!b.part('control').disabled, 'and stays focusable'); t.ok(!b.part('spinner').hidden); t.eq(b.part('control').getAttribute('aria-busy'), 'true'); t.ok(b.hasAttribute('has-busy-text'));
        b.busy = false; await t.settle(); b.click(); t.eq(clicks, 1);
        const tg = await t.mount('<pk-button toggle value="bold">B</pk-button>'); let seen; tg.addEventListener('pk-toggle', e => { seen = e.detail; });
        t.eq(tg.part('control').getAttribute('aria-pressed'), 'false'); tg.click(); await t.settle(); t.ok(tg.pressed); t.eq(seen.value, 'bold'); t.eq(tg.part('control').getAttribute('aria-pressed'), 'true'); t.ok(tg.hasAttribute('pressed'));
    }],

    ['button: haspopup reaches the inner control as aria-haspopup, and controls names an element across the shadow boundary (a no-op where the browser lacks ariaControlsElements)', async t => {
        const host = await t.mount('<div><pk-button haspopup="menu">Open</pk-button><pk-button>Plain</pk-button><div id="tgt">Target</div></div>');
        const [b, plain, tgt] = host.children, c = b.part('control');
        t.eq(c.getAttribute('aria-haspopup'), 'menu', 'haspopup is on the control');
        t.ok(!plain.part('control').hasAttribute('aria-haspopup'), 'no haspopup, no attribute');
        b.haspopup = ''; await t.settle(); t.ok(!c.hasAttribute('aria-haspopup'), 'clearing it removes the attribute');
        b.controls = tgt; await t.settle();
        if ('ariaControlsElements' in c) { t.eq(c.ariaControlsElements?.[0], tgt, 'the control controls the target element'); b.controls = null; await t.settle(); t.ok(!c.ariaControlsElements?.length, 'clearing controls clears the reference'); }
        else t.ok(true, 'no ariaControlsElements here: controls is a safe no-op');
        t.eq(b.part('control').localName, 'button', 'the control is still a button');
    }],

    ['button: collapse folds the label into the icon at and below its breakpoint (measured in this viewport), never without an icon, and the name stays', async t => {
        const host = await t.mount('<div><pk-button collapse="phone" icon-name="plus">Add item</pk-button><pk-button collapse="tablet" icon-name="plus">Add item</pk-button><pk-button collapse="phone">Add item</pk-button><pk-button icon-name="plus">Add item</pk-button></div>'); await t.settle();
        const [p, tb, none, plain] = host.children, w = b => b.part('control').getBoundingClientRect().width;
        const { mediaBelow } = await import('../../js/breakpoints.js');
        const phone = mediaBelow('phone').matches, tablet = mediaBelow('tablet').matches;
        t.ok(p.hasAttribute('has-icon') && !none.hasAttribute('has-icon'), 'has-icon follows the icon');
        t.eq(w(p) < w(plain) - 20, phone, `collapse=phone is icon-only exactly on a phone viewport`);
        t.eq(w(tb) < w(plain) - 20, tablet, 'collapse=tablet is icon-only on a tablet or a phone');
        t.ok(Math.abs(w(none) - w(plain)) < w(plain) * 0.6 && w(none) > 60, 'without an icon the label never collapses');
        t.ok(p.textContent.includes('Add item') && !p.hasAttribute('hidden'), 'the words stay in the slot as the name');
    }],
    ['button link: href renders an anchor that keeps its slots and takes target, rel and download; disabled and busy drop the href and swallow the click', async t => {
        const b = await t.mount('<pk-button href="#x" download="a.csv" variant="secondary" label="Go now">Go</pk-button>'); t.ok(!b.part('control').hasAttribute('rel')); b.target = '_blank'; await t.settle();
        let c = b.part('control'); t.eq(c.localName, 'a'); t.eq(c.getAttribute('href'), '#x'); t.eq(c.getAttribute('target'), '_blank'); t.eq(c.getAttribute('rel'), 'noopener', 'noopener is the default for _blank'); t.eq(c.getAttribute('download'), 'a.csv'); t.eq(c.getAttribute('role'), 'link'); t.eq(c.getAttribute('aria-label'), 'Go now');
        t.eq(c.querySelector('slot:not([name])').assignedNodes().length, 1, 'the label stays slotted');
        let clicks = 0; b.addEventListener('click', e => { e.preventDefault(); clicks++; });
        c.click(); t.eq(clicks, 1, 'a link still fires click, and the host can cancel the navigation');
        b.rel = 'nofollow'; await t.settle(); t.eq(b.part('control').getAttribute('rel'), 'nofollow', 'an explicit rel wins');
        b.disabled = true; await t.settle(); c = b.part('control'); t.ok(!c.hasAttribute('href') && !c.hasAttribute('download'), 'disabled drops the href'); t.eq(c.getAttribute('aria-disabled'), 'true'); t.eq(c.getAttribute('role'), 'link');
        const ev = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }); c.dispatchEvent(ev); t.ok(ev.defaultPrevented && clicks === 1, 'disabled swallows the click');
        b.disabled = false; b.busy = true; await t.settle(); c = b.part('control'); t.ok(!c.hasAttribute('href')); t.eq(c.getAttribute('aria-disabled'), 'true'); t.eq(c.getAttribute('tabindex'), '0', 'a busy link stays a tab stop'); t.ok(!b.part('spinner').hidden, 'the spinner moved with the children');
        b.busy = false; await t.settle(); c = b.part('control'); t.eq(c.getAttribute('href'), '#x'); t.ok(!c.hasAttribute('aria-disabled') && !c.hasAttribute('tabindex'));
        b.removeAttribute('href'); await t.settle(); c = b.part('control'); t.eq(c.localName, 'button', 'without an href it is a button again'); t.eq(c.querySelector('slot:not([name])').assignedNodes().length, 1); t.eq(c.getAttribute('aria-label'), 'Go now');
        const d = await t.mount('<pk-button href="#y" download>File</pk-button>'); t.eq(d.part('control').getAttribute('download'), '', 'a bare download attribute keeps the URL file name');
    }],

    ['button link: focus lands on the anchor, a link ignores type and toggle, and a submit button still submits its form', async t => {
        const b = await t.mount('<pk-button href="#x" toggle type="submit">Open</pk-button>'); b.addEventListener('click', e => e.preventDefault()); b.focus(); t.ok(b.matches(':focus') && b.shadowRoot.activeElement === b.part('control') && b.part('control').localName === 'a', 'delegated focus reaches the link');
        b.part('control').click(); await t.settle(); t.ok(!b.pressed, 'a link does not toggle'); t.ok(!b.part('control').hasAttribute('aria-pressed'));
        const host = t.stage('<form><input name="q" value="1"><pk-button type="submit">Send</pk-button></form>'); await t.load(host); let submitted = 0; host.querySelector('form').addEventListener('submit', e => { e.preventDefault(); submitted++; });
        host.querySelector('pk-button').part('control').click(); await t.settle(); t.eq(submitted, 1, 'the button form is unchanged');
    }],

    ['button-group: single mode keeps exactly one toggle pressed', async t => {
        const g = await t.mount('<pk-button-group mode="single" label="Density"><pk-button toggle pressed>A</pk-button><pk-button toggle>B</pk-button></pk-button-group>'); await t.load(g);
        const [a, b] = g.querySelectorAll('pk-button'); b.click(); await t.settle(); t.ok(b.pressed && !a.pressed); b.click(); await t.settle(); t.ok(b.pressed, 'the pressed one cannot be released'); t.eq(g.part('group').getAttribute('role'), 'group');
    }],

    ['button stacked: the icon sits above the label, centred, in a vertical single-mode group with a distinct pressed state, a kept name and an unclipped focus ring', async t => {
        const ic = '<svg slot="start" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg>';
        const g = await t.mount('<pk-button-group orientation="vertical" mode="single" label="Tools"><pk-button stacked toggle pressed variant="plain" block>' + ic + 'Pen</pk-button><pk-button stacked toggle variant="plain" block>' + ic + 'Line</pk-button></pk-button-group>'); await t.load(g);
        const [a, b] = g.querySelectorAll('pk-button'); await t.load(a); await t.load(b); await t.settle();
        const ctl = a.part('control'), svg = a.querySelector('svg').getBoundingClientRect(), lbl = a.shadowRoot.querySelector('.lbl').getBoundingClientRect(), box = ctl.getBoundingClientRect();
        t.ok(svg.bottom <= lbl.top + 0.5, 'the icon is above the label');
        t.ok(Math.abs((svg.left + svg.width / 2) - (box.left + box.width / 2)) <= 1.5 && Math.abs((lbl.left + lbl.width / 2) - (box.left + box.width / 2)) <= 1.5, 'icon and label are centred');
        t.ok(box.height >= parseFloat(getComputedStyle(ctl).minHeight) - 0.5 && box.height > svg.height + lbl.height - 1, 'the button is as tall as its icon and label together');
        const pa = getComputedStyle(ctl).backgroundColor; b.click(); await t.settle();
        t.ok(b.pressed && !a.pressed, 'single mode moved the pressed state');
        t.ok(getComputedStyle(b.part('control')).backgroundColor !== getComputedStyle(a.part('control')).backgroundColor && getComputedStyle(b.part('control')).backgroundColor === pa, 'pressed and unpressed look different');
        t.eq(b.part('control').getAttribute('aria-pressed'), 'true'); t.eq(b.textContent.trim(), 'Line', 'the label text is the name');
        b.focus(); await t.settle(); t.ok(getComputedStyle(b.part('control')).outlineStyle !== 'none', 'the focus ring shows');
    }],

    // #2256: a vertical single-mode group is a tool strip on a wide screen and one scrolling row on a phone, the last visible tool cut off.
    ['button-group tool strip (#2256): vertical at 1280; at 375 one scrolling row with the last visible tool cut off, the chosen tool scrolled into view, aria-pressed kept, also right to left', async t => {
        const open = async (w, dir) => {
            const host = t.stage(''), f = document.createElement('iframe');
            f.title = 'tool strip at ' + w; f.style.cssText = 'width:' + w + 'px;height:400px;border:0;display:block';
            f.src = new URL('./button-group-frame.html', import.meta.url).href;
            await new Promise(r => { f.addEventListener('load', r, { once: true }); host.append(f); });
            const win = f.contentWindow; if (dir) win.document.documentElement.dir = dir;
            await Promise.all(['pk-button-group', 'pk-button'].map(n => win.customElements.whenDefined(n)));
            await new Promise(r => setTimeout(r, 300));
            return win.document.getElementById('g');
        };
        const wide = await open(1280), wb = [...wide.querySelectorAll('pk-button')].map(b => b.getBoundingClientRect());
        t.ok(wb[1].top >= wb[0].bottom - 1 && Math.abs(wb[1].left - wb[0].left) < 1, 'at 1280 the tools stack top to bottom');
        for (const dir of ['ltr', 'rtl']) {
            const g = await open(375, dir), row = g.part('group'), bs = [...g.querySelectorAll('pk-button')], rect = row.getBoundingClientRect();
            const rs = bs.map(b => b.getBoundingClientRect());
            t.ok(Math.abs(rs[1].top - rs[0].top) < 1, dir + ': at 375 the tools share one row');
            t.ok(row.scrollWidth > row.clientWidth + 1, dir + ': the row scrolls (' + row.scrollWidth + ' > ' + row.clientWidth + ')');
            const cut = rs.find(r => dir === 'rtl' ? r.left < rect.left - 1 && r.right > rect.left + 1 : r.right > rect.right + 1 && r.left < rect.right - 1);
            t.ok(cut, dir + ': the last visible tool is cut by the row edge');
            t.ok(rs.every(r => r.height >= 43.5 && r.width >= 43.5), dir + ': every tool is at least 44px');
            t.eq(bs.filter(b => b.part('control').getAttribute('aria-pressed') === 'true').length, 1, dir + ': exactly one tool is pressed');
            bs[6].click(); await new Promise(r => setTimeout(r, 400));
            t.ok(bs[6].pressed && !bs[0].pressed, dir + ': choosing the last tool presses it');
            const r6 = bs[6].getBoundingClientRect(); t.ok(r6.left >= rect.left - 1 && r6.right <= rect.right + 1, dir + ': the chosen tool is scrolled fully into view');
        }
    }],

    // #2267: phone="column" keeps the strip a column at phone width too (the row layout also applies to a phone held sideways, which a browser case cannot emulate: the scenario button-group-tool-strip measures it).
    ['button-group tool strip (#2267): phone="column" keeps the vertical strip at 375 and at 1280', async t => {
        for (const w of [375, 1280]) {
            const host = t.stage(''), f = document.createElement('iframe');
            f.title = 'column strip at ' + w; f.style.cssText = 'width:' + w + 'px;height:400px;border:0;display:block';
            f.src = new URL('./button-group-frame.html', import.meta.url).href;
            await new Promise(r => { f.addEventListener('load', r, { once: true }); host.append(f); });
            const win = f.contentWindow; await Promise.all(['pk-button-group', 'pk-button'].map(n => win.customElements.whenDefined(n)));
            const g = win.document.getElementById('g'); g.setAttribute('phone', 'column'); await new Promise(r => setTimeout(r, 300));
            const rs = [...g.querySelectorAll('pk-button')].map(b => b.getBoundingClientRect());
            t.ok(rs[1].top >= rs[0].bottom - 1 && Math.abs(rs[1].left - rs[0].left) < 1, w + ': the tools stack top to bottom with phone=column');
        }
    }],
    ['button-group: single mode works as a segmented control (value per button, pk-toggle bubbles to the group)', async t => {
        const g = await t.mount('<pk-button-group mode="single" label="Theme"><pk-button toggle pressed value="dark">Dark</pk-button><pk-button toggle value="light">Light</pk-button></pk-button-group>'); await t.load(g);
        const [d, l] = g.querySelectorAll('pk-button'); const seen = []; g.addEventListener('pk-toggle', e => { if (e.detail.pressed) seen.push(e.detail.value); });
        l.click(); await t.settle(); t.eq(seen.join(), 'light'); t.ok(l.pressed && !d.pressed); t.eq(d.part('control').getAttribute('aria-pressed'), 'false'); t.eq(l.part('control').getAttribute('aria-pressed'), 'true');
    }],

    ['split-button: the caret opens the menu, arrows and Escape work, choosing reports and closes', async t => {
        const s = await t.mount('<pk-split-button toggle-label="More"><span>Save</span><button slot="menu" value="close">Save and close</button><button slot="menu" value="new">Save and new</button></pk-split-button>'); await t.settle();
        t.ok(s.part('menu').hidden); t.eq(s.part('toggle').getAttribute('aria-label'), 'More'); t.eq(s.querySelector('button').getAttribute('role'), 'menuitem');
        s.part('toggle').click(); await t.settle(); t.ok(!s.part('menu').hidden); t.eq(s.part('toggle').getAttribute('aria-expanded'), 'true');
        press(s.part('toggle'), 'Escape'); await t.settle(); t.ok(s.part('menu').hidden);
        press(s.part('toggle'), 'ArrowDown'); await t.settle(); await t.settle(); t.eq(document.activeElement, s.querySelector('button'), 'ArrowDown opens onto the first item');
        let chosen; s.addEventListener('pk-split-select', e => { chosen = e.detail; }); s.querySelectorAll('button')[1].click(); await t.settle();
        t.eq(chosen.value, 'new'); t.ok(!s.open);
    }],

    ['switch: invalid, size and label position reflect and the invalid ring shows', async t => {
        const s = await t.mount('<pk-switch invalid size="lg" label-position="between">Alerts</pk-switch>');
        t.ok(s.hasAttribute('invalid')); t.eq(s.size, 'lg'); t.eq(s.labelPosition, 'between'); t.eq(s.part('control').getAttribute('aria-invalid'), 'true');
    }],

    ['form-section and form-actions: heading, description and status render from props and slots', async t => {
        const s = await t.mount('<pk-form-section heading="Profile" description="Shown on invoices."><span>Body</span></pk-form-section>');
        t.eq(s.part('title').textContent.trim(), 'Profile'); t.eq(s.part('description').textContent.trim(), 'Shown on invoices.'); t.eq(s.slotted().length, 1);
        const a = await t.mount('<pk-form-actions sticky align="end"><span slot="status">Unsaved</span><button>Save</button></pk-form-actions>');
        t.ok(a.hasAttribute('sticky')); t.eq(a.slotted('status').length, 1); t.eq(a.slotted().length, 1);
    }],

    ['select: keep-unknown-value shows a value no option offers as a marked stand-in, submits it, and drops it once an offered value is chosen (#1682)', async t => {
        const el = await t.mount('<form><pk-select name="s" value="gone" keep-unknown-value unknown-value-label="Retired (gone)"><option value="">none</option><option value="a">A</option></pk-select><pk-select name="p" value="gone"><option value="">none</option><option value="a">A</option></pk-select><pk-select name="m" value="zz" keep-unknown-value><option value="">none</option><option value="a">A</option></pk-select></form>');
        await t.settle();
        const [k, plain, one] = el.querySelectorAll('pk-select'), sel = x => x.part('control');
        t.eq(sel(k).selectedOptions[0].textContent, 'Retired (gone)', 'the stand-in is selected with its label');
        t.ok(sel(k).selectedOptions[0].hasAttribute('data-pk-unknown'), 'and marked');
        t.eq(new FormData(el).get('s'), 'gone', 'the held value is what the form submits');
        t.ok(sel(plain).selectedOptions[0].textContent === 'none' && !sel(plain).querySelector('[data-pk-unknown]'), 'without the switch the first option shows, as before');
        t.eq(sel(one).selectedOptions[0].textContent, 'zz', 'no label: the value itself');
        k.value = 'a'; await t.settle();
        t.ok(!sel(k).querySelector('[data-pk-unknown]') && sel(k).value === 'a', 'an offered value removes the stand-in');
        k.value = 'other'; await t.settle();
        t.ok(sel(k).selectedOptions[0].hasAttribute('data-pk-unknown') && sel(k).value === 'other', 'a new unknown value gets the stand-in again');
    }],

    ['select: a value set from outside (a Blazor re-render) moves the inner select', async t => {
        const s = await t.mount('<pk-select label="S" value="a"><option value="a">A</option><option value="b">B</option><option value="">None</option></pk-select>'); await t.settle();
        t.eq(s.part('control').value, 'a'); s.setAttribute('value', 'b'); await t.settle(); t.eq(s.part('control').value, 'b');
        s.removeAttribute('value'); await t.settle(); t.eq(s.part('control').value, '', 'no value picks the empty option');
    }],

    ['dropzone: with an input in the input slot the zone only draws the target and drops go into that input', async t => {
        const host = t.stage('<pk-dropzone><span slot="input"><input type="file" multiple></span>Drop</pk-dropzone>'); await t.load(host); await t.settle();
        const z = host.firstElementChild; const input = z.querySelector('input'); t.ok(z.hasAttribute('has-input'));
        let changes = 0; input.addEventListener('change', () => changes++);
        const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.csv'));
        const drop = new Event('drop', { cancelable: true }); drop.dataTransfer = dt; z.part('zone').dispatchEvent(drop);
        t.eq(input.files.length, 1); t.eq(changes, 1, 'the slotted input reports the change so Blazor can read it');
    }],

    ['dropzone: an input placed directly in the input slot (Blazor InputFile) gets one file unless multiple, and a drop without files changes nothing', async t => {
        const host = t.stage('<pk-dropzone><input slot="input" type="file">Drop</pk-dropzone>'); await t.load(host); await t.settle();
        const z = host.firstElementChild; const input = z.querySelector('input'); t.ok(z.hasAttribute('has-input'));
        let changes = 0; input.addEventListener('change', () => changes++);
        const drop = files => { const dt = new DataTransfer(); for (const f of files) dt.items.add(f); const e = new Event('drop', { cancelable: true }); e.dataTransfer = dt; z.part('zone').dispatchEvent(e); };
        drop([new File(['x'], 'a.csv'), new File(['y'], 'b.csv')]);
        t.eq(input.files.length, 1, 'a single-file input keeps the first file, like a native drop'); t.eq(input.files[0].name, 'a.csv'); t.eq(changes, 1);
        drop([]); t.eq(changes, 1, 'no files, no change event'); t.eq(input.files.length, 1);
        input.multiple = true; drop([new File(['x'], 'c.csv'), new File(['y'], 'd.csv')]); t.eq(input.files.length, 2); t.eq(changes, 2);
    }],

    ['combobox: typing reports the query even when the client filters, and an option refresh keeps the filter', async t => {
        const c = await t.mount('<pk-combobox label="V"><option value="1">Widget A</option><option value="2">Gadget</option></pk-combobox>'); await t.settle();
        const q = []; c.addEventListener('pk-combo-query', e => q.push(e.detail.query));
        await type(t, c.part('control'), 'wid'); t.eq(q.join(), 'wid');
        c.insertAdjacentHTML('beforeend', '<option value="3">Widget C</option>'); await t.settle();
        t.eq([...c.part('popup').querySelectorAll('.op')].filter(o => !o.hidden).length, 2, 'Widget A and Widget C match, Gadget stays hidden');
    }],

    ['field and checkbox: inline layout, small size and the checkbox custom properties reflect', async t => {
        const f = await t.mount('<pk-field label="L" layout="inline" size="sm"><input></pk-field>'); t.eq(f.layout, 'inline'); t.eq(f.size, 'sm');
        const c = await t.mount('<pk-checkbox size="sm">C</pk-checkbox>'); t.eq(c.size, 'sm'); t.ok(getComputedStyle(c.part('control')).fontSize.length > 0);
    }],

    ['unit-input: the number and unit make one value, the form submits it, the commit event carries it, a foreign unit is kept', async t => {
        const host = t.stage('<form><pk-unit-input name="w" label="Width" show-label value="1.5rem"></pk-unit-input></form>'); await t.load(host); await t.settle();
        const el = host.querySelector('pk-unit-input'); const n = el.part('control'); const u = el.part('unit');
        t.eq(n.value, '1.5'); t.eq(u.value, 'rem'); t.eq(new FormData(host.firstElementChild).get('w'), '1.5rem'); t.eq(n.getAttribute('aria-label'), 'Width'); t.eq(u.getAttribute('aria-label'), 'Width unit');
        t.ok(getComputedStyle(el.part('label')).display !== 'none'); t.eq(el.part('label').htmlFor, 'c');
        const seen = []; el.addEventListener('pk-value-change', e => seen.push(e.detail.value));
        n.value = '2'; n.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle(); t.eq(el.value, '2rem'); t.eq(seen.length, 0, 'no commit while typing');
        n.dispatchEvent(new Event('change', { bubbles: true })); t.eq(seen.join(), '2rem');
        u.value = 'px'; u.dispatchEvent(new Event('change', { bubbles: true })); await t.settle(); t.eq(el.value, '2px'); t.eq(seen.join(), '2rem,2px'); t.eq(new FormData(host.firstElementChild).get('w'), '2px');
        el.value = '10vh'; await t.settle(); t.eq(u.value, 'vh'); t.eq(n.value, '10'); t.eq(seen.length, 2, 'a value the host sets raises nothing');
        el.units = 'ms s'; el.value = '250ms'; await t.settle(); t.eq([...u.options].map(o => o.value).join(), 'ms,s'); t.eq(u.value, 'ms');
        el.required = true; el.value = ''; await t.settle(); t.ok(!el.checkValidity(), 'required needs a number');
        el.readonly = true; await t.settle(); t.ok(u.disabled);
    }],
    ['dropzone: pick() opens the picker for a host button, and browse-label draws a real button that is the zone\'s one keyboard stop', async t => {
        const host = t.stage('<div><pk-dropzone label="Attachments">Drop</pk-dropzone><pk-dropzone label="Photos" browse-label="Choose files" required><span slot="hint">Up to 2 MB</span>Drop</pk-dropzone><pk-dropzone><span slot="input"><input type="file"></span>Drop</pk-dropzone></div>'); await t.load(host); await t.settle();
        const [plain, browse, slotted] = host.querySelectorAll('pk-dropzone'); const clicks = el => { const n = { count: 0 }; el.addEventListener('click', () => n.count++); return n; };
        t.ok(plain.part('browse').hidden, 'no button unless browse-label is set'); t.eq(plain.part('control').tabIndex, 0); t.ok(!plain.part('control').hasAttribute('aria-hidden'));
        const a = clicks(plain.part('control')); plain.pick(); t.eq(a.count, 1, 'pick() clicks the file input'); plain.disabled = true; await t.settle(); plain.pick(); t.eq(a.count, 1, 'nothing while disabled');
        const s = clicks(slotted.querySelector('input')); slotted.pick(); t.eq(s.count, 1, 'with an input in the input slot pick() opens that one');
        const b = browse.part('browse'), input = browse.part('control'); t.ok(!b.hidden); t.eq(b.textContent.trim(), 'Choose files'); t.eq(b.localName, 'button'); t.eq(b.getAttribute('aria-label'), 'Choose files, Photos');
        t.eq(input.tabIndex, -1, 'the input leaves the tab order'); t.eq(input.getAttribute('aria-hidden'), 'true');
        const c = clicks(input); b.click(); t.eq(c.count, 1, 'the button opens the picker');
        const r = b.getBoundingClientRect(); t.ok(r.height >= 44 || innerWidth > 640, 'the button is 44px tall on a phone'); t.ok(r.width > 0 && r.top >= browse.part('zone').getBoundingClientRect().top && r.bottom <= browse.part('zone').getBoundingClientRect().bottom, 'the button is inside the zone');
        browse.focus(); t.eq(browse.shadowRoot.activeElement, b, 'focus() goes to the button'); t.ok(!browse.checkValidity(), 'required is anchored on the button');
        browse.disabled = true; await t.settle(); t.ok(b.disabled);
    }],
    ['button icon: the words are hidden visually and stay the accessible name; the icon is drawn; the label wins; the title mirrors the name', async t => {
        const b = await t.mount('<pk-button icon variant="ghost" icon-name="plus">Add item</pk-button>'); await t.settle();
        const c = b.part('control'), lbl = b.shadowRoot.querySelector('.lbl'), svg = b.part('icon');
        const rect = lbl.getBoundingClientRect(); t.ok(rect.width === 0 && rect.height === 0, 'the text takes no room');
        t.ok(getComputedStyle(lbl).display !== 'none' && getComputedStyle(lbl).visibility === 'visible', 'it is not display:none or visibility:hidden, so it stays in the accessibility tree');
        t.eq(b.textContent, 'Add item', 'the name is still the slotted text'); t.ok(b.shadowRoot.querySelector('slot:not([name])').assignedNodes().length === 1, 'and it reaches the button through the default slot');
        t.ok(!svg.hasAttribute('hidden') && svg.getBoundingClientRect().width > 0, 'the icon-name symbol is drawn'); t.ok(svg.firstChild.getAttribute('href').endsWith('icons.svg#plus'), 'from the SDK sprite');
        t.eq(c.getAttribute('title'), 'Add item', 'the native tooltip shows the name'); t.eq(c.getAttribute('aria-description'), '', 'and is not read a second time as a description');
        t.ok(!c.hasAttribute('aria-label'), 'no aria-label is needed');
        t.ok(Math.abs(c.getBoundingClientRect().width - c.getBoundingClientRect().height) < 1, 'the button is square');
        const w = c.getBoundingClientRect().width; b.textContent = 'A much longer name for the very same button'; await t.settle(); t.eq(c.getBoundingClientRect().width, w, 'no layout shift when the text changes');
        b.label = 'Add'; await t.settle(); t.eq(c.getAttribute('aria-label'), 'Add', 'the label wins over the slotted text'); t.eq(c.getAttribute('title'), 'Add');
        b.icon = false; await t.settle(); t.ok(!c.hasAttribute('title') && svg.getBoundingClientRect().width > 0, 'without icon there is no tooltip title and the text shows'); t.ok(lbl.getBoundingClientRect().width > 0);
        const bare = await t.mount('<pk-button variant="ghost">Save</pk-button>'); await t.settle(); t.ok(bare.part('icon').hasAttribute('hidden'), 'no icon-name, no icon drawn'); t.eq(bare.shadowRoot.querySelector('.lbl').getBoundingClientRect().width > 0, true);
        const tip = await t.mount('<pk-tooltip text="Add"><pk-button icon icon-name="plus">Add</pk-button></pk-tooltip>'); const inner = tip.querySelector('pk-button'); await t.settle();
        t.ok(!inner.part('control').hasAttribute('title'), 'inside a pk-tooltip the tooltip is the pk-tooltip, not a native title');
        const own = await t.mount('<pk-button icon icon-name="plus" title="Custom">Add</pk-button>'); t.ok(!own.part('control').hasAttribute('title'), 'a title on the host is left to the host');
    }],

    ['button icon: a link, a busy button and a toggle keep their name and behaviour; an element in the slot stays drawn', async t => {
        const a = await t.mount('<pk-button icon variant="ghost" href="#orders"><pk-icon name="chevron-left"></pk-icon>Back to Orders</pk-button>'); await t.settle();
        const link = a.part('control'); t.eq(link.localName, 'a'); t.eq(link.getAttribute('href'), '#orders'); t.eq(link.getAttribute('title'), 'Back to Orders');
        t.ok(a.querySelector('pk-icon').getBoundingClientRect().width > 0, 'the pk-icon in the slot is drawn'); t.eq(link.getBoundingClientRect().width, link.getBoundingClientRect().height, 'a square link');
        a.focus(); t.eq(a.shadowRoot.activeElement, link, 'the link takes focus'); let clicks = 0; a.addEventListener('click', e => { clicks++; e.preventDefault(); }); link.click(); t.eq(clicks, 1, 'a link click still fires click');
        const b = await t.mount('<pk-button icon icon-name="search" busy>Search</pk-button>'); await t.settle();
        t.ok(b.part('icon').getBoundingClientRect().width === 0 && !b.part('spinner').hidden && b.part('spinner').getBoundingClientRect().width > 0, 'the spinner replaces the icon');
        t.eq(b.part('control').getAttribute('aria-busy'), 'true'); t.eq(b.part('control').getAttribute('title'), 'Search', 'the name stays'); let n = 0; b.addEventListener('click', () => n++); b.click(); t.eq(n, 0, 'a busy icon button ignores clicks');
        const g = await t.mount('<pk-button icon toggle icon-name="menu" busy-text="Working">Menu</pk-button>'); let seen; g.addEventListener('pk-toggle', e => { seen = e.detail; });
        t.eq(g.part('control').getAttribute('aria-pressed'), 'false'); g.click(); await t.settle(); t.ok(seen.pressed); t.eq(g.part('control').getAttribute('aria-pressed'), 'true', 'aria-pressed follows the toggle');
        g.busy = true; await t.settle(); t.ok(!g.hasAttribute('has-busy-text'), 'busy-text does not replace the name of an icon button'); t.eq(g.shadowRoot.querySelector('.lbl').getBoundingClientRect().width, 0);
        const sized = {}; for (const s of ['md', 'mini', 'lg']) { const x = await t.mount(`<pk-button icon size="${s}" icon-name="plus">Add</pk-button>`); await t.settle(); const r = x.part('control').getBoundingClientRect(); sized[s] = r; t.ok(Math.abs(r.width - r.height) < 1, `${s} is square`); }
        t.ok(sized.mini.width < sized.md.width && sized.md.width < sized.lg.width, 'the size follows size');
    }],

    ['button icon (375px): every size is a 44px target and the text takes no room', async t => {
        const { sampleDoc } = await import('../../site/gallery/frame.js');
        const html = ['md', 'mini', 'lg'].map(s => `<pk-button icon size="${s}" icon-name="plus">Add ${s}</pk-button>`).join('') + '<pk-button icon href="#x"><pk-icon name="chevron-left"></pk-icon>Back</pk-button>';
        const host = t.stage(''), f = document.createElement('iframe');
        f.title = 'sample'; f.style.width = '375px'; f.style.height = '200px'; f.style.border = '0';
        const loaded = new Promise(r => f.addEventListener('load', r, { once: true })); host.append(f); f.srcdoc = sampleDoc(html); await loaded;
        const until = async fn => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } throw new Error('the buttons did not upgrade'); };
        const buttons = await until(() => { const l = [...f.contentDocument.querySelectorAll('pk-button')]; return l.length === 4 && l.every(b => b.shadowRoot?.querySelector('[part="icon"]')) && l; });
        await new Promise(r => setTimeout(r, 200)); t.eq(f.contentWindow.innerWidth, 375);
        for (const b of buttons) { const r = b.part('control').getBoundingClientRect(); t.ok(r.width >= 43.5 && r.height >= 43.5, `${b.getAttribute('size') ?? 'link'} is ${r.width}x${r.height}, not under 44px`); if (!b.querySelector('pk-icon')) t.eq(b.shadowRoot.querySelector('.lbl').getBoundingClientRect().width, 0, 'the text takes no room'); }
    }],
    ['checkbox and filter-panel close (375px): the bare checkbox label and the close button are 44px wide as well as tall (#1003)', async t => {
        const { sampleDoc } = await import('../../site/gallery/frame.js');
        const host = t.stage(''), f = document.createElement('iframe');
        f.title = 'sample'; f.style.width = '375px'; f.style.height = '300px'; f.style.border = '0';
        const loaded = new Promise(r => f.addEventListener('load', r, { once: true })); host.append(f); f.srcdoc = sampleDoc('<pk-checkbox aria-label="Pick"></pk-checkbox><pk-table-filters><pk-input label="Name"></pk-input></pk-table-filters>'); await loaded;
        const until = async fn => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } throw new Error('the elements did not upgrade'); };
        const d = () => f.contentDocument, cb = await until(() => d().querySelector('pk-checkbox')?.shadowRoot?.querySelector('label.chk') && d().querySelector('pk-checkbox'));
        const tf = await until(() => d().querySelector('pk-table-filters')?.shadowRoot?.querySelector('[part="close"]') && d().querySelector('pk-table-filters'));
        t.eq(f.contentWindow.innerWidth, 375);
        const lab = cb.shadowRoot.querySelector('label.chk').getBoundingClientRect();
        t.ok(lab.width >= 43.5 && lab.height >= 43.5, `the checkbox label is ${lab.width}x${lab.height}, not under 44px`);
        tf.toggle(true); await new Promise(r => setTimeout(r, 100));
        const c = tf.shadowRoot.querySelector('[part="close"]').getBoundingClientRect();
        t.ok(c.width >= 43.5 && c.height >= 43.5, `the close button is ${c.width}x${c.height}, not under 44px`);
    }],
    ['property-grid unit: the unit picker shares the row of the number input, changing it emits { value, unit }, and an out-of-range value shows its message', async t => {
        const host = t.stage('<div style="inline-size:480px"><pk-property-grid></pk-property-grid></div>'); await t.load(host);
        const g = host.querySelector('pk-property-grid');
        g.config = { groups: [{ heading: 'Size', fields: [{ key: 'w', type: 'unit', label: 'Width', units: ['px', '%'], min: 0, max: 100 }] }] };
        g.values = { w: { value: 140, unit: '%' } };
        await t.settle(); await t.load(g.shadowRoot); await t.settle(); await t.settle();
        const input = g.shadowRoot.querySelector('pk-input'), unit = input.querySelector('pk-select[slot="suffix"]');
        t.ok(unit, 'a pk-select sits in the suffix slot');
        const a = input.getBoundingClientRect(), b = unit.getBoundingClientRect();
        t.ok(b.width > 0 && b.left >= a.left - 1 && b.right <= a.right + 1 && b.top >= a.top - 1 && b.bottom <= a.bottom + 1, 'the unit picker is inside the input box');
        t.ok(g.shadowRoot.querySelector('pk-alert:not([hidden])')?.textContent.includes('at most 100 %'), 'the message names the unit');
        const got = []; g.addEventListener('pk-property-change', e => got.push(e.detail));
        unit.value = 'px'; unit.dispatchEvent(ev('pk-value-change')); await t.settle();
        t.eq(JSON.stringify(got.at(-1)?.value), JSON.stringify({ value: 140, unit: 'px' }));
    }],
    ['property-grid keyboard: Ctrl+Up/Down/Home/End move between enabled visible rows (skipping disabled, hidden and collapsed), a switch takes plain arrows, plain arrows in a number are left alone', async t => {
        const host = t.stage('<div style="inline-size:480px"><pk-property-grid></pk-property-grid></div>'); await t.load(host);
        const g = host.querySelector('pk-property-grid');
        g.config = { groups: [
            { heading: 'A', fields: [{ key: 'a', type: 'number', label: 'A' }, { key: 'off', type: 'text', label: 'Off', disabled: true }, { key: 'gone', type: 'text', label: 'Gone', hidden: true }, { key: 'sw', type: 'switch', label: 'S' }, { key: 'z', type: 'text', label: 'Z' }] },
            { heading: 'B', collapsed: true, fields: [{ key: 'b', type: 'text', label: 'B' }] },
        ] };
        await t.settle(); await t.load(g.shadowRoot); await t.settle(); await t.settle();
        const rows = g.$rows, send = (el, key, ctrlKey) => { const e = new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, composed: true, cancelable: true }); el.dispatchEvent(e); return e; };
        const inner = r => r.c.shadowRoot?.querySelector('input') ?? r.c;
        const focusedKey = () => Object.keys(rows).find(k => rows[k].c.matches(':focus-within') || rows[k].c.shadowRoot?.activeElement || g.shadowRoot.activeElement === rows[k].c);
        inner(rows.a).focus();
        t.eq(send(inner(rows.a), 'ArrowDown', false).defaultPrevented, false, 'a plain arrow in a number is left to the stepper');
        send(inner(rows.a), 'ArrowDown', true); await t.settle(); t.eq(focusedKey(), 'sw', 'Ctrl+Down skips the disabled and hidden rows');
        t.eq(send(rows.sw.c, 'ArrowDown', false).defaultPrevented, true, 'a switch takes a plain arrow'); await t.settle(); t.eq(focusedKey(), 'z');
        send(inner(rows.z), 'ArrowDown', true); await t.settle(); t.eq(focusedKey(), 'z', 'the collapsed group and the end are not entered');
        send(inner(rows.z), 'Home', true); await t.settle(); t.eq(focusedKey(), 'a', 'Ctrl+Home is the first row');
        send(inner(rows.a), 'End', true); await t.settle(); t.eq(focusedKey(), 'z', 'Ctrl+End is the last row');
        send(inner(rows.z), 'ArrowUp', true); await t.settle(); t.eq(focusedKey(), 'sw');
        t.eq(send(inner(rows.z), 'Tab', false).defaultPrevented, false, 'Tab is never trapped');
    }],

    ['date-range-picker: at phone width the start and end date controls show their whole value and picker icon, inside the picker (#1717)', async t => {
        const host = await t.mount('<div style="inline-size:300px"><pk-date-range-picker calendar start="2026-09-08" end="2026-09-17"></pk-date-range-picker></div>');
        const el = host.querySelector('pk-date-range-picker'); await t.load(el.shadowRoot); await t.settle(); await t.settle();
        const box = el.getBoundingClientRect();
        for (const name of ['start', 'end']) {
            const pk = el.part(name); await t.load(pk.shadowRoot); await t.settle();
            const ctl = pk.part('control'), r = pk.getBoundingClientRect();
            t.ok(r.width >= 9.5 * parseFloat(getComputedStyle(document.documentElement).fontSize) - 1, name + ': the control keeps room for the whole date and its picker icon (' + r.width.toFixed(0) + ' px)');
            t.ok(ctl.scrollWidth <= ctl.clientWidth + 1, name + ': the date control is not clipped (scrollWidth ' + ctl.scrollWidth + ', clientWidth ' + ctl.clientWidth + ')');
            t.ok(r.left >= box.left - 1 && r.right <= box.right + 1, name + ': the field sits inside the picker');
        }
    }],

    ['date-range-picker: the preset buttons are pills (straight top and bottom edges, semicircular ends), not ellipses, and --pk-date-range-picker-preset-radius themes them (#1950)', async t => {
        const host = await t.mount('<div><pk-date-range-picker start="2026-09-08" end="2026-09-17"></pk-date-range-picker><pk-date-range-picker id="pk-drp-sq" start="2026-09-08" end="2026-09-17"></pk-date-range-picker></div>');
        const el = host.querySelector('pk-date-range-picker'); await t.load(el.shadowRoot); await t.settle(); await t.settle();
        const btn = el.part('presets').querySelector('pk-button'); await t.load(btn.shadowRoot); await t.settle();
        const ctl = btn.part('control'), r = ctl.getBoundingClientRect(), br = getComputedStyle(ctl).borderTopLeftRadius;
        t.ok(r.width > r.height, 'the preset is wider than tall (' + r.width.toFixed(0) + ' x ' + r.height.toFixed(0) + ')');
        t.ok(br !== '50%' && parseFloat(br) >= r.height / 2, 'the corner radius is a pill (at least half the height, not a percentage): ' + br + ' for height ' + r.height.toFixed(0));
        const sq = document.getElementById('pk-drp-sq'); sq.style.setProperty('--pk-date-range-picker-preset-radius', '2px');
        await t.load(sq.shadowRoot); await t.settle(); const b2 = sq.part('presets').querySelector('pk-button'); await t.load(b2.shadowRoot); await t.settle();
        t.eq(getComputedStyle(b2.part('control')).borderTopLeftRadius, '2px');
    }],
    ['date-range-picker calendar: the opener opens a range calendar under the field, focus moves in, two picks set the range, commit once and close', async t => {
        const el = await t.mount('<pk-date-range-picker calendar start="2026-09-08" end="2026-09-17"></pk-date-range-picker>');
        await ready(t); const pop = el.part('popover'), cal = el.part('calendar'), opener = el.part('opener'), day = d => cal.shadowRoot.querySelector(`.day[data-date="${d}"]`);
        const got = []; el.addEventListener('pk-range-change', e => got.push(e.detail));
        t.ok(!pop.open && getComputedStyle(pop.part('panel')).display === 'none', 'closed at rest');
        opener.click(); await t.settle();
        t.ok(pop.open, 'the opener opens the popover'); t.eq(opener.getAttribute('aria-expanded'), 'true');
        const panel = pop.part('panel').getBoundingClientRect(), field = el.part('fields').getBoundingClientRect();
        t.ok(panel.top >= field.bottom - 1 && panel.width > 200, 'the panel sits under the fields and holds a whole month');
        t.eq(cal.shadowRoot.activeElement?.dataset.date, '2026-09-08', 'focus moves onto the start day of the calendar');
        t.eq(day('2026-09-12').dataset.range, 'mid', 'the calendar shows the picker range');
        day('2026-09-12').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })); await t.settle();
        t.ok(pop.open, 'a press inside the calendar does not close the popover');
        day('2026-09-20').click(); await t.settle(); t.ok(pop.open && got.length === 0, 'the first click only sets the start');
        day('2026-09-25').click(); await t.settle();
        t.ok(!pop.open, 'the second click closes it'); t.eq(got.length, 1, 'one pk-range-change');
        t.eq(JSON.stringify(got[0]), JSON.stringify({ start: '2026-09-20', end: '2026-09-25', valid: true, preset: '' }));
        t.eq(el.start, '2026-09-20'); t.eq(el.end, '2026-09-25'); t.eq(el.part('start').value, '2026-09-20', 'the native field follows');
        t.ok(el.part('opener').matches(':focus-within') || el.shadowRoot.activeElement === opener, 'focus returns to the opener');
    }],

    ['date-range-picker calendar: the day that takes focus on open shows the focus ring, and in right-to-left the panel aligns to the inline-start (right) edge of the opener', async t => {
        const host = await t.mount('<div><pk-date-range-picker id="pk-drp-l" calendar start="2026-09-08" end="2026-09-17"></pk-date-range-picker><div dir="rtl" style="display:flex;justify-content:flex-start"><pk-date-range-picker id="pk-drp-r" calendar start="2026-09-08" end="2026-09-17"></pk-date-range-picker></div></div>');
        await ready(t);
        const ltr = host.querySelector('#pk-drp-l'), rtl = host.querySelector('#pk-drp-r');
        // The fields, cluster and icon live in each picker's shadow root, which t.mount does not load: wait until every pk-* there is defined and the openers have stopped moving, so the panel is placed against their final boxes (a late upgrade moves the opener after the panel was placed).
        const inner = p => [...p.shadowRoot.querySelectorAll('*')].map(e => e.localName).filter(n => n.startsWith('pk-'));
        await Promise.all([...new Set([ltr, rtl].flatMap(inner))].map(n => customElements.whenDefined(n))); await document.fonts.ready;
        for (let i = 0, same = 0, last = ''; same < 3; i++) { if (i > 100) throw new Error('the date range pickers never reached a stable layout'); await new Promise(r => requestAnimationFrame(r)); const now = [ltr, rtl].map(p => { const b = p.part('opener').getBoundingClientRect(); return [b.left, b.top, b.width, b.height].join(); }).join('|'); same = now === last ? same + 1 : 0; last = now; }

        ltr.part('opener').click(); await t.settle();
        const focused = ltr.part('calendar').shadowRoot.activeElement, st = focused && getComputedStyle(focused);
        t.ok(focused?.matches(':focus-visible'), 'the day focused on open matches :focus-visible');
        t.ok(st && parseFloat(st.outlineWidth) > 0 && st.outlineStyle !== 'none', 'the focused day draws an outline');
        // The stage sits at left -10000px, and a panel is kept inside the viewport: bring the stage on screen so the panel is placed against its opener, not clamped.
        const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0';
        try {
            rtl.part('opener').click();
            let ro, rp;
            for (let i = 0; i < 30; i++) {
                await t.settle();
                ro = rtl.part('opener').getBoundingClientRect();
                rp = rtl.part('popover').part('panel').getBoundingClientRect();
                if (rp.width > 0 && Math.abs(rp.right - ro.right) <= 1) break;
                await new Promise(r => setTimeout(r, 50));
            }
            t.ok(Math.abs(rp.right - ro.right) <= 1, `right to left: the panel right edge (${Math.round(rp.right)}) matches the opener right edge (${Math.round(ro.right)})`);
        } finally { stage.style.left = was; }
    }],

    ['date-range-picker calendar: Escape closes and returns focus (a pending start first), min and max reach the calendar, typing in the fields updates it, no calendar attribute means no opener', async t => {
        const el = await t.mount('<pk-date-range-picker calendar min="2026-09-05" max="2026-09-25" start="2026-09-08" end="2026-09-17"></pk-date-range-picker>');
        await ready(t); const pop = el.part('popover'), cal = el.part('calendar'), opener = el.part('opener'), day = d => cal.shadowRoot.querySelector(`.day[data-date="${d}"]`);
        opener.click(); await t.settle();
        t.ok(day('2026-09-03').disabled && day('2026-09-28').disabled && !day('2026-09-10').disabled, 'min and max disable days in the calendar');
        day('2026-09-10').click(); await t.settle();
        t.key(day('2026-09-10'), 'Escape'); await t.settle();
        t.ok(pop.open && el.start === '2026-09-08' && el.end === '2026-09-17', 'the first Escape gives the pending start up and the range stays');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await t.settle();
        t.ok(!pop.open, 'the next Escape closes'); t.eq(el.shadowRoot.activeElement?.getAttribute('slot') ?? el.shadowRoot.activeElement?.part?.value, 'trigger', 'focus is back on the opener');
        el.part('end').value = '2026-09-22'; el.part('end').dispatchEvent(new Event('change', { bubbles: true })); await t.settle();
        t.eq(cal.end, '2026-09-22', 'a typed date reaches the calendar');
        const plain = await t.mount('<pk-date-range-picker></pk-date-range-picker>');
        t.ok(getComputedStyle(plain.part('popover')).display === 'none', 'without the attribute the opener is not drawn');
        const off = await t.mount('<pk-date-range-picker calendar disabled></pk-date-range-picker>'); await ready(t);
        t.ok(off.part('opener').disabled, 'a disabled picker disables the opener');
    }],
    ['date-range-picker: --pk-control-bg, --pk-control-border and --pk-control-radius set on the picker drive the rendered date fields', async t => {
        const el = await t.mount('<pk-date-range-picker style="--pk-control-bg: rgb(1, 2, 3); --pk-control-border: rgb(4, 5, 6); --pk-control-radius: 13px" start="2026-09-08" end="2026-09-17"></pk-date-range-picker>');
        await ready(t);
        const box = el.part('start').shadowRoot.querySelector('[part="box"]'), st = getComputedStyle(box);
        t.eq(st.backgroundColor, 'rgb(1, 2, 3)', 'the background hook reaches the field');
        t.eq(st.borderTopColor, 'rgb(4, 5, 6)', 'the border hook reaches the field');
        t.eq(st.borderTopLeftRadius, '13px', 'the radius hook reaches the field');
    }],

    ['date-range-picker calendar: right to left mirrors the panel under the field, and a phone keeps it inside the viewport', async t => {
        const el = await t.mount('<div dir="rtl"><pk-date-range-picker calendar start="2026-09-08" end="2026-09-17"></pk-date-range-picker></div>');
        const picker = el.querySelector('pk-date-range-picker'); await ready(t); picker.part('opener').click(); await t.settle(); await new Promise(r => setTimeout(r, 200));
        const panel = picker.part('popover').part('panel').getBoundingClientRect(), vw = document.documentElement.clientWidth;
        t.ok(panel.left >= 0 && panel.right <= vw + 1, `the panel (${Math.round(panel.left)}..${Math.round(panel.right)}) stays inside the viewport (${vw})`);
        const opener = picker.part('opener').getBoundingClientRect(), fields = picker.part('fields').getBoundingClientRect();
        t.ok(opener.left >= fields.left - 1 && opener.right <= fields.right + 1, 'the opener sits inside the fields row');
        t.ok(opener.right <= picker.part('end').getBoundingClientRect().left + 1, 'in right to left the opener is after the end field, at its left');
    }],
    ['combobox: a host replaces the options from an async search after pk-combo-query; a stale answer is dropped, the highlight and aria-activedescendant stay on a live option, no-match shows the empty message', async t => {
        const c = await t.mount('<pk-combobox label="V" filtering="off"><option value="0">Seed</option></pk-combobox>'); await t.settle();
        const inp = c.part('control'), ops = () => [...c.part('popup').querySelectorAll('.op')];
        const live = () => { const id = inp.getAttribute('aria-activedescendant'); return id ? c.part('popup').querySelector('#' + id) : null; };
        let latest = 0; const pending = new Map();
        c.addEventListener('pk-combo-query', e => { const n = ++latest; pending.set(n, e.detail.query); });
        const answer = async (n, labels) => { if (n !== latest) return; c.replaceChildren(...labels.map((l, i) => Object.assign(document.createElement('option'), { value: String(i), textContent: l }))); await t.settle(); };
        await type(t, inp, 'a'); await type(t, inp, 'ab');
        await answer(1, ['stale one', 'stale two']); t.eq(ops().map(o => o.textContent).join(), 'Seed', 'the answer to the first query is dropped once a newer one is asked');
        await answer(2, ['Alpha', 'Abacus', 'Able']);
        t.eq(ops().map(o => o.textContent).join(), 'Alpha,Abacus,Able', 'the fresh options appear (filtering off keeps the server order)'); t.ok(ops().every(o => !o.hidden), 'filtering off hides none');
        t.ok(live() && ops().includes(live()) && live().classList.contains('hl'), 'activedescendant names a live, highlighted option after the options were replaced');
        press(inp, 'ArrowDown'); await t.settle(); press(inp, 'ArrowDown'); await t.settle(); t.eq(live()?.textContent, 'Able');
        await type(t, inp, 'abl'); await answer(3, ['Able']);
        t.eq(ops().length, 1); t.ok(live() === ops()[0], 'the highlight moved to the only option, not the removed one'); press(inp, 'Enter'); await t.settle(); t.eq(c.value, '0'); t.eq(inp.value, 'Able');
        await type(t, inp, 'zzz'); await answer(4, []); t.eq(ops().length, 0); t.ok(!c.part('empty').hidden, 'an empty answer shows the empty message'); t.ok(!inp.hasAttribute('aria-activedescendant'), 'no activedescendant with no option');
    }],

    ['combobox: the open list is not clipped by an overflow-hidden card, a form, or a table cell', async t => {
        const host = t.stage('<div id="card" style="overflow:hidden;height:70px;width:260px;border:1px solid"><form id="f" style="overflow:hidden;height:60px"><pk-combobox id="a" label="A"><option>One</option><option>Two</option><option>Three</option></pk-combobox></form></div><div style="overflow:auto;height:60px;width:300px"><table><tbody><tr><td style="overflow:hidden"><pk-combobox id="b" mode="select" label="B"><option value="1">One</option><option value="2">Two</option><option value="3">Three</option></pk-combobox></td></tr></tbody></table></div>');
        await t.load(host); await t.settle();
        for (const id of ['a', 'b']) {
            const c = host.querySelector('#' + id); c.part(id === 'a' ? 'control' : 'trigger').click(); await t.settle(); t.ok(c.open);
            const pop = c.part('popup'), r = pop.getBoundingClientRect(), o = pop.querySelectorAll('.op')[2].getBoundingClientRect();
            t.ok(r.height > 70, id + ': the list is ' + Math.round(r.height) + 'px tall, taller than the 70px card that would clip it');
            const hit = document.elementFromPoint(o.left + o.width / 2, o.top + o.height / 2); t.ok(hit === c || c.contains(hit) || hit?.getRootNode?.().host === c, id + ': the last option is hit-testable: an overflow-hidden ancestor would cut it off');
            c.open = false; await t.settle();
        }
    }],
    ['a disabled pk-input holding a step mismatch updates without throwing from setValidity (#797)', async t => {
        const errors = []; const onError = e => errors.push(e.message); window.addEventListener('error', onError);
        const el = t.stage('<pk-input type="number" step="0.01" value="1.7183" disabled></pk-input>').firstElementChild; await t.load(el); await t.settle();
        el.value = '2.4567'; await t.settle();
        window.removeEventListener('error', onError);
        t.eq(errors.length, 0, errors.join('; '));
        t.ok(el.validity.valid, 'a disabled control is barred from validation, so the host is valid');
    }],
];
