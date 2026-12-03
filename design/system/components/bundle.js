/* @ds-bundle: {"format":4,"namespace":"Wallet","components":[{"name":"Button"},{"name":"Amount"},{"name":"Chip"},{"name":"BudgetBar"},{"name":"TransactionRow"},{"name":"StatCard"},{"name":"TextField"},{"name":"Segmented"},{"name":"AppBar"},{"name":"BottomNav"},{"name":"SideRail"},{"name":"Fab"},{"name":"BottomSheet"},{"name":"Dialog"},{"name":"CategoryPicker"},{"name":"AccountPicker"},{"name":"DatePicker"},{"name":"EmptyState"},{"name":"Toast"},{"name":"ListSection"},{"name":"Icon"},{"name":"ProductRow"},{"name":"PriceChart"},{"name":"ItemLine"},{"name":"MenuRow"},{"name":"OtpInput"},{"name":"Switch"},{"name":"Steps"},{"name":"Banner"},{"name":"ProgressRing"},{"name":"GoalCard"},{"name":"BarChart"},{"name":"CategoryBars"},{"name":"FileTile"},{"name":"HistoryItem"},{"name":"Avatar"},{"name":"Select"},{"name":"ChoiceChips"},{"name":"Stepper"}]} */
(function () {
  var React = window.React;
  var h = React.createElement;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }
  var nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  var MINUS = '−', TAKA = '৳', THIN = ' ';

  function formatTaka(value, opts) {
    opts = opts || {};
    var n = Math.abs(Number(value) || 0);
    var body = TAKA + THIN + (opts.decimals ? nf2 : nf).format(n);
    if (opts.kind === 'income') return '+' + THIN + body;
    if (opts.kind === 'expense') return MINUS + THIN + body;
    return body;
  }

  function Button(p) {
    var variant = p.variant || 'quiet';
    var rest = Object.assign({}, p); delete rest.variant; delete rest.block; delete rest.className;
    return h('button', Object.assign({ type: 'button' }, rest, { className: cx('wl-btn', 'wl-btn-' + variant, p.block && 'wl-btn-block', p.className) }), p.children);
  }

  function Amount(p) {
    var size = p.size || 'md';
    var kind = p.kind || 'neutral';
    var colored = p.colored !== false && kind !== 'neutral';
    return h('span', { className: cx('wl-amount', 'wl-amount-' + size, colored && 'wl-amount-' + kind, p.className) },
      formatTaka(p.value, { kind: kind, decimals: p.decimals !== undefined ? p.decimals : size === 'hero' }));
  }

  function Chip(p) {
    return h('span', { className: cx('wl-chip', 'wl-chip-' + (p.tone || 'neutral'), p.className) }, p.children);
  }

  function BudgetBar(p) {
    var spent = Number(p.spent) || 0, limit = Number(p.limit) || 1;
    var ratio = spent / limit;
    var state = ratio > 1 ? 'over' : ratio >= 0.8 ? 'warning' : 'ok';
    var label = state === 'over' ? 'Over' : state === 'warning' ? 'Near limit' : 'On track';
    var tone = state === 'over' ? 'danger' : state === 'warning' ? 'warning' : 'brand';
    var left = limit - spent;
    return h('div', { className: cx('wl-budget', state !== 'ok' && 'wl-budget-' + state) },
      h('div', { className: 'wl-budget-head' },
        h('span', { className: 'wl-budget-name' }, p.name),
        h('span', null, h(Amount, { value: spent }), h('span', { style: { color: 'var(--ink-muted)' } }, ' / ' + formatTaka(limit)))),
      h('div', { className: 'wl-budget-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': limit, 'aria-valuenow': spent, 'aria-label': p.name + ' budget' },
        h('div', { className: 'wl-budget-fill', style: { width: Math.min(ratio, 1) * 100 + '%' } })),
      h('div', { className: 'wl-budget-foot' },
        h('span', null, left >= 0 ? formatTaka(left) + ' left' + (p.daysLeft != null ? ' for ' + p.daysLeft + ' days' : '') : formatTaka(-left) + ' over'),
        h(Chip, { tone: tone }, label)));
  }

  function TransactionRow(p) {
    var kind = p.kind || 'expense';
    var glyph = kind === 'income' ? '↑' : kind === 'transfer' ? '⇄' : '↓';
    return h('button', { type: 'button', className: 'wl-txn', onClick: p.onClick },
      h('span', { className: 'wl-txn-icon ' + kind, 'aria-hidden': true }, p.icon || glyph),
      h('span', { className: 'wl-txn-main' },
        h('div', { className: 'wl-txn-title' }, p.title),
        h('div', { className: 'wl-txn-meta' },
          p.status === 'pending' ? h('span', { className: 'wl-sync wl-sync-pending' }, 'Saving\u2026 \u00b7 ') : null,
          p.status === 'failed' ? h('span', { className: 'wl-sync wl-sync-failed' }, 'Not synced, tap to retry \u00b7 ') : null,
          p.meta)),
      h(Amount, { value: p.amount, kind: kind }),
      p.by ? h('span', { className: 'wl-txn-by', title: 'Added by ' + p.by }, p.by.charAt(0).toUpperCase()) : null);
  }

  function StatCard(p) {
    var d = p.delta;
    return h('div', { className: cx('wl-card', p.className) },
      h('span', { className: 'wl-card-label' }, p.label),
      h(Amount, { value: p.value, size: p.hero ? 'hero' : 'lg', kind: p.kind, colored: false }),
      d ? h('span', { className: 'wl-card-delta' },
        h('b', { className: d.direction === 'up' ? 'up' : 'down' }, (d.direction === 'up' ? '↑ ' : '↓ ') + d.text),
        d.note ? ' ' + d.note : '') : null,
      p.children);
  }

  function TextField(p) {
    var id = p.id || 'wl-f-' + String(p.label).replace(/\W+/g, '-').toLowerCase();
    return h('div', { className: cx('wl-field', p.amount && 'wl-field-amount', p.error && 'wl-field-error') },
      h('label', { htmlFor: id }, p.label),
      h('div', { className: 'wl-field-box' },
        p.amount ? h('span', { className: 'wl-field-prefix' }, TAKA) : null,
        h('input', { id: id, type: p.type || 'text', autoComplete: p.autoComplete, inputMode: p.amount ? 'decimal' : undefined, placeholder: p.placeholder, defaultValue: p.defaultValue, value: p.value, onChange: p.onChange, 'aria-invalid': !!p.error })),
      p.error || p.help ? h('span', { className: 'wl-field-help' }, p.error || p.help) : null);
  }

  function Segmented(p) {
    var st = React.useState(p.value !== undefined ? p.value : p.defaultValue);
    var value = p.value !== undefined ? p.value : st[0];
    return h('div', { className: 'wl-seg', role: 'group', 'aria-label': p.label },
      p.options.map(function (o) {
        return h('button', { key: o.value, type: 'button', className: o.tone, 'aria-pressed': value === o.value,
          onClick: function () { st[1](o.value); if (p.onChange) p.onChange(o.value); } }, o.label);
      }));
  }

  window.Wallet = Object.assign(window.Wallet || {}, {
    Button: Button, Amount: Amount, Chip: Chip, BudgetBar: BudgetBar, TransactionRow: TransactionRow,
    StatCard: StatCard, TextField: TextField, Segmented: Segmented, formatTaka: formatTaka
  });
})();

