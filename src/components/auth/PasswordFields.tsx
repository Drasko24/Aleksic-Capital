import form from '@/components/ui/form.module.css';

/** Nova lozinka + potvrda (zajedničko za pozivnicu, reset i promjenu). Lozinka se ne prikazuje i ne čuva u URL-u. */
export function NewPasswordFields({ invalid }: { invalid?: boolean }) {
  return (
    <>
      <div className={form.field}>
        <label htmlFor="newPassword" className={form.label}>Nova lozinka</label>
        <input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required minLength={10} maxLength={128} className={form.control} aria-invalid={invalid ? true : undefined} aria-describedby="newPassword-hint" />
        <p id="newPassword-hint" className={form.hint}>Najmanje 10 znakova. Ne smije biti uobičajena niti u javnim curenjima podataka.</p>
      </div>
      <div className={form.field}>
        <label htmlFor="confirmPassword" className={form.label}>Ponovite lozinku</label>
        <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required maxLength={128} className={form.control} aria-invalid={invalid ? true : undefined} />
      </div>
    </>
  );
}
