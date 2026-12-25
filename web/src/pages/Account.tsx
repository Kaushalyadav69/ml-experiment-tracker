import { useState } from 'react';
import { api } from '../api';
import { PasswordField, Problem, useAction, useSession, useTitle } from '../ui';

export default function Account() {
  useTitle('Account');
  const { user, setUser } = useSession(), change = useAction(), remove = useAction(), [saved, setSaved] = useState(false);
  return (
    <>
      <div className="page-head"><div><h1>{user?.name}</h1><p>{user?.email}</p></div></div>
      <div className="account">
        <form className="panel" onSubmit={change.submit(async (form, element) => { setSaved(false); await api('POST', 'auth/password', Object.fromEntries(form)); element.reset(); setSaved(true); })}>
          <h2>Change your password</h2>
          <PasswordField label="Current password" name="password" autoComplete="current-password" />
          <PasswordField label="New password" name="new_password" autoComplete="new-password" minLength={8} hint="At least 8 characters. Your other devices will be logged out." />
          <Problem>{change.error}</Problem>{saved && <p className="good" role="status">Password changed.</p>}
          <button className="button" disabled={change.busy}>Change password</button>
        </form>
        <form className="panel" onSubmit={remove.submit(async form => { await api('DELETE', 'auth/account', { password: form.get('delete-password') }); setUser(null); })}>
          <h2>Delete your account</h2>
          <p>This deletes your account, experiments and API keys. It cannot be undone.</p>
          <PasswordField label="Type your password to confirm" name="delete-password" autoComplete="current-password" />
          <Problem>{remove.error}</Problem>
          <button className="button danger" disabled={remove.busy}>Delete my account</button>
        </form>
      </div>
    </>
  );
}
