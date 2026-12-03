import type * as React from 'react';

export type MoneyKind = 'income' | 'expense' | 'transfer' | 'neutral';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: once per view · quiet: default · ghost: inline/low emphasis · danger: destructive */
  variant?: 'primary' | 'quiet' | 'ghost' | 'danger';
  /** Full width (bottom of sheets and forms on mobile). */
  block?: boolean;
}
export declare function Button(props: ButtonProps): React.ReactElement;

export interface AmountProps {
  /** Number in Taka; sign comes from `kind`, not from the value. */
  value: number;
  kind?: MoneyKind;
  size?: 'md' | 'lg' | 'hero';
  /** Force two decimals. Default: only on hero. */
  decimals?: boolean;
  /** Set false to keep ink colour while still showing the sign. */
  colored?: boolean;
  className?: string;
}
export declare function Amount(props: AmountProps): React.ReactElement;

export interface ChipProps {
  tone?: 'neutral' | 'brand' | 'income' | 'expense' | 'transfer' | 'warning' | 'danger';
  children?: React.ReactNode;
  className?: string;
}
export declare function Chip(props: ChipProps): React.ReactElement;

export interface BudgetBarProps {
  name: string;
  spent: number;
  limit: number;
  /** Days left in the period, for "৳ 1,200 left for 9 days". */
  daysLeft?: number;
}
export declare function BudgetBar(props: BudgetBarProps): React.ReactElement;

export interface TransactionRowProps {
  title: string;
  /** e.g. "Today · Cash · Food" */
  meta?: string;
  amount: number;
  kind?: 'income' | 'expense' | 'transfer';
  /** Category icon element (Lucide). Defaults to an arrow glyph. */
  icon?: React.ReactNode;
  /** Name of the family member who added it; shows their initial. */
  by?: string;
  /** Sync state (FR-TXN-3): omit when synced. */
  status?: 'pending' | 'failed';
  onClick?: () => void;
}
export declare function TransactionRow(props: TransactionRowProps): React.ReactElement;

export interface StatCardProps {
  label: string;
  value: number;
  kind?: MoneyKind;
  hero?: boolean;
  delta?: { direction: 'up' | 'down'; text: string; note?: string };
  children?: React.ReactNode;
  className?: string;
}
export declare function StatCard(props: StatCardProps): React.ReactElement;

export interface TextFieldProps {
  label: string;
  id?: string;
  /** Taka prefix, decimal keyboard, large tabular digits. */
  amount?: boolean;
  /** Input type, e.g. 'email' or 'password'. */
  type?: 'text' | 'email' | 'password' | 'tel';
  autoComplete?: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  help?: string;
  error?: string;
}
export declare function TextField(props: TextFieldProps): React.ReactElement;

