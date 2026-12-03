import { formatTaka } from '@wallet/shared';
import { WlBudgetBar } from './ui/ui';
import { TestBed } from '@angular/core/testing';

describe('design system port', () => {
  it('formats taka like the design', () => {
    expect(formatTaka(125_000, { kind: 'expense' })).toBe('\u2212\u2009\u09f3\u20091,250');
  });

  it('budget bar shows the state', async () => {
    const f = TestBed.createComponent(WlBudgetBar);
    f.componentRef.setInput('name', 'Groceries');
    f.componentRef.setInput('spent', 850);
    f.componentRef.setInput('limit', 1000);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.wl-budget')?.classList).toContain('wl-budget-warning');
    expect(el.textContent).toContain('Near limit');
  });
});
