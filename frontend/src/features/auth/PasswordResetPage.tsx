import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { mutate } from '../../api/http';
import { Icon } from '../../components/Icon';

export function PasswordResetPage({mode}:{mode:'request'|'reset'}) {
  const location=useLocation(),navigate=useNavigate();
  const [token]=useState(()=>new URLSearchParams(location.hash.slice(1)).get('token') ?? '');
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
  const [pending,setPending]=useState(false),[done,setDone]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{if(location.hash)navigate('/reset-password',{replace:true});},[location.hash,navigate]);
  async function submit(event:FormEvent) {
    event.preventDefault();if(pending)return;setError('');setNotice('');
    if(mode==='reset') {
      if(password!==confirmation){setError('Hasła muszą być takie same.');return;}
      if(password.length<12 || new TextEncoder().encode(password).length>72){setError('Hasło musi mieć minimum 12 znaków i maksymalnie 72 bajty UTF-8.');return;}
    }
    setPending(true);
    try {
      const result=await mutate<{message:string}>(mode==='request' ? '/api/auth/forgot-password' : '/api/auth/reset-password',mode==='request' ? {email:email.trim()} : {token,password});
      setNotice(result.message);setDone(true);setPassword('');setConfirmation('');
      if(mode==='reset')window.dispatchEvent(new Event('mycomap:session-expired'));
    }catch(cause){setError(cause instanceof Error ? cause.message : 'Nie udało się wykonać operacji. Spróbuj ponownie.');}
    finally{setPending(false);}
  }
  return <main className="session-screen verification-page"><section className="auth-card"><span className="auth-leaf"><Icon name="lock" size={25} /></span><p className="eyebrow">MYCOMAP · TWOJE KONTO</p>
    <h1>{mode==='request' ? 'Nie pamiętasz hasła?' : done ? 'Hasło zmienione' : 'Ustaw nowe hasło'}</h1>
    <p className="auth-intro">{mode==='request' ? 'Podaj adres e-mail konta. Wyślemy instrukcję ustawienia nowego hasła.' : 'Link działa raz i jest ważny przez 30 minut. Po zmianie hasła zaloguj się ponownie na swoich urządzeniach.'}</p>
    {notice && <p className="auth-success" role="status">{notice}</p>}{error && <p className="auth-error" role="alert">{error}</p>}
    {mode==='reset' && !token && !done && <p className="auth-error" role="alert">Brakuje linku do resetowania. Otwórz wiadomość e-mail lub poproś o nowy link.</p>}
    {!done && (mode==='request' || !!token) && <form onSubmit={submit} aria-busy={pending}>
      {mode==='request' ? <><label htmlFor="reset-email">Adres e-mail konta</label><input id="reset-email" type="email" autoComplete="email" autoCapitalize="none" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} disabled={pending} /></> : <>
        <label htmlFor="new-password">Nowe hasło</label><input id="new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={password} onChange={e=>setPassword(e.target.value)} disabled={pending} />
        <label htmlFor="confirm-password">Powtórz nowe hasło</label><input id="confirm-password" type="password" autoComplete="new-password" required maxLength={72} value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={pending} />
        <p className="photo-help">Minimum 12 znaków, maksymalnie 72 bajty UTF-8. Polskie znaki zajmują więcej niż jeden bajt.</p></>}
      <button className="auth-submit" disabled={pending}>{pending ? 'Chwileczkę…' : mode==='request' ? 'Wyślij link do zmiany hasła' : 'Zapisz nowe hasło'}</button>
    </form>}
    {mode==='reset' && !done && <p className="auth-switch"><Link to="/forgot-password">Poproś o nowy link</Link></p>}
    {mode==='request' && done && <button className="text-button" onClick={()=>{setDone(false);setNotice('');}}>Poproś o link ponownie</button>}
    <p className="auth-switch"><Link to="/login">Przejdź do logowania</Link></p>
  </section></main>;
}