export interface SegmentedProps {
  label: string;
  options: { value: string; label: string; tone?: 'income' | 'expense' | 'transfer' }[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
}
export declare function Segmented(props: SegmentedProps): React.ReactElement;

export declare function formatTaka(value: number, opts?: { kind?: MoneyKind; decimals?: boolean }): string;

declare global {
  interface Window {
    Wallet: {
      Button: typeof Button; Amount: typeof Amount; Chip: typeof Chip; BudgetBar: typeof BudgetBar;
      TransactionRow: typeof TransactionRow; StatCard: typeof StatCard; TextField: typeof TextField;
      Segmented: typeof Segmented; formatTaka: typeof formatTaka;
    };
  }
}

/* ---- v1 additions ---- */
export type IconName = 'home' | 'activity' | 'budgets' | 'goals' | 'more' | 'plus' | 'back' | 'close' | 'check'
  | 'chevronLeft' | 'chevronRight' | 'calendar' | 'wallet' | 'search' | 'food' | 'groceries' | 'transport'
  | 'bills' | 'health' | 'education' | 'salary' | 'gift' | 'cash' | 'phone' | 'bank'
  | 'tag' | 'copy' | 'settings' | 'download' | 'chart' | 'folder' | 'file' | 'receipt' | 'scale'
  | 'bell' | 'lock' | 'history' | 'split' | 'users' | 'sun' | 'edit' | 'trash' | 'handshake';
export interface IconProps { name: IconName; size?: number; className?: string }
/** Stand-in outline icons (1.75 stroke, currentColor). Swap for Lucide in the app. */
export declare function Icon(props: IconProps): React.ReactElement;
export declare function IconButton(props: { icon: IconName; label: string; onClick?: () => void }): React.ReactElement;

export interface AppBarProps { title: string; subtitle?: string; onBack?: () => void; actions?: React.ReactNode }
export declare function AppBar(props: AppBarProps): React.ReactElement;

export interface NavItem { id: string; label: string; icon: IconName }
export interface BottomNavProps { items?: NavItem[]; value?: string; defaultValue?: string; onChange?: (id: string) => void }
export declare function BottomNav(props: BottomNavProps): React.ReactElement;
export interface SideRailProps extends BottomNavProps { onAdd?: () => void }
export declare function SideRail(props: SideRailProps): React.ReactElement;

export declare function Fab(props: { onClick?: () => void; label?: string; inline?: boolean }): React.ReactElement;

export interface BottomSheetProps { title: string; open?: boolean; onClose?: () => void; footer?: React.ReactNode; inline?: boolean; children?: React.ReactNode }
export declare function BottomSheet(props: BottomSheetProps): React.ReactElement | null;

export interface DialogProps { title: string; open?: boolean; confirmLabel?: string; cancelLabel?: string; destructive?: boolean;
  onConfirm?: () => void; onCancel?: () => void; inline?: boolean; children?: React.ReactNode }
export declare function Dialog(props: DialogProps): React.ReactElement | null;

export interface Category { id: string; label: string; icon: IconName }
export interface CategoryPickerProps { categories?: Category[]; kind?: 'expense' | 'income' | 'transfer'; label?: string;
  value?: string; defaultValue?: string; onChange?: (id: string) => void }
export declare function CategoryPicker(props: CategoryPickerProps): React.ReactElement;

export interface Account { id: string; name: string; icon?: IconName; balance?: number }
export interface AccountPickerProps { accounts: Account[]; label?: string; value?: string; defaultValue?: string; onChange?: (id: string) => void }
export declare function AccountPicker(props: AccountPickerProps): React.ReactElement;

export interface DatePickerProps { value?: string | Date; today?: string | Date; allowFuture?: boolean; onChange?: (d: Date) => void }
export declare function DatePicker(props: DatePickerProps): React.ReactElement;

export interface EmptyStateProps { icon?: IconName; title: string; body?: string; actionLabel?: string; onAction?: () => void }
export declare function EmptyState(props: EmptyStateProps): React.ReactElement;

export interface ToastProps { message: string; actionLabel?: string; onAction?: () => void; tone?: 'danger'; inline?: boolean }
export declare function Toast(props: ToastProps): React.ReactElement;

export interface ListSectionProps { title: string; total?: number; totalKind?: MoneyKind; children?: React.ReactNode }
export declare function ListSection(props: ListSectionProps): React.ReactElement;

/* ---- product tracking and menus ---- */
/** Price change since the previous purchase: up = warning (bad for you), down = income colour, 0 = "Same". */
export declare function Trend(props: { change: number; suffix?: string; sameLabel?: string }): React.ReactElement;
export interface ProductRowProps { name: string; meta?: string; price: number; unit?: string; change?: number; href?: string; onClick?: () => void }
export declare function ProductRow(props: ProductRowProps): React.ReactElement;
export interface PricePoint { label: string; value: number }
export interface PriceChartProps { points: PricePoint[]; name?: string; unit?: string; showAverage?: boolean; height?: number }
export declare function PriceChart(props: PriceChartProps): React.ReactElement | null;
export interface ItemLineProps { name: string; qty?: number; unit?: string; price?: number; store?: string;
  /** Overrides the generated 'qty × price' line, e.g. 'Home → Office · 2 × ৳ 40'. */ detail?: string;
  /** Overrides qty × price. */ total?: number; icon?: IconName; onRemove?: () => void }
export declare function ItemLine(props: ItemLineProps): React.ReactElement;
export interface MenuRowProps { title: string; subtitle?: string; icon?: IconName; trailing?: React.ReactNode; chevron?: boolean;
  href?: string; onClick?: () => void; disabled?: boolean; laterLabel?: string }
export declare function MenuRow(props: MenuRowProps): React.ReactElement;
export declare function MenuGroup(props: { title?: string; action?: React.ReactNode; children?: React.ReactNode }): React.ReactElement;

/* ---- forms, progress, charts, files, history ---- */
export interface OtpInputProps { label?: string; length?: number; value?: string; defaultValue?: string; onChange?: (v: string) => void; help?: string; error?: string }
export declare function OtpInput(props: OtpInputProps): React.ReactElement;
export interface SwitchProps { label: string; checked?: boolean; defaultChecked?: boolean; onChange?: (on: boolean) => void }
export declare function Switch(props: SwitchProps): React.ReactElement;
export declare function Steps(props: { current: number; total: number; label?: string }): React.ReactElement;
export interface BannerProps { tone?: 'info' | 'success' | 'warning' | 'danger'; title?: string; icon?: IconName; actionLabel?: string; onAction?: () => void; children?: React.ReactNode }
export declare function Banner(props: BannerProps): React.ReactElement;
export interface ProgressRingProps { value: number; size?: number; stroke?: number; tone?: 'brand' | 'income' | 'warning' | 'danger'; center?: React.ReactNode; label?: string }
export declare function ProgressRing(props: ProgressRingProps): React.ReactElement;
export interface GoalCardProps { name: string; saved: number; target: number; pace?: string; status?: 'on-track' | 'behind' | 'done'; href?: string }
export declare function GoalCard(props: GoalCardProps): React.ReactElement;
export interface BarDatum { label: string; value: number; over?: boolean }
export interface BarChartProps { data: BarDatum[]; title?: string; height?: number; reference?: number; referenceLabel?: string; labelAll?: boolean }
export declare function BarChart(props: BarChartProps): React.ReactElement | null;
export interface CategoryBarsProps { items: { label: string; value: number; share?: number }[] }
export declare function CategoryBars(props: CategoryBarsProps): React.ReactElement;
export interface FileTileProps { name: string; type?: string; size?: string; linked?: string; date?: string; kind?: 'pdf' | 'image'; href?: string; onClick?: () => void }
export declare function FileTile(props: FileTileProps): React.ReactElement;
export interface HistoryItemProps { who: string; when: string; action: string; from?: string; to?: string; last?: boolean }
export declare function HistoryItem(props: HistoryItemProps): React.ReactElement;
export declare function Avatar(props: { name: string; size?: number; tone?: 'brand' | 'neutral' }): React.ReactElement;

/* ---- dynamic entry ---- */
export interface SelectOption { value: string; label: string; meta?: string; icon?: IconName }
export interface SelectProps { label: string; options: SelectOption[]; value?: string; defaultValue?: string; placeholder?: string;
  searchPlaceholder?: string; defaultOpen?: boolean; onChange?: (v: string) => void;
  /** Called when the person creates an option that did not exist; the new option is selected. */ onCreate?: (o: SelectOption) => void }
export declare function Select(props: SelectProps): React.ReactElement;
export interface ChoiceChipsProps { label: string; options: { value: string; label: string }[]; multiple?: boolean;
  value?: string | string[] | null; defaultValue?: string | string[] | null; onChange?: (v: any) => void; showLabel?: boolean }
export declare function ChoiceChips(props: ChoiceChipsProps): React.ReactElement;
export interface StepperProps { label: string; value?: number; defaultValue?: number; min?: number; max?: number; step?: number; unit?: string; onChange?: (n: number) => void }
export declare function Stepper(props: StepperProps): React.ReactElement;