/* ---- v1 additions: navigation, overlays, pickers, feedback, lists ---- */
(function () {
  var React = window.React, h = React.createElement, W = window.Wallet;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }

  var PATHS = {
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    activity: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
    budgets: 'M21 12A9 9 0 1 1 12 3v9zM15 3.5A9 9 0 0 1 20.5 9H15z',
    goals: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 12h.01',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    plus: 'M12 5v14M5 12h14',
    back: 'M15 18l-6-6 6-6',
    close: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12l5 5 9-10',
    chevronLeft: 'M15 18l-6-6 6-6',
    chevronRight: 'M9 18l6-6-6-6',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    wallet: 'M3 7h15a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4v4M16.5 14h.01',
    search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM20 20l-4-4',
    food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 6h3v12',
    groceries: 'M3 4h2l2 11h11l2-8H6M9 20h.01M17 20h.01',
    transport: 'M5 4h14v12H5zM5 11h14M8 19v2M16 19v2M8 13.5h.01M16 13.5h.01',
    bills: 'M13 2L4 14h7l-1 8 9-12h-7z',
    health: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
    education: 'M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 1 2-2h13',
    salary: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
    gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0',
    cash: 'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM6 9v.01M18 15v.01',
    phone: 'M7 3h10v18H7zM11 18h2',
    bank: 'M3 9l9-5 9 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18',
    tag: 'M3 12V4h8l10 10-8 8zM7.5 7.5h.01',
    copy: 'M8 8h12v12H8zM4 16V4h12',
    settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
    download: 'M12 3v12M7 10l5 5 5-5M4 20h16',
    chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    folder: 'M3 6h6l2 2h10v11H3z',
    file: 'M6 3h9l4 4v14H6zM14 3v5h5',
    receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
    scale: 'M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
    split: 'M12 3v6M12 9l-6 6v6M12 9l6 6v6',
    users: 'M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
    sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    handshake: 'M3 12l4-4 4 2 3-2 7 6-4 4M7 8l-4 4 6 6 3-2M13 16l3 2'
  };

  function Icon(p) {
    var size = p.size || 20;
    return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: p.name === 'more' ? 3 : 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, className: p.className },
      h('path', { d: PATHS[p.name] || PATHS.wallet }));
  }

  var NAV = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'activity', label: 'Activity', icon: 'activity' },
    { id: 'budgets', label: 'Budgets', icon: 'budgets' },
    { id: 'goals', label: 'Goals', icon: 'goals' },
    { id: 'more', label: 'More', icon: 'more' }
  ];

  function AppBar(p) {
    return h('header', { className: 'wl-appbar' },
      p.onBack ? h('button', { type: 'button', className: 'wl-iconbtn', 'aria-label': 'Back', onClick: p.onBack }, h(Icon, { name: 'back', size: 22 })) : null,
      h('div', { className: 'wl-appbar-text' },
        h('h1', { className: 'wl-appbar-title' }, p.title),
        p.subtitle ? h('div', { className: 'wl-appbar-sub' }, p.subtitle) : null),
      p.actions ? h('div', { className: 'wl-appbar-actions' }, p.actions) : null);
  }

  function IconButton(p) {
    return h('button', { type: 'button', className: 'wl-iconbtn', 'aria-label': p.label, onClick: p.onClick }, h(Icon, { name: p.icon, size: 22 }));
  }

  function useSel(p, def) {
    var st = React.useState(p.value !== undefined ? p.value : (p.defaultValue !== undefined ? p.defaultValue : def));
    var v = p.value !== undefined ? p.value : st[0];
    return [v, function (x) { st[1](x); if (p.onChange) p.onChange(x); }];
  }

  function BottomNav(p) {
    var sel = useSel(p, 'home'), items = p.items || NAV;
    return h('nav', { className: 'wl-bnav', 'aria-label': 'Main' },
      items.map(function (it) {
        var on = sel[0] === it.id;
        return h('button', { key: it.id, type: 'button', className: cx('wl-bnav-item', on && 'is-on'), 'aria-current': on ? 'page' : undefined, onClick: function () { sel[1](it.id); } },
          h('span', { className: 'wl-bnav-pill' }, h(Icon, { name: it.icon, size: 22 })),
          h('span', { className: 'wl-bnav-label' }, it.label));
      }));
  }

  function SideRail(p) {
    var sel = useSel(p, 'home'), items = p.items || NAV;
    return h('nav', { className: 'wl-rail', 'aria-label': 'Main' },
      h('div', { className: 'wl-rail-brand' }, 'Wallet'),
      p.onAdd ? h(W.Button, { variant: 'primary', block: true, onClick: p.onAdd }, h(Icon, { name: 'plus', size: 18 }), 'Add entry') : null,
      h('div', { className: 'wl-rail-items' },
        items.map(function (it) {
          var on = sel[0] === it.id;
          return h('button', { key: it.id, type: 'button', className: cx('wl-rail-item', on && 'is-on'), 'aria-current': on ? 'page' : undefined, onClick: function () { sel[1](it.id); } },
            h(Icon, { name: it.icon, size: 20 }), it.label);
        })));
  }

  function Fab(p) {
    return h('button', { type: 'button', className: cx('wl-fab', p.inline && 'is-inline'), 'aria-label': p.label || 'Add entry', onClick: p.onClick }, h(Icon, { name: 'plus', size: 26 }));
  }

  function BottomSheet(p) {
    if (p.open === false) return null;
    return h('div', { className: cx('wl-sheet-wrap', p.inline && 'is-inline') },
      p.inline ? null : h('div', { className: 'wl-scrim', onClick: p.onClose }),
      h('section', { className: 'wl-sheet', role: 'dialog', 'aria-modal': p.inline ? undefined : true, 'aria-label': p.title },
        h('div', { className: 'wl-sheet-handle', 'aria-hidden': true }),
        h('div', { className: 'wl-sheet-head' },
          h('h2', { className: 'wl-sheet-title' }, p.title),
          p.onClose ? h('button', { type: 'button', className: 'wl-iconbtn', 'aria-label': 'Close', onClick: p.onClose }, h(Icon, { name: 'close' })) : null),
        h('div', { className: 'wl-sheet-body' }, p.children),
        p.footer ? h('div', { className: 'wl-sheet-foot' }, p.footer) : null));
  }

  function Dialog(p) {
    if (p.open === false) return null;
    return h('div', { className: cx('wl-dialog-wrap', p.inline && 'is-inline') },
      p.inline ? null : h('div', { className: 'wl-scrim' }),
      h('div', { className: 'wl-dialog', role: 'alertdialog', 'aria-label': p.title },
        h('h2', { className: 'wl-dialog-title' }, p.title),
        p.children ? h('div', { className: 'wl-dialog-body' }, p.children) : null,
        h('div', { className: 'wl-dialog-actions' },
          h(W.Button, { onClick: p.onCancel }, p.cancelLabel || 'Cancel'),
          h(W.Button, { variant: p.destructive ? 'danger' : 'primary', onClick: p.onConfirm }, p.confirmLabel || 'OK'))));
  }

  var DEFAULT_CATS = [
    { id: 'food', label: 'Food', icon: 'food' }, { id: 'groceries', label: 'Groceries', icon: 'groceries' },
    { id: 'transport', label: 'Transport', icon: 'transport' }, { id: 'bills', label: 'Bills', icon: 'bills' },
    { id: 'health', label: 'Health', icon: 'health' }, { id: 'education', label: 'Education', icon: 'education' },
    { id: 'gift', label: 'Gifts', icon: 'gift' }, { id: 'more', label: 'More', icon: 'more' }
  ];

  function CategoryPicker(p) {
    var sel = useSel(p, null), kind = p.kind || 'expense', cats = p.categories || DEFAULT_CATS;
    return h('div', { className: 'wl-catgrid', role: 'radiogroup', 'aria-label': p.label || 'Category' },
      cats.map(function (c) {
        var on = sel[0] === c.id;
        return h('button', { key: c.id, type: 'button', role: 'radio', 'aria-checked': on, className: cx('wl-cat', kind, on && 'is-on'), onClick: function () { sel[1](c.id); } },
          h('span', { className: 'wl-cat-disc' }, h(Icon, { name: c.icon, size: 22 })),
          h('span', { className: 'wl-cat-label' }, c.label));
      }));
  }

  function AccountPicker(p) {
    var sel = useSel(p, p.accounts && p.accounts[0] && p.accounts[0].id);
    return h('div', { className: 'wl-accts', role: 'radiogroup', 'aria-label': p.label || 'Account' },
      (p.accounts || []).map(function (a) {
        var on = sel[0] === a.id;
        return h('button', { key: a.id, type: 'button', role: 'radio', 'aria-checked': on, className: cx('wl-acct', on && 'is-on'), onClick: function () { sel[1](a.id); } },
          h('span', { className: 'wl-acct-top' }, h(Icon, { name: a.icon || 'wallet', size: 18 }), a.name, on ? h(Icon, { name: 'check', size: 16, className: 'wl-acct-check' }) : null),
          a.balance != null ? h(W.Amount, { value: a.balance }) : null);
      }));
  }

  var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  function DatePicker(p) {
    var today = p.today ? new Date(p.today) : new Date();
    var initial = p.value ? new Date(p.value) : today;
    var selSt = React.useState(initial), sel = selSt[0];
    var viewSt = React.useState(new Date(initial.getFullYear(), initial.getMonth(), 1)), view = viewSt[0];
    function same(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
    function pick(d) { selSt[1](d); if (p.onChange) p.onChange(d); }
    var y = new Date(today); y.setDate(today.getDate() - 1);
    var first = (view.getDay() + 1) % 7; /* weeks start on Saturday, as in Bangladesh */
    var days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    var cells = [];
    for (var i = 0; i < first; i++) cells.push(h('span', { key: 'b' + i }));
    for (var d = 1; d <= days; d++) (function (d) {
      var date = new Date(view.getFullYear(), view.getMonth(), d);
      var future = date > today && !same(date, today);
      cells.push(h('button', { key: d, type: 'button', disabled: future && !p.allowFuture,
        className: cx('wl-day', same(date, sel) && 'is-on', same(date, today) && 'is-today'), onClick: function () { pick(date); } }, d));
    })(d);
    return h('div', { className: 'wl-datepick' },
      h('div', { className: 'wl-quick' },
        h(W.Button, { className: same(sel, today) ? 'is-on' : null, onClick: function () { pick(today); viewSt[1](new Date(today.getFullYear(), today.getMonth(), 1)); } }, 'Today'),
        h(W.Button, { className: same(sel, y) ? 'is-on' : null, onClick: function () { pick(y); viewSt[1](new Date(y.getFullYear(), y.getMonth(), 1)); } }, 'Yesterday')),
      h('div', { className: 'wl-cal-head' },
        h('button', { type: 'button', className: 'wl-iconbtn', 'aria-label': 'Previous month', onClick: function () { viewSt[1](new Date(view.getFullYear(), view.getMonth() - 1, 1)); } }, h(Icon, { name: 'chevronLeft' })),
        h('span', { className: 'wl-cal-month' }, MONTHS[view.getMonth()] + ' ' + view.getFullYear()),
        h('button', { type: 'button', className: 'wl-iconbtn', 'aria-label': 'Next month', onClick: function () { viewSt[1](new Date(view.getFullYear(), view.getMonth() + 1, 1)); } }, h(Icon, { name: 'chevronRight' }))),
      h('div', { className: 'wl-cal' },
        ['Sa','Su','Mo','Tu','We','Th','Fr'].map(function (w) { return h('span', { key: w, className: 'wl-cal-wd' }, w); }),
        cells));
  }

  function EmptyState(p) {
    return h('div', { className: 'wl-empty' },
      h('span', { className: 'wl-empty-disc' }, h(Icon, { name: p.icon || 'wallet', size: 28 })),
      h('h3', { className: 'wl-empty-title' }, p.title),
      p.body ? h('p', { className: 'wl-empty-body' }, p.body) : null,
      p.actionLabel ? h(W.Button, { variant: 'primary', onClick: p.onAction }, p.actionLabel) : null);
  }

  function Toast(p) {
    return h('div', { className: cx('wl-toast', p.inline && 'is-inline', p.tone && 'is-' + p.tone), role: 'status' },
      h(Icon, { name: p.tone === 'danger' ? 'close' : 'check', size: 18, className: 'wl-toast-icon' }),
      h('span', { className: 'wl-toast-msg' }, p.message),
      p.actionLabel ? h('button', { type: 'button', className: 'wl-toast-action', onClick: p.onAction }, p.actionLabel) : null);
  }

  function ListSection(p) {
    return h('section', { className: 'wl-section' },
      h('div', { className: 'wl-section-head' },
        h('span', { className: 'wl-section-title' }, p.title),
        p.total != null ? h('span', { className: 'wl-section-total' }, h(W.Amount, { value: p.total, kind: p.totalKind || 'expense', colored: false })) : null),
      h('div', { className: 'wl-list' }, p.children));
  }

  Object.assign(window.Wallet, {
    Icon: Icon, IconButton: IconButton, AppBar: AppBar, BottomNav: BottomNav, SideRail: SideRail, Fab: Fab,
    BottomSheet: BottomSheet, Dialog: Dialog, CategoryPicker: CategoryPicker, AccountPicker: AccountPicker,
    DatePicker: DatePicker, EmptyState: EmptyState, Toast: Toast, ListSection: ListSection
  });
})();

