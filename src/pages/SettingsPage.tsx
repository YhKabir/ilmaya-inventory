import React, { useRef } from 'react';
import { useApp } from '../AppContext';
import { DataTable, PageHead } from '../components/ui';
import { downloadJson, today } from '../utils';

export function SettingsPage() {
  const { T, settings, auditLogs, isOwner, exportSnapshot, restoreBackup, resetAllData, toast } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleDownload = () => {
    downloadJson(`ilmaya-backup-${today()}.json`, exportSnapshot());
    toast(T('ব্যাকআপ ডাউনলোড হয়েছে', 'Backup downloaded'));
  };

  const handleRestore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!data.products || !data.suppliers) {
        throw new Error(T('ব্যাকআপ ফাইলটি সঠিক নয়', 'Invalid backup file'));
      }
      if (!window.confirm(T('ব্যাকআপের ডেটা ক্লাউড ডেটাবেসে যুক্ত করবেন?', 'Restore backup data into the database?'))) return;
      await restoreBackup(data);
      toast(T('ব্যাকআপ রিস্টোর হয়েছে', 'Backup restored'));
    } catch (err) {
      toast((err as Error).message || T('ব্যাকআপ ফাইলটি সঠিক নয়', 'Invalid backup file'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleReset = async () => {
    if (!window.confirm(T('সব ব্যবসার ডেটা মুছে ফেলবেন? ইউজার অ্যাকাউন্টগুলো অক্ষত থাকবে।', 'Clear all business records? User accounts will remain intact.'))) return;
    try {
      await resetAllData();
      toast(T('ডেটা রিসেট হয়েছে', 'Data cleared'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const formatLogTime = (val: unknown) => {
    if (!val || typeof val !== 'object') return '—';
    const maybeTs = val as { toDate?: () => Date };
    if (typeof maybeTs.toDate === 'function') {
      return maybeTs.toDate().toLocaleString();
    }
    return '—';
  };

  return (
    <div>
      <PageHead
        title={T('সেটিংস ও ব্যাকআপ', 'Settings & backup')}
        sub={T('ব্যবসার নাম, ডেটা ব্যাকআপ ও অ্যাক্টিভিটি লগ', 'Business settings, data backup and audit trail')}
      />

      <div className="grid-2">
        <div className="panel">
          <h3>{T('ব্যবসার তথ্য', 'Business information')}</h3>
          <div className="summary-row"><span>{T('ব্র্যান্ড', 'Brand')}</span><b>{settings.business}</b></div>
          <div className="summary-row"><span>{T('মুদ্রা', 'Currency')}</span><b>{settings.currency} (৳)</b></div>
          <div className="summary-row"><span>{T('ডেটা সংরক্ষণ', 'Storage')}</span><b>{T('ক্লাউড সিঙ্কড (সব ডিভাইসে)', 'Cloud synced (all devices)')}</b></div>
          <div className="quick-actions" style={{ marginTop: 14 }}>
            <button type="button" className="btn" onClick={handleDownload}>{T('ব্যাকআপ ডাউনলোড', 'Download backup')}</button>
            {isOwner ? (
              <>
                <button type="button" className="btn secondary" onClick={() => fileRef.current?.click()}>
                  {T('ব্যাকআপ রিস্টোর', 'Restore backup')}
                </button>
                <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => void handleRestore(e.target.files?.[0])} />
              </>
            ) : null}
          </div>
        </div>

        <div className="panel">
          <h3>{T('অ্যাক্টিভিটি লগ', 'Activity log')}</h3>
          <DataTable
            headers={[T('সময়', 'Time'), T('ইউজার', 'User'), T('কাজ', 'Action'), T('বিবরণ', 'Details')]}
            isEmpty={auditLogs.length === 0}
            emptyText={T('এখনো কোনো তথ্য নেই', 'No activity yet')}
          >
            {auditLogs.slice(0, 15).map((a) => (
              <tr key={a.id}>
                <td>{formatLogTime(a.createdAt)}</td>
                <td>{a.user}</td>
                <td>{a.action}</td>
                <td>{a.details || a.ref || '—'}</td>
              </tr>
            ))}
          </DataTable>
        </div>
      </div>

      {isOwner ? (
        <div className="panel">
          <h3>{T('ডেটা ব্যবস্থাপনা', 'Data management')}</h3>
          <button type="button" className="btn danger" onClick={() => void handleReset()}>
            {T('সব ব্যবসার ডেটা রিসেট করুন', 'Reset all business data')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
