import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../AppContext';
import { DataTable, Modal, PageHead } from '../components/ui';
import { ALL_MODULES, DEFAULT_ROLE_PERMS, MODULE_LABELS, OWNER_EMAILS, type Role, type UserProfile } from '../types';

export function UsersPage() {
  const { T, lang, usersList, isOwner, saveUserAccess, deleteUserAccess, toast } = useApp();
  const [editing, setEditing] = useState<UserProfile | 'new' | null>(null);

  const labelOf = (key: string) => {
    const pair = MODULE_LABELS[key as keyof typeof MODULE_LABELS];
    return pair ? pair[lang === 'bn' ? 0 : 1] : key;
  };

  const handleDelete = async (u: UserProfile) => {
    if (!window.confirm(T(`"${u.name}" (${u.email}) ইউজারটি মুছে ফেলবেন?`, `Delete user "${u.name}" (${u.email})?`))) return;
    try {
      await deleteUserAccess(u);
      toast(T('ইউজার মুছে ফেলা হয়েছে', 'User deleted'));
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <div>
      <PageHead
        title={T('ইউজার ও পারমিশন', 'Users & permissions')}
        sub={T('সব ইউজার রোল ও মডিউল পারমিশন সরাসরি ক্লাউড ডেটাবেসে সংরক্ষিত ও সব ডিভাইসে সিঙ্ক হয়', 'All user roles and module permissions are synced in real time across every device')}
        action={
          isOwner ? (
            <button type="button" className="btn" onClick={() => setEditing('new')}>
              + {T('ইউজার যোগ', 'Add user')}
            </button>
          ) : null
        }
      />

      <div className="notice" style={{ marginBottom: 14 }}>
        <b>{T('ম্যানেজার বা সেলার যেভাবে লগিন করবে:', 'How a Manager or Seller logs in:')}</b>{' '}
        {T(
          'তারা তাদের Google অ্যাকাউন্ট দিয়ে লগিন করলেই এই তালিকায় নির্ধারিত রোল ও পারমিশন স্বয়ংক্রিয়ভাবে সব ডিভাইসে কার্যকর হবে।',
          'When they sign in with their Google account, their assigned role and module permissions take effect immediately across all devices.'
        )}
      </div>

      <div className="panel">
        <DataTable
          headers={[T('নাম', 'Name'), T('ইমেইল', 'Email'), T('রোল', 'Role'), T('অনুমোদিত মডিউল', 'Allowed modules'), T('অবস্থা', 'Status'), T('কাজ', 'Action')]}
          isEmpty={usersList.length === 0}
          emptyText={T('কোনো ইউজার নেই', 'No users yet')}
        >
          {usersList.map((u) => {
            const isMainOwner = OWNER_EMAILS.includes(u.email.toLowerCase());
            const isAll = u.role === 'Owner' || u.permissions.includes('*');
            return (
              <tr key={u.email}>
                <td>
                  <b>{u.name}</b>
                  {u.source === 'invite' ? (
                    <div className="mini">{T('লগিনের অপেক্ষায়', 'Pre-configured')}</div>
                  ) : null}
                </td>
                <td>{u.email}</td>
                <td>
                  <span className="role-pill">{u.role}</span>
                </td>
                <td>
                  <div className="perm-tags">
                    {isAll ? (
                      <span className="perm-tag">{T('সব মডিউল (Owner)', 'All Modules (Owner)')}</span>
                    ) : u.permissions.length ? (
                      u.permissions.map((k) => (
                        <span className="perm-tag" key={k}>
                          {labelOf(k)}
                        </span>
                      ))
                    ) : (
                      <span className="muted mini">{T('কোনো পারমিশন নেই', 'No permissions')}</span>
                    )}
                  </div>
                </td>
                <td>
                  {u.active ? (
                    <span style={{ color: '#28734b', fontWeight: 600 }}>{T('সক্রিয়', 'Active')}</span>
                  ) : (
                    <span style={{ color: '#b42318', fontWeight: 600 }}>{T('বন্ধ', 'Disabled')}</span>
                  )}
                </td>
                <td>
                  <div className="actions">
                    {isOwner ? (
                      <button
                        type="button"
                        className="btn secondary"
                        style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                        onClick={() => setEditing(u)}
                      >
                        {T('পারমিশন এডিট', 'Permissions')}
                      </button>
                    ) : null}
                    {isOwner && !isMainOwner ? (
                      <button type="button" className="icon-btn" title={T('মুছুন', 'Delete')} onClick={() => void handleDelete(u)}>
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </DataTable>
      </div>

      {editing ? (
        <UserAccessModal
          existing={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            await saveUserAccess(input);
            toast(T('রোল ও পারমিশন সংরক্ষিত হয়েছে', 'Role & permissions saved and synced'));
            setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

function UserAccessModal({
  existing,
  onClose,
  onSave,
}: {
  existing: UserProfile | null;
  onClose: () => void;
  onSave: (input: {
    existing?: UserProfile | null;
    name: string;
    email: string;
    role: Role;
    active: boolean;
    permissions: string[];
  }) => Promise<void>;
}) {
  const { T, lang, toast } = useApp();
  const [name, setName] = useState(existing?.name || '');
  const [email, setEmail] = useState(existing?.email || '');
  const [role, setRole] = useState<Role>(existing?.role || 'Manager');
  const [active, setActive] = useState(existing ? existing.active !== false : true);
  const [perms, setPerms] = useState<string[]>(
    existing?.permissions?.length ? existing.permissions : [...DEFAULT_ROLE_PERMS[existing?.role || 'Manager']]
  );
  const [saving, setSaving] = useState(false);

  const labelOf = (key: string) => {
    const pair = MODULE_LABELS[key as keyof typeof MODULE_LABELS];
    return pair ? pair[lang === 'bn' ? 0 : 1] : key;
  };

  const changeRole = (next: Role) => {
    setRole(next);
    setPerms([...DEFAULT_ROLE_PERMS[next]]);
  };

  const togglePerm = (key: string) => {
    if (role === 'Owner') return;
    setPerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        existing,
        name,
        email,
        role,
        active,
        permissions: role === 'Owner' ? ['*'] : perms.filter((p) => p !== '*'),
      });
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={existing ? T('ইউজার রোল ও পারমিশন সম্পাদনা', 'Edit user role & permissions') : T('নতুন ইউজার যোগ', 'Add user')}
      onClose={onClose}
      maxWidth={640}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field-wrap">
            <label>{T('নাম', 'Name')} *</label>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="field-wrap">
            <label>Email *</label>
            <input
              className="field"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={Boolean(existing)}
              required
            />
          </div>
          <div className="field-wrap">
            <label>{T('রোল', 'Role')}</label>
            <select className="field" value={role} onChange={(e) => changeRole(e.target.value as Role)}>
              <option value="Seller">Seller</option>
              <option value="Manager">Manager</option>
              <option value="Owner">Owner</option>
            </select>
          </div>
          <div className="field-wrap">
            <label>{T('অবস্থা', 'Status')}</label>
            <select className="field" value={active ? 'yes' : 'no'} onChange={(e) => setActive(e.target.value === 'yes')}>
              <option value="yes">{T('সক্রিয়', 'Active')}</option>
              <option value="no">{T('বন্ধ', 'Disabled')}</option>
            </select>
          </div>
        </div>

        <div className="field-wrap" style={{ marginTop: 14 }}>
          <label>{T('কোন কোন পেজ/মডিউলে ঢুকতে পারবে তা ঠিক করুন', 'Select allowed modules')}</label>
          <div className="quick-actions" style={{ margin: '6px 0 6px' }}>
            <button type="button" className="btn secondary" style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }} onClick={() => changeRole('Seller')}>
              Seller Preset
            </button>
            <button type="button" className="btn secondary" style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }} onClick={() => changeRole('Manager')}>
              Manager Preset
            </button>
            <button type="button" className="btn secondary" style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }} onClick={() => role !== 'Owner' && setPerms([...ALL_MODULES])}>
              {T('সব নির্বাচন', 'Select All')}
            </button>
            <button type="button" className="btn secondary" style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }} onClick={() => role !== 'Owner' && setPerms([])}>
              {T('সব বাদ', 'Clear All')}
            </button>
          </div>
          <div className="perm-grid">
            {ALL_MODULES.map((key) => {
              const checked = role === 'Owner' || perms.includes('*') || perms.includes(key);
              return (
                <label className="perm-chip" key={key}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={role === 'Owner'}
                    onChange={() => togglePerm(key)}
                  />
                  <span>{labelOf(key)}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{T('বাতিল', 'Cancel')}</button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? T('সংরক্ষণ হচ্ছে...', 'Saving...') : existing ? T('পারমিশন সংরক্ষণ', 'Save permissions') : T('সংরক্ষণ করুন', 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