/* ---- product tracking and menus ---- */
(function () {
  var React = window.React, h = React.createElement, W = window.Wallet;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }
  var nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  function tk(n) { return '৳ ' + nf.format(Math.abs(n)); }

  function Trend(p) {
    var c = Number(p.change) || 0;
    if (c > 0) return h('span', { className: 'wl-trend up' }, '↑ ' + tk(c) + (p.suffix || ''));
    if (c < 0) return h('span', { className: 'wl-trend down' }, '↓ ' + tk(c) + (p.suffix || ''));
    return h('span', { className: 'wl-trend same' }, p.sameLabel || 'Same');
  }

  function ProductRow(p) {
    var inner = [
      h('span', { key: 'm', className: 'wl-prow-main' },
        h('span', { className: 'wl-prow-name' }, p.name),
        p.meta ? h('span', { className: 'wl-prow-meta' }, p.meta) : null),
      h('span', { key: 'p', className: 'wl-prow-price' },
        h('span', { className: 'wl-prow-unit' }, tk(p.price) + (p.unit ? '/' + p.unit : '')),
        h(Trend, { change: p.change }))
    ];
    return p.href
      ? h('a', { className: 'wl-prow', href: p.href }, inner)
      : h('button', { type: 'button', className: 'wl-prow', onClick: p.onClick }, inner);
  }

  function PriceChart(p) {
    var pts = p.points || [], W0 = 326, H0 = p.height || 150, padL = 28, padR = 16, top = 16, bottom = 28;
    if (!pts.length) return null;
    var vals = pts.map(function (x) { return x.value; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max === min) { max += 1; min -= 1; }
    var pad = (max - min) * 0.15; min -= pad; max += pad;
    var iw = W0 - padL - padR, ih = H0 - top - bottom;
    function X(i) { return padL + (pts.length === 1 ? iw / 2 : i * iw / (pts.length - 1)); }
    function Y(v) { return top + (max - v) / (max - min) * ih; }
    var avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
    var last = vals[vals.length - 1], prev = vals.length > 1 ? vals[vals.length - 2] : last;
    var lastTone = last > prev ? 'up' : last < prev ? 'down' : 'same';
    var hi = Math.max.apply(null, vals), lo = Math.min.apply(null, vals);
    var label = (p.name || 'Price') + ' per ' + (p.unit || 'unit') + ': ' + pts.map(function (x) { return x.label + ' ' + tk(x.value); }).join(', ') + '.';
    var shownLabels = {};
    return h('svg', { className: 'wl-chart', viewBox: '0 0 ' + W0 + ' ' + H0, role: 'img', 'aria-label': label },
      [hi, lo].map(function (v, i) {
        return h('g', { key: 'g' + i },
          h('line', { className: 'wl-chart-grid', x1: padL, x2: W0, y1: Y(v), y2: Y(v) }),
          h('text', { className: 'wl-chart-axis', x: 0, y: Y(v) + 4 }, nf.format(v)));
      }),
      p.showAverage === false ? null : h('line', { className: 'wl-chart-avg', x1: padL, x2: W0, y1: Y(avg), y2: Y(avg) }),
      h('polyline', { className: 'wl-chart-line', points: pts.map(function (x, i) { return X(i) + ',' + Y(x.value); }).join(' ') }),
      pts.map(function (x, i) {
        var isLast = i === pts.length - 1;
        return h('circle', { key: 'c' + i, className: isLast ? 'wl-chart-last ' + lastTone : 'wl-chart-dot', cx: X(i), cy: Y(x.value), r: isLast ? 6 : 3.5 });
      }),
      pts.map(function (x, i) {
        if (shownLabels[x.label]) return null; shownLabels[x.label] = true;
        return h('text', { key: 't' + i, className: cx('wl-chart-axis', i === pts.length - 1 && 'is-last'), x: X(i), y: H0 - 8, textAnchor: 'middle' }, x.label);
      }));
  }

  function ItemLine(p) {
    var total = p.total != null ? Number(p.total) : (Number(p.qty) || 0) * (Number(p.price) || 0);
    return h('div', { className: 'wl-item' },
      p.icon ? h('span', { className: 'wl-item-icon' }, h(W.Icon, { name: p.icon, size: 18 })) : null,
      h('span', { className: 'wl-item-main' },
        h('span', { className: 'wl-item-name' }, p.name),
        h('span', { className: 'wl-item-detail' }, p.detail != null ? p.detail : p.qty + ' ' + (p.unit || '') + ' × ' + tk(p.price) + (p.unit && p.unit !== 'lot' ? '/' + p.unit : '') + (p.store ? ' · ' + p.store : ''))),
      h('span', { className: 'wl-item-total' }, tk(total)),
      p.onRemove ? h('button', { type: 'button', className: 'wl-iconbtn wl-item-remove', 'aria-label': 'Remove ' + p.name, onClick: p.onRemove }, h(W.Icon, { name: 'close', size: 18 })) : null);
  }

  function MenuRow(p) {
    var kids = [
      p.icon ? h('span', { key: 'i', className: 'wl-menu-icon' }, h(W.Icon, { name: p.icon })) : null,
      h('span', { key: 'm', className: 'wl-menu-main' },
        h('span', { className: 'wl-menu-title' }, p.title),
        p.subtitle ? h('span', { className: 'wl-menu-sub' }, p.subtitle) : null),
      p.disabled ? h(W.Chip, { key: 'l' }, p.laterLabel || 'Later') : (p.trailing || (p.chevron === false ? null : h(W.Icon, { key: 'c', name: 'chevronRight', className: 'wl-menu-chev' })))
    ];
    if (p.href && !p.disabled) return h('a', { className: 'wl-menu', href: p.href }, kids);
    return h('button', { type: 'button', className: cx('wl-menu', p.disabled && 'is-disabled'), disabled: !!p.disabled, onClick: p.onClick }, kids);
  }

  function MenuGroup(p) {
    return h('section', { className: 'wl-menu-group' },
      p.title ? h('div', { className: 'wl-section-head' }, h('span', { className: 'wl-section-title' }, p.title), p.action || null) : null,
      h('div', { className: 'wl-menu-list' }, p.children));
  }

  Object.assign(window.Wallet, { ProductRow: ProductRow, PriceChart: PriceChart, ItemLine: ItemLine, MenuRow: MenuRow, MenuGroup: MenuGroup, Trend: Trend });
})();

