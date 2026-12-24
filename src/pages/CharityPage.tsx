import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { PageHead, StatCard } from '../components/ui';
import {
  buildMonthlySummaries,
  CHARITY_CATEGORY,
  charityTag,
  dateFmt,
  isCharityExpense,
  money,
  monthLabel,
  num,
  today,
  wholeMoney,
  type MonthlySummary,
} from '../utils';

export function CharityPage() {
  const {
    T,
    lang,
    purchases,
    sales,
    returns,
    expenses,
    isOwner,
    hasPerm,
    addExpense,
    deleteExpense,
    toast,
  } = useApp();

  const [donatingMonth, setDonatingMonth] = useState<string | null>(null);
  const canRecord = isOwner || hasPerm('expenses');

  const monthlySummaries = buildMonthlySummaries({ purchases, sales, returns, expenses });
  const charityExpenses = expenses.filter((e) => isCharityExpense(e)).slice().reverse();

  const totalTarget = monthlySummaries.reduce((a, m) => a + m.charityTarget, 0);
  const totalDonated = charityExpenses.reduce((a, e) => a + num(e.amount), 0);
  const totalRemaining = monthlySummaries.reduce((a, m) => a + (m.charityDone ? 0 : m.charityRemaining), 0);
  const pendingCount = monthlySummaries.filter((m) => m.charityTarget > 0 && !m.charityDone).length;

  const handleMarkPaid = async (row: MonthlySummary) => {
    const label = monthLabel(row.month, lang);
    const amt = row.charityRemaining;
    if (
      !window.confirm(
        T(
          `${label} মাসের লাভের ১০% দান হিসেবে ${wholeMoney(amt)} খরচের খাতায় যোগ করবেন?`,
          `Record ${wholeMoney(amt)} as 10% charity expense for ${label}?`
        )
      )
    ) {
      return;
    }
    setDonatingMonth(row.month);
    try {
      await addExpense({
        date: today(),
        category: CHARITY_CATEGORY,
        amount: amt,
        note: `${label} মাসের লাভের ১০% দান ${charityTag(row.month)}`,
      });
      toast(
        T(
          `${label}-এর দান (${wholeMoney(amt)}) খরচের খাতায় যুক্ত হয়েছে`,
          `Charity (${wholeMoney(amt)}) added to expenses for ${label}`
        )
      );
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setDonatingMonth(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(T('এই দানের রেকর্ড খরচের খাতা থেকে মুছবেন?', 'Delete this charity entry from expenses?'))) return;
    try {
      await deleteExpense(id);
      toast(T('রেকর্ড মুছে ফেলা হয়েছে', 'Record deleted'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <div>
      <PageHead
        title={T('দান ও সাদাকাহ', 'Charity & Sadaqah')}
        sub={T('প্রতি মাসের লাভের ১০% আল্লাহর রাস্তায় দান ও তার পূর্ণ হিসাব', 'Monthly 10% profit charity and full giving history')}
      />

      {/* Virtues of Charity: Short Quran Verse & Hadith */}
      <div className="panel" style={{ borderColor: '#d8b66a', background: '#fffaf0' }}>
        <div className="flex flex-col gap-3">
          <div className="border-l-[3px] border-[#650b2c] pl-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#650b2c] mb-0.5">
              {T('কুরআনের বাণী', 'Al-Quran')}
            </div>
            <p className="m-0 text-[13.5px] leading-relaxed text-[#30232a]">
              {T(
                '“যারা আল্লাহর রাস্তায় নিজেদের সম্পদ ব্যয় করে, তাদের উপমা একটি বীজের মতো, যা থেকে সাতটি শিষ জন্মায়—প্রতিটি শিষে একশটি দানা। আল্লাহ যাকে ইচ্ছা বহুগুণ বৃদ্ধি করে দেন।”',
                '“The example of those who spend their wealth in the way of Allah is like a seed that grows seven ears; in every ear is a hundred grains. And Allah multiplies for whom He wills.”'
              )}
            </p>
            <div className="mt-1 text-[12px] font-semibold text-[#897b7e]">
              {T('— সূরা আল-বাকারা (২:২৬১)', '— Surah Al-Baqarah (2:261)')}
            </div>
          </div>

          <div className="border-t border-[#d8b66a]/45 pt-2.5 border-l-[3px] border-l-[#52794b] pl-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#52794b] mb-0.5">
              {T('হাদিস শরীফ', 'Hadith')}
            </div>
            <p className="m-0 text-[13.5px] leading-relaxed text-[#30232a]">
              {T('“সাদাকাহ (দান) কখনো সম্পদ কমায় না।”', '“Charity does not decrease wealth.”')}
            </p>
            <div className="mt-1 text-[12px] font-semibold text-[#897b7e]">
              {T('— সহীহ মুসলিম (২৫৮৮)', '— Sahih Muslim (2588)')}
            </div>
          </div>
        </div>
      </div>

      <div className="stats">
        <StatCard
          label={T('মোট বাকি দান', 'Pending charity')}
          value={wholeMoney(totalRemaining)}
          note={
            pendingCount > 0
              ? T(`${pendingCount} মাসের দান বাকি`, `${pendingCount} pending month(s)`)
              : T('সব মাসের দান সম্পন্ন', 'All caught up')
          }
        />
        <StatCard
          label={T('মোট দান সম্পন্ন', 'Total donated')}
          value={wholeMoney(totalDonated)}
          note={T(`${charityExpenses.length} টি এন্ট্রি`, `${charityExpenses.length} record(s)`)}
        />
        <StatCard
          label={T('মোট নির্ধারিত (১০%)', 'Total target (10%)')}
          value={wholeMoney(totalTarget)}
          note={T('৫ টাকার পূর্ণ সংখ্যায় রাউন্ড', 'Rounded up to nearest ৳5')}
        />
      </div>

      {/* Monthly Charity Breakdown */}
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>{T('মাসিক দানের হিসাব', 'Monthly charity breakdown')}</h3>
        {monthlySummaries.length === 0 ? (
          <div className="empty" style={{ padding: '24px 0', textAlign: 'center' }}>
            {T('এখনো কোনো মাসের হিসাব নেই', 'No monthly records yet')}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#650b2c]/12">
            {monthlySummaries.map((m) => (
              <div key={m.month} className="py-3 first:pt-1 last:pb-1">
                {/* Line 1: Month + 10% target / status */}
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                    <b className="text-[15px] text-[#30232a]">{monthLabel(m.month, lang)}</b>
                    <span className="text-[12px] text-[#897b7e] whitespace-nowrap">
                      {T('লাভ:', 'Profit:')}{' '}
                      <b className={m.profitBeforeCharity >= 0 ? 'text-[#52794b]' : 'text-[#b33b4c]'}>
                        {money(m.profitBeforeCharity)}
                      </b>
                    </span>
                  </div>
                  <div className="text-right shrink-0 whitespace-nowrap">
                    <b className="text-[15px] text-[#650b2c]">
                      {m.charityTarget > 0 ? wholeMoney(m.charityTarget) : '৳0'}
                    </b>
                    <span
                      className={`ml-1.5 text-[11.5px] font-semibold ${
                        m.charityTarget <= 0
                          ? 'text-[#897b7e]'
                          : m.charityDone
                          ? 'text-[#52794b]'
                          : 'text-[#b33b4c]'
                      }`}
                    >
                      {m.charityTarget <= 0
                        ? T('লাভ নেই', 'No profit')
                        : m.charityDone
                        ? T('সম্পন্ন', 'Donated')
                        : T(`বাকি ${wholeMoney(m.charityRemaining)}`, `Due ${wholeMoney(m.charityRemaining)}`)}
                    </span>
                  </div>
                </div>

                {/* Line 2: Compact month metrics + Mark donated button */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#897b7e]">
                    <span>
                      {T('ক্রয়:', 'Buy:')} <b className="text-[#30232a]">{money(m.purchases)}</b> ({m.purchasedQty})
                    </span>
                    <span>
                      {T('বিক্রয়:', 'Sell:')} <b className="text-[#650b2c]">{money(m.netSales)}</b> ({m.soldQty})
                    </span>
                    <span>
                      {T('খরচ:', 'Exp:')} <b className="text-[#b33b4c]">{money(m.operatingExpenses)}</b>
                    </span>
                  </div>

                  {m.charityTarget > 0 && !m.charityDone && canRecord ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={donatingMonth === m.month}
                      style={{ minHeight: 28, padding: '2px 11px', fontSize: 12 }}
                      onClick={() => void handleMarkPaid(m)}
                    >
                      {donatingMonth === m.month
                        ? T('যুক্ত হচ্ছে...', 'Saving...')
                        : T('দান সম্পন্ন', 'Mark donated')}
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Charity History from Expenses */}
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>{T('দানের ইতিহাস (খরচের খাতা থেকে)', 'Donation history (from expenses)')}</h3>
        {charityExpenses.length === 0 ? (
          <div className="empty" style={{ padding: '20px 0', textAlign: 'center' }}>
            {T('এখনো কোনো দানের এন্ট্রি নেই', 'No donations recorded yet')}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#650b2c]/12">
            {charityExpenses.map((x) => (
              <div key={x.id} className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-[#30232a] break-words">
                    {String(x.note || x.category || '').replace(/\s*\[charity:\d{4}-\d{2}\]/g, '') || T('দান', 'Charity')}
                  </div>
                  <div className="text-[12px] text-[#897b7e]">{dateFmt(x.date, lang)}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <b className="text-[14px] text-[#650b2c]">
                    {Number.isInteger(num(x.amount)) ? wholeMoney(x.amount) : money(x.amount)}
                  </b>
                  {canRecord ? (
                    <button
                      type="button"
                      className="icon-btn"
                      title={T('মুছুন', 'Delete')}
                      onClick={() => void handleDelete(x.id)}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