/* ---- forms, progress, charts, files, history ---- */
(function () {
  var React = window.React, h = React.createElement, W = window.Wallet;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }
  var nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  function tk(n) { return '৳ ' + nf.format(Math.abs(n)); }
  function short(n) { n = Math.abs(n); return n >= 100000 ? (n / 100000).toFixed(n % 100000 ? 1 : 0) + 'L' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n); }

  function OtpInput(p) {
    var len = p.length || 6;
    var st = React.useState(p.defaultValue || ''), v = p.value !== undefined ? p.value : st[0];
    var cells = [];
    for (var i = 0; i < len; i++) cells.push(h('span', { key: i, className: cx('wl-otp-cell', i === v.length && 'is-next', p.error && 'is-error') }, v[i] || ''));
    return h('label', { className: 'wl-otp' },
      h('span', { className: 'wl-otp-label' }, p.label || 'Code'),
      h('span', { className: 'wl-otp-cells' }, cells,
        h('input', { className: 'wl-otp-input', inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: len, value: v,
          'aria-invalid': !!p.error, onChange: function (e) { var x = e.target.value.replace(/\D/g, '').slice(0, len); st[1](x); if (p.onChange) p.onChange(x); } })),
      p.error ? h('span', { className: 'wl-field-help wl-otp-error' }, p.error) : p.help ? h('span', { className: 'wl-field-help' }, p.help) : null);
  }

  function Switch(p) {
    var st = React.useState(!!p.defaultChecked), on = p.checked !== undefined ? p.checked : st[0];
    return h('button', { type: 'button', role: 'switch', 'aria-checked': on, 'aria-label': p.label, className: cx('wl-switch', on && 'is-on'),
      onClick: function () { st[1](!on); if (p.onChange) p.onChange(!on); } }, h('span', { className: 'wl-switch-knob' }));
  }

  function Steps(p) {
    var bars = [];
    for (var i = 1; i <= p.total; i++) bars.push(h('span', { key: i, className: cx('wl-steps-bar', i <= p.current && 'is-done') }));
    return h('div', { className: 'wl-steps' },
      h('span', { className: 'wl-steps-text' }, 'Step ' + p.current + ' of ' + p.total + (p.label ? ' · ' + p.label : '')),
      h('span', { className: 'wl-steps-bars', 'aria-hidden': true }, bars));
  }

  function Banner(p) {
    var tone = p.tone || 'info';
    var icon = tone === 'danger' ? 'close' : tone === 'warning' ? 'bills' : tone === 'success' ? 'check' : 'wallet';
    return h('div', { className: 'wl-banner is-' + tone, role: tone === 'danger' ? 'alert' : 'status' },
      h(W.Icon, { name: p.icon || icon, size: 20, className: 'wl-banner-icon' }),
      h('div', { className: 'wl-banner-main' },
        p.title ? h('div', { className: 'wl-banner-title' }, p.title) : null,
        p.children ? h('div', { className: 'wl-banner-body' }, p.children) : null),
      p.actionLabel ? h('button', { type: 'button', className: 'wl-toast-action', onClick: p.onAction }, p.actionLabel) : null);
  }

  function ProgressRing(p) {
    var size = p.size || 64, sw = p.stroke || 6, r = (size - sw) / 2, c = 2 * Math.PI * r;
    var v = Math.max(0, Math.min(1, p.value || 0));
    return h('span', { className: cx('wl-ring', 'is-' + (p.tone || 'brand')), style: { width: size, height: size }, role: 'img', 'aria-label': (p.label || 'Progress') + ' ' + Math.round(v * 100) + '%' },
      h('svg', { width: size, height: size, viewBox: '0 0 ' + size + ' ' + size },
        h('circle', { className: 'wl-ring-track', cx: size / 2, cy: size / 2, r: r, strokeWidth: sw }),
        h('circle', { className: 'wl-ring-fill', cx: size / 2, cy: size / 2, r: r, strokeWidth: sw, strokeDasharray: c, strokeDashoffset: c * (1 - v), transform: 'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')' })),
      h('span', { className: 'wl-ring-text' }, p.center !== undefined ? p.center : Math.round(v * 100) + '%'));
  }

  function GoalCard(p) {
    var v = p.target ? p.saved / p.target : 0;
    var tone = p.status === 'behind' ? 'warning' : p.status === 'done' ? 'income' : 'brand';
    var inner = [
      h(ProgressRing, { key: 'r', value: v, tone: tone, size: 56, label: p.name }),
      h('span', { key: 'm', className: 'wl-goal-main' },
        h('span', { className: 'wl-goal-name' }, p.name),
        h('span', { className: 'wl-goal-amounts' }, tk(p.saved) + ' of ' + tk(p.target)),
        h('span', { className: cx('wl-goal-pace', 'is-' + tone) }, p.pace))
    ];
    return p.href ? h('a', { className: 'wl-goal', href: p.href }, inner) : h('div', { className: 'wl-goal' }, inner);
  }

  function BarChart(p) {
    var data = p.data || [], Wd = 326, Hh = p.height || 160, top = 18, bottom = 22, left = 4;
    if (!data.length) return null;
    var max = Math.max.apply(null, data.map(function (d) { return d.value; }).concat(p.reference || 0)) * 1.1;
    var bw = (Wd - left) / data.length, gap = Math.min(10, bw * 0.3), ih = Hh - top - bottom;
    function Y(v) { return top + ih - v / max * ih; }
    var label = (p.title || 'Chart') + ': ' + data.map(function (d) { return d.label + ' ' + tk(d.value); }).join(', ');
    return h('svg', { className: 'wl-bars', viewBox: '0 0 ' + Wd + ' ' + Hh, role: 'img', 'aria-label': label },
      data.map(function (d, i) {
        var x = left + i * bw + gap / 2, last = i === data.length - 1;
        return h('g', { key: i },
          h('rect', { className: cx('wl-bar', last && 'is-last', d.over && 'is-over'), x: x, y: Y(d.value), width: bw - gap, height: Math.max(1, top + ih - Y(d.value)), rx: 3 }),
          h('text', { className: cx('wl-chart-axis', last && 'is-last'), x: x + (bw - gap) / 2, y: Hh - 6, textAnchor: 'middle' }, d.label),
          last || p.labelAll ? h('text', { className: 'wl-bar-value', x: x + (bw - gap) / 2, y: Y(d.value) - 5, textAnchor: 'middle' }, short(d.value)) : null);
      }),
      p.reference ? h('g', null,
        h('line', { className: 'wl-chart-avg', x1: left, x2: Wd, y1: Y(p.reference), y2: Y(p.reference) }),
        h('text', { className: 'wl-chart-axis', x: Wd, y: Y(p.reference) - 4, textAnchor: 'end' }, p.referenceLabel || 'Budget')) : null);
  }

  function CategoryBars(p) {
    var items = p.items || [], max = Math.max.apply(null, items.map(function (x) { return x.value; }).concat(1));
    return h('div', { className: 'wl-catbars' }, items.map(function (x, i) {
      return h('div', { key: i, className: 'wl-catbar' },
        h('div', { className: 'wl-catbar-head' },
          h('span', { className: 'wl-catbar-name' }, x.label),
          h('span', { className: 'wl-catbar-value' }, tk(x.value), x.share != null ? h('span', { className: 'wl-catbar-share' }, ' · ' + x.share + '%') : null)),
        h('div', { className: 'wl-catbar-track' }, h('div', { className: 'wl-catbar-fill', style: { width: (x.value / max * 100) + '%' } })));
    }));
  }

  function FileTile(p) {
    var kids = [
      h('span', { key: 'i', className: 'wl-file-icon' }, h(W.Icon, { name: p.kind === 'image' ? 'receipt' : 'file' })),
      h('span', { key: 'm', className: 'wl-file-main' },
        h('span', { className: 'wl-file-name' }, p.name),
        h('span', { className: 'wl-file-meta' }, [p.type, p.size, p.linked].filter(Boolean).join(' · '))),
      p.date ? h('span', { key: 'd', className: 'wl-file-date' }, p.date) : null
    ];
    return p.href ? h('a', { className: 'wl-file', href: p.href }, kids) : h('button', { type: 'button', className: 'wl-file', onClick: p.onClick }, kids);
  }

  function Avatar(p) {
    var size = p.size || 32;
    return h('span', { className: cx('wl-avatar', 'is-' + (p.tone || 'neutral')), style: { width: size, height: size, fontSize: Math.round(size * 0.42) }, 'aria-label': p.name, role: 'img' }, (p.name || '?').charAt(0).toUpperCase());
  }

  function HistoryItem(p) {
    return h('div', { className: cx('wl-hist', p.last && 'is-last') },
      h('span', { className: 'wl-hist-rail' }, h(Avatar, { name: p.who, tone: p.who === 'Owner' ? 'brand' : 'neutral', size: 28 })),
      h('div', { className: 'wl-hist-main' },
        h('div', { className: 'wl-hist-head' }, h('span', { className: 'wl-hist-who' }, p.who), h('span', { className: 'wl-hist-when' }, p.when)),
        h('div', { className: 'wl-hist-what' }, p.action),
        p.from != null || p.to != null ? h('div', { className: 'wl-hist-change' },
          p.from != null ? h('span', { className: 'wl-hist-from' }, p.from) : null,
          p.from != null && p.to != null ? ' → ' : null,
          p.to != null ? h('span', { className: 'wl-hist-to' }, p.to) : null) : null));
  }

  Object.assign(window.Wallet, { OtpInput: OtpInput, Switch: Switch, Steps: Steps, Banner: Banner, ProgressRing: ProgressRing, GoalCard: GoalCard,
    BarChart: BarChart, CategoryBars: CategoryBars, FileTile: FileTile, HistoryItem: HistoryItem, Avatar: Avatar });
})();

/* ---- dynamic entry: Select, ChoiceChips, Stepper ---- */
(function () {
  var React = window.React, h = React.createElement, W = window.Wallet;
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }

  function Select(p) {
    var openSt = React.useState(!!p.defaultOpen), open = openSt[0];
    var qSt = React.useState(''), q = qSt[0];
    var valSt = React.useState(p.defaultValue), value = p.value !== undefined ? p.value : valSt[0];
    var opts = p.options || [];
    var cur = opts.filter(function (o) { return o.value === value; })[0];
    var ql = q.trim().toLowerCase();
    var shown = ql ? opts.filter(function (o) { return o.label.toLowerCase().indexOf(ql) >= 0; }) : opts;
    var exact = opts.some(function (o) { return o.label.toLowerCase() === ql; });
    function pick(v) { valSt[1](v); openSt[1](false); qSt[1](''); if (p.onChange) p.onChange(v); }
    var id = 'wl-sel-' + String(p.label).replace(/\W+/g, '-').toLowerCase();
    return h('div', { className: cx('wl-select', open && 'is-open') },
      h('span', { className: 'wl-select-label', id: id }, p.label),
      h('button', { type: 'button', className: 'wl-select-box', 'aria-haspopup': 'listbox', 'aria-expanded': open, 'aria-labelledby': id,
        onClick: function () { openSt[1](!open); } },
        cur && cur.icon ? h(W.Icon, { name: cur.icon, size: 18 }) : null,
        h('span', { className: cx('wl-select-value', !cur && 'is-empty') }, cur ? cur.label : (p.placeholder || 'Choose')),
        h(W.Icon, { name: 'chevronRight', size: 18, className: 'wl-select-chev' })),
      open ? h('div', { className: 'wl-select-pop' },
        h('input', { className: 'wl-select-search', placeholder: p.searchPlaceholder || 'Search or type a new one', value: q,
          'aria-label': 'Search ' + p.label, onChange: function (e) { qSt[1](e.target.value); } }),
        h('div', { className: 'wl-select-list', role: 'listbox', 'aria-labelledby': id },
          shown.map(function (o) {
            return h('button', { key: o.value, type: 'button', role: 'option', 'aria-selected': o.value === value, className: cx('wl-select-opt', o.value === value && 'is-on'), onClick: function () { pick(o.value); } },
              o.icon ? h(W.Icon, { name: o.icon, size: 18 }) : null,
              h('span', { className: 'wl-select-opt-main' }, h('span', null, o.label), o.meta ? h('span', { className: 'wl-select-opt-meta' }, o.meta) : null),
              o.value === value ? h(W.Icon, { name: 'check', size: 16 }) : null);
          }),
          ql && !exact ? h('button', { type: 'button', className: 'wl-select-opt is-create', onClick: function () { var v = q.trim(); var id2 = v.toLowerCase().replace(/\s+/g, '-'); if (p.onCreate) p.onCreate({ value: id2, label: v }); pick(id2); } },
            h(W.Icon, { name: 'plus', size: 18 }), h('span', null, 'Create “' + q.trim() + '”')) : null)) : null);
  }

  function ChoiceChips(p) {
    var multi = !!p.multiple;
    var st = React.useState(p.defaultValue !== undefined ? p.defaultValue : (multi ? [] : null));
    var v = p.value !== undefined ? p.value : st[0];
    function isOn(x) { return multi ? (v || []).indexOf(x) >= 0 : v === x; }
    function toggle(x) {
      var nv = multi ? (isOn(x) ? v.filter(function (y) { return y !== x; }) : (v || []).concat([x])) : (v === x ? null : x);
      st[1](nv); if (p.onChange) p.onChange(nv);
    }
    return h('div', { className: 'wl-choices', role: 'group', 'aria-label': p.label },
      p.label && p.showLabel !== false ? h('span', { className: 'wl-choices-label' }, p.label) : null,
      h('div', { className: 'wl-choices-row' }, (p.options || []).map(function (o) {
        return h('button', { key: o.value, type: 'button', 'aria-pressed': isOn(o.value), className: cx('wl-choice', isOn(o.value) && 'is-on'), onClick: function () { toggle(o.value); } }, o.label);
      })));
  }

  function Stepper(p) {
    var st = React.useState(p.defaultValue != null ? p.defaultValue : (p.min || 0)), v = p.value !== undefined ? p.value : st[0];
    var min = p.min != null ? p.min : 0, max = p.max != null ? p.max : 999, step = p.step || 1;
    function set(n) { n = Math.max(min, Math.min(max, Math.round(n * 100) / 100)); st[1](n); if (p.onChange) p.onChange(n); }
    return h('div', { className: 'wl-stepper' },
      h('span', { className: 'wl-select-label' }, p.label),
      h('div', { className: 'wl-stepper-box' },
        h('button', { type: 'button', className: 'wl-stepper-btn', 'aria-label': 'Fewer ' + (p.unit || ''), disabled: v <= min, onClick: function () { set(v - step); } }, '−'),
        h('span', { className: 'wl-stepper-val', 'aria-live': 'polite' }, v + (p.unit ? ' ' + p.unit : '')),
        h('button', { type: 'button', className: 'wl-stepper-btn', 'aria-label': 'More ' + (p.unit || ''), disabled: v >= max, onClick: function () { set(v + step); } }, '+')));
  }

  Object.assign(window.Wallet, { Select: Select, ChoiceChips: ChoiceChips, Stepper: Stepper });
})();
